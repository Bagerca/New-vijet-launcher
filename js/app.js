/* ФАЙЛ: js/app.js — v5.1
 * ТОЧКА ВХОДА RENDERER. Маршруты, живой сайдбар, мосты IPC, глобальная диагностика.
 *
 * НОВОЕ В v5.1:
 *  • Пробник OBS смягчён: интервал 10 с вместо 5, не работает в свёрнутом окне,
 *    страховочный таймаут 3 с на случай зависшего сокета. Каждый пробник гарантированно
 *    закрывается — висячих соединений больше нет.
 *    ВАЖНО: полностью убрать этот сокет нельзя — бэкенд НЕ держит постоянное
 *    соединение с OBS (подключается только на время операции), поэтому статуса
 *    OBS в /api/ping нет. Настоящее решение — постоянное соединение бэкенда
 *    с OBS и трансляция статуса по шине; это отдельная архитектурная задача.
 *  • Глобальные window.onerror / unhandledrejection: причина падения видна
 *    в журнале лаунчера, а не только в DevTools. Спам ограничен пятью сообщениями.
 *
 * СОХРАНЕНО: карта редиректов, error-boundary экрана, favicon из icon-пака,
 * window.store для DevTools, фоновые проверки обновлений, подписка сайдбара.
 */
import { store, Store } from './store.js';
import { Router } from './router.js';
import { Sidebar, syncSidebar } from './components/sidebar.js';
import { icons } from './utils/icons.js';
import { HomeView } from './views/homeView.js';
import { WidgetsV2View } from './views/widgetsV2View.js';
import { RemoteView } from './views/remoteView.js';
import { SettingsView } from './views/settingsView.js';
import { GuideView } from './views/guideView.js';

const appContainer = document.getElementById('app');

const routes = {
  '#/home': HomeView,
  '#/widgets-v2': WidgetsV2View,
  '#/remote': RemoteView,
  '#/settings': SettingsView,
  '#/guide': GuideView
};

/** Удалённые маршруты → актуальные. Старые закладки не ломаются. */
const redirects = {
  '#/widgets': '#/widgets-v2'
};

const OBS_PROBE_URL = 'ws://127.0.0.1:4455';
const OBS_PROBE_MS = 10000;
const OBS_PROBE_TIMEOUT = 3000;

function escapeHtml(str) {
  return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Никогда не оставляем пустой #app: любая ошибка экрана превращается в читаемую карточку. */
function renderAppLayout(path, ViewObj, params, state) {
  let viewHtml = '';
  try {
    viewHtml = ViewObj.render(state, params);
  } catch (e) {
    console.error('[App] Экран упал при рендере:', e);
    try { store.addLog(`Ошибка экрана ${path}: ${e.message}`, 'error'); } catch (e2) {}
    viewHtml = `
      <header class="view-header">
        <h1 class="view-title">Экран не собрался</h1>
        <p class="view-subtitle">Ядро лаунчера работает — упал только этот экран. Ниже текст ошибки.</p>
      </header>
      <section class="card" style="border-color: var(--color-danger-dim);">
        <h3 class="text-lg text-bold mb-sm" style="color: var(--color-danger);">${escapeHtml(path)}</h3>
        <pre style="white-space: pre-wrap; word-break: break-word; font-family: var(--font-mono); font-size: 12px; color: var(--color-warning); background: var(--bg-input); border: 1px solid var(--border-subtle); border-left: 3px solid var(--color-danger); padding: 14px; border-radius: var(--radius-sm); max-height: 260px; overflow: auto;">${escapeHtml((e && e.stack) || (e && e.message) || e)}</pre>
        <div class="d-flex gap-sm mt-md flex-wrap">
          <a href="#/home" class="btn btn-primary">На дашборд</a>
          <button class="btn btn-secondary" onclick="location.reload()">Перезагрузить интерфейс</button>
        </div>
        <p class="text-secondary text-sm mt-md">Если ошибка повторяется — пришлите текст из консоли (Ctrl+Shift+I).</p>
      </section>`;
  }
  appContainer.innerHTML = `
    ${Sidebar(path)}
    <main class="main-wrapper" id="main-wrapper">${viewHtml}</main>`;
}

/**
 * Пробник доступности OBS WebSocket. Бэкенд не держит постоянное соединение,
 * поэтому наличие OBS проверяется отсюда. Один короткий сокет раз в 10 секунд,
 * только когда окно видно; каждый пробник закрывается по факту или по таймауту.
 */
function monitorOBSConnection() {
  let timer = null;

  const setStatus = (status) => {
    if (store.getState().obsStatus !== status) store.setState({ obsStatus: status });
  };
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(probe, OBS_PROBE_MS);
  };

  const probe = () => {
    if (document.hidden) { schedule(); return; }
    let ws;
    try { ws = new WebSocket(OBS_PROBE_URL); }
    catch (e) { setStatus('disconnected'); schedule(); return; }

    let done = false;
    let guard = null;
    const finish = (status) => {
      if (done) return;
      done = true;
      if (guard) { clearTimeout(guard); guard = null; }
      ws.onopen = ws.onerror = ws.onclose = null;
      try { ws.close(); } catch (e) { /* уже закрыт */ }
      setStatus(status);
      schedule();
    };

    guard = setTimeout(() => finish('disconnected'), OBS_PROBE_TIMEOUT);
    ws.onopen = () => finish('connected');
    ws.onerror = () => finish('disconnected');
    ws.onclose = () => finish('disconnected');
  };

  document.addEventListener('visibilitychange', () => { if (!document.hidden) probe(); });
  probe();
}

