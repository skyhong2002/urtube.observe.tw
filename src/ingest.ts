import { serve } from '@hono/node-server';
import { Hono, type Context } from 'hono';
import { PayloadTooLarge, readLimitedBody } from './request-security.js';
import { config } from './config.js';
import type { Repository } from './data/database.js';
import { DEFAULT_HANDLE, timingSafeEquals, UserRegistry, type User } from './users.js';
import { securityHeaders } from './security-headers.js';
import { forceHttps } from './https-redirect.js';
import { outliveProxyKeepAlive } from './origin-server.js';
import { importArchive } from './archive-import.js';
import { completeYoutubeOAuth, youtubeOAuthAuthorizationUrl } from './youtube/portability.js';
import { sweepStaleTakeoutUploads, TakeoutUploads, UploadBusy, UploadNoSpace, UploadTooLarge, type SpooledArchive } from './takeout-upload.js';
import { normalizeYoutubeCapture } from './youtube/capture.js';
import { normalizeYoutubeBackfillBatch, normalizeYoutubeHistoryBatch } from './youtube/history-sync.js';
import { normalizeYoutubeProgressBatch } from './youtube/progress.js';

interface IngestContext {
  user: User;
  repository: Repository;
  dataKey: string;
}

function bearer(auth: string | undefined): string {
  return auth?.startsWith('Bearer ') ? auth.slice(7) : '';
}

function extensionWriteError(c: Context, error: unknown, oversizedMessage: string) {
  if (error instanceof PayloadTooLarge) return c.json({ error: oversizedMessage }, 413);
  if (error instanceof Error && 'code' in error && error.code === 'ERR_SQLITE_ERROR'
    && 'errcode' in error && typeof error.errcode === 'number') {
    // The low byte is the primary result code, even for extended SQLite errors.
    const code = error.errcode & 0xff;
    if (code === 5 /* SQLITE_BUSY */ || code === 6 /* SQLITE_LOCKED */) {
      // The capture queue discards 400 responses. A lock can clear on retry.
      return c.json({ error: 'The archive is busy; retry shortly' }, 503);
    }
  }
  return c.json({ error: error instanceof Error ? error.message : String(error) }, 400);
}

