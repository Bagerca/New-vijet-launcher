// data/chatCommands.js
/* ФАЙЛ: data/chatCommands.js — v1
* РЕЕСТР ЧАТ-КОМАНД ВИДЖЕТОВ.
*
* ЗАЧЕМ: манифест описывает команды только у контролов (data/widgetsManifest.js).
* Команды без контрола (!socialsnext, !socialshow, !social …) там жить не могут,
* а в «Инструкции» и в модалке дашборда они обязаны быть.
*
* Этот модуль — единый источник правды для таких команд:
*   • widgets/socials/dashboard/constants.js берёт отсюда список для модалки;
*   • js/views/guideView.js домешивает их к командам из манифеста (без дублей).
*
* Модуль чистый: без DOM и без Node API — его читают оба рантайма.
* Добавил команды новому виджету? Допиши запись в EXTRA_CHAT_COMMANDS.
*/

/** Полный набор команд ротатора соцсетей: и старые, и новые. */
export const SOCIALS_COMMANDS = [
  { cmd: '!socials', copy: '!socials on', title: 'Показать / скрыть ротатор: on, off (без аргумента — переключить)' },
  { cmd: '!socialsint', copy: '!socialsint 30', title: 'Интервал смены платформы в секундах (3–600)' },
  { cmd: '!stg', copy: '!stg t.me/channel', title: 'Telegram: ссылка или @канал. Алиас команды !social telegram' },
  { cmd: '!stt', copy: '!stt @nickname', title: 'TikTok: @ник профиля. Алиас команды !social tiktok' },
  { cmd: '!svk', copy: '!svk vk.com/club', title: 'ВКонтакте: ссылка на группу. Алиас команды !social vk' },
  { cmd: '!social', copy: '!social youtube youtube.com/@channel', title: 'Универсальная запись ссылки для любой из 8 платформ: telegram, tiktok, vk, youtube, discord, instagram, twitch, website' },
  { cmd: '!socials <платформа>', copy: '!socials vk off', title: 'Включить / выключить платформу в ротации: on, off (без второго аргумента — переключить)' },
  { cmd: '!socialsnext', copy: '!socialsnext', title: 'Показать следующую соцсеть прямо сейчас, не дожидаясь интервала' },
  { cmd: '!socialshow', copy: '!socialshow vk', title: 'Показать конкретную платформу: имя, алиас (tg / tt / yt / ds / ig / tw / web) или название' }
];

/** Карта widgetId → команды, которых нет в манифесте контролов. */
export const EXTRA_CHAT_COMMANDS = {
  socials: SOCIALS_COMMANDS
};

/** Команды виджета из реестра (пустой массив, если их нет). */
export function extraCommandsFor(widgetId) {
  const list = EXTRA_CHAT_COMMANDS[String(widgetId || '').toLowerCase()];
  return Array.isArray(list) ? list.filter(c => c && c.cmd) : [];
}