// ФАЙЛ: data/themes/newyear.js
/* ФАЙЛ: data/themes/newyear.js — v6 (палитра очищена от выведенных виджетов)
* МАНИФЕСТ НОВОГОДНЕЙ ТЕМЫ. Чистый data-модуль: без DOM и без Node API.
* Его читают лаунчер (js/theme/themeManager.js) и модули темы
* (widgets/themes/newyear/frame.js, widgets/themes/newyear/scene.js).
*
* НОВОЕ В v6:
*   Из NEWYEAR_PALETTE и NEWYEAR_FALLBACK убраны пути widgets.particles.color,
*   widgets.particles.color2 и widgets.tts.accentColor — виджеты выведены из пака.
*   Старый снимок отката в localStorage может содержать эти пути: buildRestorePatch
*   обходит только текущую палитру, поэтому лишние ключи просто игнорируются.
*
* ПАЛИТРА ФОНА «КРАСНЫЙ + ЗЕЛЁНЫЙ» (сохранено из v5):
*   розовый → новогодний КРАСНЫЙ, зелёный → ХВОЙНО-ИЗУМРУДНЫЙ.
*   Золото остаётся только как третий акцент декора (лампочки, бусины,
*   узел банта) — оно больше не задаёт фон.
*
*   Одной смены двух переменных фону мало: в widgets/{startscreen,endscreen,bg}
*   зашиты светлые розово-мятные «швы» (--bg-seam-*) и розовые свечения.
*   Поэтому у темы есть собственный модуль сцены (scene.js + scene.css),
*   который рисует праздничный меш: красное слева/снизу, хвойное справа/сверху,
*   золотой тёплый шов между ними — красный и зелёный не сходятся в грязь.
*
* СОСТОЯНИЕ ТЕМЫ — ЯВНОЕ: theme.id = 'newyear' | 'off' | ключа нет.
* Откат возвращает явные строковые значения (без удалений), поэтому одинаково
* доезжает по WS-патчу, storage-снапшоту и IPC.
*/
export const NEWYEAR_ID = 'newyear';
export const NEWYEAR_OFF = 'off';
export const NEWYEAR_TITLE = 'Новогодняя тема';

/** Палитра «Красный + Зелёный». Синхронна с токенами --ny-* в css/themes/newyear.css. */
export const NEWYEAR_COLORS = {
  red: '#e0243c',        // новогодний красный (замена розового)
  green: '#159a4e',      // хвойно-изумрудный (замена неонового зелёного)
  greenBright: '#3ddc84',// светящаяся хвоя — лампочки и блики
  gold: '#ffc857',       // третий акцент: только декор
  ice: '#4cc9f0',
  snow: '#fff3d6',
  pine: '#0b3d20'
};

/** Перекрашиваемые поверхности: путь конфига → новогодний цвет. */
export const NEWYEAR_PALETTE = {
  'widgets.frame.color1': NEWYEAR_COLORS.green,
  'widgets.frame.color2': NEWYEAR_COLORS.red,
  'widgets.startscreen.accentPink': NEWYEAR_COLORS.red,
  'widgets.startscreen.accentGreen': NEWYEAR_COLORS.green,
  'widgets.endscreen.accentPink': NEWYEAR_COLORS.red,
  'widgets.endscreen.accentGreen': NEWYEAR_COLORS.green,
  'widgets.goal.goalColor': NEWYEAR_COLORS.green,
  'widgets.ticker.accentColor': NEWYEAR_COLORS.green,
  'widgets.blur.accentColor': NEWYEAR_COLORS.red,
  'widgets.player.accentColor': NEWYEAR_COLORS.red,
  'widgets.chat.accentColor': NEWYEAR_COLORS.red
};

/** Дефолты для отката, если снимок потерян. */
export const NEWYEAR_FALLBACK = {
  'widgets.frame.color1': '#00ff66',
  'widgets.frame.color2': '#ff007f',
  'widgets.startscreen.accentPink': '#ff007f',
  'widgets.startscreen.accentGreen': '#00ff66',
  'widgets.endscreen.accentPink': '#ff007f',
  'widgets.endscreen.accentGreen': '#00ff66',
  'widgets.goal.goalColor': '#00ff66',
  'widgets.ticker.accentColor': '#00ff66',
  'widgets.blur.accentColor': '#ff007f',
  'widgets.player.accentColor': '#ff4d85',
  'widgets.chat.accentColor': '#ff4d85'
};

