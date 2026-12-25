// ФАЙЛ: js/views/home/constants.js
/* ФАЙЛ: js/views/home/constants.js — v1
* ДАННЫЕ ЭКРАНА «ЦЕНТР УПРАВЛЕНИЯ». Только константы: фильтры журнала,
* тайминги подтверждений и защитных таймеров, лимит DOM-узлов журнала.
*
* Вынесено из homeView.js v8.1 без изменения значений.
*/
export const LOG_FILTERS = [
{ id: 'all', label: 'Все' },
{ id: 'info', label: 'Инфо' },
{ id: 'success', label: 'Успех' },
{ id: 'warn', label: 'Внимание' },
{ id: 'error', label: 'Ошибки' }
];
/** Окно подтверждения опасного действия вторым нажатием. */
export const ARM_MS = 3000;
/** Сколько строк журнала держим в DOM (данные Store не режутся). */
export const LOG_DOM_CAP = 100;
/** Страховка «горячего рефреша»: ответ по шине может не прийти. */
export const REFRESH_WATCHDOG_MS = 15000;