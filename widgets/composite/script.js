/* ФАЙЛ: widgets/composite/script.js — v1
   Хост одного слоя. Читает снятую из OBS раскладку и расставляет виджеты
   внутри себя ровно так, как они стояли на сцене.

   Важные свойства:
   • iframe создаётся в НАТУРАЛЬНУЮ величину виджета → его внутренняя вёрстка не меняется;
   • масштаб/кроп/позиция переносятся из OBS один в один;
   • z-index = исходный sceneItemIndex → порядок слоёв сохранён (Blur накрывает то, что ниже);
   • перезагрузка виджетов идёт ПО ОДНОМУ внутри слоя — плеер не трогается, музыка не рвётся;
   • при повторной сборке существующие iframe переиспользуются (меняется только геометрия).
*/

const PARAMS = new URLSearchParams(window.location.search);
const SCENE = PARAMS.get('scene') || '';
const LAYER = PARAMS.get('layer') || '';
const DEBUG = PARAMS.get('debug') === '1';

const IS_HTTP = window.location.protocol === 'http:' || window.location.protocol === 'https:';
const DATA_URL = IS_HTTP
  ? `${window.location.origin}/data/composite-layout.json`
  : '../../data/composite-layout.json';

const INSTANCE_ID = `${LAYER || 'layer'}-${Math.random().toString(36).slice(2, 8)}`;
const FETCH_ATTEMPTS = 6;
const FETCH_GAP_MS = 1200;
const WS_RETRY_MS = 3000;
const PLAYER_ID = 'player';

const root = document.getElementById('layer-root');
const statusEl = document.getElementById('layer-status');

/** sourceName → { slot, frame, path } — переиспользование iframe между пересборками. */
const slots = new Map();
let ws = null;
let wsTimer = null;
let helloTimer = null;
let lastLayoutAt = 0;

function setStatus(text, isError) {
  if (!DEBUG || !statusEl) return;
  statusEl.textContent = `LAYER ${LAYER || '?'} · ${text}`;
  statusEl.classList.remove('is-hidden');
  statusEl.classList.toggle('is-error', Boolean(isError));
}

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/* ----------------------------------------------------------- геометрия */

function applyGeometry(entry, item) {
  const w = Math.max(1, num(item.width, 1));
  const h = Math.max(1, num(item.height, 1));
  const sx = Math.abs(num(item.scaleX, 1)) || 1;
  const sy = Math.abs(num(item.scaleY, 1)) || 1;
  const cl = Math.max(0, num(item.cropLeft, 0));
  const ct = Math.max(0, num(item.cropTop, 0));
  const cr = Math.max(0, num(item.cropRight, 0));
  const cb = Math.max(0, num(item.cropBottom, 0));

  const visibleW = Math.max(0, w - cl - cr);
  const visibleH = Math.max(0, h - ct - cb);

  const slot = entry.slot;
  slot.style.left = `${num(item.positionX, 0).toFixed(2)}px`;
  slot.style.top = `${num(item.positionY, 0).toFixed(2)}px`;
  slot.style.width = `${(visibleW * sx).toFixed(2)}px`;
  slot.style.height = `${(visibleH * sy).toFixed(2)}px`;
  slot.style.zIndex = String(Math.round(num(item.index, 0)));
  slot.classList.toggle('is-off', item.enabled === false);

  const frame = entry.frame;
  frame.style.width = `${w}px`;
  frame.style.height = `${h}px`;
  frame.style.left = `${(-cl * sx).toFixed(2)}px`;
  frame.style.top = `${(-ct * sy).toFixed(2)}px`;
  frame.style.transform = `scale(${sx}, ${sy})`;
}

function frameUrl(item, stamp) {
  try {
    const base = IS_HTTP ? window.location.origin : 'http://localhost:42069';
    const u = new URL(String(item.url || ''), base);
    u.searchParams.set('cb', String(stamp || Date.now()));
    return u.href;
  } catch (e) {
    console.error('[Composite] Некорректный URL виджета:', item.url, e);
    return '';
  }
}

