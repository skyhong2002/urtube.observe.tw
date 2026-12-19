import { performance } from 'node:perf_hooks';
import { parentPort } from 'node:worker_threads';
import { Repository } from './data/database.js';
import { runRead, type ReadRequests } from './read-pool.js';

const repositories = new Map<string, Repository>();

parentPort!.on('message', (message: { id: number; databasePath: string; kind: keyof ReadRequests; args: ReadRequests[keyof ReadRequests] }) => {
  const started = performance.now();
  // A deleted handle can be registered again at the same path. Never
  // reuse a previous archive or retain TEMP tables for a private timeline.
  const isolated = message.kind === 'method'
    && (message.args as ReadRequests['method']).name === 'youtubeEvolution';
  let repository = isolated ? undefined : repositories.get(message.databasePath);
  try {
    if (!repository) {
      repository = new Repository(message.databasePath, { readOnly: true });
      if (!isolated) repositories.set(message.databasePath, repository);
    }
    const value = runRead(repository, message.kind, message.args);
    parentPort!.postMessage({ id: message.id, value, runMs: performance.now() - started });
  } catch (error) {
    parentPort!.postMessage({ id: message.id, error: error instanceof Error ? error.message : String(error), runMs: performance.now() - started });
  } finally {
    if (isolated) repository?.close();
  }
});
