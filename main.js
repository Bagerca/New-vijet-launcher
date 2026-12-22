// ФАЙЛ: main.js
/* ФАЙЛ: main.js — v6.3
* ТОЧКА ВХОДА. Порядок старта: контракт конфига → единый парсер ссылок →
* backend-модули → IPC → окно.
*
* НОВОЕ В v6.3 (фаза 1 наблюдения):
*  • IPC 'reset-metrics'. Кнопка «Сбросить счётчики» на экране
*    «Производительность» была мертва: serverManager.resetMetrics() существовал,
*    но моста в preload не было. Теперь обнуление работает и корректно
*    возвращает ошибку через need(), если backend не поднялся.
*
* СОХРАНЕНО ИЗ v6.2: await youtube.init() до require серверных модулей.
* СОХРАНЕНО ИЗ v6.1: глобальные обработчики падений, деградация при сбое boot()
* с понятными ошибками IPC вместо падения на null, проверка занятости порта.
* СОХРАНЕНО ИЗ v5: await configManager.init(), save-config через serverManager,
* синхронный flush на before-quit, single-instance lock, graceful EADDRINUSE.
*/
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const configManager = require('./backend/configManager');

app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
app.setPath('userData', path.join(__dirname, '.electron-data'));

let mainWindow = null;
let serverManager = null;
let obsManager = null;
let updateManager = null;
let externalSources = null;
let mediaCovers = null;
let bootError = null;

/* ------------------------------------------- глобальная диагностика падений */
let crashCount = 0;
function reportCrash(kind, err) {
  crashCount++;
  const msg = (err && (err.stack || err.message)) || String(err);
  console.error(`[CRASH:${kind}] ${msg}`);
  if (crashCount <= 5) {
    try { sendLog(`Внутренняя ошибка (${kind}): ${(err && err.message) || String(err)}`, 'error'); }
    catch (e) { /* журнал ещё не готов */ }
  }
}
process.on('unhandledRejection', (reason) => reportCrash('promise', reason));
process.on('uncaughtException', (err) => reportCrash('uncaught', err));

/* Один экземпляр лаунчера: второй запуск фокусирует первый, а не падает на занятом порту. */
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1080, height: 750, minWidth: 900, minHeight: 650,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), nodeIntegration: false, contextIsolation: true },
    autoHideMenuBar: true
  });

  mainWindow.webContents.on('did-finish-load', () => {
    if (bootError) {
      sendLog(`Backend не запустился: ${bootError.message}. Настройки и сцены недоступны — перезапустите лаунчер.`, 'error');
      return;
    }
    // Порт привязывается асинхронно: даём серверу секунду и сообщаем, если он не поднялся.
    setTimeout(() => {
      try {
        if (!serverManager) return;
        const d = serverManager.diagnostics();
        if (d && d.serverReady === false) {
          sendLog('Порт 42069 занят другим экземпляром — работаю через существующий сервер.', 'warn');
        }
      } catch (e) {
        console.warn('[BOOT] Статус сервера не прочитан:', e.message);
      }
    }, 1200);
  });

  mainWindow.loadFile('index.html').catch((e) => {
    console.error('[BOOT] index.html не загрузился:', e.message);
  });
}

function sendLog(message, type = 'info') {
  console.log(`[${type.toUpperCase()}] ${message}`);
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('obs-log', { message, type });
}

function pushCompositeStatus() {
  try {
    if (!mainWindow || mainWindow.isDestroyed() || !serverManager) return;
    mainWindow.webContents.send('composite-status', serverManager.getCompositeStatus());
  } catch (e) {
    console.warn('[Composite] Статус не отправлен в интерфейс:', e.message);
  }
}

/** Модуль мог не инициализироваться при сбое boot() — отдаём понятную ошибку, а не падаем на null. */
function need(mod, name) {
  if (!mod) {
    throw new Error(`${name} не запущен${bootError ? ` (${bootError.message})` : ''}. Перезапустите лаунчер.`);
  }
  return mod;
}

function failResult(e) {
  return { status: 'error', message: (e && e.message) || String(e) };
}

