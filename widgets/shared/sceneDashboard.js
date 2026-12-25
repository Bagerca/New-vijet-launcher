// ФАЙЛ: widgets/shared/sceneDashboard.js
/* ФАЙЛ: widgets/shared/sceneDashboard.js — v2 (БАRРЕЛЬ)
* Фабрика дашбордов экранов сцен разложена по обязанностям:
*   sceneDashboard/constants.js — тайминги, геометрия стенда, CSS, KINDS;
*   sceneDashboard/css.js       — идемпотентная загрузка стилей (общая на app);
*   sceneDashboard/template.js  — чистая разметка;
*   sceneDashboard/stage.js     — iframe, режимы «Сцена/Крупно», направляющие;
*   sceneDashboard/controls.js  — тексты, палитры, лаборатория отсчёта, чипы;
*   sceneDashboard/status.js    — диагностика, реестр OBS, баджи, полоса «сейчас»;
*   sceneDashboard/index.js     — жизненный цикл и склейка модулей.
*
* Путь импорта сохранён специально: обёртки startscreen/endscreen и
* js/dashboardRegistry.js не меняются. Поведение идентично монолиту v2.
*/
export { createSceneDashboard } from './sceneDashboard/index.js';