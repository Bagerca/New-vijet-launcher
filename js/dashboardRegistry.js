/* ФАЙЛ: js/dashboardRegistry.js — v1 (статический реестр дашбордов для совместимости с file://)
 *
 * ЗАЧЕМ:
 * Динамический import() не работает через протокол file:// в Chromium/Electron
 * (CORS-политика блокирует загрузку модулей с origin null).
 * Этот файл статически импортирует все Dashboard.js при старте приложения,
 * что гарантирует работу и через file:// (Electron), и через http:// (браузер).
 *
 * ПЛАТА:
 * Все ~17 дашбордов загружаются eagerly при старте. Для локального Electron
 * это десятки килобайт на диске — несущественно.
 *
 * ДОБАВИЛ НОВЫЙ ДАШБОРД?
 * 1. Создай widgets/<id>/dashboard/Dashboard.js
 * 2. Добавь строку в data/v2Registry.js (RAW_DASHBOARDS)
 * 3. Добавь import + запись в dashboardRegistry ниже
 */

// === СТАТИЧЕСКИЕ ИМПОРТЫ ВСЕХ ДАШБОРДОВ ===
import * as playerDash from '../widgets/player/dashboard/Dashboard.js';
import * as mediaDash from '../widgets/media/dashboard/Dashboard.js';
import * as socialsDash from '../widgets/socials/dashboard/Dashboard.js';
import * as deathsDash from '../widgets/deaths/dashboard/Dashboard.js';
import * as chatDash from '../widgets/chat/dashboard/Dashboard.js';
import * as frameDash from '../widgets/frame/dashboard/Dashboard.js';
import * as alertsDash from '../widgets/alerts/dashboard/Dashboard.js';
import * as uptimeDash from '../widgets/uptime/dashboard/Dashboard.js';
import * as goalDash from '../widgets/goal/dashboard/Dashboard.js';
import * as tickerDash from '../widgets/ticker/dashboard/Dashboard.js';
import * as blurDash from '../widgets/blur/dashboard/Dashboard.js';
import * as shoutoutDash from '../widgets/shoutout/dashboard/Dashboard.js';
import * as emotesDash from '../widgets/emotes/dashboard/Dashboard.js';
import * as ttsDash from '../widgets/tts/dashboard/Dashboard.js';
import * as particlesDash from '../widgets/particles/dashboard/Dashboard.js';
import * as startscreenDash from '../widgets/startscreen/dashboard/Dashboard.js';
import * as endscreenDash from '../widgets/endscreen/dashboard/Dashboard.js';

/**
 * Карта id → модуль дашборда.
 * Ключи в нижнем регистре, значения — namespace-объекты из import * as.
 */
export const dashboardRegistry = {
  player: playerDash,
  media: mediaDash,
  socials: socialsDash,
  deaths: deathsDash,
  chat: chatDash,
  frame: frameDash,
  alerts: alertsDash,
  uptime: uptimeDash,
  goal: goalDash,
  ticker: tickerDash,
  blur: blurDash,
  shoutout: shoutoutDash,
  emotes: emotesDash,
  tts: ttsDash,
  particles: particlesDash,
  startscreen: startscreenDash,
  endscreen: endscreenDash
};

// Логируем при старте — видно, сколько модулей успешно загружено.
const _loadedCount = Object.keys(dashboardRegistry).length;
console.log(`[DashboardRegistry] v1: ${_loadedCount} дашбордов зарегистрировано (статический реестр, file:// safe)`);

/**
 * Получить модуль дашборда по id.
 * Возвращает namespace-объект (с .default) или null если id не зарегистрирован.
 * @param {string} id — идентификатор виджета (например 'alerts', 'player')
 * @returns {object|null}
 */
export function getDashboardModule(id) {
  const key = String(id || '').toLowerCase();
  const mod = dashboardRegistry[key] || null;
  if (!mod) {
    console.warn(`[DashboardRegistry] Дашборд "${key}" не найден в реестре. Доступные: ${Object.keys(dashboardRegistry).join(', ')}`);
  }
  return mod;
}

/**
 * Список всех зарегистрированных id (для диагностики).
 * @returns {string[]}
 */
export function getRegisteredIds() {
  return Object.keys(dashboardRegistry);
}