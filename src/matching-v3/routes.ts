import { isNumberedDirectoryPath } from './paths.js';
import { cachedScore } from './score-cache.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { bodyLimit } from '../request-security.js';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import type { User, UserRegistry } from '../users.js';
import { availabilityReason, GENRES, genreSchema, selectionSchema, version, type Settings, type Genre } from './model.js';
import { computeClient, type Compute } from './compute.js';
import { compareMatchRank, compareProfiles } from './matching.js';
import { sourceKey } from './store.js';
import { yieldToEventLoop } from '../event-loop-turns.js';
import type { Lang } from '../output/i18n.js';
import { pickLang } from '../output/i18n.js';
import { adminPage } from './admin-page.js';

const preferencesSchema = z.object({
  genres: z.array(genreSchema).max(9).refine(g => new Set(g).size === g.length),
  topics: z.array(z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(60), genres: selectionSchema })).max(50),
}).strict().refine(p => new Set(p.topics.map(t => t.id)).size === p.topics.length && p.topics.every(t => t.genres.every(g => p.genres.includes(g))));

export type MemberResult = Awaited<ReturnType<typeof compareProfiles>> & { detailsVisible: boolean; keywords?: Partial<Record<Genre, string[]>> };
export type MemberRenderer = (viewer: User, target: User, result: MemberResult, lang: Lang) => string;

