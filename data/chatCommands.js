// ФАЙЛ: data/chatCommands.js
/* ФАЙЛ: data/chatCommands.js — v4
* РЕЕСТР ЧАТ-КОМАНД ВИДЖЕТОВ.
*
* Манифест описывает команды только у контролов. Команды без контрола
* (!socialsnext, !emotesclear, !tickeradd …) там жить не могут, а в
* «Инструкции» и в модалке дашборда они обязаны быть.
*
* НОВОЕ В v4: CHAT_CUSTOM_COMMANDS — рубильники персональных баблов.
*   !chatcustom on|off        — все кастомные баблы разом;
*   !chatcustom <ник> on|off  — точечно для зрителя;
*   !chatcustom <ник> reset   — снять перекрытие, вернуть системный бабл.
* У этих команд нет контрола в манифесте (мастер живёт в дашборде),
* поэтому реестр возвращает их в документацию.
*
* Модуль чистый: без DOM и без Node API — его читают оба рантайма.
*/
/** Полный набор команд ротатора соцсетей. */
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
/** Команды смайлов, которых нет у контролов манифеста: очистка и алиасы. */
export const EMOTES_COMMANDS = [
{ cmd: '!emotesclear', copy: '!emotesclear', title: 'Убрать все смайлы с экрана — исполняется и в превью, и в OBS' },
{ cmd: '!emotes', copy: '!emotes on', title: 'Алиас !emoteson: показать / скрыть смайлы (on, off, без аргумента — переключить)' },
{ cmd: '!смайлы', copy: '!смайлы on', title: 'Русский алиас !emoteson: показать / скрыть смайлы' }
];
/** Команды бегущей строки: темп из чата + добавление и срочный вывод. */
export const TICKER_COMMANDS = [
{ cmd: '!tickerspd', copy: '!tickerspd 120', title: 'Скорость прокрутки, пикселей в секунду (20–600). Ползунков в дашборде нет — темп задаётся паком или этой командой' },
{ cmd: '!tickerint', copy: '!tickerint 60', title: 'Интервал между плановыми новостями, сек (5–600). Задаётся паком или этой командой' },
{ cmd: '!tickeradd', copy: '!tickeradd Новая строка', title: 'Добавить строку в конец ленты' },
{ cmd: '!tickerforce', copy: '!tickerforce Срочная новость!', title: 'Срочная новость поверх очереди — перебивает текущую' }
];
/** Рубильники персональных баблов чата: полный и точечный. */
export const CHAT_CUSTOM_COMMANDS = [
{ cmd: '!chatcustom', copy: '!chatcustom off', title: 'Все кастомные баблы разом: on, off (без аргумента — переключить). Алиас !chatbubbles' },
{ cmd: '!chatcustom <ник>', copy: '!chatcustom bagercaa off', title: 'Точечно: бабл конкретного зрителя on / off. Системный бабл сам не вернётся' },
{ cmd: '!chatcustom <ник> reset', copy: '!chatcustom bagercaa reset', title: 'Снять перекрытие и вернуть системный бабл зрителя' }
];
/** Карта widgetId → команды, которых нет в манифесте контролов. */
export const EXTRA_CHAT_COMMANDS = {
socials: SOCIALS_COMMANDS,
emotes: EMOTES_COMMANDS,
ticker: TICKER_COMMANDS,
chat: CHAT_CUSTOM_COMMANDS
};
/** Команды виджета из реестра (пустой массив, если их нет). */
export function extraCommandsFor(widgetId) {
const list = EXTRA_CHAT_COMMANDS[String(widgetId || '').toLowerCase()];
return Array.isArray(list) ? list.filter(c => c && c.cmd) : [];
}