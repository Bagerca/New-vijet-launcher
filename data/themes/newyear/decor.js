// ФАЙЛ: data/themes/newyear/decor.js
/* ФАЙЛ: data/themes/newyear/decor.js — v2
 * ДЕКОР НОВОГОДНЕЙ ТЕМЫ: рамка вебки + снежные шапки капсул.
 *
 * NEWYEAR_FRAME_DECOR вынесен из data/themes/newyear.js (v7) БЕЗ изменения
 * значений — включая пушистую мишуру (подшёрсток, завитые нити, канитель, иней).
 * Геометрия — в системе координат контейнера 1280×720; читает модуль
 * widgets/themes/newyear/frame.js.
 *
 * НОВОЕ В v2 — NEWYEAR_PILL_SNOW: снежная шапка на капсулах таймера эфира
 * (uptime) и шкалы цели (goal). Капсулы — белые «пилюли» 280×46 и 380×46
 * со скруглением 12px; шапка садится на верхнюю кромку, чуть заходит внутрь
 * (overlap) и стекает языками по краям. Значения подобраны так, чтобы снег
 * НЕ перекрывал контент: он живёт выше капсулы и ниже слоя .up-content /
 * .goal-content, а флаг «ТЕСТ» шкалы рисуется поверх шапки.
 *
 * Конфиг этот модуль не трогает: декор расширяется независимо от цветовых
 * модификаторов (modifiers.js).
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
    /* Габариты и позиции — прежние: раскладка рамки не затрагивается. */
    width: 84,
    height: 680,
    offset: -40,
    top: 40,
    spineX: 34,
    /* Плотность и силуэт: пышнее, но в тех же границах холста. */
    clusters: 30,
    strandsPerCluster: 14,
    length: [18, 52],
    fan: 66,
    ropeWidth: 10,
    /* Четыре слоя глубины: тень → тёмная хвоя → средняя → яркая. */
    deep: ['#031a0d', '#052412'],
    under: ['#07301a', '#0b3d20'],
    mid: ['#155e2f', '#1f8a43', '#2aa356'],
    hi: ['#3fd06e', '#7ef2a8', '#c9ffe0', '#eafff3'],
    /* Порядок слоёв внутри кисти: ярких волос больше, тень держит объём. */
    layerMix: ['deep', 'under', 'mid', 'mid', 'hi', 'hi', 'hi'],
    /* Пуховая подложка: широкие полупрозрачные штрихи, без SVG-фильтров. */
    down: {
      perCluster: 3,
      width: [6, 9],
      length: [10, 22],
      opacity: 0.12
    },
    /* Золотая канитель: ~12% нитей, цвета колпачков гирлянды. */
    foil: [GOLD_CAP, GOLD_CAP_HI],
    foilShare: 0.12,
    /* Иней: белые точки на кончиках части ярких нитей. */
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
 *
 * Система координат холста: линия `base` — верхняя кромка капсулы.
 * Шапка поднимается выше неё на cornerRise + cornerRadius + высоту бугорка,
 * заходит внутрь на `overlap` (чтобы не было шва) и стекает языками на `tail`.
 *
 * Холст шире капсулы на 2×pad — там живут языки и падающие снежинки.
 * Всё, что выше base, находится НАД капсулой и не перекрывает её контент.
 */
export const NEWYEAR_PILL_SNOW = {
  pad: 12,
  height: 36,
  base: 22,
  overlap: 4,
  overhang: 5,
  cornerRise: 4,
  cornerRadius: 10,
  tail: 8,
  bumpsPer100: 4,
  minH: 2.5,
  maxH: 6,
  color: '#ffffff',
  shade: '#cfe6ff',
  sparkles: 3,
  sparkleSeconds: 3.2,
  flakes: 2,
  flakeSeconds: 7,
  pills: {
    uptime: { width: 280, seed: 20261226 },
    goal: { width: 380, seed: 31122026 }
  }
};