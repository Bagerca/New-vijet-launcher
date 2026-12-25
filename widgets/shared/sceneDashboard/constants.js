// ФАЙЛ: widgets/shared/sceneDashboard/constants.js
/* ФАЙЛ: widgets/shared/sceneDashboard/constants.js — v1
* ДАННЫЕ ФАБРИКИ ЭКРАНОВ СЦЕН. Тайминги, геометрия стенда, CSS-манифест
* и дескрипторы двух экранов (start / end).
*
* Вынесено из sceneDashboard.js v2 без изменений значений.
* KINDS ссылается на нормализаторы и пресеты из ../sceneScreens.js —
* это данные-дескрипторы, а не логика: ветвление по kind остаётся
* в template/controls/status (шаг 2 плана, если будет утверждён).
*/
import {
START_DEFAULTS, END_DEFAULTS,
TEXT_PRESETS_START, TEXT_PRESETS_END,
COMMANDS_START, COMMANDS_END,
normalizeStart, normalizeEnd, startOf, endOf
} from '../sceneScreens.js';

export const RELOAD_GRACE_MS = 9000;
export const CARD_ZOOM = 1.45;
export const CARD_DX = 230;

export const CSS_VERSION = 'v1';
export const CSS_TIMEOUT = 3000;

/* ВАЖНО: href — от КОРНЯ приложения, не от модуля.
   Линки инжектятся в <head> SPA (index.html в корне), поэтому переезд
   JS в подпапку эти строки НЕ меняет. */
export const CSS_FILES = [
{ id: 'sc-css-base', href: `widgets/shared/sceneDashboard/styles/base.css?${CSS_VERSION}` },
{ id: 'sc-css-stage', href: `widgets/shared/sceneDashboard/styles/stage.css?${CSS_VERSION}` },
{ id: 'sc-css-panels', href: `widgets/shared/sceneDashboard/styles/panels.css?${CSS_VERSION}` }
];

export const KINDS = {
start: {
id: 'startscreen', title: 'Экран начала', icon: 'power',
stateAction: 'STARTSCREEN_STATE', requestAction: 'STARTSCREEN_REQUEST_STATE',
testAction: 'STARTSCREEN_TEST', testLabel: 'Проиграть появление',
widgetPath: 'widgets/startscreen/index.html',
defaults: START_DEFAULTS, commands: COMMANDS_START, presets: TEXT_PRESETS_START,
normalize: normalizeStart, confOf: startOf
},
end: {
id: 'endscreen', title: 'Экран завершения', icon: 'target',
stateAction: 'ENDSCREEN_STATE', requestAction: 'ENDSCREEN_REQUEST_STATE',
testAction: 'ENDSCREEN_TEST', testLabel: 'Проиграть появление',
widgetPath: 'widgets/endscreen/index.html',
defaults: END_DEFAULTS, commands: COMMANDS_END, presets: TEXT_PRESETS_END,
normalize: normalizeEnd, confOf: endOf
}
};