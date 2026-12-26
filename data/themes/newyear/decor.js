// ФАЙЛ: data/themes/newyear/decor.js
/* ФАЙЛ: data/themes/newyear/decor.js — v3
 * ДЕКОР НОВОГОДНЕЙ ТЕМЫ: рамка вебки + снежные шапки капсул.
 *
 * NEWYEAR_FRAME_DECOR не менялся — пушистая мишура, гирлянда и снежная
 * шапка рамки сохранены один в один.
 *
 * ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v2 — «СНЕГ НА УГЛАХ ИМЕЕТ ПРОСВЕТЫ»:
 *   NEWYEAR_PILL_SNOW приведён к спеке общего генератора snowCap.js.
 *   Добавлен radius = 12 — радиус скругления капсул таймера и шкалы цели
 *   (#uptime-container / #goal-container → border-radius: 12px).
 *   Нижняя граница шапки теперь обводит угол по этому радиусу, язык
 *   заходит внутрь стекла — тёмный клин у угла устранён.
 *   Палитра снега получила средний и нижний тон для градиента объёма.
 */
import { NEWYEAR_COLORS } from './colors.js';

/** Канитель: пара золотых тонов колпачков. Общая для гирлянды и мишуры. */
const GOLD_CAP = '#c9a24a';
const GOLD_CAP_HI = '#ffe9b0';

export const NEWYEAR_FRAME_DECOR = {
  garland: {
    width: 1280,
    pad: 56,
    height: 150,
    top: -20,
    cornerCenter: 24,
    cornerRadius: 30,
    sideDrop: 46,
    spans: 4,
    bulbsPerSpan: 7,
    sag: 56,
    hang: 15,
    bulbRadius: 8,
    haloRadius: 19,
    blinkSeconds: 2.4,
    staggerSeconds: 0.13,
    wire: '#143d24',
    wireHi: '#3f9a58',
    capColor: GOLD_CAP,
    capHi: GOLD_CAP_HI,
    colors: [
      NEWYEAR_COLORS.red,
      NEWYEAR_COLORS.gold,
      NEWYEAR_COLORS.greenBright,
      NEWYEAR_COLORS.ice,
      NEWYEAR_COLORS.snow
    ],
    micro: { perSpan: 6, radius: 2.3, color: '#fff3d6', seconds: 1.7 },
    corner: {
      scale: 1.05,
      swaySeconds: 5.4,
      firCount: 26,
      firLength: [14, 30],
      firArc: [165, 285],
      berries: 6,
      sparkles: 2,
      baubles: [
        { x: 8, y0: 8, y1: 48, r: 10, color: NEWYEAR_COLORS.gold },
        { x: 25, y0: 5, y1: 30, r: 6.5, color: NEWYEAR_COLORS.red }
      ]
    }
  },
  tinsel: {
    width: 84,
    height: 680,
    offset: -40,
    top: 40,
    spineX: 34,
    clusters: 30,
    strandsPerCluster: 14,
    length: [18, 52],
    fan: 66,
    ropeWidth: 10,
    deep: ['#031a0d', '#052412'],
    under: ['#07301a', '#0b3d20'],
    mid: ['#155e2f', '#1f8a43', '#2aa356'],
    hi: ['#3fd06e', '#7ef2a8', '#c9ffe0', '#eafff3'],
    layerMix: ['deep', 'under', 'mid', 'mid', 'hi', 'hi', 'hi'],
    down: {
      perCluster: 3,
      width: [6, 9],
      length: [10, 22],
      opacity: 0.12
    },
    foil: [GOLD_CAP, GOLD_CAP_HI],
    foilShare: 0.12,
    frost: '#ffffff',
    frostShare: 0.34,
    zones: 7,
    shimmerSeconds: 3.6,
    swaySeconds: 8,
    baubles: [
      NEWYEAR_COLORS.red,
      NEWYEAR_COLORS.gold,
      NEWYEAR_COLORS.greenBright,
      NEWYEAR_COLORS.red,
      NEWYEAR_COLORS.gold
    ],
    baubleRadius: 9,
    baubleSwingSeconds: 5.2,
    beads: 16,
    beadColor: NEWYEAR_COLORS.gold,
    sparkles: 14,
    sparkleSeconds: 2.8
  },
  snow: {
    width: 1280,
    pad: 56,
    height: 90,
    top: -30,
    cornerCenter: 24,
    outerRadius: 38,
    innerRadius: 26,
    base: -14,
    inner: -2,
    tailY: 38,
    tailEnd: 46,
    bumps: 24,
    minH: 4,
    maxH: 10,
    color: '#ffffff',
    shade: '#cfe6ff',
    sparkles: 14,
    sparkleSeconds: 3.4
  }
};

/**
 * СНЕЖНАЯ ШАПКА КАПСУЛ (таймер эфира и шкала цели).
 * Спека для widgets/themes/newyear/snowCap.js — того же генератора,
 * что рисует шапку ротатора соцсетей.
 *
 * radius ОБЯЗАН совпадать с border-radius капсул в widgets/uptime/style.css
 * и widgets/goal/style.css (12px): по нему нижняя граница обходит угол,
 * не оставляя просвета между снегом и стеклом.
 */
export const NEWYEAR_PILL_SNOW = {
  radius: 12,
  rise: 18, over: 8, dip: 4, tail: 8,
  bumpMin: 15, bumpMax: 23,
  peakMin: 8, peakMax: 14,
  valleyMin: 2.5, valleyMax: 5,
  frost: 6,
  color: '#ffffff',
  mid: '#fbfdff',
  bottom: '#e8f0f9',
  shade: '#b9cee4',
  sparkles: 3,
  sparkleSeconds: 3.2,
  flakes: 2,
  flakeSeconds: 7,
  pills: {
    uptime: { width: 280, seed: 20261226 },
    goal: { width: 380, seed: 31122026 }
  }
};