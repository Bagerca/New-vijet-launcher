// ФАЙЛ: tests/layout.test.js
/* ФАЙЛ: tests/layout.test.js — v3 (приватный режим — верхний визуальный слой)
* МАНИФЕСТ РАСКЛАДКИ OBS (backend/obs/layout.js).
*
* Что защищаем:
*  • распознавание «своего» URL: /<id>/ и /widgets/<id>/, чужой порт отвергается;
*  • resolveRef для widget / audio / device;
*  • состав и порядок сцен ровно как в data/pack-manifest.json (14 виджетов);
*  • РЕГРЕССИЯ «чужой виджет на сцене»: endscreen живёт только на «Конце»,
*    bg — только на «Общении»;
*  • РЕГРЕССИЯ «выведенные виджеты»: alerts/shoutout/tts/particles отсутствуют
*    в манифесте и раскладке, а их точные имена экспонированы в RETIRED;
*  • НОВОЕ В v3: заглушка — ВЕРХНИЙ визуальный слой на каждой сцене пака.
*    Приватный режим обязан накрывать всё, включая летящие смайлы.
*    Звук-сцены идут после неё: у аудио нет визуального слоя.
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
    assert.equal(layout.getStatus().widgets, 14);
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
  test('«Начало»: 9 источников, экран начала первый, звук последний', () => {
    const names = layout.sceneSourceNames(SCENE_START, CTX_EMPTY);
    assert.equal(names.length, 9);
    assert.equal(names[0], 'Виджет: Экран Начала');
    assert.equal(names[names.length - 1], layout.SYS_AUDIO_SCENE);
  });
  test('«Общение»: без камеры 14, с камерой 15', () => {
    assert.equal(layout.sceneSourceNames(SCENE_TALK, CTX_EMPTY).length, 14);
    assert.equal(layout.sceneSourceNames(SCENE_TALK, CTX_FULL).length, 15);
  });
  test('«Игра»: без устройств 13, с устройствами 15', () => {
    assert.equal(layout.sceneSourceNames(SCENE_GAME, CTX_EMPTY).length, 13);
    assert.equal(layout.sceneSourceNames(SCENE_GAME, CTX_FULL).length, 15);
  });
  test('«Конец»: 10 источников, экран конца первый', () => {
    const names = layout.sceneSourceNames(SCENE_END, CTX_EMPTY);
    assert.equal(names.length, 10);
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

describe('layout: РЕГРЕССИЯ «приватный режим накрывает всё»', () => {
  const BLUR_REF = 'widget:blur';
  const EMOTES_REF = 'widget:emotes';

  test('заглушка — верхний ВИЗУАЛЬНЫЙ слой на каждой сцене пака', () => {
    for (const scene of layout.PACK_SCENES) {
      const rows = layout.SCENE_LAYOUT[scene] || [];
      const visual = rows.filter(r => !String(r.ref || '').startsWith('audio:'));
      assert.ok(visual.length, `на «${scene}» нет визуальных слоёв`);
      const top = visual[visual.length - 1];
      assert.equal(top.ref, BLUR_REF, `на «${scene}» верхний слой ${top.ref}, ожидался ${BLUR_REF}`);
    }
  });

  test('заглушка выше летящих смайлов на всех сценах', () => {
    for (const scene of layout.PACK_SCENES) {
      const rows = layout.SCENE_LAYOUT[scene] || [];
      const blur = rows.find(r => r.ref === BLUR_REF);
      const emotes = rows.find(r => r.ref === EMOTES_REF);
      assert.ok(blur && emotes, `на «${scene}» нет заглушки или смайлов`);
      assert.ok(blur.index > emotes.index, `на «${scene}» смайлы лежат выше заглушки`);
    }
  });

  test('заглушка выше рамки вебки и счётчика смертей там, где они есть', () => {
    for (const scene of [SCENE_TALK, SCENE_GAME]) {
      const rows = layout.SCENE_LAYOUT[scene] || [];
      const blur = rows.find(r => r.ref === BLUR_REF);
      for (const ref of ['widget:frame', 'widget:deaths', 'widget:chat', 'widget:player']) {
        const row = rows.find(r => r.ref === ref);
        if (!row) continue;
        assert.ok(blur.index > row.index, `на «${scene}» ${ref} лежит выше заглушки`);
      }
    }
  });

  test('порядок «смайлы → заглушка» сохранён в резолвнутом списке имён', () => {
    const blurName = layout.widgetById('blur').name;
    const emotesName = layout.widgetById('emotes').name;
    for (const scene of layout.PACK_SCENES) {
      const names = layout.sceneSourceNames(scene, CTX_FULL);
      const iEmotes = names.indexOf(emotesName);
      const iBlur = names.indexOf(blurName);
      assert.ok(iEmotes >= 0 && iBlur >= 0, `на «${scene}» не найдены смайлы или заглушка`);
      assert.equal(iBlur, iEmotes + 1, `на «${scene}» заглушка не сразу после смайлов`);
    }
  });
});

describe('layout: РЕГРЕССИЯ «выведенные виджеты»', () => {
  const REMOVED = ['alerts', 'shoutout', 'tts', 'particles'];
  test('удалённых виджетов нет в манифесте и раскладке', () => {
    for (const id of REMOVED) {
      assert.equal(layout.widgetById(id), null, 'виджет вернулся в манифест: ' + id);
      for (const scene of layout.PACK_SCENES) {
        const rows = layout.SCENE_LAYOUT[scene] || [];
        assert.equal(rows.some(r => r.ref === 'widget:' + id), false, `${id} вернулся на «${scene}»`);
      }
      assert.equal(layout.parseWidgetUrl(`http://localhost:${PORT}/${id}/index.html`, PORT), null, 'URL удалённого виджета снова распознаётся: ' + id);
    }
  });
  test('retired-список экспонирован для авто-настройки', () => {
    assert.equal(Array.isArray(layout.RETIRED), true);
    assert.equal(layout.RETIRED.length, 4);
    assert.deepEqual(layout.RETIRED.map(r => r.id).sort(), ['alerts', 'particles', 'shoutout', 'tts']);
    for (const r of layout.RETIRED) {
      assert.ok(r.name.startsWith('Виджет: '), 'retired вне namespace: ' + r.name);
      assert.equal(layout.widgetIdByName(r.name), null, 'retired-имя совпало с активным виджетом: ' + r.name);
    }
    assert.equal(layout.getStatus().retired, 4);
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