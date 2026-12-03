/* ФАЙЛ: backend/obs/connection.js — v2.2 (комментарий вычищен от постороннего CJK-символа)
 * ЕДИНСТВЕННЫЙ сокет OBS + МЬЮТЕКС на жизненный цикл операции.
 *
 * Раньше sceneManager создавал свой new OBSWebSocket(), и две операции могли
 * пересекаться на живом эфире. Теперь критическая секция = «connect → работа →
 * disconnect»: connectObs берёт лок, safeDisconnect освобождает. Все существующие
 * вызовы (composite, applyExternal, setupScenes) сериализуются автоматически.
 *
 * Защита от зависаний: очередь с таймаутом ожидания + watchdog на удержание.
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const OBSWebSocket = require('obs-websocket-js').default;

const OBS_URL = 'ws://127.0.0.1:4455';
const obs = new OBSWebSocket();
const LOCK_WAIT_MS = 90000;
const LOCK_HOLD_MS = 150000;
const delay = (ms) => new Promise(res => setTimeout(res, ms));

const POSSIBLE_PATHS = [
  'D:\\PORTABLE\\obs-studio\\bin\\64bit\\obs64.exe',
  'C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe',
  'D:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe'
];

/* ------------------------------------------------------------- мьютекс */
let held = false;
let heldLabel = '';
let heldSince = 0;
let watchdog = null;
const waiters = [];

function pump() {
  if (held || waiters.length === 0) return;
  const task = waiters.shift();
  clearTimeout(task.timer);
  held = true;
  heldLabel = task.label;
  heldSince = Date.now();
  watchdog = setTimeout(() => {
    console.error(`[OBS] Операция «${heldLabel}» держит соединение дольше ${Math.round(LOCK_HOLD_MS / 1000)}с — принудительно освобождаю`);
    releaseLock('watchdog');
  }, LOCK_HOLD_MS);
  task.resolve();
}

function acquireLock(label, waitMs) {
  return new Promise((resolve, reject) => {
    const task = { label: String(label || 'obs'), resolve, reject, timer: null };
    task.timer = setTimeout(() => {
      const i = waiters.indexOf(task);
      if (i >= 0) waiters.splice(i, 1);
      reject(new Error(`OBS занят операцией «${heldLabel}» (ожидание превышено)`));
    }, Math.max(1000, Number(waitMs) || LOCK_WAIT_MS));
    waiters.push(task);
    pump();
  });
}

function releaseLock(reason) {
  if (!held) return false;
  if (watchdog) { clearTimeout(watchdog); watchdog = null; }
  const was = heldLabel;
  held = false;
  heldLabel = '';
  heldSince = 0;
  if (reason === 'watchdog') console.warn(`[OBS] Освобождено по watchdog: ${was}`);
  pump();
  return true;
}

function lockStatus() {
  return {
    held,
    label: heldLabel,
    heldMs: held ? Date.now() - heldSince : 0,
    queued: waiters.length
  };
}

/* ------------------------------------------------------------- процесс */
function launchOBS(customPath, sendLog) {
  return new Promise((resolve) => {
    let obsPath = null;
    let obsDir = null;
    if (customPath && fs.existsSync(customPath)) {
      obsPath = customPath;
      obsDir = path.dirname(customPath);
    } else {
      for (const checkPath of POSSIBLE_PATHS) {
        if (fs.existsSync(checkPath)) { obsPath = checkPath; obsDir = path.dirname(checkPath); break; }
      }
    }
    if (!obsPath) {
      sendLog('OBS не найден! Укажите путь вручную в настройках.', 'error');
      return resolve(false);
    }
    sendLog(`Запускаем OBS из: ${obsPath}`, 'info');
    try {
      const obsProcess = spawn(obsPath, [], { cwd: obsDir, detached: true, stdio: 'ignore' });
      obsProcess.unref();
    } catch (e) {
      sendLog(`Не удалось запустить OBS: ${e.message}`, 'error');
      return resolve(false);
    }
    setTimeout(() => resolve(true), 2000);
  });
}

async function isAlive() {
  try { await obs.call('GetVersion'); return true; }
  catch (e) { return false; }
}

/**
 * Единая точка входа в OBS. Берёт мьютекс и держит его до safeDisconnect().
 * @returns {Promise<boolean>}
 */
async function connectObs(customPath, sendLog, opts = {}) {
  const log = typeof sendLog === 'function' ? sendLog : (m) => console.log('[OBS] ' + m);
  const label = opts.label || 'obs-operation';
  try {
    await acquireLock(label, opts.waitMs);
  } catch (e) {
    log(e.message, 'warn');
    return false;
  }
  if (waiters.length > 0) console.log(`[OBS] Очередь операций: ${waiters.length}`);
  try {
    if (await isAlive()) {
      log('Успешное подключение!', 'success');
      return true;
    }
    await obs.connect(OBS_URL, undefined, { rpcVersion: 1 });
    log('Успешное подключение!', 'success');
    return true;
  } catch (e) {
    log('OBS не отвечает. Пытаемся запустить процесс...', 'warn');
    const launched = await launchOBS(customPath, log);
    if (!launched) { releaseLock('launch-failed'); return false; }
    log('Ожидание загрузки плагинов OBS (до 15 сек)...', 'info');
    for (let i = 0; i < 5; i++) {
      await delay(3000);
      log(`Попытка подключения ${i + 1}/5...`, 'info');
      try {
        await obs.connect(OBS_URL, undefined, { rpcVersion: 1 });
        log('Успешное подключение после запуска!', 'success');
        return true;
      } catch (retryError) { /* ждём дальше */ }
    }
    releaseLock('connect-failed');
    return false;
  }
}

/** Закрывает соединение и освобождает мьютекс. Безопасно вызывать повторно. */
async function safeDisconnect() {
  try { await obs.disconnect(); } catch (e) { /* уже закрыт */ }
  releaseLock('disconnect');
}

module.exports = {
  obs,
  OBS_URL,
  delay,
  launchOBS,
  connectObs,
  safeDisconnect,
  isAlive,
  lockStatus
};