import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeEvolution, isEvolutionMonthValid, isEvolutionSignal } from '../src/youtube/evolution-analysis.js';
import type { EvolutionMonth } from '../src/youtube/evolution-types.js';

// A single topic's raw share in percent. Other classified watches contribute
// to the total only, and the decay signal deliberately stays flat.
function series(...percentages: number[]): EvolutionMonth[] {
  return percentages.map((percent, index) => ({
    month: new Date(Date.UTC(2023, index)).toISOString().slice(0, 7),
    partialPeriod: false, activeDays: 15, watchEvents: 100,
    classifiableWatchEvents: 100, processedWatchEvents: 100, classifiedWatchEvents: 100,
    classificationCoverage: 1, processedCoverage: 1, unknownWatchEvents: 0, unknownShare: 0,
    classifiedWatchSeconds: 10_000,
    topics: [{
      slug: 'music', name: 'Music', share: percent / 100, movingAverageShare: 0.1,
      estimatedWatchSeconds: percent * 100, watches: percent, activeDays: percent ? 3 : 0,
      distinctVideos: percent ? 3 : 0, concentration: 0.5,
    }],
  }));
}

function changes(months: EvolutionMonth[]) {
  return analyzeEvolution(months).filter(event => event.kind !== 'first');
}

test('years of steady raw interest produce only the earliest recorded observation, never decay artifacts', () => {
  const months = series(0, ...Array(47).fill(10));
  months[0].topics[0].movingAverageShare = 0.9;
  months[10].topics[0].movingAverageShare = 0.8;
  assert.deepEqual(analyzeEvolution(months.reverse()), [
    { kind: 'first', slug: 'music', month: '2023-02', before: ['2023-01'], after: ['2023-02'] },
  ]);
  assert.deepEqual(analyzeEvolution([]), []);
  assert.deepEqual(analyzeEvolution(series(0, 0)), []);
});

test('sparse evidence survives a zero duration and is corrected by backfill', () => {
  const months = series(0, 0, 0, 8);
  months[0].partialPeriod = true;
  Object.assign(months[1].topics[0], { watches: 1, activeDays: 1, distinctVideos: 1 });
  Object.assign(months[1], { partialPeriod: true, activeDays: 1, classifiedWatchSeconds: 0 });
  assert.equal(analyzeEvolution(months.slice(2))[0].month, '2023-04');
  assert.deepEqual(analyzeEvolution(months), [
    { kind: 'first', slug: 'music', month: '2023-02', before: [], after: ['2023-02'] },
  ]);
});

test('a sustained rise requires two increases in both share and time and emits once per run', () => {
  assert.deepEqual(changes(series(10, 15, 20, 25, 30)), [
    { kind: 'rise', slug: 'music', month: '2023-03', before: ['2023-01'], after: ['2023-02', '2023-03'] },
  ]);
  assert.deepEqual(changes(series(10, 14, 20)), []);
  for (const months of [series(10, 20, 40), series(10, 40, 10)]) {
    // Share alone rises as all other viewing falls.
    months[1].classifiedWatchSeconds = 1000 / months[1].topics[0].share;
    months[1].topics[0].estimatedWatchSeconds = 1000;
    assert.deepEqual(changes(months), []);
  }
});

test('a one-month peak requires a confirmed fall, takes precedence over a rise, and keeps evidence for both sides', () => {
  assert.deepEqual(changes(series(5, 10, 25, 10)), [
    { kind: 'peak', slug: 'music', month: '2023-03', before: ['2023-02'], after: ['2023-03'], followUp: '2023-04' },
  ]);
  assert.deepEqual(changes(series(10, 24, 10)), []);
  assert.deepEqual(changes(series(10, 30)), []);
  const open = series(10, 30, 5);
  open[2].partialPeriod = true;
  assert.deepEqual(changes(open), []);
});

test('silence and return across New Year require consecutive well-covered zero months, even with residual decay', () => {
  const months = series(...Array(10).fill(10), 0, 0, 0, 30, 10);
  assert.deepEqual(changes(months), [
    { kind: 'quiet', slug: 'music', month: '2023-11', before: ['2023-10'], after: ['2023-11', '2023-12'] },
    { kind: 'return', slug: 'music', month: '2024-02', before: ['2023-12', '2024-01'], after: ['2024-02'] },
  ]);
  assert.deepEqual(changes(series(10, 0, 10)), []);
  assert.deepEqual(changes(series(0, 0, 10)), []);
  const interruption = series(10, 0, 0, 0, 10);
  interruption.splice(3, 1);
  assert.deepEqual(changes(interruption).map(event => event.kind), ['quiet']);
  const zeroDuration = series(10, 0, 0, 10);
  Object.assign(zeroDuration[1].topics[0], { watches: 1, activeDays: 1, distinctVideos: 1 });
  assert.deepEqual(changes(zeroDuration), []);
});

