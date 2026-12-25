// ФАЙЛ: tests/hardware.test.js
/* ФАЙЛ: tests/hardware.test.js — v1.3
* ЖЕЛЕЗО СТРИМЕРА: манифест devices + математика геометрии вебки.
*
* Что защищаем:
*  • секция devices загружена: цепочка микро (8 фильтров из живого экспорта),
*    громкости −8.66 / −11.36 dB, viewport рамки в ЦЕНТРЕ источника 1400×850;
*  • золотые строки раскладки: вебка «Общение» x1327/ct7, «Игра» ниже заглушки;
*  • фактический размер == baseline → трансформ один-в-один из манифеста;
*  • другое разрешение (16:9 / 4:3) → cover-fit: проём рамки перекрыт целиком,
*    излишек не больше бортика (углы камеры скрыты под скруглённым кольцом);
*  • РЕГРЕССИЯ «вебка торчит»: cam 1280×960 при baseline 1280×720 НЕ должен
*    возвращать золотую строку — только cover-fit с центральным кропом;
*  • РЕГРЕССИЯ «верх рамки обрезается»: контейнер центрирован в источнике,
*    запас сверху покрывает новогодний декор, а проёмы «Общения» и «Игры»
*    после компенсации позиции не сместились ни на пиксель;
*  • зеркало (scaleX < 0) сохраняется; невалидная камера → золотой fallback;
*  • resolveWebcamSize без соединения отдаёт fallback, а не падает.
*
* НОВОЕ В v1.3: заглушка поднята выше ВСЕХ виджетов пака (pack-manifest v4).
* На «Игре» вебка теперь i2, заглушка i12 — инвариант приватности сохранён,
* точные индексы приведены к новой раскладке.
*
* Запуск: npm test
*/
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const layout = require('../backend/obs/layout');
const hardware = require('../backend/obs/hardware');
const SCENE_TALK = '🗣 [Сцена] Общение';
const SCENE_GAME = '🎮 [Сцена] Игра';

function rowOf(scene, ref) {
  return (layout.SCENE_LAYOUT[scene] || []).find(r => r.ref === ref) || null;
}

/** Проём рамки в координатах сцены — независимый пересчёт из манифеста. */
function openingOf(scene) {
  const vp = layout.FRAME_VIEWPORT;
  const fr = rowOf(scene, 'widget:frame');
  assert.ok(vp && fr, 'viewport и строка рамки должны быть в манифесте');
  const fsx = Math.abs(fr.sx), fsy = Math.abs(fr.sy);
  const left = fr.x + (vp.x + vp.border) * fsx;
  const top = fr.y + (vp.y + vp.border) * fsy;
  return {
    left, top,
    right: left + (vp.w - 2 * vp.border) * fsx,
    bottom: top + (vp.h - 2 * vp.border) * fsy,
    borderX: vp.border * fsx,
    borderY: vp.border * fsy
  };
}

function near(actual, expected, label, eps = 0.02) {
  assert.ok(Math.abs(actual - expected) < eps, `${label}: ${actual} ≠ ${expected}`);
}

/** Видимый прямоугольник трансформированной камеры (зеркало: positionX = правый край). */
function visibleRect(tr, cam) {
  const w = (cam.width - tr.cropLeft - tr.cropRight) * Math.abs(tr.scaleX);
  const h = (cam.height - tr.cropTop - tr.cropBottom) * Math.abs(tr.scaleY);
  const right = tr.scaleX < 0 ? tr.positionX : tr.positionX + w;
  const left = tr.scaleX < 0 ? tr.positionX - w : tr.positionX;
  const bottom = tr.scaleY < 0 ? tr.positionY : tr.positionY + h;
  const top = tr.scaleY < 0 ? tr.positionY - h : tr.positionY;
  return { left, top, right, bottom };
}

