// ФАЙЛ: data/themes/newyear/colors.js
/* ФАЙЛ: data/themes/newyear/colors.js — v1
 * ИДЕНТИЧНОСТЬ И ЦВЕТОВЫЕ АТОМЫ НОВОГОДНЕЙ ТЕМЫ.
 *
 * Вынесено из data/themes/newyear.js (v7) без изменения значений.
 * Чистый data-модуль: без DOM и без Node API — его читают оба рантайма
 * (браузер через import, Node через dynamic import / vm-загрузчик доктора).
 *
 * СОСТОЯНИЕ ТЕМЫ — ЯВНОЕ: theme.id = 'newyear' | 'off' | ключа нет.
 * Откат возвращает явные строковые значения (без удалений), поэтому
 * одинаково доезжает по WS-патчу, storage-снапшоту и IPC.
 *
 * Палитра «Красный + Зелёный» синхронна с токенами --ny-* в
 * css/themes/newyear.css. Золото — только декор (лампочки гирлянды,
 * бусины мишуры, узел банта); акценты задают красный и зелёный.
 */

export const NEWYEAR_ID = 'newyear';
export const NEWYEAR_OFF = 'off';
export const NEWYEAR_TITLE = 'Новогодняя тема';

/** Палитра «Красный + Зелёный». Синхронна с токенами --ny-* в css/themes/newyear.css. */
export const NEWYEAR_COLORS = {
  red: '#e0243c',         // новогодний красный (замена розового)
  green: '#159a4e',       // хвойно-изумрудный (замена неонового зелёного)
  greenBright: '#3ddc84', // светящаяся хвоя — лампочки и блики
  gold: '#ffc857',        // третий акцент: только декор
  ice: '#4cc9f0',
  snow: '#fff3d6',
  pine: '#0b3d20'
};