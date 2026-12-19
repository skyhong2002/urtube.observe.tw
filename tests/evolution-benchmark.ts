// Standalone synthetic benchmark. Run with node --import tsx tests/evolution-benchmark.ts.
// Seed in a child process so fixture creation does not inflate the reader's RSS.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Repository } from '../src/data/database.js';
import { readMethodOffThread } from '../src/read-pool.js';

const root = mkdtempSync(join(tmpdir(), 'urtube-evolution-benchmark-'));
try {
  const path = join(root, 'synthetic.sqlite');
  execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `
    import { Repository } from './src/data/database.ts';
    import { seedEvolution } from './tests/evolution-fixture.ts';
    const db = new Repository(process.argv[1]);
    try { console.log(seedEvolution(db, 6, 5, 10)); } finally { db.close(); }
  `, path], { stdio: 'inherit' });
  const repository = new Repository(path, { readOnly: true });
  try {
    const baseline = process.memoryUsage.rss();
    const measurements = [];
    for (const page of [1, 2, 3]) {
      const start = performance.now();
      const data = await readMethodOffThread(repository, path, 'youtubeEvolution', 'all',
        new Date('2026-01-01T00:00:00+08:00'), 'music', page);
      measurements.push(Math.round(performance.now() - start));
      assert.equal(data.totalEvents, 25);
      assert.equal(data.months.reduce((n, m) => n + m.watchEvents, 0), 72_000);
      assert.equal(data.page, page);
      assert.ok(data.events.every(event => event.sources.videos.length === 3));
      if (page === 3) assert.equal(data.events.at(-1)?.month, '2020-01');
    }
    const peakMiB = process.resourceUsage().maxRSS / 1024;
    console.log({ elapsedMs: measurements, peakMiB: peakMiB.toFixed(1),
      aboveBaselineMiB: (peakMiB - baseline / 2 ** 20).toFixed(1) });
  } finally { repository.close(); }
} finally { rmSync(root, { recursive: true, force: true }); }