export function matchingRoutes(registry: UserRegistry, s: Settings, origin: string, compute: Compute = computeClient(s), renderMember?: MemberRenderer) {
  const app = new Hono<{ Variables: { user: User } }>();
  if (!s.enabled) return app;
  const store = registry.matchingV3Store();
  const busy = new Set<number>();
  const authorize: MiddlewareHandler<{ Variables: { user: User } }> = async (c, next) => {
    c.header('Cache-Control', 'no-store');
    c.header('X-Robots-Tag', 'noindex');
    const user = registry.userBySession(getCookie(c, 'urtube_session') ?? '');
    if (!user) return c.req.path === '/matching-v3' ? c.redirect('/auth/google?next=%2Fmatching-v3') : c.json({ error: 'login_required' }, 401);
    if (c.req.method !== 'GET' && c.req.header('Origin') !== new URL(origin).origin) return c.json({ error: 'invalid_origin' }, 403);
    c.set('user', user);
    await next();
  };
  for (const path of ['/matching-v3', '/matching-v3/*', '/api/matching-v3', '/api/matching-v3/*']) {
    // Reject unauthenticated uploads before reading, then refresh the session
    // and consent snapshot in case they changed while the body arrived.
    app.use(path, authorize, bodyLimit({ maxSize: 32 * 1024 }), authorize);
  }
  const isAdmin = (user: User) => s.adminHandles.includes(user.storageName);
  const adminOnly: MiddlewareHandler<{ Variables: { user: User } }> = async (c, next) => {
    if (!isAdmin(c.get('user'))) return c.json({ error: 'admin_required' }, 403);
    // Additional password gate for the existing session + administrator allowlist.
    // Partial configuration fails closed instead of silently disabling the gate.
    if (s.adminUsername || s.adminPassword) {
      if (!s.adminUsername || !s.adminPassword) return c.json({ error: 'admin_credentials_not_configured' }, 503);
      const authorization = c.req.header('Authorization') ?? '';
      const expected = 'Basic ' + Buffer.from(`${s.adminUsername}:${s.adminPassword}`).toString('base64');
      const digest = (value: string) => createHash('sha256').update(value).digest();
      if (!timingSafeEqual(digest(authorization), digest(expected))) {
        c.header('WWW-Authenticate', 'Basic realm="urtube-admin", charset="UTF-8"');
        return c.json({ error: 'admin_credentials_required' }, 401);
      }
    }
    await next();
  };
  for (const path of ['/matching-v3/admin', '/matching-v3/admin.js', '/api/matching-v3/admin', '/api/matching-v3/admin/*']) app.use(path, adminOnly);
  app.get('/matching-v3/admin', c => c.html(adminPage()));
  app.get('/matching-v3/admin.js', c => {
    c.header('Content-Type', 'text/javascript; charset=utf-8');
    return c.body(readFileSync(new URL('./admin.js', import.meta.url), 'utf8'));
  });
  app.get('/api/matching-v3/admin', async c => {
    let snapshot;
    try { snapshot = await registry.matchingV3Monitoring(version(s)); }
    catch { return c.json({ error: 'monitoring_unavailable' }, 503); }
    // Sessions and allowlisted handles can change while the reader is running.
    const viewer = registry.userBySession(getCookie(c, 'urtube_session') ?? '');
    if (!viewer || viewer.id !== c.get('user').id) return c.json({ error: 'login_required' }, 401);
    if (!isAdmin(viewer)) return c.json({ error: 'admin_required' }, 403);
    const currentUsers = new Map(registry.listUsers().map(user => [user.id, user.handle]));
    const users = snapshot.users.filter(user => currentUsers.has(user.id))
      .map(user => ({ ...user, handle: currentUsers.get(user.id)! }));
    return c.json({ ...snapshot, now: Date.now(), backfillVideoLimit: s.backfillVideoLimit, dailyLimit: s.dailyApiCalls, concurrency: s.concurrency, batchSize: s.classificationBatchSize, classificationModel: s.classificationModel, reasoningEffort: 'low', genres: GENRES, users });
  });
  app.post('/api/matching-v3/admin/retry/:id', c => {
    const id = Number(c.req.param('id'));
    if (!Number.isSafeInteger(id) || !registry.listUsers().some(u => u.id === id)) return c.json({ error: 'unknown_user' }, 404);
    if (store.status(id)?.state === 'running') return c.json({ error: 'already_running' }, 409);
    store.retry(id);
    return c.json({ queued: true }, 202);
  });
  app.get('/matching-v3', c => {
    const query = new URL(c.req.url).searchParams;
    query.set('view', 'topics');
    return c.redirect(`/matches?${query}`, 302);
  });
  app.get('/matching-v3/client.js', c => {
    c.header('Content-Type', 'text/javascript; charset=utf-8');
    const client = readFileSync(new URL('./client.js', import.meta.url), 'utf8');
    return c.body(`const isNumberedDirectoryPath = ${isNumberedDirectoryPath.toString()};\n${client}`);
  });
  app.get('/api/matching-v3', c => {
    const user = c.get('user'), profile = store.profile(user.id);
    // The viewer's own aggregate counts only; never another member's profile.
    const current = registry.repositoryFor(user).matchingV3Source(s.backfillVideoLimit);
    return c.json({ genres: GENRES, optedIn: user.matchingOptIn, preferences: store.preferences(user.id),
      job: store.status(user.id),
      source: { videoLimit: s.backfillVideoLimit, limitReached: current.limitReached ?? false,
        unavailableVideos: current.unavailableVideos ?? 0, pendingMetadataVideos: current.pendingMetadataVideos ?? 0 },
      profile: profile ? { builtAt: profile.builtAt, complete: profile.complete, totalVideos: profile.totalVideos,
        processedVideos: profile.processedVideos, currentVersion: profile.version === version(s),
        genres: Object.fromEntries(Object.entries(profile.genres).map(([g, p]) => [g, { status: p.status, reason: availabilityReason(p), videoCount: p.videoCount, retainedCoverage: p.retainedCoverage }])) } : null });
  });
  app.put('/api/matching-v3/preferences', async c => {
    const parsed = preferencesSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'invalid_preferences' }, 400);
    const user = c.get('user');
    if (parsed.data.genres.length && !user.matchingOptIn) return c.json({ error: 'opt_in_required' }, 403);
    store.savePreferences(user.id, parsed.data);
    return c.json({ saved: true });
  });
  app.post('/api/matching-v3/rebuild', c => {
    const user = c.get('user'), prefs = store.preferences(user.id);
    if (!user.matchingOptIn || !prefs.genres.length) return c.json({ error: 'opt_in_required' }, 403);
    const source = registry.repositoryFor(user).matchingV3Source(s.backfillVideoLimit);
    store.schedule(user.id, sourceKey(source.fingerprint, { genres: [...GENRES], topics: [] }), version(s));
    store.retry(user.id);
    return c.json({ queued: true }, 202);
  });
  app.post('/api/matching-v3/match', async c => {
    const parsed = z.object({ genres: selectionSchema }).strict().safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'invalid_genres' }, 400);
    const user = c.get('user'), selected = parsed.data.genres;
    if (!user.matchingOptIn || selected.some(g => !store.preferences(user.id).genres.includes(g))) return c.json({ error: 'opt_in_required' }, 403);
    if (busy.has(user.id)) return c.json({ error: 'matching_in_progress' }, 429);
    const left = store.profile(user.id);
    if (!left) return c.json({ error: 'profile_pending' }, 409);
    busy.add(user.id);
    try {
      const computed: { user: User; builtAt: string; result: NonNullable<Awaited<ReturnType<typeof cachedScore>>> }[] = [];
      for (const other of registry.listUsers()) {
        if (other.id === user.id || !other.matchingOptIn) continue;
        // Warm pair-cache hits still parse profiles and query SQLite. Give
        // ingest, timers and consent changes a turn even when no HTTP awaits.
        await yieldToEventLoop();
        const consent = store.preferences(other.id).genres;
        if (selected.some(g => !consent.includes(g))) continue;
        const right = store.profile(other.id);
        if (!right) continue;
        const result = await cachedScore(store, user.id, other.id, left, right, selected, compute);
        if (!result) continue;
        // Recheck consent after async computation; opt-out must apply immediately.
        const freshOther = registry.userByHandle(other.handle);
        if (!freshOther?.matchingOptIn || selected.some(g => !store.preferences(other.id).genres.includes(g))) continue;
        if (store.profile(other.id)?.builtAt !== right.builtAt) continue;
        computed.push({ user: other, builtAt: right.builtAt, result });
      }
      if (!registry.userByHandle(user.handle)?.matchingOptIn || selected.some(g => !store.preferences(user.id).genres.includes(g))) return c.json({ error: 'opt_in_required' }, 403);
      if (store.profile(user.id)?.builtAt !== left.builtAt) return c.json({ error: 'profile_changed' }, 409);
      const current = registry.userBySession(getCookie(c, 'urtube_session') ?? '');
      if (!current || current.id !== user.id) return c.json({ error: 'login_required' }, 401);
      // Project names and details only after every asynchronous comparison has finished.
      const candidates = computed.flatMap(({ user: previous, builtAt, result }) => {
        const target = registry.userByHandle(previous.handle);
        if (!target || target.id !== previous.id || !target.matchingOptIn
          || selected.some(g => !store.preferences(target.id).genres.includes(g))
          || store.profile(target.id)?.builtAt !== builtAt) return [];
        const detailsVisible = target.dashboardPublic || registry.matchingRelationshipFor(current, target.id).status === 'connected';
        const safe = { score: result.score, provisional: result.provisional, profileVersions: result.profileVersions, detailsVisible, reasons: detailsVisible ? result.reasons : [], details: detailsVisible ? result.details : [] };
        return [{ id: target.handle, handle: target.handle, displayName: target.displayName,
          ...safe, ...(renderMember ? { memberHtml: renderMember(current, target, { ...safe, keywords: detailsVisible ? result.keywords : undefined }, pickLang(c.req.query('lang'), getCookie(c, 'urtube_lang'), c.req.header('Accept-Language'))) } : {}) }];
      });
      candidates.sort(compareMatchRank);
      // Shared identity and friendship controls; raw watch rows and vectors remain private.
      return c.json({ candidates, selected, scoreMeaning: 'available_selected_genres_equal_weight_distribution_similarity' });
    } catch { return c.json({ error: 'matching_unavailable' }, 503); }
    finally { busy.delete(user.id); }
  });
  return app;
}
