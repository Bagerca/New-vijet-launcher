// ФАЙЛ: js/views/perf/probe/index.js
/* ФАЙЛ: js/views/perf/probe/index.js — v1
* ЖИЗНЕННЫЙ ЦИКЛ ПАНЕЛИ ЗОНДА. bind + подписка на SCENE_ACTIVE + публичный вход.
*
* bindScene идемпотентен на всё приложение: флаг живёт в синглтоне состояния.
* renderProbePanel идемпотентен: повторный вызов обновляет данные и динамические
* части, не пересоздавая контролы.
*/
import { store } from '../../../store.js';
import { state } from './state.js';
import { activeSceneIndex } from './model.js';
import * as dom from './dom.js';
import { loadManifest } from './manifest.js';
import { readViews } from './views.js';
import { onClick, onInput, onChange, onKey } from './events.js';
function bindScene() {
if (state.sceneBound) return;
state.sceneBound = true;
store.onAction((action, payload) => {
if (action !== 'SCENE_ACTIVE' || !payload) return;
state.scene = payload.scene || null;
state.sceneWidgets = Array.isArray(payload.widgets) ? payload.widgets.map(x => String(x).toLowerCase()) : null;
state.sceneOk = Boolean(payload.ok);
state.sceneLayers = Boolean(payload.layers);
state.sceneTs = Number(payload.ts) || Date.now();
if (state.matrixScene === null) state.matrixScene = activeSceneIndex();
if (state.root && state.root.isConnected) dom.render();
});
}
function bind(root) {
state.root = root;
state.bound = true;
state.sig = {};
state.views = readViews();
dom.bind(root, { onClick, onInput, onChange, onKey });
bindScene();
loadManifest();
}
/**
* Точка входа из dom.renderProbes.
* @param {Array} rows все свежие пробы
* @param {boolean|null} supported поддержка longtask
* @param {Function} historyOf доступ к истории виджета
*/
export function renderProbePanel(rows, supported, historyOf) {
const root = document.getElementById('pf-probe-root');
if (!root) return;
if (state.root !== root || !root.querySelector('#pb-shell')) bind(root);
state.rows = Array.isArray(rows) ? rows : [];
state.supported = supported;
state.probeHistory = typeof historyOf === 'function' ? historyOf : null;
if (state.drawerKey && !state.rows.some(r => r.key === state.drawerKey)) {
state.drawerKey = null;
state.sig.drawer = null;
}
dom.render();
}