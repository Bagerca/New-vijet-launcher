/* ФАЙЛ: js/views/widgetsV2View.js — v20 (статический реестр вместо dynamic import для file:// совместимости) */
import { V2_DASHBOARDS } from '../../data/v2Registry.js';
import { getDashboardModule, getRegisteredIds } from '../dashboardRegistry.js';

const GROUPS = [
  { id: 'overlay', label: 'Оверлеи' },
  { id: 'chat', label: 'Чат' },
  { id: 'media', label: 'Медиа' },
  { id: 'scene', label: 'Экраны сцен' }
];

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Классификация ошибок загрузки дашборда.
 * v20: добавлено определение проблемы file:// протокола и отсутствия в реестре.
 */
function classifyImportError(e, id) {
  const msg = String((e && e.message) || e || '');

  // НОВАЯ ПРОВЕРКА: дашборд не зарегистрирован в реестре
  if (/не зарегистрирован|не найден в реестре/i.test(msg)) {
    return {
      title: 'Дашборд не зарегистрирован',
      hint: `Виджет «${esc(id)}» отсутствует в js/dashboardRegistry.js. Добавьте import и запись в карту dashboardRegistry, затем обновите страницу.`
    };
  }

  // НОВАЯ ПРОВЕРКА: file:// протокол (на случай если кто-то вернёт dynamic import)
  if (window.location.protocol === 'file:' && /Failed to fetch|Importing a module script failed|error loading dynamically imported module|Failed to load module script|CORS/i.test(msg)) {
    return {
      title: 'Блокировка протокола file://',
      hint: 'Динамический import() заблокирован браузером на протоколе file://. Используйте статический реестр (js/dashboardRegistry.js) или запустите через локальный сервер (npx serve).'
    };
  }

  // Классические ошибки модулей
  if (/Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Failed to load module script/i.test(msg)) {
    return {
      title: 'Модуль дашборда не найден',
      hint: 'Отсутствует файл widgets/<виджет>/dashboard/Dashboard.js или один из его импортов. Для экранов сцен обязателен widgets/shared/sceneDashboard.js и widgets/shared/sceneScreens.js.'
    };
  }
  if (/does not provide an export named/i.test(msg)) {
    return {
      title: 'Нет нужного экспорта',
      hint: 'Файл сохранён не полностью. Проверь конец файла — там должен быть export default { render, preload, mount, onParamsChange, unmount }.'
    };
  }
  if (/Unexpected token|Unexpected end of input|SyntaxError/i.test(msg)) {
    return { title: 'Синтаксическая ошибка в модуле', hint: 'Файл дашборда повреждён или скопирован не полностью (частая причина — обрезанный конец файла).' };
  }
  return { title: 'Ошибка загрузки дашборда', hint: 'Полный текст ошибки ниже и в консоли (Ctrl+Shift+I).' };
}

function resolveDashboard(mod) {
  if (!mod) return null;
  if (mod.default && typeof mod.default.render === 'function') return mod.default;
  if (typeof mod.render === 'function') return mod;
  return null;
}

