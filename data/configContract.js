/* ФАЙЛ: data/configContract.js — v2
* ЧИСТЫЙ КОНТРАКТ КОНФИГА. Единственное место, где описано то, чего нет в манифесте:
* служебные поля корня, структурированные данные (словари/списки), legacy-ключи и миграции.
*
* ВАЖНО: модуль намеренно без зависимостей и без обращений к window/fs —
* его читают ОБА рантайма: браузер (import) и Node-бэкенд (динамический import()).
*
* Типы и дефолты обычных контролов живут в data/widgetsManifest.js — здесь их НЕ дублируем.
*
* НОВОЕ В v2: DEPRECATED_FIELDS — реестр выведенных из эксплуатации контролов.
* Ключ остаётся в конфиге и нормализуется сервером (старые конфиги не ломаются,
* значение не теряется), но интерфейсы его больше не показывают.
*/

/** Версия схемы конфига. Растёт только при несовместимых изменениях структуры. */
export const CONFIG_VERSION = 2;

/** Версия транспортного протокола WS: 2 = клиент понимает CONFIG_PATCH/ops. */
export const PROTOCOL_VERSION = 2;

/** Поля корня конфига, не принадлежащие виджетам. */
export const ROOT_FIELDS = {
obsPath: { type: 'string', default: '' },
twitchChannel: { type: 'string', default: '' },
githubRepo: { type: 'string', default: 'Bagerca/New-vijet-launcher' },
scenePackRepo: { type: 'string', default: '' }
};

/** Ключи-«мастер-тумблеры»: порядок важен — первый найденный управляет видимостью виджета. */
export const MASTER_KEYS = ['enabled', 'isActive', 'isVisible', 'playlistEnabled'];

/**
* Структурированные поля: заменяются ЦЕЛИКОМ, а не сливаются по ключам.
* kind 'map'  — словарь (ник → настройки), kind 'list' — массив записей.
* Из этого списка автоматически выводится набор атомарных путей для merge/diff.
*/
export const STRUCTURED = {
chat: {
userSkins: { kind: 'map', default: {} }
},
socials: {
networks: { kind: 'list', default: [] }
},
media: {
custom: { kind: 'list', default: [] }
}
};

/**
* Поля виджетов, которые исторически живут в конфиге, но не представлены
* отдельным контролом в манифесте. Сохраняем и типизируем, чтобы не потерять.
*/
export const EXTRA_FIELDS = {
media: {
type: { type: 'string', default: 'lib' },
query: { type: 'string', default: '' }
},
socials: {
tiktokHandle: { type: 'string', default: '' }
}
};

/**
* ВЫВЕДЕННЫЕ ИЗ ЭКСПЛУАТАЦИИ КОНТРОЛЫ.
*
* Зачем отдельный реестр, а не удаление из манифеста: значение ключа уже
* лежит в config.json у стримеров. Удалять его — терять данные; оставлять
* контрол в интерфейсе — показывать ручку, которая ничего не делает.
* Реестр решает обе задачи: сервер продолжает нормализовать ключ (данные
* целы, откат возможен), а интерфейсы его скрывают.
*
* Потребители: widgets/panel/script.js (мобильная панель модератора).
* Дашборды экранов сцен поля уже не рисуют — см. shared/sceneScreens.js.
*
* chatHint: заглушка внутри колодца чата («Здесь появится чат трансляции»).
* Колодец унифицирован (widgets/shared/sceneChatWell.js) и его тело пустое —
* поверх рисует настоящий виджет чата, подсказка не нужна ни на одной сцене.
*/
export const DEPRECATED_FIELDS = {
startscreen: ['chatHint'],
endscreen: ['chatHint']
};

/** Список устаревших ключей виджета (пустой массив, если их нет). */
export function deprecatedKeysFor(widgetId) {
const list = DEPRECATED_FIELDS[String(widgetId || '').toLowerCase()];
return Array.isArray(list) ? list.slice() : [];
}

/**
* Миграции legacy-ключей. Выполняются ДО нормализации, идемпотентны.
* transform получает (значение, весь объект виджета) и возвращает новое значение.
* Если целевой ключ уже заполнен — источник просто удаляется.
*/
export const MIGRATIONS = [
{
id: 'chat-avatar-size-to-scale',
widget: 'chat',
from: 'avatarSize',
to: 'avatarScale',
transform: (value, widget) => {
const px = parseInt(value, 10);
if (!Number.isFinite(px)) return undefined;
if (px === 34) return 135; // исторический дефолт пака
const nick = parseInt(widget.nickSize, 10) || 21;
return Math.max(80, Math.min(300, Math.round((px / Math.max(1, nick)) * 100)));
}
}
];

/** Пути, которые никогда не пишем и не читаем (защита от прототипного загрязнения). */
export const UNSAFE_KEYS = ['__proto__', 'constructor', 'prototype'];