function pathOf(item) {
  try {
    const base = IS_HTTP ? window.location.origin : 'http://localhost:42069';
    return new URL(String(item.url || ''), base).pathname;
  } catch (e) {
    return String(item.url || '');
  }
}

function createEntry(item, stamp) {
  const slot = document.createElement('div');
  slot.className = 'layer-slot';
  slot.dataset.widget = String(item.id || '');
  slot.dataset.source = String(item.sourceName || '');

  const frame = document.createElement('iframe');
  frame.className = 'layer-frame';
  frame.setAttribute('scrolling', 'no');
  frame.setAttribute('allow', 'autoplay; encrypted-media');
  frame.title = String(item.sourceName || item.id || 'Виджет');
  frame.src = frameUrl(item, stamp);

  slot.appendChild(frame);
  root.appendChild(slot);

  const entry = { slot, frame, path: pathOf(item), id: String(item.id || '') };
  applyGeometry(entry, item);
  return entry;
}

/* ------------------------------------------------------------- раскладка */

function pickLayer(data) {
  if (!data || typeof data !== 'object') return null;
  const scenes = data.scenes || {};
  const scene = scenes[SCENE];
  if (!scene || !Array.isArray(scene.layers)) return null;
  return scene.layers.find(l => String(l.id) === String(LAYER)) || null;
}

function renderLayer(layer, stamp) {
  if (!root) return 0;
  const items = Array.isArray(layer && layer.items) ? layer.items : [];
  const seen = new Set();
  let created = 0;
  let reused = 0;

  for (const item of items) {
    const key = String(item.sourceName || item.id || '');
    if (!key) continue;
    if (seen.has(key)) {
      console.warn('[Composite] Дубликат источника в слое, пропущен:', key);
      continue;
    }
    seen.add(key);

    const nextPath = pathOf(item);
    let entry = slots.get(key);

    if (entry && entry.path === nextPath) {
      // Переиспользуем живой iframe — состояние виджета (плеер, чат, очередь) не теряется.
      applyGeometry(entry, item);
      reused++;
      continue;
    }
    if (entry) {
      entry.slot.remove();
      slots.delete(key);
    }
    entry = createEntry(item, stamp);
    slots.set(key, entry);
    created++;
  }

  for (const [key, entry] of slots) {
    if (!seen.has(key)) {
      entry.slot.remove();
      slots.delete(key);
    }
  }

  console.log(`[Composite] Слой ${LAYER}: виджетов ${items.length}, новых iframe ${created}, переиспользовано ${reused}`);
  setStatus(`сцена «${SCENE}» · виджетов ${items.length} · новых ${created} · живых ${reused}`, false);
  return items.length;
}