/** Глобальная диагностика renderer: причина падения попадает в журнал, спам ограничен. */
function installGlobalErrorReporting() {
  let reported = 0;
  const report = (kind, detail) => {
    console.error(`[App:${kind}]`, detail);
    if (reported >= 5) return;
    reported++;
    const text = (detail && (detail.message || detail.reason)) || String(detail);
    try { store.addLog(`Ошибка интерфейса (${kind}): ${text}`, 'error'); } catch (e) { /* ignore */ }
  };
  window.addEventListener('error', (e) => report('error', e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => report('promise', e.reason));
}

function api() { return window.obsAPI || null; }
function has(name) { const a = api(); return Boolean(a && typeof a[name] === 'function'); }

async function checkBackgroundUpdates() {
  if (!store.state.isElectronEnv) return;
  if (has('checkForUpdates')) {
    try {
      const updateInfo = await api().checkForUpdates();
      store.setUpdateInfo(updateInfo);
      if (updateInfo && updateInfo.hasUpdate) store.addLog(`Доступна новая версия ядра: v${updateInfo.latestVersion}!`, 'info');
    } catch (err) {
      console.warn('[BOOTSTRAP] Проверка обновлений ядра пропущена:', err.message);
    }
  }
  if (has('checkPackUpdate')) {
    try {
      const packInfo = await api().checkPackUpdate();
      store.setPackInfo({ ...packInfo, isChecking: false, supported: true });
      if (packInfo && packInfo.hasUpdate) store.addLog(`Доступен пак сцен v${packInfo.latestVersion} — обновляется без перезапуска!`, 'info');
    } catch (err) {
      console.warn('[BOOTSTRAP] Проверка пака сцен пропущена:', err.message);
      store.setPackInfo({ supported: false, isChecking: false });
    }
  } else {
    store.setPackInfo({ supported: false });
  }
}

function subscribeServerActions() {
  store.onAction((action, payload) => {
    if (action === 'SCENES_REFRESH_RESULT' || action === 'SCENES_ENSURE_RESULT') {
      const p = payload || {};
      store.addLog(p.message || 'Перезагрузка сцен завершена', p.ok ? 'success' : 'warn');
      store.setPackInfo({ isRefreshing: false, lastRefresh: { ok: Boolean(p.ok), message: p.message || '', ts: p.ts || Date.now() } });
      return;
    }
    if (action === 'PACK_UPDATED') {
      const p = payload || {};
      store.addLog(p.kind === 'rollback' ? `Пак сцен откачен к v${p.version}` : `Пак сцен обновлён до v${p.version}`, 'success');
      store.setPackInfo({ hasUpdate: false, isApplying: false, statusText: '' });
      if (has('getPackStatus')) {
        api().getPackStatus().then(st => store.setPackInfo({
          installedVersion: st.installedVersion,
          baselineVersion: st.baselineVersion,
          previousVersion: st.previousVersion,
          canRollback: st.canRollback,
          repo: st.repo
        })).catch(() => {});
      }
    }
  });
}

/** Favicon — та же кибер-лиса из icon-пака (единый источник, без отдельного asset-файла). */
function applyFavicon() {
  try {
    const link = document.createElement('link');
    link.rel = 'icon';
    link.type = 'image/svg+xml';
    link.href = 'data:image/svg+xml,' + encodeURIComponent(icons.foxLogo(64));
    document.head.appendChild(link);
    console.log('[App] Favicon установлен (кибер-лиса)');
  } catch (e) {
    console.warn('[App] Favicon не установлен:', e);
  }
}

/**
 * DEV-мост в консоль DevTools. ES-модули не попадают в window сами,
 * поэтому без этого `store` в консоли не виден (ReferenceError).
 */
function exposeDevTools() {
  try {
    window.store = store;
    window.Store = Store;
    console.log('%c[DEV] window.store доступен: store.setUpdateInfo({…}), store.setPackInfo({…}), store.setState({…})', 'color:#00ff66;font-weight:bold');
  } catch (e) {
    console.warn('[DEV] Не удалось открыть store в window:', e);
  }
}

async function bootstrap() {
  exposeDevTools();
  installGlobalErrorReporting();
  console.log('[BOOTSTRAP] SPA старт. Маршруты:', Object.keys(routes).join(', '));
  applyFavicon();

  if (store.state.isElectronEnv) {
    const a = api();
    if (a && typeof a.onLog === 'function') a.onLog((data) => store.addLog(data.message, data.type));
    if (a && typeof a.onRemoteConfigUpdate === 'function') a.onRemoteConfigUpdate((config) => store.syncFromRemote(config));
    if (a && typeof a.onUpdateProgress === 'function') {
      a.onUpdateProgress((status) => {
        store.setUpdateInfo({
          isUpdating: status.stage !== 'completed' && status.stage !== 'error',
          progressPercent: status.percent,
          statusText: status.text
        });
        if (status.stage === 'completed') store.setUpdateInfo({ hasUpdate: false, isUpdating: false });
      });
    }
    if (a && typeof a.onPackProgress === 'function') {
      a.onPackProgress((status) => {
        store.setPackInfo({
          isApplying: status.stage !== 'completed' && status.stage !== 'error',
          progressPercent: status.percent,
          statusText: status.text
        });
        if (status.stage === 'completed') store.setPackInfo({ hasUpdate: false, isApplying: false });
      });
    }
    if (has('getConfig')) {
      try {
        const config = await a.getConfig();
        if (config) store.updateConfig(config);
      } catch (e) { store.addLog('Не удалось загрузить конфиг при старте', 'warn'); }
    }
    if (has('getPackStatus')) {
      try {
        const st = await a.getPackStatus();
        store.setPackInfo({
          installedVersion: st.installedVersion,
          baselineVersion: st.baselineVersion,
          previousVersion: st.previousVersion,
          canRollback: st.canRollback,
          repo: st.repo,
          supported: true
        });
        console.log('[BOOTSTRAP] Пак сцен:', st.installedVersion ? `v${st.installedVersion}` : 'встроенный');
      } catch (e) {
        console.warn('[BOOTSTRAP] Статус пака сцен недоступен:', e.message);
        store.setPackInfo({ supported: false });
      }
    } else {
      store.setPackInfo({ supported: false });
    }
  } else {
    store.setPackInfo({ supported: false });
  }

  subscribeServerActions();

  // Живой сайдбар: одна подписка на всё приложение, syncSidebar сам guard'ит узлы.
  store.subscribe((state) => syncSidebar(state));
  console.log('[BOOTSTRAP] Подписка сайдбара на Store активна');

  monitorOBSConnection();

  const router = new Router(routes, store, renderAppLayout, redirects);
  router.init();

  setTimeout(checkBackgroundUpdates, 1500);
}

bootstrap();