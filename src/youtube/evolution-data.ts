import type { DatabaseSync } from 'node:sqlite';
import { analyzeEvolution } from './evolution-analysis.js';
import type { EvolutionData, EvolutionEvent, EvolutionMonth, EvolutionSources } from './evolution-types.js';
import { taipeiDate } from './timeline.js';
import { INTEREST_HALF_LIFE_DAYS } from './topic-decay.js';
import type { YoutubeRange } from './types.js';

const MAX_MONTHS = 300;
const PAGE_SIZE = 12;
const SOURCE_LIMIT = 3;

function monthOffset(month: string, delta: number): string {
  const date = new Date(month + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 7);
}

function monthStart(month: string): string {
  return new Date(month + '-01T00:00:00+08:00').toISOString();
}

interface Bucket {
  month: string;
  slug: string | null;
  name: string | null;
  decision: string | null;
  watches: number;
  classifiable: number;
  seconds: number;
  weighted: number;
  days: string;
  videos: number;
  dominant: number;
}

function accepted(row: Bucket): row is Bucket & { slug: string; name: string } {
  return row.decision === 'accepted' && row.slug !== null && row.slug !== 'unknown';
}

// Restrict the assignments before the LEFT JOIN. A retired classification for
// the same video must not generate a second (apparently unclassified) watch.
const DATED_WATCHES = `
  FROM temp.youtube_estimated_events e
  JOIN activities a ON a.id=e.activity_id
  LEFT JOIN youtube_videos v ON v.video_id=e.video_id
  LEFT JOIN youtube_video_topics vt ON vt.rowid=(
    SELECT link.rowid FROM youtube_video_topics link
    JOIN youtube_topics active ON active.id=link.topic_id
    WHERE link.video_id=e.video_id AND link.rank=1 AND link.metadata_hash=v.metadata_hash
      AND active.taxonomy_version=(SELECT taxonomy_version FROM youtube_taxonomy_runs WHERE status='active')
    ORDER BY link.topic_id LIMIT 1
  )
  LEFT JOIN youtube_topics t ON t.id=vt.topic_id
`;

