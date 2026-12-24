import assert from 'node:assert/strict';
import test from 'node:test';
import { allGenreNames, genreLabels, personalTopicName } from '../src/output/genre-labels.js';
import { topicName } from '../src/output/matches.js';
import { contentLead } from '../src/output/taglean.js';

test('the same subject has one name on every page', () => {
  for (const lang of ['zh', 'en'] as const) {
    assert.equal(genreLabels(lang).Education, personalTopicName('learning', lang));
    assert.equal(topicName('Learning', lang), personalTopicName('learning', lang));
    assert.equal(topicName('Science & Technology', lang), personalTopicName('technology', lang));
    assert.equal(topicName('Travel & Events', lang), personalTopicName('travel', lang));
  }
});

test('stored keyword results do not follow a change of label', () => {
  // The filter's result is saved with match scores: this list is a contract.
  assert.deepEqual([...new Set(allGenreNames())].sort(), ['Politic', 'Music', 'Sport', 'Education', 'Video gaming', 'Streaming', 'News', 'Podcast', 'channel type',
    '政治', '音樂', '運動', '教育', '遊戲', '直播', '新聞', '其他類別', 'Politics', 'Sports', 'Gaming', 'Podcasts', 'Other interests'].sort());
});

test('a channel type leads a sentence only when labels cover half of the time', () => {
  const data = (matched: number) => ({ content: [{ key: 'news', estimatedWatchSeconds: 30, topChannels: [] }], matched: { estimatedWatchSeconds: matched }, totals: { estimatedWatchSeconds: 100 } }) as unknown as Parameters<typeof contentLead>[0];
  assert.equal(contentLead(data(49)), undefined);
  assert.equal(contentLead(data(50))?.share, 0.3);
});
