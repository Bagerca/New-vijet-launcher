/* ФАЙЛ: data/configContract.js — v1
 * ЧИСТЫЙ КОНТРАКТ КОНФИГА. Единственное место, где описано то, чего нет в манифесте:
 * служебные поля корня, структурированные данные (словари/списки), legacy-ключи и миграции.
 *
 * ВАЖНО: модуль намеренно без зависимостей и без обращений к window/fs —
 * его читают ОБА рантайма: браузер (import) и Node-бэкенд (динамический import()).
 *
 * Типы и дефолты обычных контролов живут в data/widgetsManifest.js — здесь их НЕ дублируем.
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