test('missing, incomplete, and unrepresentative months break all comparisons', () => {
  for (const percentages of [[5, 15, 30], [5, 40, 10], [10, 0, 0, 10]]) {
    for (const missing of [1, 2]) {
      // Preserve all the values that would otherwise prove a transition.
      const hole = series(...percentages.slice(0, missing), 0, ...percentages.slice(missing));
      hole.splice(missing, 1);
      assert.deepEqual(changes(hole), []);
    }
    for (const invalid of [
      { watchEvents: 0, activeDays: 0, classifiableWatchEvents: 0, processedWatchEvents: 0, classifiedWatchEvents: 0 },
      { activeDays: 2 },
      { partialPeriod: true },
      { classifiedWatchSeconds: 1799 },
      { watchEvents: 9, classifiedWatchEvents: 9, classifiableWatchEvents: 9, processedWatchEvents: 9 },
      { processedCoverage: .99, processedWatchEvents: 99, classifiedWatchEvents: 99, classificationCoverage: .99 },
      { classifiedWatchEvents: 79, classificationCoverage: .79, unknownWatchEvents: 21 },
      { watchEvents: 130 }, // Missing video IDs: conventional classification coverage is still 100%.
    ]) {
      const months = series(...percentages);
      Object.assign(months[1], invalid);
      assert.equal(isEvolutionMonthValid(months[1]), false);
      assert.deepEqual(changes(months), []);
    }
  }
});

test('completed classifications with many unknowns do not establish silence', () => {
  const months = series(10, 0, 0, 10);
  Object.assign(months[1], { classifiedWatchEvents: 94, classificationCoverage: .94, unknownWatchEvents: 6 });
  assert.equal(isEvolutionMonthValid(months[1]), true);
  assert.deepEqual(changes(months), []);
  Object.assign(months[1], { classifiedWatchEvents: 95, classificationCoverage: .95, unknownWatchEvents: 5 });
  assert.deepEqual(changes(months).map(event => event.kind), ['quiet', 'return']);
});

test('a binge day, one repeated video or too little topic time cannot produce a turning point', () => {
  for (const sparse of [{ activeDays: 1 }, { distinctVideos: 1 }, { estimatedWatchSeconds: 299 }, { concentration: 0.81 }]) {
    for (const percentages of [[5, 75, 5], [5, 25, 40], [0, 35, 0, 0, 10]]) {
      const months = series(...percentages);
      Object.assign(months[1].topics[0], sparse);
      assert.equal(isEvolutionSignal(months[1].topics[0]), false);
      assert.deepEqual(changes(months), []);
    }
    const months = series(10, 0, 0, 30);
    Object.assign(months[3].topics[0], sparse);
    assert.deepEqual(changes(months).map(event => event.kind), ['quiet']);
  }
});

test('topics have independent timelines and unknown classifications are excluded', () => {
  const months = series(10, 0, 0, 10);
  const other = series(0, 10, 20, 20);
  months.forEach((month, i) => {
    month.topics.push({ ...other[i].topics[0], slug: 'learning' }, { ...month.topics[0], slug: 'unknown' });
  });
  assert.deepEqual(analyzeEvolution(months).map(({ slug, kind }) => [slug, kind]), [
    ['music', 'first'], ['learning', 'first'], ['music', 'quiet'], ['learning', 'rise'], ['music', 'return'],
  ]);
});

test('96 calendar offsets preserve the expected changes and do not bridge invalid months', () => {
  // Sweep eight start years, including December/January comparisons.
  const cases: [number[], string[], (month: EvolutionMonth) => void][] = [
    [[20, 20, 20, 20], [], () => {}],
    [[5, 15, 25, 25], ['rise'], () => {}],
    [[10, 40, 10, 10], ['peak'], () => {}],
    [[10, 0, 0, 10], ['quiet', 'return'], () => {}],
    [[10, 0, 0, 10], [], m => { m.watchEvents = m.classifiedWatchEvents = 0; }],
    [[10, 0, 0, 10], [], m => { m.processedWatchEvents = m.classifiedWatchEvents = 99; }],
    [[10, 10, 0, 10], [], () => {}],
    [[10, 40, 10, 10], [], m => { m.partialPeriod = true; }],
    [[10, 40, 10, 10], [], m => { m.topics[0].concentration = 0.81; }],
    [[10, 40, 10, 10], [], m => { m.topics[0].distinctVideos = 1; }],
    [[10, 40, 10, 10], [], m => { m.topics[0].activeDays = 1; }],
    [[10, 40, 10, 10], [], m => { m.activeDays = 2; }],
  ];
  for (let offset = 0; offset < 96; offset++) {
    for (const [shares, expected, adjust] of cases) {
      const months = series(...shares);
      months.forEach((month, i) => {
        month.month = new Date(Date.UTC(2015, offset + i)).toISOString().slice(0, 7);
        month.classifiedWatchSeconds = 10_000 + offset * 200;
        month.topics[0].estimatedWatchSeconds = shares[i] * (100 + 2 * offset);
      });
      adjust(months[1]);
      assert.deepEqual(changes(months).map(event => event.kind), expected, months[0].month);
    }
  }
});
