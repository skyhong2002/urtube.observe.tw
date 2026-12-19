import type { EvolutionEvent, EvolutionMonth } from './evolution-types.js';

export const EVOLUTION_RULES = {
  monthDays: 3, monthWatches: 10, monthMinutes: 30, classifiedPercent: 80, quietPercent: 95,
  topicDays: 2, topicVideos: 2, topicMinutes: 5, maxConcentrationPercent: 80,
  risePoints: 5, peakPoints: 15,
} as const;

type Topic = EvolutionMonth['topics'][number];

// The trend's classificationCoverage excludes events without a video ID.
// Count those too when deciding whether a period is representative.
function covered(month: EvolutionMonth, percent: number): boolean {
  return month.watchEvents > 0 && month.classifiedWatchEvents * 100 >= percent * month.watchEvents;
}

export function isEvolutionMonthValid(month: EvolutionMonth): boolean {
  return !month.partialPeriod
    && month.activeDays >= EVOLUTION_RULES.monthDays
    && month.classifiedWatchEvents >= EVOLUTION_RULES.monthWatches
    && month.classifiedWatchSeconds >= 60 * EVOLUTION_RULES.monthMinutes
    && month.processedWatchEvents === month.classifiableWatchEvents
    && covered(month, EVOLUTION_RULES.classifiedPercent);
}

export function isEvolutionSignal(topic: Topic): boolean {
  return topic.activeDays >= EVOLUTION_RULES.topicDays
    && topic.distinctVideos >= EVOLUTION_RULES.topicVideos
    && topic.concentration <= EVOLUTION_RULES.maxConcentrationPercent / 100
    && topic.estimatedWatchSeconds >= 60 * EVOLUTION_RULES.topicMinutes;
}

function monthIndex(month: string): number {
  const [year, number] = month.split('-').map(Number);
  return year * 12 + number;
}

// Raw classified time only. Decay can carry a topic across an entire gap,
// and a drop in time spent on other topics alone is not a rise.
function exceeds(topic: Topic, other: Topic | undefined, points: number): boolean {
  return topic.estimatedWatchSeconds > (other?.estimatedWatchSeconds ?? 0)
    && topic.share - (other?.share ?? 0) >= points / 100 - Number.EPSILON;
}

export function analyzeEvolution(months: EvolutionMonth[]): EvolutionEvent[] {
  const frames = [...months].sort((a, b) => a.month.localeCompare(b.month)).map(month => ({
    month: month.month, index: monthIndex(month.month), valid: isEvolutionMonthValid(month),
    hasClassifiedWatches: month.watchEvents > 0 && month.classifiedWatchEvents > 0,
    quietCoverage: covered(month, EVOLUTION_RULES.quietPercent),
    topics: new Map(month.topics.map(topic => [topic.slug, topic])),
  }));
  const slugs = new Set(frames.flatMap(frame => [...frame.topics.keys()]));
  const events: EvolutionEvent[] = [];
  for (const slug of slugs) {
    if (slug === 'unknown') continue;
    let seen = false;
    let increases = 0;
    let zeros = 0;
    for (const [i, frame] of frames.entries()) {
      const { month } = frame;
      const topic = frame.topics.get(slug);
      const watched = frame.hasClassifiedWatches && topic && topic.watches > 0;
      const prev = frames[i - 1];
      const next = frames[i + 1];
      const adjacent = prev?.valid && prev.index + 1 === frame.index;

      // Earliest recorded evidence is a fact even for a partial or sparse
      // month, including a watch whose duration could not be estimated.
      if (!seen && watched) {
        seen = true;
        events.push({ kind: 'first', slug, month, before: adjacent ? [prev.month] : [], after: [month] });
      }
      if (!frame.valid || !adjacent) {
        increases = zeros = 0;
        continue;
      }

      const prior = prev.topics.get(slug);
      if (!watched) {
        increases = 0;
        // Require a supported observation immediately before the silence.
        // Uncertain or missing months cannot count toward or bridge a gap.
        const followsSignal = zeros > 0 || (prior && isEvolutionSignal(prior));
        zeros = frame.quietCoverage && followsSignal ? zeros + 1 : 0;
        if (zeros === 2) {
          events.push({ kind: 'quiet', slug, month: prev.month,
            before: [frames[i - 2].month], after: [prev.month, month] });
        }
        continue;
      }

      const gap = zeros;
      zeros = 0;
      const signal = isEvolutionSignal(topic);
      increases = signal && exceeds(topic, prior, EVOLUTION_RULES.risePoints) ? increases + 1 : 0;
      if (!signal) continue;

      if (gap >= 2) {
        events.push({ kind: 'return', slug, month, before: [frames[i - 2].month, prev.month], after: [month] });
      } else if (next?.valid && frame.index + 1 === next.index
        && exceeds(topic, prior, EVOLUTION_RULES.peakPoints)
        && exceeds(topic, next.topics.get(slug), EVOLUTION_RULES.peakPoints)) {
        events.push({ kind: 'peak', slug, month, before: [prev.month], after: [month], followUp: next.month });
      } else if (increases === 2) {
        // Emit once per uninterrupted run, at the second qualifying increase.
        events.push({ kind: 'rise', slug, month, before: [frames[i - 2].month], after: [prev.month, month] });
      }
    }
  }
  return events.sort((a, b) => a.month.localeCompare(b.month) || a.slug.localeCompare(b.slug));
}
