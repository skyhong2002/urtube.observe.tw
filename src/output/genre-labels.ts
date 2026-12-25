import { GENRES, type Genre } from '../matching-v3/model.js';
import { PERSONAL_TOPICS } from '../youtube/personal-taxonomy.js';
import type { Lang } from './i18n.js';

// Overview and Insights name topics from the personal taxonomy. Matching and
// comparison classify separately, but the same subject carries the same name.
export function personalTopicName(slug: string, lang: Lang): string {
  const topic = PERSONAL_TOPICS.find((item) => item.slug === slug);
  if (!topic) throw new Error(`Unknown topic: ${slug}`);
  return lang === 'zh' ? topic.nameZh : topic.name;
}

// API enums are stable identifiers; people see natural names in their selected language.
export function genreLabels(lang: Lang): Record<Genre, string> {
  const zh = lang === 'zh';
  return {
    Politic: zh ? '政治' : 'Politics', Music: personalTopicName('music', lang), Sport: personalTopicName('sports', lang),
    Education: personalTopicName('learning', lang), 'Video gaming': personalTopicName('gaming', lang),
    Streaming: zh ? '直播' : 'Streaming', News: zh ? '新聞' : 'News', Podcast: zh ? 'Podcast' : 'Podcasts',
    'channel type': zh ? '其他類別' : 'Other interests',
  };
}

// Names never shown as a category's own keyword. Fixed on purpose: the result
// is stored with each match score, so it must not follow a change of label.
const KEYWORD_CATEGORY_NAMES: Record<Genre, readonly string[]> = {
  Politic: ['政治', 'Politics'], Music: ['音樂', 'Music'], Sport: ['運動', 'Sports'], Education: ['教育', 'Education'],
  'Video gaming': ['遊戲', 'Gaming'], Streaming: ['直播', 'Streaming'], News: ['新聞', 'News'], Podcast: ['Podcast', 'Podcasts'],
  'channel type': ['其他類別', 'Other interests'],
};
export function genreNames(genre: Genre): string[] {
  return [genre, ...KEYWORD_CATEGORY_NAMES[genre]];
}
export const allGenreNames = (): string[] => GENRES.flatMap(genreNames);