function assertCoversOpening(rect, opening, label) {
  const EPS = 1.0; // субпиксельные округления кропа
  assert.ok(rect.left <= opening.left + 0.01, `${label}: левый край не перекрыт (${rect.left} > ${opening.left})`);
  assert.ok(rect.top <= opening.top + 0.01, `${label}: верх не перекрыт (${rect.top} > ${opening.top})`);
  assert.ok(rect.right >= opening.right - 0.01, `${label}: правый край не перекрыт (${rect.right} < ${opening.right})`);
  assert.ok(rect.bottom >= opening.bottom - EPS, `${label}: низ не перекрыт (${rect.bottom} < ${opening.bottom})`);
  // Излишек прячется под бортик — квадратные углы камеры не видны.
  assert.ok(opening.left - rect.left <= opening.borderX + EPS, `${label}: слева торчит больше бортика`);
  assert.ok(opening.top - rect.top <= opening.borderY + EPS, `${label}: сверху торчит больше бортика`);
  assert.ok(rect.right - opening.right <= opening.borderX + EPS, `${label}: справа торчит больше бортика`);
  assert.ok(rect.bottom - opening.bottom <= opening.borderY + EPS, `${label}: снизу торчит больше бортика`);
}

describe('hardware: манифест devices', () => {
  test('секция devices загружена и нормализована', () => {
    assert.equal(layout.isReady(), true, 'манифест: ' + layout.getStatus().error);
    assert.ok(layout.DEVICES, 'DEVICES отсутствует');
    for (const key of ['mic', 'desktop', 'webcam', 'screen']) {
      assert.ok(layout.DEVICES[key], 'нет устройства ' + key);
      assert.ok(layout.DEVICES[key].name && layout.DEVICES[key].kind);
    }
  });
  test('цепочка микро: 8 фильтров живого экспорта в правильном порядке', () => {
    const f = layout.DEVICES.mic.filters;
    assert.equal(f.length, 8);
    assert.deepEqual(f.map(x => x.kind), [
      'noise_suppress_filter_v2', 'noise_gate_filter', 'gain_filter', 'expander_filter',
      'compressor_filter', 'limiter_filter', 'basic_eq_filter', 'upward_compressor_filter'
    ]);
    assert.deepEqual(f[1].settings, { close_threshold: -58, open_threshold: -50 });
    assert.deepEqual(f[4].settings, { output_gain: 30, ratio: 10.5, threshold: -12 });
    assert.deepEqual(f[6].settings, { low: -7, mid: 1 });
    assert.ok(f.every(x => x.enabled === true));
  });
  test('громкости эталона: микро −8.66 dB, звук системы −11.36 dB', () => {
    assert.equal(layout.DEVICES.mic.volumeDb, -8.66);
    assert.equal(layout.DEVICES.desktop.volumeDb, -11.36);
    assert.equal(layout.DEVICES.mic.mute, false);
  });
  test('viewport рамки: контейнер 1280×720 по центру источника — (60,65), борт 12', () => {
    assert.deepEqual(layout.FRAME_VIEWPORT, { x: 60, y: 65, w: 1280, h: 720, border: 12, radius: 24 });
  });
  test('разрешение вебки: baseline 1280×720, preferred начинается с него', () => {
    const r = layout.DEVICES.webcam.resolution;
    assert.deepEqual(r.baseline, { width: 1280, height: 720 });
    assert.deepEqual(r.preferred[0], { width: 1280, height: 720 });
    assert.equal(layout.DEVICES.webcam.fit.bleed, 2);
  });
  test('золотые строки: «Общение» x1327 ct7 без нижнего кропа', () => {
    const row = rowOf(SCENE_TALK, 'device:webcam');
    assert.ok(row);
    assert.equal(row.x, 1327);
    assert.equal(row.y, 152);
    assert.equal(row.sx, -0.982);
    assert.equal(row.sy, 0.982);
    assert.equal(row.crop.top, 7);
    assert.equal(row.crop.bottom, 0);
  });
  test('РЕГРЕССИЯ приватности: на «Игре» вебка (i2) лежит НИЖЕ заглушки (i12)', () => {
    const cam = rowOf(SCENE_GAME, 'device:webcam');
    const blur = rowOf(SCENE_GAME, 'widget:blur');
    assert.ok(cam && blur);
    assert.equal(cam.index, 2);
    assert.equal(blur.index, 12);
    assert.ok(cam.index < blur.index, 'заглушка должна накрывать камеру');
  });
  test('РЕГРЕССИЯ приватности: на «Общении» заглушка выше камеры и рамки', () => {
    const cam = rowOf(SCENE_TALK, 'device:webcam');
    const frame = rowOf(SCENE_TALK, 'widget:frame');
    const blur = rowOf(SCENE_TALK, 'widget:blur');
    assert.ok(cam && frame && blur);
    assert.ok(cam.index < frame.index, 'рамка должна лежать выше камеры');
    assert.ok(frame.index < blur.index, 'заглушка должна накрывать и рамку');
  });
});

