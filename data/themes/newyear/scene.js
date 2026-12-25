// ФАЙЛ: data/themes/newyear/scene.js
/* ФАЙЛ: data/themes/newyear/scene.js — v1
 * ФОН НОВОГОДНИХ СЦЕН («Начало», «Конец», «Общение»).
 *
 * Вынесено из data/themes/newyear.js (v7) без изменения значений.
 * Значения уезжают в CSS-переменные документа модулем
 * widgets/themes/newyear/scene.js, а scene.css собирает из них меш:
 * красное слева/снизу, хвойное справа/сверху, золотой тёплый шов между
 * ними — красный и зелёный не сходятся в грязь.
 *
 * Цвета red/green здесь — тот же источник, что у модификаторов goal/uptime:
 * шкала подписчиков и таймер эфира красятся ровно в цвета этого поля.
 */
import { NEWYEAR_COLORS } from './colors.js';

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