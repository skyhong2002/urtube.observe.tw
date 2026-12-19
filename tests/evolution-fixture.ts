import type { Repository } from '../src/data/database.js';

// Twenty equal-duration slots per month. January through December contain
// 10%, 10%, 20%, 30%, 30%, 60%, 30%, 0%, 0%, 30%, 30%, 30% music.
export function seedEvolution(repository: Repository, years = 1, copies = 1, repeats = 1) {
  const counts = [2, 2, 4, 6, 6, 12, 6, 0, 0, 6, 6, 6];
  const videos = Array.from({ length: years * 12 * 20 * copies }, (_, index) => {
    const month = Math.floor(index / (20 * copies));
    const slot = index % 20;
    const music = slot < counts[month % 12];
    const videoId = 'EVO' + String(index).padStart(8, '0');
    const channelId = 'UC' + String(index % 11).padStart(22, 'c');
    return {
      videoId, channelId, title: `Synthetic ${music ? 'concert' : 'lesson'} ${index}`,
      channelTitle: `Synthetic channel ${index % 11}`, description: '', tags: [], thumbnailUrl: '',
      durationSeconds: 300, publishedAt: null, categoryId: null, availability: 'available' as const,
      metadataHash: videoId, month, slot, music,
    };
  });
  const watches = videos.flatMap(({ videoId, title, channelId, channelTitle, month, slot }, i) =>
    Array.from({ length: repeats }, (_, repeat) => ({
      eventId: `event-${i}-${repeat}`, videoId, title, channelId, channelTitle, channelUrl: null,
      url: `https://www.youtube.com/watch?v=${videoId}`, activityType: 'video' as const,
      watchedAt: new Date(Date.UTC(2020, month, 1 + slot, 0, (Math.floor(i / 20) % copies * repeats + repeat) * 10)).toISOString(),
      actualWatchedSeconds: 180,
    })));
  repository.ingestYoutubeArchive({ source: 'takeout', archiveHash: 'evolution-synthetic', watches, searches: [] });
  repository.upsertYoutubeVideoMetadata(videos);
  const [music, learning] = repository.replaceYoutubeTaxonomy(['music', 'learning'].map(slug =>
    ({ version: 1, slug, name: slug, description: 'Synthetic' })));
  for (const video of videos) {
    repository.saveYoutubeVideoTopics(video.videoId, [{
      topicId: video.music ? music.id : learning.id, rank: 1, confidence: 1,
    }], 'test', 'test', video.metadataHash);
  }
  return { watches: watches.length, videos: videos.length };
}
