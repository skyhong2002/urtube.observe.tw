import type { YoutubeRange, YoutubeTopicTrendMonth, YoutubeTopicTrendTopic } from './types.js';

export interface EvolutionMonth extends YoutubeTopicTrendMonth {
  activeDays: number;
  topics: Array<YoutubeTopicTrendTopic & {
    activeDays: number;
    watches: number;
    distinctVideos: number;
    // Larger of the busiest day's and the most-watched video's time shares.
    concentration: number;
  }>;
}

export interface EvolutionEvent {
  kind: 'first' | 'rise' | 'peak' | 'quiet' | 'return';
  slug: string;
  month: string;
  before: string[];
  after: string[];
  followUp?: string;
}

interface SourceTotals {
  watches: number;
  estimatedWatchSeconds: number;
}

export interface EvolutionSources {
  channels: Array<SourceTotals & { channelId: string | null; channelTitle: string }>;
  videos: Array<SourceTotals & { videoId: string; title: string; channelTitle: string }>;
}

export interface EvolutionData {
  months: EvolutionMonth[];
  events: Array<EvolutionEvent & { sources: EvolutionSources }>;
  truncated: boolean;
  topic: string;
  page: number;
  totalPages: number;
  totalEvents: number;
  range: YoutubeRange;
}

export interface EvolutionModel extends EvolutionData {
  path: string;
  insightsPath: string;
}
