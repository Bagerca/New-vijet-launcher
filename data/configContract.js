// ФАЙЛ: data/configContract.js
/* ФАЙЛ: data/configContract.js — v5
* ЧИСТЫЙ КОНТРАКТ КОНФИГА. Единственное место, где описано то, чего нет в манифесте:
* служебные поля корня, структурированные данные (словари/списки), legacy-ключи и миграции.
*
* ВАЖНО: модуль намеренно без зависимостей и без обращений к window/fs —
* его читают ОБА рантайма: браузер (import) и Node-бэкенд (динамический import()).
*
* НОВОЕ В v5: ticker.speed и ticker.interval выведены из эксплуатации.
* Дашборд бегущей строки больше не показывает ритм — темп задаётся паком.
* Ключи остаются в конфиге (данные не теряются), сервер их нормализует,
* мобильная панель их скрывает. Чат-команды !tickerspd / !tickerint продолжают
* работать и перечислены в data/chatCommands.js, чтобы «Инструкция» их не потеряла.
*
* СОХРАНЕНО ИЗ v4: emotes.size/speed/glow/blur/sway выведены из эксплуатации.
* СОХРАНЕНО ИЗ v3: DEPRECATED_ACTIONS — реестр выведенных кнопок-действий.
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
* Значение ключа уже лежит в config.json у стримеров. Удалять его — терять
* данные; оставлять контрол в интерфейсе — показывать ручку, которой не
* пользуются. Реестр решает обе задачи: сервер продолжает нормализовать ключ,
* а интерфейсы его скрывают.
*
* Потребители: widgets/panel/script.js, js/views/guideView.js.
*
* chatHint    — заглушка внутри колодца чата; колодец унифицирован и пуст.
* timerMinutes / doneText — обратный отсчёт экрана начала удалён целиком.
* emotes.*    — визуальный тюнинг смайлов задаётся паком.
* ticker.speed / interval — темп строки задаётся паком; модераторам остаются
*   команды !tickerspd и !tickerint (см. data/chatCommands.js).
*/
export const DEPRECATED_FIELDS = {
  startscreen: ['chatHint', 'timerMinutes', 'doneText'],
  endscreen: ['chatHint'],
  emotes: ['size', 'speed', 'glow', 'blur', 'sway'],
  ticker: ['speed', 'interval']
};

/**
* ВЫВЕДЕННЫЕ ИЗ ЭКСПЛУАТАЦИИ КНОПКИ-ДЕЙСТВИЯ.
* У кнопки нет key — опознаём по action.
*/
export const DEPRECATED_ACTIONS = {
  startscreen: [
    'STARTSCREEN_TIMER_RESTART',
    'STARTSCREEN_TIMER_SET',
    'STARTSCREEN_TIMER_PAUSE'
  ]
};

/** Список устаревших ключей виджета (пустой массив, если их нет). */
export function deprecatedKeysFor(widgetId) {
  const list = DEPRECATED_FIELDS[String(widgetId || '').toLowerCase()];
  return Array.isArray(list) ? list.slice() : [];
}

/** Список устаревших действий виджета (пустой массив, если их нет). */
export function deprecatedActionsFor(widgetId) {
  const list = DEPRECATED_ACTIONS[String(widgetId || '').toLowerCase()];
  return Array.isArray(list) ? list.slice() : [];
}

/**
* Миграции legacy-ключей. Выполняются ДО нормализации, идемпотентны.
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