// ФАЙЛ: data/themes/newyear/modifiers.js
/* ФАЙЛ: data/themes/newyear/modifiers.js — v1
 * РЕЕСТР ЦВЕТОВЫХ МОДИФИКАТОРОВ НОВОГОДНЕЙ ТЕМЫ.
 *
 * Модификатор — атомарная единица расширения: группа путей конфига,
 * которые тема перекрашивает одним патчем. Реестр — ЕДИНСТВЕННОЕ место,
 * где объявляются перекрашиваемые пути: NEWYEAR_PALETTE и NEWYEAR_FALLBACK
 * собираются из него в patch.js, дублировать пути больше нигде не нужно.
 *
 * ДОБАВИЛ НОВЫЙ МОДИФИКАТОР?
 *   1. Допиши объект в COLOR_MODIFIERS: { id, title, note?, targets }.
 *      Каждый target:
 *        path     — точечный путь конфига ('widgets.uptime.accentColor');
 *        color    — новогодний цвет из NEWYEAR_COLORS (или свой hex #rrggbb);
 *        fallback — фирменный дефолт манифеста: вернётся при откате,
 *                   если снимок прежних цветов потерян.
 *   2. Подними NEWYEAR_PALETTE_VERSION на +1.
 *   themeManager сам ОДИН РАЗ до-применит патч к уже активной теме
 *   (сравнение версий в config.theme.paletteVersion) — стримеру не нужно
 *   выключать и включать тему. Ручные правки после этого не затираются.
 *
 * Соседние модули темы расширяются независимо и конфиг не трогают:
 *   scene.js — токены праздничного фона сцен;
 *   decor.js — геометрия декора рамки (гирлянда, мишура, снег).
 *
 * ВЕРСИЯ 2 ПАЛИТРЫ: добавлен модификатор uptime — таймер эфира получает
 * КРАСНЫЙ фона сцен (NEWYEAR_SCENE.red), как шкала подписчиков получает
 * ЗЕЛЁНЫЙ (NEWYEAR_SCENE.green). Оба цвета — ровно цвета праздничного поля.
 */
import { NEWYEAR_COLORS } from './colors.js';

/** Версия набора модификаторов. +1 при каждом добавлении/изменении записи. */
export const NEWYEAR_PALETTE_VERSION = 2;

export const COLOR_MODIFIERS = [
  {
    id: 'frame',
    title: 'Рамка вебки',
    note: 'Градиент бортика: хвоя + новогодний красный.',
    targets: [
      { path: 'widgets.frame.color1', color: NEWYEAR_COLORS.green, fallback: '#00ff66' },
      { path: 'widgets.frame.color2', color: NEWYEAR_COLORS.red, fallback: '#ff007f' }
    ]
  },
  {
    id: 'scenes',
    title: 'Экраны сцен',
    note: 'Акценты «Начала» и «Конца»: розовый → красный, зелёный → хвойный.',
    targets: [
      { path: 'widgets.startscreen.accentPink', color: NEWYEAR_COLORS.red, fallback: '#ff007f' },
      { path: 'widgets.startscreen.accentGreen', color: NEWYEAR_COLORS.green, fallback: '#00ff66' },
      { path: 'widgets.endscreen.accentPink', color: NEWYEAR_COLORS.red, fallback: '#ff007f' },
      { path: 'widgets.endscreen.accentGreen', color: NEWYEAR_COLORS.green, fallback: '#00ff66' }
    ]
  },
  {
    id: 'goal',
    title: 'Шкала подписчиков',
    note: 'Зелёный фона сцен (NEWYEAR_SCENE.green): шкала растёт «из хвои».',
    targets: [
      { path: 'widgets.goal.goalColor', color: NEWYEAR_COLORS.green, fallback: '#00ff66' }
    ]
  },
  {
    id: 'uptime',
    title: 'Таймер трансляции',
    note: 'Красный фона сцен (NEWYEAR_SCENE.red): капсула эфира в цвет праздничного поля.',
    targets: [
      { path: 'widgets.uptime.accentColor', color: NEWYEAR_COLORS.red, fallback: '#ff0050' }
    ]
  },
  {
    id: 'ticker',
    title: 'Бегущая строка',
    note: 'Акцент строки — хвойный, как зелёное поле фона.',
    targets: [
      { path: 'widgets.ticker.accentColor', color: NEWYEAR_COLORS.green, fallback: '#00ff66' }
    ]
  },
  {
    id: 'blur',
    title: 'Приватный режим',
    note: 'Неон заглушки — новогодний красный.',
    targets: [
      { path: 'widgets.blur.accentColor', color: NEWYEAR_COLORS.red, fallback: '#ff007f' }
    ]
  },
  {
    id: 'player',
    title: 'Медиаплеер',
    note: 'Акценты плеера — новогодний красный.',
    targets: [
      { path: 'widgets.player.accentColor', color: NEWYEAR_COLORS.red, fallback: '#ff4d85' }
    ]
  },
  {
    id: 'chat',
    title: 'Чат Twitch',
    note: 'Фиксированный акцент чата — новогодний красный (скины с собственной палитрой не затрагиваются).',
    targets: [
      { path: 'widgets.chat.accentColor', color: NEWYEAR_COLORS.red, fallback: '#ff4d85' }
    ]
  }
];

/* Реестр — данные только для чтения: случайная мутация не должна
 * расползаться по патчам. Замораживаем массив, модификаторы и targets. */
COLOR_MODIFIERS.forEach((m) => {
  if (Array.isArray(m.targets)) {
    m.targets.forEach(t => Object.freeze(t));
    Object.freeze(m.targets);
  }
  Object.freeze(m);
});
Object.freeze(COLOR_MODIFIERS);