function monthlyHistory(db: DatabaseSync, start: string, end: string, earliest: string, floor: string): EvolutionMonth[] {
  // A common reference day scales every past weight equally. Its factor
  // cancels in each share, giving the same 90-day decay as applyTopicDecay.
  // The single pre-range bucket per topic warms up the smoothed share only.
  const rows = db.prepare(`
    WITH dated AS (
      SELECT date(e.watched_at, '+8 hours') day,
        CASE WHEN e.watched_at < $start THEN '' ELSE strftime('%Y-%m', e.watched_at, '+8 hours') END month,
        t.id topic_id, t.slug, t.name, vt.decision, e.video_id, e.estimated_watch_seconds seconds,
        -- Pending metadata must block comparisons. A permanently unavailable
        -- video without an assignment still counts toward overall activity.
        CASE WHEN e.video_id IS NOT NULL AND (t.id IS NOT NULL OR v.metadata_fetched_at IS NULL
          OR v.availability <> 'unavailable') THEN 1 ELSE 0 END classifiable
      ${DATED_WATCHES}
      WHERE e.watched_at >= $floor AND e.watched_at < $end AND a.occurred_precision IN ('exact', 'day')
    ), totals AS (
      -- A stray second watch cannot turn one binge day or one video on
      -- repeat into a sustained signal. Keep both maxima inside SQLite.
      SELECT *, SUM(seconds) OVER (PARTITION BY month, topic_id, decision, day) day_seconds,
        SUM(seconds) OVER (PARTITION BY month, topic_id, decision, video_id) video_seconds
      FROM dated
    )
    SELECT month, slug, name, decision, COUNT(*) watches, SUM(classifiable) classifiable,
      SUM(seconds) seconds, MAX(MAX(day_seconds, video_seconds)) dominant,
      SUM(seconds * pow(0.5, (julianday($today) - julianday(day)) / ${INTEREST_HALF_LIFE_DAYS}.0)) weighted,
      GROUP_CONCAT(DISTINCT substr(day, 9)) days,
      COUNT(DISTINCT CASE WHEN month <> '' THEN video_id END) videos
    FROM totals GROUP BY month, topic_id, decision ORDER BY month, topic_id
  `).all({ $start: start, $floor: floor, $end: end, $today: taipeiDate(end) }) as unknown as Bucket[];

  // An interrupted extension scan can end within a month even if an older
  // archive also exists. A later complete scan supersedes these cutoffs.
  const interrupted = new Set(db.prepare(`
    WITH baseline AS (
      SELECT MAX(observed_at) AS complete FROM youtube_progress_imports
      WHERE completed_at IS NOT NULL AND end_reason='history-start' AND error IS NULL
    )
    SELECT DISTINCT strftime('%Y-%m', oldest_watched_at, '+8 hours') month
    FROM youtube_progress_imports, baseline
    WHERE oldest_watched_at >= ? AND oldest_watched_at < ?
      AND (complete IS NULL OR observed_at > complete)
      AND (complete IS NULL OR completed_at IS NULL OR error IS NOT NULL OR end_reason IS NOT 'covered')
  `).all(start, end).map(row => String(row.month)));

  const buckets = new Map<string, Bucket[]>();
  const names = new Map<string, string>();
  for (const row of rows) {
    if (!buckets.has(row.month)) buckets.set(row.month, []);
    buckets.get(row.month)!.push(row);
    if (accepted(row)) names.set(row.slug, row.name);
  }
  const weights = new Map<string, number>();
  for (const row of buckets.get('') ?? []) {
    if (accepted(row)) weights.set(row.slug, row.weighted);
  }
  const earliestMonth = taipeiDate(earliest).slice(0, 7);
  const firstMonth = taipeiDate(start).slice(0, 7);
  const lastMonth = taipeiDate(end).slice(0, 7);
  const months: EvolutionMonth[] = [];
  for (let month = firstMonth; month <= lastMonth; month = monthOffset(month, 1)) {
    const days = new Set<string>();
    const classified = new Map<string, Bucket>();
    let watches = 0, classifiable = 0, processed = 0, known = 0, seconds = 0;
    for (const row of buckets.get(month) ?? []) {
      for (const day of row.days.split(',')) days.add(day);
      watches += row.watches;
      classifiable += row.classifiable;
      if (!row.slug) continue;
      processed += row.watches;
      if (!accepted(row)) continue;
      known += row.watches;
      seconds += row.seconds;
      classified.set(row.slug, row);
      weights.set(row.slug, (weights.get(row.slug) ?? 0) + row.weighted);
    }
    const total = [...weights.values()].reduce((sum, n) => sum + n, 0);
    const begin = monthStart(month);
    const next = monthStart(monthOffset(month, 1));
    months.push({
      month, periodStart: month === firstMonth ? taipeiDate(start) : month + '-01',
      periodEnd: month === lastMonth ? taipeiDate(end) : taipeiDate(new Date(Date.parse(next) - 1)),
      partialPeriod: month === lastMonth || start > begin || (month === earliestMonth && earliest > begin)
        || interrupted.has(month),
      activeDays: days.size, watchEvents: watches, classifiableWatchEvents: classifiable,
      processedWatchEvents: processed, classifiedWatchEvents: known, unknownWatchEvents: processed - known,
      classificationCoverage: classifiable ? known / classifiable : 1,
      processedCoverage: classifiable ? processed / classifiable : 1,
      unknownShare: processed ? (processed - known) / processed : 0, classifiedWatchSeconds: seconds,
      topics: [...names].map(([slug, name]) => {
        const row = classified.get(slug);
        const estimatedWatchSeconds = row?.seconds ?? 0;
        return {
          slug, name, estimatedWatchSeconds, watches: row?.watches ?? 0,
          activeDays: row?.days.split(',').length ?? 0, distinctVideos: row?.videos ?? 0,
          concentration: row?.seconds ? row.dominant / row.seconds : 0,
          share: seconds ? estimatedWatchSeconds / seconds : 0,
          movingAverageShare: total ? (weights.get(slug) ?? 0) / total : 0,
        };
      }),
    });
  }
  return months;
}