describe('hardware: parseResolution', () => {
  test('строка "WxH" и объект', () => {
    assert.deepEqual(hardware.parseResolution('1280x720'), { width: 1280, height: 720 });
    assert.deepEqual(hardware.parseResolution('1920×1080'), { width: 1920, height: 1080 });
    assert.deepEqual(hardware.parseResolution({ width: 640, height: 480 }), { width: 640, height: 480 });
  });
  test('мусор → null', () => {
    for (const bad of ['', null, undefined, 'auto', '0x720', '1280x', {}]) {
      assert.equal(hardware.parseResolution(bad), null);
    }
  });
});

describe('hardware: detectHardware', () => {
  test('классификация по unversionedInputKind', () => {
    const hw = hardware.detectHardware([
      { inputName: 'микро', unversionedInputKind: 'wasapi_input_capture' },
      { inputName: 'Захват выходного аудиопотока', inputKind: 'wasapi_output_capture' },
      { inputName: 'Устройство захвата видео', unversionedInputKind: 'dshow_input' },
      { inputName: 'Захват экрана', unversionedInputKind: 'monitor_capture' },
      { inputName: 'Виджет: Чат Twitch', unversionedInputKind: 'browser_source' }
    ]);
    assert.deepEqual(hw.mics, ['микро']);
    assert.deepEqual(hw.desktops, ['Захват выходного аудиопотока']);
    assert.deepEqual(hw.webcams, ['Устройство захвата видео']);
    assert.deepEqual(hw.screens, ['Захват экрана']);
  });
  test('пустой вход не падает', () => {
    const hw = hardware.detectHardware(null);
    assert.deepEqual(hw, { mics: [], desktops: [], webcams: [], screens: [] });
  });
});