export const WidgetsV2View = {
  _module: null,
  _widgetId: null,
  _token: 0,
  _retryHandler: null,
  _lastParams: null,
  _lastState: null,
  render: (state, params) => {
    const all = state.widgetsManifest;
    const entries = V2_DASHBOARDS
      .map(d => ({ ...d, widget: all.find(w => w.id === d.id) }))
      .filter(d => Boolean(d.widget));
    const config = state.config.widgets;
    const activeId = params?.id || entries[0]?.id;
    if (!entries.find(d => d.id === activeId)) {
      return `<div class="card" style="padding:40px; color: var(--text-primary);">Виджет не найден</div>`;
    }
    const href = (entry) => {
      const sp = new URLSearchParams();
      sp.set('id', entry.id);
      entry.ownParams.forEach(key => {
        const value = params?.[key];
        if (value !== undefined && value !== null && value !== '') sp.set(key, value);
      });
      return `#/widgets-v2?${sp.toString()}`;
    };
    const navItem = (entry) => {
      const widget = entry.widget;
      const isActive = widget.id === activeId;
      const masterKeys = ['enabled', 'isActive', 'isVisible', 'playlistEnabled'];
      const master = widget.controls.find(c => masterKeys.includes(c.key));
      let on = true;
      if (master) {
        const v = config[widget.id]?.[master.key] ?? master.default;
        on = v === true || String(v) === 'true';
      }
      return `
        <a href="${href(entry)}" class="v2-nav-item ${isActive ? 'active' : ''}">
          <div class="d-flex align-center gap-sm">
            <span class="v2-dot ${on ? 'v2-dot-on' : ''}"></span>
            <span>${esc(widget.title)}</span>
          </div>
        </a>`;
    };
    const used = new Set();
    let nav = '';
    GROUPS.forEach(group => {
      const list = entries.filter(e => (e.widget.category || 'overlay') === group.id);
      if (!list.length) return;
      list.forEach(e => used.add(e.id));
      nav += `
        <div class="v2-nav-group">
          <div class="v2-nav-group-title">${esc(group.label)} <em>${list.length}</em></div>
          <div class="v2-nav-group-items">${list.map(navItem).join('')}</div>
        </div>`;
    });
    const rest = entries.filter(e => !used.has(e.id));
    if (rest.length) {
      nav += `
        <div class="v2-nav-group">
          <div class="v2-nav-group-title">Прочее <em>${rest.length}</em></div>
          <div class="v2-nav-group-items">${rest.map(navItem).join('')}</div>
        </div>`;
    }
    return `
      <div class="v2-layout">
        <aside class="v2-sidebar card">
          <div class="v2-side-head"><span class="v2-side-title">ВИДЖЕТЫ</span><span class="v2-beta">BETA</span></div>
          <nav class="v2-nav-list">${nav}</nav>
          <div class="v2-legend"><b>Зелёная точка</b> — виджет сейчас включён и виден на стриме. Экраны сцен — фон трансляции, они всегда на экране.</div>
        </aside>
        <section class="v2-main-area" id="v2-dynamic-content">
          <div class="v2-skeleton"><div class="v2-sk" style="height:44%;"></div><div class="v2-sk" style="flex:1;"></div></div>
        </section>
      </div>`;
  },
  onParamsChange: (params, state) => {
    const id = params?.id || 'player';
    if (WidgetsV2View._widgetId && id !== WidgetsV2View._widgetId) return false;
    const mod = WidgetsV2View._module;
    if (mod && typeof mod.onParamsChange === 'function') {
      try { return mod.onParamsChange(params, state) !== false; }
      catch (e) { console.error('[V2] onParamsChange:', e); return false; }
    }
    return false;
  },
  _showError: (area, id, error) => {
    const info = classifyImportError(error, id);
    const message = String((error && error.stack) || (error && error.message) || error || 'Неизвестная ошибка');
    area.innerHTML = `
      <div class="card v2-err">
        <div class="v2-err-title">${esc(info.title)}</div>
        <div class="v2-err-path">widgets/${esc(id)}/dashboard/Dashboard.js</div>
        <div class="v2-err-hint">${esc(info.hint)}</div>
        <pre class="v2-err-msg">${esc(message)}</pre>
        <div class="d-flex gap-sm">
          <button class="btn btn-primary" id="v2-retry-btn">Повторить загрузку</button>
        </div>
      </div>`;
    const btn = document.getElementById('v2-retry-btn');
    if (WidgetsV2View._retryHandler && btn) btn.removeEventListener('click', WidgetsV2View._retryHandler);
    WidgetsV2View._retryHandler = () => {
      const state = WidgetsV2View._lastState;
      const params = WidgetsV2View._lastParams || { id };
      area.innerHTML = `<div class="v2-skeleton"><div class="v2-sk" style="height:44%;"></div><div class="v2-sk" style="flex:1;"></div></div>`;
      WidgetsV2View.mount(params, state);
    };
    if (btn) btn.addEventListener('click', WidgetsV2View._retryHandler);
  },
  mount: async (params, state) => {
    const token = ++WidgetsV2View._token;
    const id = params?.id || 'player';
    WidgetsV2View._lastParams = params;
    WidgetsV2View._lastState = state;
    const area = document.getElementById('v2-dynamic-content');
    if (!area) return;

    // Проверяем регистрацию в v2Registry
    if (!V2_DASHBOARDS.some(d => d.id === id)) {
      WidgetsV2View._showError(area, id, new Error(`Дашборд "${id}" не подключён к реестру data/v2Registry.js.`));
      return;
    }

    // === СТАТИЧЕСКИЙ РЕЕСТР вместо dynamic import ===
    // getDashboardModule() возвращает модуль синхронно из предзагруженного реестра.
    // Это гарантирует работу через file:// (Electron) без CORS-ошибок.
    let mod;
    try {
      mod = getDashboardModule(id);
      if (!mod) {
        const registered = getRegisteredIds().join(', ');
        throw new Error(
          `Дашборд "${id}" не зарегистрирован в js/dashboardRegistry.js.\n` +
          `Зарегистрированные id: ${registered}\n` +
          `Добавьте import и запись в карту dashboardRegistry.`
        );
      }
      console.log(`[V2] Дашборд "${id}" получен из статического реестра`);
    } catch (e) {
      console.error(`[V2] Загрузка дашборда "${id}" провалена:`, e);
      if (token !== WidgetsV2View._token) return;
      WidgetsV2View._showError(area, id, e);
      return;
    }

    if (token !== WidgetsV2View._token) return;

    const dash = resolveDashboard(mod);
    if (!dash) {
      const keys = Object.keys(mod || {}).join(', ') || 'модуль без экспортов';
      console.error(`[V2] "${id}": нет render(). Экспорты: ${keys}`, mod);
      WidgetsV2View._showError(area, id, new Error(
        `Модуль загружен, но не отдаёт render().\n` +
        `Найденные экспорты: ${keys}\n` +
        `Сохрани файл widgets/${id}/dashboard/Dashboard.js целиком — он должен содержать export default { render, preload, mount, onParamsChange, unmount }.`
      ));
      return;
    }

    // preload (загрузка CSS дашборда) — оставляем async для совместимости
    if (typeof dash.preload === 'function') {
      try {
        const ok = await dash.preload();
        if (ok === false) console.warn(`[V2] Стили "${id}" загружены не полностью.`);
      } catch (e) {
        console.warn(`[V2] preload "${id}" упал, рендерю без ожидания:`, e);
      }
    }

    if (token !== WidgetsV2View._token) return;

    try {
      WidgetsV2View._module = dash;
      WidgetsV2View._widgetId = id;
      area.innerHTML = dash.render(state, params);
      const rootEl = area.firstElementChild;
      if (rootEl) rootEl.classList.add('v2-fade');
      if (typeof dash.mount === 'function') dash.mount(params, state);
      console.log(`[V2] дашборд ${id} смонтирован (статический реестр)`);
    } catch (e) {
      console.error(`[V2] Рендер дашборда "${id}" провален:`, e);
      try { if (dash.unmount) dash.unmount(); } catch (e2) {}
      WidgetsV2View._module = null;
      WidgetsV2View._widgetId = null;
      WidgetsV2View._showError(area, id, e);
    }
  },
  unmount: () => {
    WidgetsV2View._token++;
    const btn = document.getElementById('v2-retry-btn');
    if (btn && WidgetsV2View._retryHandler) btn.removeEventListener('click', WidgetsV2View._retryHandler);
    WidgetsV2View._retryHandler = null;
    const mod = WidgetsV2View._module;
    if (mod && typeof mod.unmount === 'function') {
      try { mod.unmount(); } catch (e) { console.error('[V2] unmount:', e); }
    }
    WidgetsV2View._module = null;
    WidgetsV2View._widgetId = null;
  }
};