// Only read the selected page's evidence. The TEMP time index bounds each
// lookup to the event period, even when the topic has years of history.
function sourcesForPage(db: DatabaseSync, events: EvolutionEvent[], start: string, end: string): EvolutionData['events'] {
  if (!events.length) return [];
  const statement = db.prepare(`
    WITH watches AS MATERIALIZED (
      SELECT e.video_id, COALESCE(NULLIF(v.title,''), e.raw_title) title,
        COALESCE(v.channel_id, e.channel_id) channel_id,
        COALESCE(NULLIF(c.name,''), NULLIF(v.channel_title,''), e.channel_title, '') channel_title,
        e.estimated_watch_seconds seconds
      ${DATED_WATCHES}
      LEFT JOIN youtube_channels c ON c.channel_id=COALESCE(v.channel_id,e.channel_id)
      WHERE e.watched_at>=? AND e.watched_at<? AND a.occurred_precision IN ('exact','day')
        AND t.slug=? AND vt.decision='accepted'
    ), channels AS (
      SELECT NULL video_id, NULL title, channel_id, MAX(channel_title) channel_title,
        COUNT(*) watches, SUM(seconds) seconds
      FROM watches WHERE channel_title<>'' OR channel_id IS NOT NULL
      GROUP BY channel_id, CASE WHEN channel_id IS NULL THEN channel_title END
      ORDER BY seconds DESC, watches DESC, channel_id, channel_title LIMIT ${SOURCE_LIMIT}
    ), videos AS (
      SELECT video_id, MAX(title) title, NULL channel_id, MAX(channel_title) channel_title,
        COUNT(*) watches, SUM(seconds) seconds
      FROM watches GROUP BY video_id
      ORDER BY seconds DESC, watches DESC, video_id LIMIT ${SOURCE_LIMIT}
    ) SELECT * FROM channels UNION ALL SELECT * FROM videos
  `);
  return events.map(event => {
    const period = event.kind === 'quiet' ? event.before : event.after;
    const from = monthStart(period[0]);
    const until = monthStart(monthOffset(period.at(-1)!, 1));
    const sources: EvolutionSources = { channels: [], videos: [] };
    for (const row of statement.all(from > start ? from : start, until < end ? until : end, event.slug)) {
      const totals = {
        channelTitle: String(row.channel_title), watches: Number(row.watches),
        estimatedWatchSeconds: Number(row.seconds),
      };
      if (row.video_id === null) {
        sources.channels.push({ ...totals, channelId: row.channel_id === null ? null : String(row.channel_id) });
      } else {
        sources.videos.push({ ...totals, videoId: String(row.video_id), title: String(row.title) });
      }
    }
    return { ...event, sources };
  });
}

export function readEvolution(
  db: DatabaseSync, range: YoutubeRange, now: Date, requestedTopic: string, requestedPage: number,
): EvolutionData {
  const end = now.toISOString();
  const floor = monthStart(monthOffset(taipeiDate(end).slice(0, 7), 1 - MAX_MONTHS));
  const first = db.prepare(`
    SELECT e.watched_at FROM temp.youtube_estimated_events e JOIN activities a ON a.id=e.activity_id
    WHERE a.occurred_precision IN ('exact','day') AND e.watched_at < ?
    ORDER BY e.watched_at LIMIT 1
  `).get(end);
  const earliest = first ? new Date(String(first.watched_at)).toISOString() : end;
  const truncated = range === 'all' && earliest < floor;
  const start = range === 'all' ? (truncated ? floor : earliest)
    : new Date(now.getTime() - Number.parseInt(range, 10) * 86_400_000).toISOString();
  const months = monthlyHistory(db, start, end, earliest, floor);
  const topic = months[0].topics.some(item => item.slug === requestedTopic) ? requestedTopic : '';
  const selected = analyzeEvolution(months).filter(event => !topic || event.slug === topic)
    .sort((a, b) => b.month.localeCompare(a.month) || Number(a.kind === 'first') - Number(b.kind === 'first'));
  const totalPages = Math.max(1, Math.ceil(selected.length / PAGE_SIZE));
  const page = Number.isSafeInteger(requestedPage) ? Math.min(totalPages, Math.max(1, requestedPage)) : 1;
  const events = sourcesForPage(db, selected.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), start, end);
  return { months, events, truncated, topic, page, totalPages, totalEvents: selected.length, range };
}