/**
* ФОН СЦЕН («Начало», «Конец», «Общение»).
* Значения уезжают в CSS-переменные документа модулем scene.js,
* а scene.css собирает из них меш. Основные файлы виджетов не меняются.
*/
export const NEWYEAR_SCENE = {
  red: NEWYEAR_COLORS.red,
  redSoft: '#ff4a5e',
  green: NEWYEAR_COLORS.green,
  greenSoft: '#2fbf6a',
  gold: '#ffd98a',
  goldSoft: 'rgba(255, 217, 138, 0.45)',
  seamA: '#ffd9c6',
  seamB: '#fff3e0',
  seamC: '#f6f4d2',
  seamD: '#d8f3de',
  vignette: 'rgba(8, 32, 18, 0.30)',
  glowRed: 'rgba(224, 36, 60, 0.34)',
  pulseRed: 'rgba(224, 36, 60, 0.70)',
  pulseGreen: 'rgba(21, 154, 78, 0.70)',
  cardShadow: 'rgba(30, 12, 10, 0.18)',
  cardShadowSoft: 'rgba(30, 12, 10, 0.10)',
  wellTint: 'rgba(224, 36, 60, 0.08)'
};

/**
* ДЕКОР РАМКИ ВЕБКИ. Геометрия — в системе координат контейнера 1280×720.
* Форма не менялась (v4), обновлена только палитра лампочек и шаров.
*/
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
    capColor: '#c9a24a',
    capHi: '#ffe9b0',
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
    clusters: 26,
    strandsPerCluster: 10,
    length: [20, 46],
    fan: 62,
    ropeWidth: 10,
    under: ['#07301a', '#0b3d20'],
    mid: ['#155e2f', '#1f8a43', '#2aa356'],
    hi: ['#3fd06e', '#7ef2a8', '#c9ffe0'],
    zones: 6,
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
    beads: 14,
    beadColor: NEWYEAR_COLORS.gold,
    sparkles: 10,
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

/* ---------------------------------------------------------------- утилиты */
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function splitPath(pathStr) {
  return String(pathStr || '').split('.').filter(Boolean);
}

function getByPath(obj, pathStr) {
  let node = obj;
  for (const key of splitPath(pathStr)) {
    if (!isPlainObject(node)) return undefined;
    node = node[key];
  }
  return node;
}

function setByPath(target, pathStr, value) {
  const parts = splitPath(pathStr);
  if (!parts.length || parts.some(p => UNSAFE.has(p))) return false;
  let node = target;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!isPlainObject(node[parts[i]])) node[parts[i]] = {};
    node = node[parts[i]];
  }
  node[parts[parts.length - 1]] = value;
  return true;
}

/* ---------------------------------------------------------------- публичное */
export function isNewYear(config) {
  return Boolean(
    isPlainObject(config) &&
    isPlainObject(config.theme) &&
    config.theme.id === NEWYEAR_ID
  );
}

export function collectSnapshot(config) {
  const values = {};
  for (const path of Object.keys(NEWYEAR_PALETTE)) {
    const value = getByPath(config, path);
    if (typeof value === 'string' && value) values[path] = value;
  }
  return values;
}

export function buildApplyPatch() {
  const patch = { theme: { id: NEWYEAR_ID, appliedAt: Date.now() } };
  for (const [path, color] of Object.entries(NEWYEAR_PALETTE)) setByPath(patch, path, color);
  return patch;
}

export function buildRestorePatch(values) {
  const snapshot = isPlainObject(values) ? values : {};
  const patch = { theme: { id: NEWYEAR_OFF, appliedAt: Date.now() } };
  for (const path of Object.keys(NEWYEAR_PALETTE)) {
    const saved = snapshot[path];
    const value = (typeof saved === 'string' && saved) ? saved : NEWYEAR_FALLBACK[path];
    setByPath(patch, path, value);
  }
  return patch;
}