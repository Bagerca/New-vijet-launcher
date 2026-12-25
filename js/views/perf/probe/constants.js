// ФАЙЛ: js/views/perf/probe/constants.js
/* ФАЙЛ: js/views/perf/probe/constants.js — v1
* ДАННЫЕ ПАНЕЛИ ЗОНДА. Ключи storage, лимиты, тайминги, списки сортировок
* и фильтров, дефолты вида.
*
* Вынесено из probePanel.js v1.1 без изменения значений.
* animAlarm и staleAt — самостоятельные ручки панели; они не объединяются
* с ANIMS_WARN / PROBE_TTL из perf/constants.js.
*/
export const VIEWS_KEY = 'sp_perf_probe_views_v1';
export const VIEWS_MAX = 4;
export const UNDO_MS = 9000;
export const TOAST_MS = 2600;
export const MANIFEST_HTTP = 'http://127.0.0.1:42069/data/pack-manifest.json';
export const SORTS = [
{ id: 'load', label: 'Нагрузка' },
{ id: 'anims', label: 'Анимации' },
{ id: 'nodes', label: 'DOM' },
{ id: 'heap', label: 'Heap' },
{ id: 'age', label: 'Давность' },
{ id: 'id', label: 'Имя' },
{ id: 'status', label: 'Статус' }
];
export const FILTERS = [
{ id: 'all', label: 'Все' },
{ id: 'awake', label: 'Активные' },
{ id: 'asleep', label: 'Спящие' },
{ id: 'bad', label: 'Расхождения' }
];
export const DEFAULTS = {
q: '', filter: 'all', sort: 'load', dir: 'desc',
group: true, dense: false, showSleep: true,
staleAt: 15, animAlarm: 60
};