// ФАЙЛ: js/views/perf/probe/manifest.js
/* ФАЙЛ: js/views/perf/probe/manifest.js — v1
* ЗАГРУЗКА МАНИФЕСТА РАСКЛАДКИ. HTTP → relative fallback.
* После применения вызывает dom.render(), чтобы панель сразу показала сцены.
*/
import { MANIFEST_HTTP } from './constants.js';
import { state } from './state.js';
import { buildMembership, activeSceneIndex } from './model.js';
import * as dom from './dom.js';
function manifestRelative() {
try { return new URL('../../../../data/pack-manifest.json', import.meta.url).href; }
catch (e) { return '../../../../data/pack-manifest.json'; }
}
export async function loadManifest() {
if (state.manifestState === 'loading' || state.manifestState === 'ready') return;
state.manifestState = 'loading';
const urls = [MANIFEST_HTTP, manifestRelative()];
for (const url of urls) {
try {
const res = await fetch(url, { cache: 'no-store' });
if (!res.ok) continue;
const data = await res.json();
if (!data || !Array.isArray(data.scenes) || !Array.isArray(data.widgets)) continue;
state.manifest = data;
state.membership = buildMembership(data);
state.manifestState = 'ready';
state.manifestError = '';
if (state.matrixScene === null) state.matrixScene = activeSceneIndex();
dom.render();
return;
} catch (e) {
state.manifestError = (e && e.message) || 'недоступен';
}
}
state.manifestState = 'error';
dom.render();
}