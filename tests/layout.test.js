/* ФАЙЛ: tests/layout.test.js — v1
 * МАНИФЕСТ РАСКЛАДКИ OBS (backend/obs/layout.js).
 *
 * Что защищаем:
 *  • распознавание «своего» URL: /<id>/ и /widgets/<id>/, чужой порт отвергается;
 *  • resolveRef для widget / audio / device;
 *  • состав и порядок сцен ровно как в data/pack-manifest.json;
 *  • РЕГРЕССИЯ «чужой виджет на сцене»: endscreen живёт только на «Конец»,
 *    bg — только на «Общении». Именно это ломало сцену «Начало».
 *
 * Запуск: npm test
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const layout = require('../backend/obs/layout');

const PORT = 42069;
const SCENE_START = '🔴 [Сцена] Начало';
const SCENE_TALK = '🗣 [Сцена] Общение';
const SCENE_GAME = '🎮 [Сцена] Игра';
const SCENE_END = '👋 [Сцена] Конец';

const CTX_EMPTY = { webcam: null, screen: null, sysAudio: layout.SYS_AUDIO_SCENE, micAudio: layout.MIC_AUDIO_SCENE };
const CTX_FULL = { webcam: 'CAM', screen: 'DISPLAY', sysAudio: layout.SYS_AUDIO_SCENE, micAudio: layout.MIC_AUDIO_SCENE };

describe('layout: манифест', () => {
  test('манифест загружен', () => {
    assert.equal(layout.isReady(), true, 'ошибка: ' + layout.getStatus().error);
    assert.equal(layout.getStatus().widgets, 18);
    assert.equal(layout.PACK_SCENES.length, 4);
  });

  test('каждый виджет пака размещён хотя бы на одной сцене', () => {
    const ids = Object.keys(layout.WIDGET_BY_ID);
    const homeless = ids.filter(id => !layout.PACK_SCENES.some(
      scene => (layout.SCENE_LAYOUT[scene] || []).some(r => r.ref === 'widget:' + id)
    ));
    assert.deepEqual(homeless, [], 'виджеты без размещения: ' + homeless.join(', '));
  });
});

describe('layout: распознавание URL', () => {
  test('прямой путь /<id>/index.html', () => {
    assert.equal(layout.parseWidgetUrl(`http://localhost:${PORT}/chat/index.html`, PORT), 'chat');
  });

  test('путь с префиксом /widgets/<id>/index.html', () => {
    assert.equal(layout.parseWidgetUrl(`http://localhost:${PORT}/widgets/chat/index.html`, PORT), 'chat');
  });

  test('query-параметры не мешают распознаванию', () => {
    assert.equal(layout.parseWidgetUrl(`http://localhost:${PORT}/player/index.html?preview=1&cb=123`, PORT), 'player');
  });

  test('чужой порт отвергается', () => {
    assert.equal(layout.parseWidgetUrl('http://localhost:9999/chat/index.html', PORT), null);
  });

  test('неизвестный виджет отвергается', () => {
    assert.equal(layout.parseWidgetUrl(`http://localhost:${PORT}/nosuchwidget/index.html`, PORT), null);
  });

  test('мусор вместо URL отвергается', () => {
    for (const bad of ['', null, undefined, 'не ссылка', 'about:blank']) {
      assert.equal(layout.parseWidgetUrl(bad, PORT), null);
    }
  });

  test('sameWidgetUrl различает виджеты и порты', () => {
    assert.equal(layout.sameWidgetUrl(`http://localhost:${PORT}/chat/index.html`, PORT, 'chat'), true);
    assert.equal(layout.sameWidgetUrl(`http://localhost:${PORT}/chat/index.html`, PORT, 'player'), false);
    assert.equal(layout.sameWidgetUrl('http://localhost:1/chat/index.html', PORT, 'chat'), false);
  });

  test('browserUrl строится без nocache, со stamp — с nocache', () => {
    assert.equal(layout.browserUrl('chat', PORT), `http://localhost:${PORT}/chat/index.html`);
    assert.equal(layout.browserUrl('chat', PORT, 42), `http://localhost:${PORT}/chat/index.html?nocache=42`);
    assert.equal(layout.browserUrl('nosuch', PORT), '');
  });
});

describe('layout: resolveRef', () => {
  test('widget → имя источника', () => {
    assert.equal(layout.resolveRef('widget:chat', CTX_EMPTY), 'Виджет: Чат Twitch');
    assert.equal(layout.resolveRef('widget:nosuch', CTX_EMPTY), null);
  });

  test('audio → служебные звук-сцены', () => {
    assert.equal(layout.resolveRef('audio:system', CTX_EMPTY), layout.SYS_AUDIO_SCENE);
    assert.equal(layout.resolveRef('audio:mic', CTX_EMPTY), layout.MIC_AUDIO_SCENE);
  });

  test('device → найденное оборудование или null', () => {
    assert.equal(layout.resolveRef('device:webcam', CTX_EMPTY), null);
    assert.equal(layout.resolveRef('device:webcam', CTX_FULL), 'CAM');
    assert.equal(layout.resolveRef('device:screen', CTX_FULL), 'DISPLAY');
  });
});

describe('layout: состав сцен', () => {
  test('«Начало»: 13 источников, экран начала первый, звук последний', () => {
    const names = layout.sceneSourceNames(SCENE_START, CTX_EMPTY);
    assert.equal(names.length, 13);
    assert.equal(names[0], 'Виджет: Экран Начала');
    assert.equal(names[names.length - 1], layout.SYS_AUDIO_SCENE);
  });

  test('«Общение»: без камеры 18, с камерой 19', () => {
    assert.equal(layout.sceneSourceNames(SCENE_TALK, CTX_EMPTY).length, 18);
    assert.equal(layout.sceneSourceNames(SCENE_TALK, CTX_FULL).length, 19);
  });

  test('«Игра»: без устройств 17, с устройствами 19', () => {
    assert.equal(layout.sceneSourceNames(SCENE_GAME, CTX_EMPTY).length, 17);
    assert.equal(layout.sceneSourceNames(SCENE_GAME, CTX_FULL).length, 19);
  });

  test('«Конец»: 14 источников, экран конца первый', () => {
    const names = layout.sceneSourceNames(SCENE_END, CTX_EMPTY);
    assert.equal(names.length, 14);
    assert.equal(names[0], 'Виджет: Экран Конца');
  });

  test('entryFor отдаёт геометрию из манифеста', () => {
    const row = layout.entryFor(SCENE_START, 'Виджет: Экран Начала', CTX_EMPTY);
    assert.ok(row, 'строка раскладки не найдена');
    assert.equal(row.index, 0);
    assert.equal(row.x, 0);
    assert.equal(row.sx, 1);
    assert.equal(layout.entryFor(SCENE_START, 'Виджет: Чужой', CTX_EMPTY), null);
  });
});

describe('layout: РЕГРЕССИЯ «чужой виджет на сцене»', () => {
  test('Экран Конца НЕ размещён на «Начале»', () => {
    assert.equal(layout.sceneSourceNames(SCENE_START, CTX_FULL).includes('Виджет: Экран Конца'), false);
  });

  test('Экран Конца размещён только на «Конец»', () => {
    const scenes = layout.PACK_SCENES.filter(s => layout.sceneSourceNames(s, CTX_FULL).includes('Виджет: Экран Конца'));
    assert.deepEqual(scenes, [SCENE_END]);
  });

  test('Экран Начала размещён только на «Начале»', () => {
    const scenes = layout.PACK_SCENES.filter(s => layout.sceneSourceNames(s, CTX_FULL).includes('Виджет: Экран Начала'));
    assert.deepEqual(scenes, [SCENE_START]);
  });

  test('Фон Общения размещён только на «Общении»', () => {
    const scenes = layout.PACK_SCENES.filter(s => layout.sceneSourceNames(s, CTX_FULL).includes('Виджет: Фон Общения'));
    assert.deepEqual(scenes, [SCENE_TALK]);
  });

  test('рамка, медиа, смерти и строка не размещены на «Начале»', () => {
    const names = layout.sceneSourceNames(SCENE_START, CTX_FULL);
    for (const n of ['Виджет: Рамка вебки', 'Виджет: Медиа Инфо', 'Виджет: Счетчик смертей', 'Виджет: Бегущая строка']) {
      assert.equal(names.includes(n), false, 'лишний на «Начале»: ' + n);
    }
  });
});

describe('layout: namespace', () => {
  test('isWidgetName узнаёт наши имена', () => {
    assert.equal(layout.isWidgetName('Виджет: Чат Twitch'), true);
    assert.equal(layout.isWidgetName('Виджет: Что-то новое'), true);
    assert.equal(layout.isWidgetName('Захват экрана'), false);
  });

  test('isLayerName узнаёт слои и не путает их с виджетами', () => {
    assert.equal(layout.isLayerName(layout.LAYER_PREFIX + 'Начало'), true);
    assert.equal(layout.isLayerName('Виджет: Чат Twitch'), false);
  });
});