describe('hardware: геометрия вебки', () => {
  const baseline = { width: 1280, height: 720 };
  test('фактический размер == baseline → золотая строка один-в-один («Общение»)', () => {
    const tr = hardware.webcamRowTransform(SCENE_TALK, rowOf(SCENE_TALK, 'device:webcam'), baseline);
    assert.equal(tr.computed, false);
    assert.equal(tr.positionX, 1327);
    assert.equal(tr.positionY, 152);
    assert.equal(tr.scaleX, -0.982);
    assert.equal(tr.scaleY, 0.982);
    assert.equal(tr.cropTop, 7);
    assert.equal(tr.cropBottom, 0);
  });
  test('фактический размер == baseline → золотая строка «Игра» (анизотропный масштаб сохранён)', () => {
    const tr = hardware.webcamRowTransform(SCENE_GAME, rowOf(SCENE_GAME, 'device:webcam'), baseline);
    assert.equal(tr.computed, false);
    assert.equal(tr.positionX, 372);
    assert.equal(tr.scaleX, -0.277);
    assert.equal(tr.scaleY, 0.276);
    assert.equal(tr.cropTop, 18);
    assert.equal(tr.cropRight, 4);
  });
  test('регрессия эталона: проём «Общения» = (72,152)–(1328,848)', () => {
    const o = openingOf(SCENE_TALK);
    assert.equal(o.left, 72);
    assert.equal(o.top, 152);
    assert.equal(o.right, 1328);
    assert.equal(o.bottom, 848);
  });
  test('1920×1080 на «Общении»: проём перекрыт, излишек под бортиком, зеркало сохранено', () => {
    const cam = { width: 1920, height: 1080 };
    const tr = hardware.webcamRowTransform(SCENE_TALK, rowOf(SCENE_TALK, 'device:webcam'), cam);
    assert.equal(tr.computed, true);
    assert.ok(tr.scaleX < 0, 'зеркало обязательно');
    assert.ok(tr.cropTop + tr.cropBottom > 0, 'вертикальный кроп обязателен');
    assertCoversOpening(visibleRect(tr, cam), openingOf(SCENE_TALK), 'Общение 1080p');
  });
  test('4:3 камера 1280×960: центральный кроп, проём перекрыт', () => {
    const cam = { width: 1280, height: 960 };
    const tr = hardware.webcamRowTransform(SCENE_TALK, rowOf(SCENE_TALK, 'device:webcam'), cam);
    assert.equal(tr.computed, true);
    assert.ok(tr.cropTop > 100 && tr.cropBottom > 100, 'ожидался большой симметричный кроп 4:3');
    assert.ok(Math.abs(tr.cropTop - tr.cropBottom) <= 1, 'кроп центрирован');
    assertCoversOpening(visibleRect(tr, cam), openingOf(SCENE_TALK), 'Общение 4:3');
  });
  test('1920×1080 на «Игре» (рамка 0.28): проём перекрыт, напуск масштабируется', () => {
    const cam = { width: 1920, height: 1080 };
    const tr = hardware.webcamRowTransform(SCENE_GAME, rowOf(SCENE_GAME, 'device:webcam'), cam);
    assert.equal(tr.computed, true);
    assert.ok(tr.scaleX < 0);
    assertCoversOpening(visibleRect(tr, cam), openingOf(SCENE_GAME), 'Игра 1080p');
  });
  test('невалидная камера / нет viewport → золотой fallback без падения', () => {
    const row = rowOf(SCENE_TALK, 'device:webcam');
    for (const cam of [null, { width: 0, height: 0 }, { width: -1, height: 720 }]) {
      const tr = hardware.webcamRowTransform(SCENE_TALK, row, cam);
      assert.equal(tr.computed, false);
      assert.equal(tr.positionX, 1327);
    }
    const tr = hardware.computeWebcamTransform({
      row, frameRow: rowOf(SCENE_TALK, 'widget:frame'), viewport: null,
      cam: { width: 1920, height: 1080 }, baseline, bleed: 2
    });
    assert.equal(tr.computed, false);
  });
});

describe('hardware: РЕГРЕССИЯ «вебка торчит из рамки» (факт ≠ запрошенное)', () => {
  const baseline = { width: 1280, height: 720 };
  test('cam 1280×960 при baseline 1280×720 НЕ возвращает золотую строку', () => {
    const row = rowOf(SCENE_TALK, 'device:webcam');
    const tr = hardware.computeWebcamTransform({
      row, frameRow: rowOf(SCENE_TALK, 'widget:frame'),
      viewport: layout.FRAME_VIEWPORT,
      cam: { width: 1280, height: 960 }, baseline, bleed: 2
    });
    assert.equal(tr.computed, true, '4:3 при baseline 16:9 обязан идти в cover-fit, не в golden');
    assert.ok(tr.cropTop > 100, 'вертикальный кроп обязателен');
    assertCoversOpening(visibleRect(tr, { width: 1280, height: 960 }), openingOf(SCENE_TALK), 'факт 960');
  });
  test('golden только при точном совпадении факта и baseline', () => {
    const row = rowOf(SCENE_TALK, 'device:webcam');
    const same = hardware.computeWebcamTransform({
      row, frameRow: rowOf(SCENE_TALK, 'widget:frame'),
      viewport: layout.FRAME_VIEWPORT, cam: { width: 1280, height: 720 }, baseline, bleed: 2
    });
    assert.equal(same.computed, false);
    const diff = hardware.computeWebcamTransform({
      row, frameRow: rowOf(SCENE_TALK, 'widget:frame'),
      viewport: layout.FRAME_VIEWPORT, cam: { width: 1280, height: 721 }, baseline, bleed: 2
    });
    assert.equal(diff.computed, true, 'даже +1px по высоте — уже не baseline');
  });
  test('readWebcamSize / resolveWebcamSize экспортированы', () => {
    assert.equal(typeof hardware.readWebcamSize, 'function');
    assert.equal(typeof hardware.resolveWebcamSize, 'function');
  });
  test('resolveWebcamSize без соединения отдаёт fallback, не падает', async () => {
    const fb = { width: 640, height: 480 };
    assert.deepEqual(await hardware.resolveWebcamSize([], 'CAM', fb), fb);
    assert.deepEqual(await hardware.resolveWebcamSize([SCENE_TALK, SCENE_GAME], 'CAM', fb), fb);
    assert.equal(await hardware.resolveWebcamSize([], 'CAM', null), null);
  });
});

