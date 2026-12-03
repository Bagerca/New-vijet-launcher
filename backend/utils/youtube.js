/* ФАЙЛ: backend/utils/youtube.js — v1
 * МОСТ к единому ESM-парсеру data/youtube.js.
 *
 * Зачем: бэкенд — CommonJS, виджеты — ESM. Дублировать regex нельзя (уже был дрейф).
 * Node 20 (Electron 29) не умеет require() ESM, поэтому грузим через dynamic import
 * один раз на старте, до подключения серверных модулей (main.js → boot()).
 *
 * Поведение до init(): parseYouTube возвращает null и пишет предупреждение.
 * Это деградация, а не падение: заказ не примется, плейлист не соберётся.
 * В штатном порядке старта init() всегда выполнен раньше первого вызова.
 */
const path = require('path');
const { pathToFileURL } = require('url');

const FILE = path.join(__dirname, '..', '..', 'data', 'youtube.js');
let impl = null;
let loadError = null;
let warned = false;

async function init() {
  if (impl) return { ok: true, file: FILE };
  try {
    impl = await import(pathToFileURL(FILE).href);
    if (typeof impl.parseYouTube !== 'function' || typeof impl.youTubeVideoId !== 'function') {
      impl = null;
      throw new Error('модуль не экспортирует parseYouTube / youTubeVideoId');
    }
    loadError = null;
    console.log('[YouTube] Единый парсер загружен: data/youtube.js');
    return { ok: true, file: FILE };
  } catch (e) {
    loadError = e.message;
    console.error('[YouTube] Парсер не загрузился:', e.message);
    console.error('[YouTube] Проверь целостность data/youtube.js и data/package.json (type: module)');
    return { ok: false, error: e.message };
  }
}

function isReady() { return Boolean(impl); }
function getStatus() { return { ready: isReady(), file: FILE, error: loadError }; }

function notReady(fn) {
  if (!warned) {
    warned = true;
    console.warn(`[YouTube] ${fn} вызван до init() — возвращаю null. Проверь порядок старта.`);
  }
  return null;
}

function parseYouTube(input) {
  if (!impl) return notReady('parseYouTube');
  try { return impl.parseYouTube(input); }
  catch (e) { console.error('[YouTube] parseYouTube упал:', e.message); return null; }
}

function youTubeVideoId(input) {
  if (!impl) return notReady('youTubeVideoId');
  try { return impl.youTubeVideoId(input); }
  catch (e) { console.error('[YouTube] youTubeVideoId упал:', e.message); return null; }
}

module.exports = { init, isReady, getStatus, parseYouTube, youTubeVideoId, FILE };