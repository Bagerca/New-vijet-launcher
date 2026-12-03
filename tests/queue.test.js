/* ФАЙЛ: tests/queue.test.js — v2 (Фаза C: мост парсера инициализируется до сборки очереди)
 * СЕРВЕРНАЯ ОЧЕРЕДЬ ПЛЕЕРА (backend/player/queueStore.js).
 *
 * Разбор ссылок проверяется через ПУБЛИЧНЫЙ addOrder.
 * Новое: legacy-формат /v/ID теперь принимается — парсер единый с медиа.
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const QueueStore = require('../backend/player/queueStore');
const youtube = require('../backend/utils/youtube');

const IDS = ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc'];

async function ready() {
  const st = await youtube.init();
  assert.equal(st.ok, true, 'Парсер ссылок не загрузился: ' + (st.error || ''));
}

class FakeConfig extends EventEmitter {
  constructor(conf = {}) {
    super();
    this.conf = {
      playlistUrls: IDS.map(id => 'https://youtu.be/' + id).join('\n'),
      playlistShuffle: false,
      playlistEnabled: true,
      enabled: true,
      ...conf
    };
  }
  player() { return this.conf; }
  isShuffle() { return this.conf.playlistShuffle === true; }
  isBgEnabled() { return this.conf.playlistEnabled === true; }
  isEnabled() { return this.conf.enabled !== false; }
}

class FakeTitles extends EventEmitter {
  request() { /* сеть в тестах не нужна */ }
}

function makeStore(conf) {
  const config = new FakeConfig(conf);
  const titles = new FakeTitles();
  const store = new QueueStore(config, titles);
  store.init();
  return { store, config, titles };
}