async function loadLayout(attempt = 1) {
  try {
    const res = await fetch(`${DATA_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const layer = pickLayer(data);
    if (!layer) {
      const known = Object.keys((data && data.scenes) || {}).join(', ') || 'нет';
      throw new Error(`слой «${LAYER}» не найден для сцены «${SCENE}». Сцены в файле: ${known}`);
    }
    lastLayoutAt = Number(data.updatedAt) || Date.now();
    renderLayer(layer, lastLayoutAt);
    sendAction('COMPOSITE_STATE', {
      scene: SCENE, layer: LAYER, widgets: slots.size, updatedAt: lastLayoutAt, ts: Date.now()
    });
    return true;
  } catch (e) {
    console.error(`[Composite] Раскладка не загружена (попытка ${attempt}/${FETCH_ATTEMPTS}):`, e.message);
    setStatus(`ошибка раскладки: ${e.message}`, true);
    if (attempt < FETCH_ATTEMPTS) {
      await delay(FETCH_GAP_MS);
      return loadLayout(attempt + 1);
    }
    return false;
  }
}

/* -------------------------------------------------- точечная перезагрузка */

function normalizeTargets(raw) {
  if (Array.isArray(raw)) return raw.map(x => String(x).toLowerCase().trim()).filter(Boolean);
  if (typeof raw === 'string' && raw.trim()) return raw.toLowerCase().split(/[\s,]+/).filter(Boolean);
  return [];
}

function refreshChildren(payload = {}) {
  if (payload.scene && String(payload.scene) !== SCENE) return;
  if (payload.layer && String(payload.layer) !== LAYER) return;

  const list = normalizeTargets(payload.widgets);
  const all = list.length === 0 || list.includes('all');
  const explicit = new Set(list.filter(x => x !== 'all'));
  const stamp = Date.now();
  const reloaded = [];

  for (const [key, entry] of slots) {
    const id = entry.id;
    const want = all ? id !== PLAYER_ID : explicit.has(id);
    if (!want) continue;
    const u = new URL(entry.frame.src, window.location.origin);
    u.searchParams.set('cb', String(stamp));
    entry.frame.src = u.href;
    reloaded.push(id);
  }

  console.log(`[Composite] Слой ${LAYER}: перезагружены ${reloaded.join(', ') || '—'}${all ? ' (плеер пропущен)' : ''}`);
  setStatus(`перезагрузка: ${reloaded.join(', ') || 'нечего перезагружать'}`, false);
  sendAction('COMPOSITE_REFRESH_DONE', { scene: SCENE, layer: LAYER, reloaded, ts: Date.now() });
}

/* ------------------------------------------------------------------- шина */

function sendAction(action, payload) {
  if (!ws || ws.readyState !== 1) return false;
  try {
    ws.send(JSON.stringify({ event: 'WIDGET_ACTION', action, payload }));
    return true;
  } catch (e) {
    return false;
  }
}

function hello() {
  if (!ws || ws.readyState !== 1) return;
  try {
    ws.send(JSON.stringify({
      event: 'WIDGET_HELLO',
      widget: 'composite',
      source: 'obs',
      instanceId: INSTANCE_ID,
      master: false
    }));
  } catch (e) {}
}

function connectWS() {
  if (!IS_HTTP) return;
  if (wsTimer) { clearTimeout(wsTimer); wsTimer = null; }
  if (ws) {
    const old = ws;
    ws = null;
    old.onopen = old.onmessage = old.onerror = old.onclose = null;
    try { old.close(); } catch (e) {}
  }

  let sock;
  try {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    sock = new WebSocket(`${protocol}//${window.location.host}`);
  } catch (e) {
    wsTimer = setTimeout(connectWS, WS_RETRY_MS);
    return;
  }
  ws = sock;

  sock.onopen = () => {
    if (ws !== sock) return;
    hello();
    if (helloTimer) clearInterval(helloTimer);
    helloTimer = setInterval(hello, 5000);
    console.log(`[Composite] Слой ${LAYER} на связи с сервером лаунчера`);
  };

  sock.onmessage = (event) => {
    if (ws !== sock) return;
    let msg;
    try { msg = JSON.parse(event.data); } catch (e) { return; }
    if (!msg || msg.event !== 'WIDGET_ACTION') return;
    const payload = msg.payload || {};
    if (msg.action === 'COMPOSITE_REFRESH') { refreshChildren(payload); return; }
    if (msg.action === 'COMPOSITE_RELOAD') { loadLayout(1); return; }
  };

  sock.onerror = () => { try { sock.close(); } catch (e) {} };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null;
    if (helloTimer) { clearInterval(helloTimer); helloTimer = null; }
    wsTimer = setTimeout(connectWS, WS_RETRY_MS);
  };
}

/* ------------------------------------------------------------------ старт */

window.addEventListener('error', (e) => {
  console.error('[Composite] Необработанная ошибка:', e.message);
  setStatus(`ошибка: ${e.message}`, true);
});

window.addEventListener('pagehide', () => {
  if (helloTimer) clearInterval(helloTimer);
  if (wsTimer) clearTimeout(wsTimer);
  try { if (ws) ws.close(); } catch (e) {}
});

(async function boot() {
  if (!root) {
    console.error('[Composite] В DOM нет #layer-root — проверь widgets/composite/index.html');
    return;
  }
  if (!SCENE || !LAYER) {
    console.error('[Composite] Не переданы параметры ?scene= и ?layer=');
    setStatus('нет параметров scene/layer', true);
    return;
  }
  console.log(`[Composite] Старт слоя «${LAYER}» сцены «${SCENE}»`);
  await loadLayout(1);
  connectWS();
})();