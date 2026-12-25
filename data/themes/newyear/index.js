// ФАЙЛ: data/themes/newyear/index.js
/* ФАЙЛ: data/themes/newyear/index.js — v2
 * НОВОГОДНЯЯ ТЕМА: КОРЕНЬ КОМПОЗИЦИИ (публичный API).
 *
 * Модульная карта темы — каждый файл расширяется независимо:
 *   colors.js    — идентичность (id/off/title) и цветовые атомы;
 *   modifiers.js — РЕЕСТР цветовых модификаторов + версия палитры
 *                  (точка расширения: новый модификатор = одна запись);
 *   scene.js     — токены праздничного фона сцен;
 *   decor.js     — геометрия декора: рамка (гирлянда, мишура, снег)
 *                  и снежные шапки капсул (NEWYEAR_PILL_SNOW);
 *   patch.js     — сборка палитры из реестра + патч-алгебра применения/отката.
 *
 * Внешний путь импорта сохранён баррелем data/themes/newyear.js —
 * потребители (themeManager, widgets/themes/newyear/*) не меняются.
 */
export { NEWYEAR_ID, NEWYEAR_OFF, NEWYEAR_TITLE, NEWYEAR_COLORS } from './colors.js';
export { COLOR_MODIFIERS, NEWYEAR_PALETTE_VERSION } from './modifiers.js';
export { NEWYEAR_SCENE } from './scene.js';
export { NEWYEAR_FRAME_DECOR, NEWYEAR_PILL_SNOW } from './decor.js';
export {
  NEWYEAR_PALETTE,
  NEWYEAR_FALLBACK,
  isNewYear,
  collectSnapshot,
  buildApplyPatch,
  buildRestorePatch
} from './patch.js';