function registerIpc() {
  ipcMain.handle('get-config', () => {
    try { return configManager.getConfig(); }
    catch (e) { console.error('[IPC] get-config:', e.message); return null; }
  });

  ipcMain.handle('config-status', () => {
    try { return configManager.getStatus(); }
    catch (e) { console.error('[IPC] config-status:', e.message); return { ready: false, error: e.message }; }
  });

  ipcMain.handle('save-config', (event, newConfig) => {
    try {
      const res = need(serverManager, 'Сервер').updateConfig(newConfig, { source: 'launcher' });
      return { status: 'ok', rev: res.rev, changed: res.changed };
    } catch (e) {
      console.error('[IPC] save-config упал:', e.message);
      return failResult(e);
    }
  });

  ipcMain.handle('select-obs-path', async () => {
    try {
      const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
        title: 'Выберите файл obs64.exe', properties: ['openFile'], filters: [{ name: 'Executable', extensions: ['exe'] }]
      });
      return (canceled || filePaths.length === 0) ? null : filePaths[0];
    } catch (e) {
      console.error('[IPC] select-obs-path:', e.message);
      return null;
    }
  });

  ipcMain.handle('setup-obs', async (event, customPath) => {
    try {
      return await need(obsManager, 'OBS-менеджер').runObsSetup(customPath, sendLog, need(serverManager, 'Сервер').PORT_HTTP);
    } catch (e) {
      console.error('[IPC] setup-obs:', e.message);
      return failResult(e);
    } finally {
      pushCompositeStatus();
    }
  });

  ipcMain.handle('get-local-ip', () => {
    try { return need(serverManager, 'Сервер').getLocalIP(); }
    catch (e) { console.error('[IPC] get-local-ip:', e.message); return '127.0.0.1'; }
  });

  ipcMain.handle('toggle-tunnel', async () => {
    try { return await need(serverManager, 'Сервер').toggleTunnel(); }
    catch (e) { console.error('[IPC] toggle-tunnel:', e.message); return { active: false, url: null, error: e.message }; }
  });

  ipcMain.handle('get-tunnel-status', () => {
    try { return need(serverManager, 'Сервер').getTunnelStatus(); }
    catch (e) { return { active: false, url: null, error: e.message }; }
  });

  ipcMain.handle('export-layout', async () => {
    try {
      const layoutData = await need(obsManager, 'OBS-менеджер').exportLayout(sendLog);
      if (!layoutData) return { status: 'error', message: 'Не удалось получить данные из OBS' };
      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: 'Сохранить раскладку сцен (layout.json)', defaultPath: 'layout.json', filters: [{ name: 'JSON', extensions: ['json'] }]
      });
      if (canceled || !filePath) return { status: 'canceled' };
      fs.writeFileSync(filePath, JSON.stringify(layoutData, null, 2), 'utf-8');
      return { status: 'ok', filePath };
    } catch (e) {
      console.error('[IPC] export-layout:', e.message);
      return failResult(e);
    }
  });

  // === IPC: ВНЕШНИЕ ИСТОЧНИКИ ===
  ipcMain.handle('external-status', () => {
    try { return need(externalSources, 'Внешние источники').getStatus(); }
    catch (e) {
      console.error('[EXTERNAL] getStatus упал:', e.message);
      return { supported: true, exists: false, ok: false, enabled: false, count: 0, activeCount: 0, sources: [], scenes: [], errors: [e.message], warnings: [] };
    }
  });

  ipcMain.handle('external-create', () => {
    try {
      const res = need(externalSources, 'Внешние источники').createFromExample();
      if (res.status === 'ok') sendLog(`Создан локальный ключ: ${res.path}`, 'success');
      else sendLog(res.message || 'Файл уже существует.', res.status === 'error' ? 'error' : 'warn');
      return res;
    } catch (e) {
      sendLog(`Не удалось создать ключ: ${e.message}`, 'error');
      return failResult(e);
    }
  });

  ipcMain.handle('external-import', (event, text, fileName) => {
    try {
      const safeName = String(fileName || '').slice(0, 120);
      const res = need(externalSources, 'Внешние источники').importFromText(text, safeName);
      if (res.status === 'ok') {
        sendLog(`Ключ внешних источников импортирован${safeName ? ` из «${safeName}»` : ''}: ${res.count} источник(ов), активных ${res.activeCount}.${res.replaced ? ' Предыдущий ключ сохранён в external-sources.backup.json.' : ''}`, 'success');
        (res.warnings || []).forEach(w => sendLog(`Импорт ключа: ${w}`, 'warn'));
      } else {
        sendLog(`Импорт ключа отклонён: ${res.message || 'неизвестная ошибка'}`, 'error');
        (res.errors || []).slice(0, 5).forEach(err => sendLog(`Ошибка импорта: ${err}`, 'error'));
      }
      return res;
    } catch (e) {
      sendLog(`Импорт ключа упал: ${e.message}`, 'error');
      return failResult(e);
    }
  });

  ipcMain.handle('external-reveal', async () => {
    try {
      const ext = need(externalSources, 'Внешние источники');
      if (fs.existsSync(ext.FILE_PATH)) shell.showItemInFolder(ext.FILE_PATH);
      else {
        const dir = path.dirname(ext.FILE_PATH);
        fs.mkdirSync(dir, { recursive: true });
        await shell.openPath(dir);
      }
      return { status: 'ok' };
    } catch (e) {
      console.error('[EXTERNAL] reveal:', e.message);
      return failResult(e);
    }
  });

  ipcMain.handle('external-apply', async (event, customPath) => {
    try { return await need(obsManager, 'OBS-менеджер').runExternalApply(customPath, sendLog); }
    catch (e) { console.error('[IPC] external-apply:', e.message); return failResult(e); }
  });

  // === IPC: ОБЛОЖКИ СВОИХ МЕДИА-КАРТОЧЕК ===
  ipcMain.handle('media-cover-save', (event, payload) => {
    try { return need(mediaCovers, 'Хранилище обложек').saveCover(payload && payload.dataUrl, payload && payload.name); }
    catch (e) { console.error('[MediaCovers] IPC save:', e.message); return failResult(e); }
  });

  ipcMain.handle('media-cover-delete', (event, relPath) => {
    try { return need(mediaCovers, 'Хранилище обложек').deleteCover(relPath); }
    catch (e) { console.error('[MediaCovers] IPC delete:', e.message); return failResult(e); }
  });

  // === IPC: ОБНОВЛЕНИЕ ЯДРА ===
  ipcMain.handle('check-updates', async () => {
    try {
      const conf = configManager.getConfig();
      return await need(updateManager, 'Менеджер обновлений').checkForUpdates(conf.githubRepo || null);
    } catch (e) {
      console.error('[IPC] check-updates:', e.message);
      return { hasUpdate: false, error: e.message };
    }
  });

  ipcMain.handle('start-update', async (event, downloadUrl) => {
    try {
      return await need(updateManager, 'Менеджер обновлений').performUpdate(downloadUrl, (status) => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('update-progress', status);
      });
    } catch (e) {
      console.error('[IPC] start-update:', e.message);
      return { success: false, error: e.message };
    }
  });

  // === IPC: ПАК СЦЕН И ГОРЯЧИЙ РЕФРЕШ OBS ===
  ipcMain.handle('pack-status', () => {
    try { return need(serverManager, 'Сервер').getPackStatus(); }
    catch (e) { return { installedVersion: null, baselineVersion: '1.0.0', canRollback: false, error: e.message }; }
  });

  ipcMain.handle('pack-check', async () => {
    try { return await need(serverManager, 'Сервер').checkPackUpdate(); }
    catch (e) { return { hasUpdate: false, error: e.message }; }
  });

  ipcMain.handle('pack-apply', async (event, opts) => {
    try {
      sendLog(`Обновление пака сцен до v${(opts && opts.version) || '?'}...`, 'info');
      const result = await need(serverManager, 'Сервер').applyPackUpdate(opts || {}, (status) => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('pack-progress', status);
      });
      sendLog(result.success ? `Пак сцен v${result.version} установлен. Сцены перезагружаются.` : `Ошибка пака сцен: ${result.error}`, result.success ? 'success' : 'error');
      return result;
    } catch (e) {
      sendLog(`Ошибка пака сцен: ${e.message}`, 'error');
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('pack-rollback', async () => {
    try {
      const result = await need(serverManager, 'Сервер').rollbackPack();
      sendLog(result.success ? `Пак сцен откачен к v${result.version}` : `Откат не выполнен: ${result.error}`, result.success ? 'success' : 'warn');
      return result;
    } catch (e) {
      sendLog(`Откат не выполнен: ${e.message}`, 'error');
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('scenes-refresh', async (event, payload) => {
    try { return await need(serverManager, 'Сервер').refreshScenes(payload || {}); }
    catch (e) { console.error('[IPC] scenes-refresh:', e.message); return { ok: false, message: e.message }; }
  });

  // === IPC: МЕТРИКИ ПРОИЗВОДИТЕЛЬНОСТИ ===
  /** Обнуление счётчиков шины. Единственный писатель метрик — backend/metrics.js. */
  ipcMain.handle('reset-metrics', () => {
    try {
      const metrics = need(serverManager, 'Сервер').resetMetrics();
      console.log('[IPC] Счётчики метрик сброшены оператором');
      return { status: 'ok', metrics };
    } catch (e) {
      console.error('[IPC] reset-metrics:', e.message);
      return failResult(e);
    }
  });

  // === IPC: РЕЖИМЫ СЦЕН ===
  ipcMain.handle('composite-status', () => {
    try { return need(serverManager, 'Сервер').getCompositeStatus(); }
    catch (e) {
      console.error('[Composite] composite-status упал:', e.message);
      return { supported: false, mode: 'split', busy: false, exists: false, updatedAt: 0, layerCount: 0, widgetCount: 0, scenes: [], canvas: { width: 1920, height: 1080 }, error: e.message };
    }
  });

  ipcMain.handle('composite-assemble', async (event, customPath) => {
    sendLog('Собираю виджеты в слои по текущей раскладке OBS…', 'info');
    try {
      const result = await need(serverManager, 'Сервер').assembleComposite(customPath, sendLog);
      if (result && result.status === 'ok') sendLog(result.message || 'Слои собраны.', 'success');
      else sendLog((result && result.message) || 'Слои не собраны.', result && result.status === 'nothing' ? 'warn' : 'error');
      return result;
    } catch (e) {
      sendLog(`Сбой сборки слоёв: ${e.message}`, 'error');
      return { status: 'error', mode: 'split', message: e.message };
    } finally { pushCompositeStatus(); }
  });

  ipcMain.handle('composite-disassemble', async (event, customPath) => {
    sendLog('Разбираю слои — возвращаю отдельные источники на их места…', 'info');
    try {
      const result = await need(serverManager, 'Сервер').disassembleComposite(customPath, sendLog);
      if (result && result.status === 'ok') sendLog(result.message || 'Слои разобраны.', 'success');
      else sendLog((result && result.message) || 'Слои не разобраны.', 'error');
      return result;
    } catch (e) {
      sendLog(`Сбой разборки слоёв: ${e.message}`, 'error');
      return { status: 'error', mode: 'layers', message: e.message };
    } finally { pushCompositeStatus(); }
  });

  console.log('[IPC] Все мосты зарегистрированы');
}

async function boot() {
  const status = await configManager.init();
  if (status.schema && status.schema.passthrough) {
    console.error('[BOOT] ВНИМАНИЕ: схема в режиме PASSTHROUGH. Конфиг сохраняется, но не нормализуется.');
    (status.schema.errors || []).forEach(e => console.error('[BOOT] ' + e));
  }
  // Единый парсер ссылок грузится ДО серверных модулей: queueStore берёт его синхронно.
  const yt = await require('./backend/utils/youtube').init();
  if (!yt.ok) console.error('[BOOT] Парсер YouTube недоступен — заказы и плейлист не будут распознаваться.');
  // Backend подключается ПОСЛЕ готовности контракта конфига.
  serverManager = require('./backend/serverManager');
  obsManager = require('./backend/obsManager');
  updateManager = require('./backend/updateManager');
  externalSources = require('./backend/externalSources');
  mediaCovers = require('./backend/mediaCovers');
  registerIpc();
  serverManager.startServers();
  serverManager.setRemoteUpdateCallback((newConfig) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('remote-config-update', newConfig);
  });
}

app.whenReady().then(async () => {
  if (!gotLock) return;
  try {
    await boot();
  } catch (e) {
    bootError = e;
    console.error('[BOOT] Критический сбой инициализации:', (e && e.stack) || e.message);
    // Мосты всё равно нужны: без них renderer получит «No handler registered»
    // и не сможет показать причину. Обработчики вернут понятную ошибку через need().
    try { registerIpc(); } catch (e2) { console.error('[BOOT] IPC не зарегистрирован:', e2.message); }
  }
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('before-quit', () => {
  try { configManager.flushSync(); }
  catch (e) { console.error('[QUIT] Flush конфига не удался:', e.message); }
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });