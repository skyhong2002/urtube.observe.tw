import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import type { Repository } from '../src/data/database.js';
import { UserRegistry, type User } from '../src/users.js';
import {
  runYoutubeWorkerCycle, WORKER_THREAD_STALL_MAX_MS, workerThreadHeartbeatDue, youtubeWorkerFailedUsers, youtubeRetryDelay, youtubeWorkerMadeProgress, youtubeWorkerShouldContinue, youtubeWorkPending,
  type YoutubeWorkerSteps,
} from '../src/youtube-worker.js';
import { workerOpsReady } from '../src/ops-status.js';
import { classifyYoutubeVideosForMatching } from '../src/youtube/matching.js';

test('YouTube worker enriches every user while keeping portability owner-only', async () => {
  const registry = new UserRegistry(':memory:');
  try {
    const owner = registry.renameUser(registry.ensureDefaultUser().handle, 'renamed-owner');
    const alice = registry.createUser('alice', 'Alice');
    const bob = registry.createUser('bob', 'Bob');
    const calls: string[] = [];
    const step = (name: string) => async (_repository: Repository, user: User) => {
      calls.push(`${name}:${user.handle}`);
      return 1;
    };
    const steps: YoutubeWorkerSteps = {
      portability: async (_repository, user) => {
        calls.push(`portability:${user.handle}`);
        return 'idle';
      },
      metadata: step('metadata'),
      channelMetadata: step('channels'),
      matchingClassification: step('matching'),
      classification: step('classification'),
    };

    const results = await runYoutubeWorkerCycle(registry, steps);

    assert.deepEqual(results.map((result) => result.user), [owner.handle, alice.handle, bob.handle]);
    assert.deepEqual(calls.filter((call) => call.startsWith('portability:')), [`portability:${owner.handle}`]);
    for (const user of [owner.handle, alice.handle, bob.handle]) {
      assert.deepEqual(calls.filter((call) => call.endsWith(`:${user}`)), [
        ...(user === owner.handle ? [`portability:${user}`] : []),
        `metadata:${user}`,
        `channels:${user}`,
        `matching:${user}`,
        `classification:${user}`,
      ]);
    }
    assert.ok(results.every((result) => result.portability === (result.user === owner.handle ? 'idle' : 'not_applicable')));
  } finally {
    registry.close();
  }
});

test('YouTube worker starts independent user archives concurrently', async () => {
  const registry = new UserRegistry(':memory:');
  try {
    registry.ensureDefaultUser();
    registry.createUser('alice', 'Alice');
    registry.createUser('bob', 'Bob');
    let active = 0;
    let peak = 0;
    const steps: YoutubeWorkerSteps = {
      portability: async () => 'idle',
      metadata: async () => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 10));
        active--;
        return 1;
      },
      channelMetadata: async () => 0,
      matchingClassification: async () => 0,
      classification: async () => 0,
    };

    const results = await runYoutubeWorkerCycle(registry, steps);

    assert.equal(peak, 3);
    assert.deepEqual(results.map((result) => result.user), ['sky', 'alice', 'bob']);
    assert.equal(youtubeWorkerMadeProgress(results), true);
    assert.equal(youtubeWorkerMadeProgress(results.map((result) => ({ ...result, metadata: 0 }))), false);
    assert.equal(youtubeWorkerShouldContinue(results, true), true);
    assert.equal(youtubeWorkerShouldContinue(results, false), false);
  } finally {
    registry.close();
  }
});

test('one user failure is recorded without preventing later users from running', async () => {
  const registry = new UserRegistry(':memory:');
  try {
    registry.ensureDefaultUser();
    const alice = registry.createUser('alice', 'Alice');
    const bob = registry.createUser('bob', 'Bob');
    const classified: string[] = [];
    const steps: YoutubeWorkerSteps = {
      portability: async () => 'idle',
      metadata: async (_repository, user) => {
        if (user.handle === alice.handle) throw new Error('alice metadata failed');
        return 0;
      },
      channelMetadata: async () => 0,
      matchingClassification: async () => 0,
      classification: async (_repository, user) => {
        classified.push(user.handle);
        return user.handle === bob.handle ? 1 : 0;
      },
    };

    const results = await runYoutubeWorkerCycle(registry, steps);

    assert.match(results.find((result) => result.user === alice.handle)?.error ?? '', /alice metadata failed/);
    assert.ok(classified.includes(bob.handle));
    assert.equal(youtubeWorkerShouldContinue(results, true), true);
    assert.match(registry.repositoryFor(alice).youtubeSyncState('last_error') ?? '', /alice metadata failed/);
    assert.equal(registry.repositoryFor(bob).youtubeSyncState('last_error'), '');
  } finally {
    registry.close();
  }
});

