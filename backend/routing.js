// ФАЙЛ: backend/routing.js
/* ФАЙЛ: backend/routing.js — v1
* РЕЕСТР МАРШРУТОВ ШИНЫ. Единственное место, где решается, кому уйдёт кадр.
*
* ЗАЧЕМ: до v9 любое WIDGET_ACTION ретранслировалось ВСЕМ клиентам.
* Замер стримера: 297 входящих действий → 7351 исходящая доставка за 61 с
* (усиление ×24.8, 121 доставка/с). Каждая доставка — это пробуждение
* main-thread чужого CEF-процесса OBS, JSON.parse и выбрасывание кадра.
* Телеметрия виджетов нужна только дашбордам, но её получали все 18 оверлеев.
*
* ПОЧЕМУ РЕЕСТР, А НЕ ЭВРИСТИКА ПО СУФФИКСУ:
*   Правило «всё, что кончается на _STATE, — телеметрия» сломало бы плеер
*   и лису: PET_BASE_STATE — это КОМАНДА рамке (её обязан получить OBS),
*   PLAYER_QUEUE_STATE — серверная рассылка плееру. Оба кончаются на _STATE.
*   Поэтому маршруты объявлены явно, а неизвестное действие уходит ВСЕМ
*   (поведение по умолчанию = прежнее, ничего не ломается молча).
*
* АУДИТОРИИ:
*   all        — все подключённые клиенты (как было до v9);
*   dashboards — все, КРОМЕ известных OBS-виджетов: лаунчер, превью-iframe,
*                мобильная панель и ещё не поздоровшиеся сокеты;
*   players    — dashboards + зарегистрированные плееры (obs/demo).
*
* КОНСЕРВАТИВНОЕ ПРАВИЛО: кадр скрывается ТОЛЬКО у клиента, который
* достоверно известен как OBS-виджет (WIDGET_HELLO с source:'obs').
* Неопознанный сокет получает всё — лучше лишняя доставка, чем потерянная.
*
* ДОБАВИЛ ВИДЖЕТ? Допиши его <ID>_STATE и <ID>_EVENT в TELEMETRY ниже.
* Это одна строка данных, ядро (wsHub) менять не нужно. Если забудешь —
* модуль один раз предупредит в консоли, а кадр просто уйдёт всем.
*/

const AUDIENCE = Object.freeze({
  ALL: 'all',
  DASHBOARDS: 'dashboards',
  PLAYERS: 'players'
});

/**
* Телеметрия и события журналов. Потребители — только дашборды виджетов
* и лаунчер. Ни один OBS-виджет чужую телеметрию не читает (проверено
* по handleAction всех 18 оверлеев + composite + panel).
*/
const TELEMETRY = new Set([
  // Состояния виджетов
  'ALERTS_STATE',
  'BG_STATE',
  'BLUR_STATE',
  'CHAT_STATE',
  'COMPOSITE_STATE',
  'DEATHS_STATE',
  'EMOTES_STATE',
  'ENDSCREEN_STATE',
  'FRAME_STATE',
  'GOAL_STATE',
  'MEDIA_STATE',
  'PARTICLES_STATE',
  'SHOUTOUT_STATE',
  'SOCIALS_STATE',
  'STARTSCREEN_STATE',
  'TICKER_STATE',
  'TTS_STATE',
  'UPTIME_STATE',
  // События для живых журналов дашбордов
  'ALERTS_EVENT',
  'CHAT_MESSAGE',
  'CHAT_FILTERED',
  'COMPOSITE_REFRESH_DONE',
  'DEATHS_CHANGE',
  'EMOTES_EVENT',
  'GOAL_GAIN',
  'PARTICLES_EVENT',
  'SHOUTOUT_EVENT',
  'TICKER_SHOWN',
  'TTS_EVENT',
  // Операторские уведомления: их читает только интерфейс лаунчера
  'SYSTEM_NOTICE',
  'PLAYER_NOTICE',
  'PACK_CHECK_RESULT',
  'PACK_PROGRESS',
  'PACK_UPDATED',
  'SCENES_REFRESH_RESULT',
  'SCENES_ENSURE_RESULT'
]);

/**
* Шина плеера. Нужна самому плееру (OBS или демо) и дашборду плеера.
* PLAYER_ROSTER сюда НЕ входит: он редкий (дедуп по сигнатуре) и его
* читают все — оставляем широковещательным.
*/
const PLAYER_BUS = new Set([
  'PLAYER_TRANSPORT',
  'PLAYER_QUEUE_STATE'
]);

/**
* Команды, которые ОКанчиваются на _STATE, но телеметрией НЕ являются.
* Объявлены явно, чтобы (а) не попасть под предупреждение и (б) задокументировать
* ловушку суффикса для того, кто будет править реестр дальше.
*/
const STATE_COMMANDS = new Set([
  'PET_BASE_STATE', // плеер/TTS → рамке: базовое состояние лисы
  'SYNC_STATE'      // локальная BroadcastChannel-шина, по WS не ходит
]);

const REQUEST_RE = /_REQUEST_STATE$/;
const STATE_RE = /_STATE$/;
const warned = new Set();

/** Кому адресовано действие. Неизвестное → всем (безопасный дефолт). */
function audienceFor(action) {
  const a = String(action || '');
  if (!a) return AUDIENCE.ALL;
  if (TELEMETRY.has(a)) return AUDIENCE.DASHBOARDS;
  if (PLAYER_BUS.has(a)) return AUDIENCE.PLAYERS;
  if (STATE_RE.test(a) && !REQUEST_RE.test(a) && !STATE_COMMANDS.has(a) && !warned.has(a)) {
    warned.add(a);
    console.warn(`[Routing] «${a}» похоже на телеметрию, но не зарегистрировано — уходит всем. Если оно нужно только дашбордам, добавьте его в TELEMETRY (backend/routing.js).`);
  }
  return AUDIENCE.ALL;
}

/**
* Принимает ли клиент кадр такой аудитории.
* @param {{info: object|null, isPlayer: boolean}} ctx
*   info — запись реестра виджетов (WIDGET_HELLO) либо null;
*   isPlayer — зарегистрирован ли клиент через PLAYER_REGISTER.
*/
function accepts(ctx, audience) {
  if (audience === AUDIENCE.ALL) return true;
  const info = (ctx && ctx.info) || null;
  const isObsWidget = Boolean(info) && info.source === 'obs';
  if (audience === AUDIENCE.DASHBOARDS) return !isObsWidget;
  if (audience === AUDIENCE.PLAYERS) return !isObsWidget || Boolean(ctx && ctx.isPlayer);
  return true;
}

function status() {
  return {
    telemetry: TELEMETRY.size,
    playerBus: PLAYER_BUS.size,
    stateCommands: STATE_COMMANDS.size,
    unregisteredStateActions: [...warned]
  };
}

console.log(`[Routing] Реестр маршрутов загружен: телеметрия ${TELEMETRY.size}, шина плеера ${PLAYER_BUS.size}, неизвестные действия → всем`);

module.exports = { AUDIENCE, audienceFor, accepts, status };