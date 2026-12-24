import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { friendshipShares } from '../src/output/matches.js';

// "Mori watches more" once came from shares of each person's own total and
// contradicted the hours listed under it.
test('talking points compare hours, and nothing is recommended from channels both already watch', () => {
  const source = readFileSync(new URL('../src/output/matches.ts', import.meta.url), 'utf8');
  assert.match(source, /const gap = \(item: CommonChannel\) => item\.seconds\.value\.b - item\.seconds\.value\.a;/);
  assert.doesNotMatch(source, /可以推薦給|Recommend to/);
});

test('accepting a request states what friends can and cannot see', () => {
  assert.match(friendshipShares('zh'), /總覽與洞察.*看不到歷史與回顧/);
  assert.match(friendshipShares('en'), /Overview and Insights.*not History or Recap/);
});