describe('queue: разбор ссылок через addOrder', () => {
  const GOOD = [
    ['youtu.be', 'https://youtu.be/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['youtu.be с si', 'https://youtu.be/I9Bjf_VmQxo?si=0ry7L1jbyp1m5S61', 'I9Bjf_VmQxo'],
    ['watch?v=', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['shorts', 'https://www.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['live', 'https://www.youtube.com/live/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['embed', 'https://www.youtube.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['legacy /v/', 'https://www.youtube.com/v/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['голый ID', 'dQw4w9WgXcQ', 'dQw4w9WgXcQ']
  ];

  for (const [name, url, expectedId] of GOOD) {
    test('принимает ' + name, async () => {
      await ready();
      const { store } = makeStore();
      const res = store.addOrder(url, 'Тест');
      assert.equal(res.ok, true, 'ссылка не распознана: ' + url);
      assert.equal(res.track.id, expectedId);
      assert.equal(res.track.type, 'video');
      assert.equal(res.track.isBackground, false);
    });
  }

  test('плейлист определяется по ?list=', async () => {
    await ready();
    const { store } = makeStore();
    const res = store.addOrder('https://www.youtube.com/playlist?list=PLabc123', 'Тест');
    assert.equal(res.ok, true);
    assert.equal(res.track.type, 'playlist');
    assert.equal(res.track.id, 'PLabc123');
  });

  test('при v= и list= одновременно побеждает плейлист', async () => {
    await ready();
    const { store } = makeStore();
    const res = store.addOrder('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabc123', 'Тест');
    assert.equal(res.track.type, 'playlist');
  });

  test('мусор отвергается', async () => {
    await ready();
    const { store } = makeStore();
    for (const bad of ['', null, 'привет', 'https://example.com/video', 'https://youtu.be/short']) {
      assert.equal(store.addOrder(bad, 'Тест').ok, false, 'принят мусор: ' + bad);
    }
  });
});

describe('queue: приоритет заказов', () => {
  test('заказ играет раньше фонового плейлиста', async () => {
    await ready();
    const { store } = makeStore();
    store.addOrder('https://youtu.be/dQw4w9WgXcQ', 'Зритель');
    const next = store.pickNext();
    assert.equal(next.id, 'dQw4w9WgXcQ');
    assert.equal(next.isBackground, false);
    assert.equal(store.orders.length, 0);
  });

  test('заказы играются в порядке поступления', async () => {
    await ready();
    const { store } = makeStore();
    store.addOrder('aaaaaaaaaaa', 'Первый');
    store.addOrder('bbbbbbbbbbb', 'Второй');
    assert.equal(store.pickNext().user, 'Первый');
    assert.equal(store.pickNext().user, 'Второй');
  });

  test('выключенный фон не отдаёт треки', async () => {
    await ready();
    const { store } = makeStore({ playlistEnabled: false });
    assert.equal(store.pickNext(), null);
  });

  test('пустой плейлист + выключенный фон = null', async () => {
    await ready();
    const { store } = makeStore({ playlistUrls: '', playlistEnabled: false });
    assert.equal(store.pickNext(), null);
  });
});

describe('queue: фоновый плейлист', () => {
  test('без заказов идёт фон по порядку', async () => {
    await ready();
    const { store } = makeStore();
    assert.equal(store.playlist.length, 3);
    assert.equal(store.pickNext().id, IDS[0]);
  });

  test('скрытый трек пропускается', async () => {
    await ready();
    const { store } = makeStore();
    store.setCurrent(store.pickNext());
    store.removeTrack('pl:1:' + IDS[1]);
    assert.equal(store.pickNext().id, IDS[2]);
  });

  test('restoreTrack возвращает трек в ротацию', async () => {
    await ready();
    const { store } = makeStore();
    const uid = 'pl:1:' + IDS[1];
    store.removeTrack(uid);
    assert.equal(store.removed.includes(uid), true);
    store.restoreTrack(uid);
    assert.equal(store.removed.includes(uid), false);
  });

  test('очередь циклится, а не залипает на последнем', async () => {
    await ready();
    const { store } = makeStore();
    const seen = [];
    for (let i = 0; i < 7; i++) {
      const t = store.pickNext();
      assert.ok(t, 'очередь оборвалась на шаге ' + i);
      seen.push(t.id);
      store.setCurrent(t);
    }
    assert.deepEqual(seen, [IDS[0], IDS[1], IDS[2], IDS[0], IDS[1], IDS[2], IDS[0]]);
  });

  test('если остался один трек — он и играет по кругу', async () => {
    await ready();
    const { store } = makeStore();
    store.removeTrack('pl:1:' + IDS[1]);
    store.removeTrack('pl:2:' + IDS[2]);
    for (let i = 0; i < 4; i++) {
      const t = store.pickNext();
      assert.equal(t.id, IDS[0]);
      store.setCurrent(t);
    }
  });

  test('все треки скрыты → null', async () => {
    await ready();
    const { store } = makeStore();
    IDS.forEach((id, i) => store.removeTrack(`pl:${i}:${id}`));
    assert.equal(store.pickNext(), null);
  });

  test('restartPlaylist снимает скрытия и начинает с начала', async () => {
    await ready();
    const { store } = makeStore();
    store.removeTrack('pl:0:' + IDS[0]);
    const first = store.restartPlaylist();
    assert.equal(first.id, IDS[0]);
    assert.equal(store.removed.length, 0);
    assert.equal(store.cursor, -1);
  });

  test('shuffleNow сохраняет состав и текущий трек', async () => {
    await ready();
    const { store } = makeStore();
    const current = store.pickNext();
    store.setCurrent(current);
    const before = store.order.slice();
    const res = store.shuffleNow();
    assert.equal(res.ok, true);
    assert.deepEqual(store.order.slice().sort(), before.slice().sort());
    assert.equal(store.nowPlaying.uid, current.uid);
    assert.equal(store.order[store.cursor], current.uid);
  });

  test('перемешивание слишком короткого плейлиста отклоняется', async () => {
    await ready();
    const { store } = makeStore({ playlistUrls: 'https://youtu.be/' + IDS[0] });
    assert.equal(store.shuffleNow().ok, false);
  });
});

describe('queue: история и очистка', () => {
  test('previous возвращает предыдущий трек', async () => {
    await ready();
    const { store } = makeStore();
    const a = store.pickNext();
    store.setCurrent(a);
    const b = store.pickNext();
    store.setCurrent(b);
    assert.equal(store.history.length, 1);
    assert.equal(store.previous().uid, a.uid);
  });

  test('clearOrders чистит только заказы, фон остаётся', async () => {
    await ready();
    const { store } = makeStore();
    store.addOrder('aaaaaaaaaaa', 'Зритель');
    store.clearOrders();
    assert.equal(store.orders.length, 0);
    assert.equal(store.playlist.length, 3);
  });

  test('clearCurrent обнуляет nowPlaying', async () => {
    await ready();
    const { store } = makeStore();
    store.setCurrent(store.pickNext());
    store.clearCurrent();
    assert.equal(store.nowPlaying, null);
  });

  test('payload отдаёт снимок без связей с внутренним состоянием', async () => {
    await ready();
    const { store } = makeStore();
    const p = store.payload();
    p.playlist[0].title = 'испорчено';
    assert.notEqual(store.playlist[0].title, 'испорчено');
  });
});