describe('hardware: РЕГРЕССИЯ «верхушка рамки обрезается в OBS»', () => {
  const frame = layout.WIDGET_BY_ID.frame;
  const vp = layout.FRAME_VIEWPORT;
  /** Декор темы уходит выше контейнера: снег −24px, хвойные искры углов −43px. */
  const DECOR_REACH = 44;
  test('источник рамки 1400×850, контейнер 1280×720', () => {
    assert.ok(frame, 'в манифесте нет виджета frame');
    assert.equal(frame.w, 1400);
    assert.equal(frame.h, 850);
    assert.equal(vp.w, 1280);
    assert.equal(vp.h, 720);
  });
  test('контейнер центрирован в источнике: поля 60 по X и 65 по Y', () => {
    assert.equal(vp.x, Math.round((frame.w - vp.w) / 2));
    assert.equal(vp.y, Math.round((frame.h - vp.h) / 2));
    assert.equal(vp.x, 60);
    assert.equal(vp.y, 65);
  });
  test('запас сверху покрывает новогодний декор', () => {
    assert.ok(vp.y >= DECOR_REACH,
      `сверху всего ${vp.y}px — снег и гирлянда снова обрежутся (нужно ≥ ${DECOR_REACH})`);
  });
  test('запас снизу покрывает лису и мишуру', () => {
    const bottom = frame.h - vp.y - vp.h;
    assert.ok(bottom >= DECOR_REACH, `снизу всего ${bottom}px — лиса обрежется`);
  });
  test('позиция рамки компенсирована: «Общение» y=75, «Игра» y=140.8', () => {
    const talk = rowOf(SCENE_TALK, 'widget:frame');
    const game = rowOf(SCENE_GAME, 'widget:frame');
    assert.ok(talk && game);
    assert.equal(talk.y, 75);
    near(game.y, 140.8, 'Игра widget:frame.y', 0.001);
    assert.equal(talk.sy, 1);
    assert.equal(game.sy, 0.28);
  });
  test('компенсация: проём «Общения» остался (72,152)–(1328,848)', () => {
    const o = openingOf(SCENE_TALK);
    near(o.left, 72, 'Общение left');
    near(o.top, 152, 'Общение top');
    near(o.right, 1328, 'Общение right');
    near(o.bottom, 848, 'Общение bottom');
  });
  test('компенсация: проём «Игры» остался (20.16,162.36)–(371.84,357.24)', () => {
    const o = openingOf(SCENE_GAME);
    near(o.left, 20.16, 'Игра left');
    near(o.top, 162.36, 'Игра top');
    near(o.right, 371.84, 'Игра right');
    near(o.bottom, 357.24, 'Игра bottom');
  });
  test('сумма frameRow + viewport инвариантна: проём не зависит от центровки', () => {
    // Инвариант, на котором держится вся компенсация: сдвиг viewport на N
    // обязан гаситься сдвигом строки на N * scale.
    for (const scene of [SCENE_TALK, SCENE_GAME]) {
      const fr = rowOf(scene, 'widget:frame');
      const sy = Math.abs(fr.sy);
      const shifted = hardware.computeWebcamTransform({
        row: rowOf(scene, 'device:webcam'),
        frameRow: { ...fr, y: fr.y - 10 * sy },
        viewport: { ...vp, y: vp.y + 10 },
        cam: { width: 1920, height: 1080 },
        baseline: { width: 1280, height: 720 },
        bleed: 2
      });
      const base = hardware.webcamRowTransform(scene, rowOf(scene, 'device:webcam'), { width: 1920, height: 1080 });
      near(shifted.positionY, base.positionY, `${scene}: позиция вебки после сдвига viewport`);
      near(shifted.positionX, base.positionX, `${scene}: позиция вебки по X`);
    }
  });
});