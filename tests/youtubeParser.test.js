/* ФАЙЛ: tests/youtubeParser.test.js — v2 (Фаза C: расхождение №3 закрыто)
 * ЕДИНЫЙ ПАРСЕР YOUTUBE.
 *
 * Было четыре копии regex с дрейфом. Теперь один модуль data/youtube.js,
 * а потребители ре-экспортируют его. Тест проверяет:
 *   1) все точки входа дают одинаковый результат на общем корпусе;
 *   2) legacy /v/ID принимается ВЕЗДЕ, включая очередь плеера;
 *   3) медиа сохраняет приоритет видео над ?list=;
 *   4) ни один потребитель не содержит собственную копию regex.
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const EventEmitter = require('node:events');
const QueueStore = require('../backend/player/queueStore');
const youtubeBridge = require('../backend/utils/youtube');

const ROOT = path.join(__dirname, '..');
let shared = null;
let playerQueue = null;
let mediaLibrary = null;

async function load() {
  const st = await youtubeBridge.init();
  assert.equal(st.ok, true, 'Мост парсера не поднялся: ' + (st.error || ''));
  if (!shared) shared = await import(pathToFileURL(path.join(ROOT, 'data', 'youtube.js')).href);
  if (!playerQueue) playerQueue = await import(pathToFileURL(path.join(ROOT, 'widgets', 'player', 'queue.js')).href);
  if (!mediaLibrary) mediaLibrary = await import(pathToFileURL(path.join(ROOT, 'widgets', 'media', 'dashboard', 'library.js')).href);
}

class FakeConfig extends EventEmitter {
  player() { return { playlistUrls: '', playlistShuffle: false, playlistEnabled: false, enabled: true }; }
  isShuffle() { return false; }
  isBgEnabled() { return false; }
  isEnabled() { return true; }
}
class FakeTitles extends EventEmitter { request() {} }

function backendParse(url) {
  const store = new QueueStore(new FakeConfig(), new FakeTitles());
  const res = store.addOrder(url, 'Тест');
  return res.ok ? { type: res.track.type, id: res.track.id } : null;
}

const COMMON = [
  ['youtu.be', 'https://youtu.be/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ['youtu.be с si', 'https://youtu.be/I9Bjf_VmQxo?si=0ry7L1jbyp1m5S61', 'I9Bjf_VmQxo'],
  ['watch?v=', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ['shorts', 'https://www.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ['live', 'https://www.youtube.com/live/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ['embed', 'https://www.youtube.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ['legacy /v/', 'https://www.youtube.com/v/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ['голый ID', 'dQw4w9WgXcQ', 'dQw4w9WgXcQ']
];

describe('единый парсер: общий корпус во всех точках входа', () => {
  for (const [name, url, id] of COMMON) {
    test(name, async () => {
      await load();
      assert.equal(shared.youTubeVideoId(url), id, 'data/youtube.js');
      assert.equal(youtubeBridge.youTubeVideoId(url), id, 'backend/utils/youtube.js');
      assert.equal(backendParse(url).id, id, 'очередь плеера (backend)');
      assert.equal(playerQueue.extractYouTubeId(url).id, id, 'widgets/player/queue.js');
      assert.equal(mediaLibrary.youTubeId(url), id, 'widgets/media/dashboard/library.js');
    });
  }

  test('мусор отвергается всеми точками входа', async () => {
    await load();
    for (const bad of ['', null, undefined, 'привет', 'https://example.com/x', 'https://youtu.be/tooshort']) {
      assert.equal(shared.parseYouTube(bad), null, 'shared: ' + bad);
      assert.equal(youtubeBridge.parseYouTube(bad), null, 'bridge: ' + bad);
      assert.equal(backendParse(bad), null, 'backend: ' + bad);
      assert.equal(playerQueue.extractYouTubeId(bad), null, 'player: ' + bad);
      assert.equal(mediaLibrary.youTubeId(bad), null, 'media: ' + bad);
    }
  });
});

describe('приоритеты: очередь vs карточка медиа', () => {
  const BOTH = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabc123';

  test('очередь плеера: плейлист важнее видео', async () => {
    await load();
    assert.deepEqual(shared.parseYouTube(BOTH), { type: 'playlist', id: 'PLabc123' });
    assert.deepEqual(playerQueue.extractYouTubeId(BOTH), { type: 'playlist', id: 'PLabc123' });
    assert.deepEqual(backendParse(BOTH), { type: 'playlist', id: 'PLabc123' });
  });

  test('карточка медиа: нужен именно ID видео', async () => {
    await load();
    assert.equal(shared.youTubeVideoId(BOTH), 'dQw4w9WgXcQ');
    assert.equal(mediaLibrary.youTubeId(BOTH), 'dQw4w9WgXcQ');
    assert.equal(youtubeBridge.youTubeVideoId(BOTH), 'dQw4w9WgXcQ');
  });

  test('чистый плейлист не даёт ID видео', async () => {
    await load();
    const only = 'https://www.youtube.com/playlist?list=PLabc123';
    assert.equal(shared.youTubeVideoId(only), null);
    assert.equal(mediaLibrary.youTubeId(only), null);
    assert.deepEqual(shared.parseYouTube(only), { type: 'playlist', id: 'PLabc123' });
  });
});

describe('дедупликация: копия regex осталась только в источнике', () => {
  const MARK = 'youtu\\.be\\/';

  test('data/youtube.js содержит regex', () => {
    const src = fs.readFileSync(path.join(ROOT, 'data', 'youtube.js'), 'utf8');
    assert.ok(src.includes(MARK), 'источник парсера потерял regex');
  });

  test('ни один потребитель не держит собственную копию', () => {
    const consumers = [
      'backend/player/queueStore.js',
      'backend/utils/youtube.js',
      'widgets/player/queue.js',
      'widgets/media/dashboard/library.js',
      'widgets/media/script.js'
    ];
    const offenders = consumers.filter(f => fs.readFileSync(path.join(ROOT, f), 'utf8').includes(MARK));
    assert.deepEqual(offenders, [], 'копия парсера вернулась в: ' + offenders.join(', '));
  });
});