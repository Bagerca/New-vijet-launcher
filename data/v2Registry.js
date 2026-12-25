// ФАЙЛ: data/v2Registry.js
/* ФАЙЛ: data/v2Registry.js — v13 (chat: параметр view выведен из эксплуатации)
*
* Единственный источник правды о дашбордах «Оверлеев».
* Его читает js/views/widgetsV2View.js (навигация и загрузка модулей).
*
* НОВОЕ В v13: у chat ownParams стал пустым. Кастомный стенд с режимами
* «Крупно/Сцена» заменён универсальным превью dashboardKit — параметр ?view
* больше не используется и не пробрасывается в ссылки навигации.
* Старые deep-ссылки #/widgets-v2?id=chat&view=scene не ломаются: параметр
* просто игнорируется дашбордом.
*
* covers — какие записи widgetsManifest закрывает дашборд (frame закрывает и лису).
* Добавил новый дашборд в widgets/<id>/dashboard/Dashboard.js — допиши строку сюда,
* и он появится в навигации и счётчике модулей.
*/
const RAW_DASHBOARDS = [
  { id: 'player', ownParams: ['demo'], covers: [{ id: 'player', label: 'Медиаплеер' }] },
  { id: 'media', ownParams: ['cat', 'sort'], covers: [{ id: 'media', label: 'Карточка активности' }] },
  { id: 'socials', ownParams: [], covers: [{ id: 'socials', label: 'Ротатор соцсетей' }] },
  { id: 'deaths', ownParams: [], covers: [{ id: 'deaths', label: 'Счётчик смертей' }] },
  { id: 'chat', ownParams: [], covers: [{ id: 'chat', label: 'Чат Twitch' }] },
  {
    id: 'frame',
    ownParams: [],
    covers: [
      { id: 'frame', label: 'Рамка вебки' },
      { id: 'pet', label: 'Лиса-питомец' }
    ]
  },
  { id: 'uptime', ownParams: [], covers: [{ id: 'uptime', label: 'Таймер стрима' }] },
  { id: 'goal', ownParams: [], covers: [{ id: 'goal', label: 'Шкала цели' }] },
  { id: 'ticker', ownParams: [], covers: [{ id: 'ticker', label: 'Бегущая строка' }] },
  { id: 'blur', ownParams: [], covers: [{ id: 'blur', label: 'Приватный режим' }] },
  { id: 'emotes', ownParams: [], covers: [{ id: 'emotes', label: 'Летящие смайлы' }] },
  { id: 'startscreen', ownParams: ['view', 'guides'], covers: [{ id: 'startscreen', label: 'Экран начала' }] },
  { id: 'endscreen', ownParams: ['view', 'guides'], covers: [{ id: 'endscreen', label: 'Экран завершения' }] }
];

export const V2_DASHBOARDS = RAW_DASHBOARDS.map((d) => {
  const id = String(d.id || '').toLowerCase();
  const covers = (Array.isArray(d.covers) && d.covers.length ? d.covers : [{ id, label: id }])
    .map(c => ({ id: String(c.id || '').toLowerCase(), label: String(c.label || c.id) }))
    .filter(c => Boolean(c.id));
  return {
    id,
    ownParams: Array.isArray(d.ownParams) ? d.ownParams.slice() : [],
    covers
  };
}).filter(d => Boolean(d.id));

export const V2_IDS = V2_DASHBOARDS.map(d => d.id);
export const V2_DEFAULT_ID = V2_IDS[0] || 'player';

function key(id) { return String(id || '').toLowerCase(); }

/** Есть ли у id собственный дашборд (файл widgets/<id>/dashboard/Dashboard.js). */
export function hasDashboard(id) { return V2_IDS.includes(key(id)); }

/** Запись реестра по id (или null). */
export function dashboardEntry(id) { return V2_DASHBOARDS.find(d => d.id === key(id)) || null; }