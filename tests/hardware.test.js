/* ФАЙЛ: tests/hardware.test.js — v1.1
* ЖЕЛЕЗО СТРИМЕРА: манифест devices + математика геометрии вебки.
*
* Что защищаем:
*  • секция devices загружена: цепочка микро (8 фильтров из живого экспорта),
*    громкости −8.66 / −11.36 dB, viewport рамки (60,0,1280×720, борт 12);
*  • золотые строки раскладки: вебка «Общение» x1327/ct7, «Игра» i3 НИЖЕ blur i4;
*  • фактический размер == baseline → трансформ один-в-один из манифеста;
*  • другое разрешение (16:9 / 4:3) → cover-fit: проём рамки перекрыт целиком,
*    излишек не больше бортика (углы камеры скрыты под скруглённым кольцом);
*  • РЕГРЕССИЯ «вебка торчит»: cam 1280×960 при baseline 1280×720 НЕ должен
*    возвращать золотую строку — только cover-fit с центральным кропом;
*  • зеркало (scaleX < 0) сохраняется; невалидная камера → золотой fallback;
*  • resolveWebcamSize без соединения отдаёт fallback, а не падает.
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

  test('viewport рамки: контейнер 1280×720 на (60,0), борт 12', () => {
    assert.deepEqual(layout.FRAME_VIEWPORT, { x: 60, y: 0, w: 1280, h: 720, border: 12, radius: 24 });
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

  test('РЕГРЕССИЯ приватности: на «Игре» вебка (i3) лежит НИЖЕ blur (i4)', () => {
    const cam = rowOf(SCENE_GAME, 'device:webcam');
    const blur = rowOf(SCENE_GAME, 'widget:blur');
    assert.ok(cam && blur);
    assert.equal(cam.index, 3);
    assert.equal(blur.index, 4);
    assert.ok(cam.index < blur.index, 'заглушка должна накрывать камеру');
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