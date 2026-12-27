// Bounded synthetic request benchmark. No deployment data or model calls.
// DEMO_PYTHON=/path/to/venv/bin/python node --import tsx scripts/benchmark-matching-read.ts 25
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { startDemoCompute } from './demo-compute.js';

Object.assign(process.env, { NODE_ENV: 'test', DATABASE_PATH: ':memory:', USERS_DATABASE_PATH: ':memory:',
  PUBLIC_BASE_URL: 'http://localhost:3000', MAX_USERS: '1000',
  YOUTUBE_API_KEY: '', YOUTUBE_API_KEYS: '', OPENAI_API_KEY: '', GEMINI_API_KEY: '', GEMINI_API_KEYS: '',
  MATCHING_V3_ENABLED: 'false' });
const users = Number(process.argv[2] ?? 25);
if (![25, 100, 500].includes(users)) throw new Error('Choose 25, 100 or 500 synthetic participants');
const { UserRegistry } = await import('../src/users.js');
const { matchingRoutes } = await import('../src/matching-v3/routes.js');
const { computeClient } = await import('../src/matching-v3/compute.js');
const { runCycle } = await import('../src/matching-v3/pipeline.js');
const { ProviderError } = await import('../src/matching-v3/provider.js');
const { seedMatchingDemo, demoMatchingV3Settings, demoProvider } = await import('./matching-demo-seed.js');
const numeric = await startDemoCompute();
const registry = new UserRegistry(':memory:');
// A separate worker fixture shares the event loop, without discovery
// rescheduling the cloned peer profiles in the read benchmark.
const worker = new UserRegistry(':memory:');
try {
  const settings = { ...demoMatchingV3Settings(), computeUrl: numeric.url, compareUrl: numeric.url, computeToken: numeric.token };
  const compute = computeClient(settings);
  const demo = await seedMatchingDemo(registry, { settings, compute });
  const store = registry.matchingV3Store();
  const reference = store.profile(demo.bob.id)!;
  registry.setMatchingOptIn(demo.bob.handle, false);
  registry.setMatchingOptIn(demo.carol.handle, false);
  registry.setMatchingOptIn(demo.newcomer.handle, false);
  // Retire the deliberate pending fixture before claiming benchmark jobs.
  const pending = store.claim();
  if (pending) store.defer(pending, 'synthetic fixture held', true);
  for (let i = 1; i < users; i++) {
    const peer = registry.createUser(`synthetic-peer-${i}`, `Synthetic ${i}`);
    registry.setMatchingOptIn(peer.handle, true);
    store.savePreferences(peer.id, { genres: ['Music', 'Education'], topics: [] });
    store.schedule(peer.id, reference.sourceFingerprint, reference.version);
    const job = store.claim();
    if (!job || job.userId !== peer.id || !store.finish(job, structuredClone(reference))) throw new Error('Fixture publication failed');
  }
  const app = matchingRoutes(registry, settings, 'http://localhost:3000', compute);
  const cookie = `urtube_session=${registry.createSession(demo.alice)}`;
  const request = async () => {
    const start = performance.now();
    const response = await app.request('/api/matching-v3/match', { method: 'POST',
      headers: { cookie, origin: 'http://localhost:3000', 'content-type': 'application/json' },
      body: JSON.stringify({ genres: ['Music', 'Education'] }) });
    const body = await response.json() as { candidates?: unknown[] };
    if (response.status !== 200 || body.candidates?.length !== users - 1) throw new Error('Incomplete benchmark response');
    return performance.now() - start;
  };
  const limited = worker.createUser('limited-demo', 'Synthetic worker');
  worker.repositoryFor(limited).ingestYoutubeArchive({ archiveHash: 'limited', source: 'takeout', searches: [], watches: [{
    eventId: 'limited', videoId: 'DEMOLIMIT01', title: 'Synthetic quota', url: 'https://www.youtube.com/watch?v=DEMOLIMIT01',
    channelId: 'limited', channelTitle: 'Synthetic', channelUrl: '', watchedAt: new Date().toISOString(),
    actualWatchedSeconds: 60, activityType: 'video',
  }] });
  const lag = monitorEventLoopDelay({ resolution: 1 });
  lag.enable();
  let sequence = 0, ingested = 0, peakRss = process.memoryUsage().rss;
  const repository = registry.repositoryFor(demo.alice);
  const concurrentIngest = setInterval(() => {
    peakRss = Math.max(peakRss, process.memoryUsage().rss);
    ingested += repository.ingestYoutubeArchive({ archiveHash: `synthetic-benchmark-${++sequence}`, source: 'takeout', searches: [], watches: [{
      eventId: `synthetic-benchmark-${sequence}`, videoId: 'DEMOSHARED1', title: 'Synthetic concurrent ingest',
      url: 'https://www.youtube.com/watch?v=DEMOSHARED1', channelId: 'shared-studio', channelTitle: 'Shared Studio',
      channelUrl: '', watchedAt: new Date(Date.now() - sequence * 3600_000).toISOString(), actualWatchedSeconds: 60, activityType: 'video',
    }] }).watchesInserted;
  }, 10);
  try {
    await new Promise(resolve => setTimeout(resolve, 20));
    const beforeReads = ingested;
    let coldPending = true;
    let provider429s = 0;
    const [coldMs] = await Promise.all([
      request().finally(() => { coldPending = false; }),
      runCycle(worker, { ...settings, callsPerCycle: 1 }, {
        ...demoProvider(settings),
        classifyBatch: async () => {
          if (coldPending) provider429s++;
          throw new ProviderError(true, 429);
        },
      }, compute),
    ]);
    const retry = worker.matchingV3Store().status(limited.id);
    if (provider429s !== 1 || retry?.state !== 'queued' || retry.error !== 'provider_http_429' || retry.retry_at <= Date.now()) {
      throw new Error('Expected one provider 429 during the cold read and a deferred retry');
    }
    const warm = [];
    for (let i = 0; i < 7; i++) warm.push(await request());
    const concurrentIngestEvents = ingested - beforeReads;
    if (!concurrentIngestEvents) throw new Error('No concurrent ingest during reads');
    await new Promise(resolve => setTimeout(resolve, 20));
    warm.sort((a, b) => a - b);
    console.log(JSON.stringify({ synthetic: true, users, measuredRequests: 8, coldMs, warmP50Ms: warm[3], warmP95Ms: warm[6],
      eventLoopP95Ms: lag.percentile(95) / 1e6, eventLoopMaxMs: lag.max / 1e6,
      peakNodeRssMiB: Math.max(peakRss, process.memoryUsage().rss) / 1024 ** 2, concurrentIngestEvents, provider429s,
      numeric: 'real compact-medoid and exact transport', node: process.version,
      limits: 'In-process Hono API, memory SQLite, identical synthetic peers, two genres; isolated synthetic worker 429, no external provider or network ingress. Seven warm samples; not a production SLA.' }));
  } finally { clearInterval(concurrentIngest); lag.disable(); }
} finally { worker.close(); registry.close(); await numeric.close(); }