export function createIngestApp(registry: UserRegistry, services: { takeoutUploads?: TakeoutUploads } = {}): Hono {
  const ingestHits = new Map<number, number[]>();
  // The ZIP streams to a temporary file, deleted after the import.
  const takeoutUploads = services.takeoutUploads ?? new TakeoutUploads({
    tempDirectory: config.takeout.tempDirectory,
    maxArchiveBytes: config.takeout.maxArchiveBytes,
    concurrency: config.takeout.uploadConcurrency,
  });

  // Any per-user capture token (or the legacy env capture token) identifies
  // the calling user; the admin INGEST_TOKEN additionally maps to the
  // instance owner for Takeout uploads and OAuth control.
  function captureContext(auth: string | undefined): IngestContext | null {
    const user = registry.userByCaptureToken(bearer(auth));
    if (!user) return null;
    return { user, repository: registry.repositoryFor(user), dataKey: registry.dataKeyFor(user) };
  }

  function adminContext(auth: string | undefined): IngestContext | null {
    const token = bearer(auth);
    if (config.ingestToken && token && timingSafeEquals(token, config.ingestToken)) {
      const user = registry.ensureDefaultUser();
      return { user, repository: registry.repositoryFor(user), dataKey: registry.dataKeyFor(user) };
    }
    return captureContext(auth);
  }

  function writeQuotaError(context: IngestContext): { error: string; status: 429 | 507 } | null {
    if (registry.databaseBytesFor(context.user) >= config.maxUserDatabaseBytes) {
      return { error: 'This archive has reached its storage limit', status: 507 };
    }
    const now = Date.now();
    const hits = (ingestHits.get(context.user.id) ?? []).filter((at) => now - at < 60_000);
    if (hits.length >= config.ingestRequestsPerMinute) {
      ingestHits.set(context.user.id, hits);
      return { error: 'Too many ingest requests; retry in a minute', status: 429 };
    }
    hits.push(now);
    ingestHits.set(context.user.id, hits);
    return null;
  }

  const app = new Hono();
  app.use('*', securityHeaders());
  app.use('*', forceHttps());
  // Each route authenticates before reading a byte-limited body. Neither a
  // missing nor an understated Content-Length can bypass the stream limit.
  app.get('/healthz', (c) => {
    const configured = Boolean(config.ingestToken || config.youtube.captureToken || registry.listUsers().length);
    return c.json(
      { status: configured ? 'healthy' : 'unhealthy', service: 'urtube-ingest', version: config.revision },
      configured ? 200 : 503
    );
  });
  app.post('/api/ingest/youtube/takeout', async (c) => {
    if (!config.ingestToken && !config.youtube.captureToken) {
      return c.json({ error: 'YouTube ingestion is not configured' }, 503);
    }
    let context = adminContext(c.req.header('authorization'));
    if (!context) return c.json({ error: 'Unauthorized' }, 401);
    const quota = writeQuotaError(context);
    if (quota) return c.json({ error: quota.error }, quota.status);
    if (!context.dataKey) return c.json({ error: 'YOUTUBE_PRIVATE_DATA_KEY is not configured' }, 503);
    const contentType = c.req.header('content-type')?.split(';')[0]?.trim();
    if (!['application/zip', 'application/octet-stream'].includes(contentType ?? '')) {
      return c.json({ error: 'Upload the Takeout ZIP as application/zip' }, 415);
    }
    let archive: SpooledArchive | undefined;
    try {
      archive = await takeoutUploads.receiveBody(c.req.raw);
      // A slow sender must not retain credentials revoked during upload.
      const current = adminContext(c.req.header('authorization'));
      if (!current || current.user.id !== context.user.id) return c.json({ error: 'Unauthorized' }, 401);
      context = current;
      const result = await importArchive(context.repository, {
        databasePath: registry.databasePathFor(context.user), archivePath: archive.path, archiveHash: archive.sha256,
        dataKey: context.dataKey, source: 'takeout',
        limits: { maxArchiveBytes: takeoutUploads.maxArchiveBytes, maxUncompressedBytes: config.takeout.maxUncompressedBytes },
      });
      registry.markCrystalDirty(context.user);
      return c.json({ ok: true, user: context.user.handle, ...result, totals: context.repository.youtubeCounts() }, 201);
    } catch (error) {
      if (error instanceof UploadTooLarge) return c.json({ error: 'YouTube archive exceeds compressed size limit' }, 413);
      if (error instanceof UploadBusy) return c.json({ error: 'Another Takeout import is in progress; retry later' }, 429);
      if (error instanceof UploadNoSpace) return c.json({ error: 'Not enough temporary space for this archive' }, 507);
      return c.json({ error: error instanceof Error ? error.message : String(error) }, 400);
    } finally {
      await archive?.cleanup();
    }
  });
  app.get('/api/ingest/youtube/capture/status', (c) => {
    if (!config.youtube.captureToken && !registry.listUsers().length) {
      return c.json({ error: 'YouTube capture is not configured' }, 503);
    }
    const context = captureContext(c.req.header('authorization'));
    if (!context) return c.json({ error: 'Unauthorized' }, 401);
    // accountId lets an extension connected before ids were delivered
    // partition its queue by the immutable account, not a renameable handle.
    return c.json({ status: 'ready', service: 'urtube-youtube-capture', user: context.user.handle, accountId: String(context.user.id) });
  });
  app.post('/api/ingest/youtube/capture', async (c) => {
    if (!config.youtube.captureToken && !registry.listUsers().length) {
      return c.json({ error: 'YouTube capture is not configured' }, 503);
    }
    let context = captureContext(c.req.header('authorization'));
    if (!context) return c.json({ error: 'Unauthorized' }, 401);
    const quota = writeQuotaError(context);
    if (quota) return c.json({ error: quota.error }, quota.status);
    try {
      const body = new TextDecoder().decode(await readLimitedBody(c.req.raw, 16 * 1024));
      // A slow sender must not retain credentials revoked during upload.
      const current = captureContext(c.req.header('authorization'));
      if (!current || current.user.id !== context.user.id) return c.json({ error: 'Unauthorized' }, 401);
      context = current;
      const input = normalizeYoutubeCapture(JSON.parse(body));
      const result = context.repository.upsertYoutubeCapture(input);
      registry.markCrystalDirty(context.user);
      return c.json({ ok: true, ...result }, result.inserted ? 201 : 200);
    } catch (error) {
      return extensionWriteError(c, error, 'Capture payload exceeds 16 KiB');
    }
  });
  app.post('/api/ingest/youtube/progress', async (c) => {
    if (!config.youtube.captureToken && !registry.listUsers().length) {
      return c.json({ error: 'YouTube capture is not configured' }, 503);
    }
    let context = captureContext(c.req.header('authorization'));
    if (!context) return c.json({ error: 'Unauthorized' }, 401);
    const quota = writeQuotaError(context);
    if (quota) return c.json({ error: quota.error }, quota.status);
    try {
      const body = new TextDecoder().decode(await readLimitedBody(c.req.raw, 96 * 1024));
      // A slow sender must not retain credentials revoked during upload.
      const current = captureContext(c.req.header('authorization'));
      if (!current || current.user.id !== context.user.id) return c.json({ error: 'Unauthorized' }, 401);
      context = current;
      const input = normalizeYoutubeProgressBatch(JSON.parse(body));
      const result = context.repository.ingestYoutubeProgress(input);
      registry.markCrystalDirty(context.user);
      return c.json({ ok: true, ...result }, result.completed ? 200 : 202);
    } catch (error) {
      return extensionWriteError(c, error, 'Progress payload exceeds 96 KiB');
    }
  });
  app.get('/api/ingest/youtube/history/status', (c) => {
    if (!config.youtube.captureToken && !registry.listUsers().length) {
      return c.json({ error: 'YouTube capture is not configured' }, 503);
    }
    const context = captureContext(c.req.header('authorization'));
    if (!context) return c.json({ error: 'Unauthorized' }, 401);
    return c.json({ status: 'ready', ...context.repository.youtubeHistoryStatus() });
  });
  // Deep backfill from the YouTube history page: day-precision watch events
  // derived from the page's date groups (no 90-day window — the whole point
  // is reaching years back). Search terms never ride this path, so no data
  // key is required.
  app.post('/api/ingest/youtube/backfill', async (c) => {
    if (!config.youtube.captureToken && !registry.listUsers().length) {
      return c.json({ error: 'YouTube capture is not configured' }, 503);
    }
    let context = captureContext(c.req.header('authorization'));
    if (!context) return c.json({ error: 'Unauthorized' }, 401);
    const quota = writeQuotaError(context);
    if (quota) return c.json({ error: quota.error }, quota.status);
    try {
      const body = new TextDecoder().decode(await readLimitedBody(c.req.raw, 256 * 1024));
      // A slow sender must not retain credentials revoked during upload.
      const current = captureContext(c.req.header('authorization'));
      if (!current || current.user.id !== context.user.id) return c.json({ error: 'Unauthorized' }, 401);
      context = current;
      const input = normalizeYoutubeBackfillBatch(JSON.parse(body));
      const result = context.repository.ingestYoutubeArchive(input);
      registry.markCrystalDirty(context.user);
      return c.json({ ok: true, user: context.user.handle, ...result }, 201);
    } catch (error) {
      return extensionWriteError(c, error, 'Backfill payload exceeds 256 KiB');
    }
  });

  app.post('/api/ingest/youtube/history', async (c) => {
    if (!config.youtube.captureToken && !registry.listUsers().length) {
      return c.json({ error: 'YouTube capture is not configured' }, 503);
    }
    let context = captureContext(c.req.header('authorization'));
    if (!context) return c.json({ error: 'Unauthorized' }, 401);
    const quota = writeQuotaError(context);
    if (quota) return c.json({ error: quota.error }, quota.status);
    if (!context.dataKey) {
      return c.json({ error: 'YOUTUBE_PRIVATE_DATA_KEY is not configured' }, 503);
    }
    try {
      const body = new TextDecoder().decode(await readLimitedBody(c.req.raw, 256 * 1024));
      // A slow sender must not retain credentials revoked during upload.
      const current = captureContext(c.req.header('authorization'));
      if (!current || current.user.id !== context.user.id) return c.json({ error: 'Unauthorized' }, 401);
      context = current;
      const input = normalizeYoutubeHistoryBatch(
        JSON.parse(body),
        context.dataKey,
      );
      const result = context.repository.ingestYoutubeArchive(input);
      registry.markCrystalDirty(context.user);
      return c.json({
        ok: true,
        ...result,
        history: context.repository.youtubeHistoryStatus(),
      }, 200);
    } catch (error) {
      return extensionWriteError(c, error, 'History payload exceeds 256 KiB');
    }
  });
  // Google Data Portability stays owner-only for now: the OAuth client and
  // worker are configured for the instance owner's account.
  app.post('/api/ingest/youtube/oauth/start', (c) => {
    const context = adminContext(c.req.header('authorization'));
    if (!context || context.user.storageName !== DEFAULT_HANDLE) return c.json({ error: 'Unauthorized' }, 401);
    try {
      return c.json({ authorizationUrl: youtubeOAuthAuthorizationUrl(context.repository) });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : String(error) }, 503);
    }
  });
  app.get('/api/ingest/youtube/oauth/callback', async (c) => {
    const code = c.req.query('code');
    const state = c.req.query('state');
    if (!code || !state) return c.text('Missing OAuth code or state', 400);
    try {
      const user = registry.ensureDefaultUser();
      await completeYoutubeOAuth(registry.repositoryFor(user), code, state);
      return c.redirect('/youtube?oauth=connected');
    } catch (error) {
      return c.text(error instanceof Error ? error.message : String(error), 400);
    }
  });
  return app;
}

if (process.env.NODE_ENV !== 'test') {
  const registry = new UserRegistry(process.env.USERS_DATABASE_PATH ?? './data/users.sqlite');
  if (config.youtube.captureToken || config.ingestToken) registry.ensureDefaultUser();
  // Takeout files left by a process that stopped mid-upload.
  const sweepTakeout = () => void sweepStaleTakeoutUploads(config.takeout.tempDirectory).then((removed) => {
    if (removed) console.log(`removed ${removed} abandoned Takeout upload(s)`);
  });
  sweepTakeout();
  setInterval(sweepTakeout, 15 * 60_000).unref();
  const app = createIngestApp(registry);
  outliveProxyKeepAlive(serve({ fetch: app.fetch, port: config.port }, (info) => console.log(`urtube ingest listening on :${info.port}`)));
}