test('a write lock at the start of a worker cycle releases the account for the next sweep', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'urtube-worker-lock-'));
  const registry = new UserRegistry(join(dir, 'users.sqlite'));
  try {
    const user = registry.createUser('locked-worker', 'Locked Worker');
    const repository = registry.repositoryFor(user);
    repository['db'].exec('PRAGMA busy_timeout = 0');
    const writer = new DatabaseSync(registry.databasePathFor(user));
    try {
      const activeUsers = new Set<number>();
      const steps: YoutubeWorkerSteps = {
        portability: async () => 'idle', metadata: async () => 1, channelMetadata: async () => 0,
        matchingClassification: async () => 0, classification: async () => 0,
      };
      const now = new Date('2026-09-04T10:00:00.000Z');
      const run = () => runYoutubeWorkerCycle(registry, steps, () => now, { activeUsers });
      writer.exec('BEGIN IMMEDIATE');
      await assert.rejects(run, { code: 'ERR_SQLITE_ERROR', errcode: 5 });
      assert.equal(activeUsers.has(user.id), false);
      writer.exec('ROLLBACK');

      const [result] = await run();
      assert.equal(result.metadata, 1);
      assert.equal(repository.youtubeSyncState('worker_cycle_at'), now.toISOString());
      assert.equal(activeUsers.has(user.id), false);
    } finally {
      writer.close();
    }
  } finally {
    registry.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('canonical matching catch-up remains actionable when private AI topics are disabled', () => {
  const registry = new UserRegistry(':memory:');
  try {
    const user = registry.createUser('matching', 'Matching');
    const repository = registry.repositoryFor(user);
    repository.upsertYoutubeVideoMetadata([{
      videoId: 'MATCHWORK01', title: 'Public fixture', channelId: null, channelTitle: null,
      description: '', tags: [], thumbnailUrl: '', durationSeconds: 60,
      publishedAt: null, categoryId: '27', availability: 'available', metadataHash: 'v1',
    }]);
    assert.equal(youtubeWorkPending(registry, { metadata: false, topics: false }), true);
    assert.equal(classifyYoutubeVideosForMatching(repository), 1);
    assert.equal(youtubeWorkPending(registry, { metadata: false, topics: false }), false);
  } finally {
    registry.close();
  }
});


test('failed accounts retry after their own backoff while another account is still running', async () => {
  const registry = new UserRegistry(':memory:');
  let release!: () => void;
  const slow = new Promise<void>(resolve => { release = resolve; });
  try {
    const a = registry.createUser('retry-a','Retry A');
    const b = registry.createUser('retry-b','Retry B');
    const activeUsers = new Set<number>();
    let attempts = 0;
    const publishedFailures: number[] = [];
    const onUserSettled = () => publishedFailures.push(youtubeWorkerFailedUsers(registry));
    const steps: YoutubeWorkerSteps = {
      portability: async () => 'idle', metadata: async () => 0, channelMetadata: async () => 0,
      matchingClassification: async () => 0,
      classification: async (_repo, user) => {
        if (user.id === b.id) { await slow; return 0; }
        if (++attempts === 1) throw new Error('Invalid model output');
        return 1;
      },
    };
    const first = runYoutubeWorkerCycle(registry, steps, () => new Date(100000), {activeUsers, onUserSettled});
    // The cycle yields between stages so heartbeats can run; wait for the
    // failing account to settle rather than a fixed number of turns.
    for (let turn = 0; turn < 100 && !publishedFailures.length; turn++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(activeUsers.has(b.id), true);
    assert.deepEqual(publishedFailures, [1]);
    assert.equal(registry.repositoryFor(a).youtubeSyncState('worker_retry_at'), '130000');
    await runYoutubeWorkerCycle(registry, steps, () => new Date(129999), {userIds:[a.id],activeUsers});
    assert.equal(attempts, 1);
    const result = await runYoutubeWorkerCycle(registry, steps, () => new Date(130000), {userIds:[a.id,b.id],activeUsers, onUserSettled});
    assert.equal(result.find(r => r.user === a.handle)?.classified, 1);
    assert.equal(activeUsers.has(b.id), true, 'no duplicate run or wait for the slow account');
    assert.deepEqual(publishedFailures, [1, 0], 'publish recovery before the slow account settles');
    assert.equal(registry.repositoryFor(a).youtubeSyncState('worker_retry_at'), '0');
    assert.equal(youtubeRetryDelay(30), 3600000);
    release(); await first;
  } finally { release(); registry.close(); }
});


test('readiness retains failures for accounts outside a retry sweep until each recovers', async () => {
  const registry = new UserRegistry(':memory:');
  try {
    const alice = registry.createUser('retry-alice', 'Alice');
    const bob = registry.createUser('retry-bob', 'Bob');
    const now = new Date();
    const ready = () => workerOpsReady({ running: false, lastCompletedAt: now.toISOString(),
      failedUsers: youtubeWorkerFailedUsers(registry) }, now.getTime());
    for (const user of [alice, bob]) {
      const repo = registry.repositoryFor(user);
      repo.setYoutubeSyncState('worker_stage', 'failed');
      repo.setYoutubeSyncState('worker_retry_at', String(now.getTime() + 3600_000));
    }
    const steps: YoutubeWorkerSteps = { portability: async () => 'idle', metadata: async () => 0,
      channelMetadata: async () => 0, matchingClassification: async () => 0, classification: async () => 0 };
    const skipped = await runYoutubeWorkerCycle(registry, steps, () => now);
    assert.equal(skipped.filter(result => result.error).length, 0);
    assert.equal(youtubeWorkerFailedUsers(registry), 2);
    assert.equal(ready(), false);
    for (const [index, user] of [alice, bob].entries()) {
      registry.repositoryFor(user).setYoutubeSyncState('worker_retry_at', '0');
      await runYoutubeWorkerCycle(registry, steps, () => now, { userIds: [user.id] });
      assert.equal(youtubeWorkerFailedUsers(registry), 1 - index);
      assert.equal(ready(), index === 1);
    }
  } finally { registry.close(); }
});

test('the worker supervisor vouches for a slow thread but not a hung or idle one', () => {
  const now = 1_000_000_000;
  // A 207 s synchronous stage (seen in production) keeps the heartbeat alive.
  assert.equal(workerThreadHeartbeatDue(true, now - 207_000, now), true);
  assert.equal(workerThreadHeartbeatDue(true, now - WORKER_THREAD_STALL_MAX_MS, now), true);
  assert.equal(workerThreadHeartbeatDue(true, now - WORKER_THREAD_STALL_MAX_MS - 1, now), false);
  // Between cycles readiness rests on lastCompletedAt, not on heartbeats.
  assert.equal(workerThreadHeartbeatDue(false, now, now), false);
});
