/* ФАЙЛ: backend/obs/composite.js — v2
 * РЕЖИМЫ СЦЕН: «Раздельно» ↔ «Слои». Источник правды — data/pack-manifest.json.
 *
 * Что изменилось против v1:
 *  • Префикс слоёв, список сцен и CSS берутся из манифеста, а не из локальных констант.
 *  • Распознавание «нашего» URL делегировано layout.parseWidgetUrl(): принимаются
 *    и /<id>/index.html, и /widgets/<id>/index.html, любой хост, порт должен совпасть.
 *  • Нет манифеста — нет операции: сборка отказывается работать, ничего не удаляется.
 *  • При разборе обратно чинится shutdown у источников, которых нет в снимке.
 *    Потерянный файл раскладки больше не оставляет виджеты выгружаемыми навсегда.
 *
 * Главный принцип сохранён: раскладка берётся ИЗ ЖИВОГО OBS. Что стример оставил
 * на сцене — то и запекается в слой, один в один. Оригиналы НЕ удаляются.
 */

const fs = require('fs');
const path = require('path');
const { obs, connectObs, safeDisconnect } = require('./connection');
const { listItems, ensureItem, applyTransform } = require('./sceneItems');
const layout = require('./layout');

const ROOT = path.join(__dirname, '..', '..');
const DATA_DIR = path.join(ROOT, 'data');
const STATE_PATH = path.join(DATA_DIR, 'composite-layout.json');
const TMP_PATH = STATE_PATH + '.tmp';

const LAYER_PREFIX = layout.LAYER_PREFIX;
const COMPOSITE_ID = 'composite';
const DEFAULT_PORT = 42069;
const STATE_VERSION = 1;

const PACK_SCENES = layout.PACK_SCENES;
const BROWSER_CSS = layout.BROWSER_CSS;

/* ---------------------------------------------------------------- утилиты */

function logger(sendLog) {
  return (message, type = 'info') => {
    try {
      if (typeof sendLog === 'function') sendLog(message, type);
      else console.log(`[Composite:${type}] ${message}`);
    } catch (e) {
      console.log(`[Composite:${type}] ${message}`);
    }
  };
}

function toNum(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function round(value, digits) {
  const k = Math.pow(10, digits);
  return Math.round(toNum(value, 0) * k) / k;
}

function isLayerName(name) {
  return String(name || '').startsWith(LAYER_PREFIX);
}

function sceneShortName(sceneName) {
  const m = String(sceneName || '').match(/\[Сцена\]\s*(.+)$/);
  return (m ? m[1] : String(sceneName || 'Сцена')).trim();
}

function sceneSlug(sceneName) {
  const idx = PACK_SCENES.indexOf(sceneName);
  return `s${idx >= 0 ? idx + 1 : 0}`;
}

function layerName(sceneName, index, total) {
  const short = sceneShortName(sceneName);
  if (total <= 1) return `${LAYER_PREFIX}${short}`;
  if (total === 2) return `${LAYER_PREFIX}${short} · ${index === 0 ? 'низ' : 'верх'}`;
  return `${LAYER_PREFIX}${short} · ${index + 1}`;
}

/**
 * Опознаёт «наш» браузер-источник. Слои исключены — их нельзя запекать повторно.
 * id приходит из манифеста, rel сохраняется для iframe (без служебных nocache/cb).
 */
function parseWidgetUrl(urlStr, port) {
  const id = layout.parseWidgetUrl(urlStr, port);
  if (!id || id === COMPOSITE_ID) return null;
  try {
    const u = new URL(String(urlStr || ''));
    const sp = new URLSearchParams(u.search);
    sp.delete('nocache');
    sp.delete('cb');
    sp.delete('v');
    const q = sp.toString();
    return { id, rel: u.pathname + (q ? `?${q}` : '') };
  } catch (e) {
    return null;
  }
}

function buildLayerUrl(port, sceneName, layerId, stamp) {
  const sp = new URLSearchParams({
    scene: String(sceneName || ''),
    layer: String(layerId || ''),
    v: String(stamp || Date.now())
  });
  return `http://localhost:${port}/composite/index.html?${sp.toString()}`;
}

/* ------------------------------------------------------------ состояние */

function emptyState(port = DEFAULT_PORT) {
  return {
    version: STATE_VERSION,
    mode: 'split',
    updatedAt: 0,
    port: Number(port) || DEFAULT_PORT,
    canvas: { width: 1920, height: 1080 },
    scenes: {},
    restore: { items: [], shutdown: [] }
  };
}

function readState() {
  try {
    if (!fs.existsSync(STATE_PATH)) return emptyState();
    const raw = fs.readFileSync(STATE_PATH, 'utf-8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('корень файла должен быть объектом');
    }
    const base = emptyState(parsed.port);
    return {
      ...base,
      ...parsed,
      version: STATE_VERSION,
      mode: parsed.mode === 'layers' ? 'layers' : 'split',
      canvas: {
        width: Math.max(16, Math.round(toNum(parsed.canvas && parsed.canvas.width, 1920))),
        height: Math.max(16, Math.round(toNum(parsed.canvas && parsed.canvas.height, 1080)))
      },
      scenes: (parsed.scenes && typeof parsed.scenes === 'object') ? parsed.scenes : {},
      restore: {
        items: Array.isArray(parsed.restore && parsed.restore.items) ? parsed.restore.items : [],
        shutdown: Array.isArray(parsed.restore && parsed.restore.shutdown) ? parsed.restore.shutdown : []
      }
    };
  } catch (e) {
    console.error('[Composite] Файл раскладки повреждён, стартую с чистого состояния:', e.message);
    return emptyState();
  }
}

function writeState(state) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const content = JSON.stringify(state, null, 2);
    fs.writeFileSync(TMP_PATH, content, 'utf-8');
    try {
      fs.renameSync(TMP_PATH, STATE_PATH);
    } catch (e) {
      fs.writeFileSync(STATE_PATH, content, 'utf-8');
      try { fs.unlinkSync(TMP_PATH); } catch (e2) { /* tmp уберётся следующей записью */ }
    }
    return true;
  } catch (e) {
    console.error('[Composite] Не удалось записать раскладку:', e.message);
    return false;
  }
}

function getMode() { return readState().mode; }
function isLayersMode() { return getMode() === 'layers'; }

function countState(state) {
  let layers = 0;
  let widgets = 0;
  const scenes = [];
  for (const [name, sc] of Object.entries(state.scenes || {})) {
    const list = Array.isArray(sc && sc.layers) ? sc.layers : [];
    const w = list.reduce((sum, l) => sum + ((l.items || []).length), 0);
    layers += list.length;
    widgets += w;
    scenes.push({ name, short: sceneShortName(name), layers: list.length, widgets: w });
  }
  return { layers, widgets, scenes };
}

function getStatus() {
  const state = readState();
  const c = countState(state);
  return {
    supported: layout.isReady(),
    mode: state.mode,
    updatedAt: state.updatedAt || 0,
    exists: fs.existsSync(STATE_PATH),
    path: STATE_PATH,
    canvas: state.canvas,
    layerCount: c.layers,
    widgetCount: c.widgets,
    scenes: c.scenes,
    manifest: layout.getStatus()
  };
}

/* ------------------------------------------------------- чтение OBS */

async function readCanvas(log) {
  try {
    const v = await obs.call('GetVideoSettings');
    return {
      width: Math.max(16, Math.round(toNum(v.baseWidth, 1920))),
      height: Math.max(16, Math.round(toNum(v.baseHeight, 1080)))
    };
  } catch (e) {
    log('Не удалось прочитать размер холста OBS, использую 1920×1080.', 'warn');
    return { width: 1920, height: 1080 };
  }
}

async function collectBrowserInputs(port, log) {
  const map = new Map();
  let inputs = [];
  try {
    inputs = (await obs.call('GetInputList')).inputs || [];
  } catch (e) {
    log(`Не удалось получить список источников: ${e.message}`, 'error');
    return map;
  }

  for (const input of inputs) {
    const kind = input.unversionedInputKind || input.inputKind;
    if (kind !== 'browser_source') continue;
    if (isLayerName(input.inputName)) continue;
    try {
      const res = await obs.call('GetInputSettings', { inputName: input.inputName });
      const st = res.inputSettings || {};
      const parsed = parseWidgetUrl(st.url, port);
      if (!parsed) continue;
      map.set(input.inputName, {
        id: parsed.id,
        rel: parsed.rel,
        width: Math.max(1, Math.round(toNum(st.width, 1920))),
        height: Math.max(1, Math.round(toNum(st.height, 1080))),
        shutdown: st.shutdown === true
      });
    } catch (e) {
      console.warn('[Composite] GetInputSettings упал для', input.inputName, e.message);
    }
  }
  log(`Виджетов лаунчера найдено в OBS: ${map.size}`, 'info');
  return map;
}

function makeItem(entry, log) {
  const tr = entry.transform;
  const rawSx = toNum(tr.scaleX, 1);
  const rawSy = toNum(tr.scaleY, 1);
  const alignment = toNum(tr.alignment, 5);

  if (rawSx < 0 || rawSy < 0) {
    log(`«${entry.sourceName}»: отрицательный масштаб (зеркало) не переносится в слой — беру модуль.`, 'warn');
  }
  if (alignment !== 5) {
    log(`«${entry.sourceName}»: выравнивание не «по верхнему левому углу» — позиция может отличаться на пару пикселей.`, 'warn');
  }

  return {
    id: entry.info.id,
    sourceName: entry.sourceName,
    url: entry.info.rel,
    width: entry.info.width,
    height: entry.info.height,
    index: entry.index,
    enabled: entry.enabled !== false,
    positionX: round(tr.positionX, 2),
    positionY: round(tr.positionY, 2),
    scaleX: round(Math.abs(rawSx) || 1, 4),
    scaleY: round(Math.abs(rawSy) || 1, 4),
    cropTop: Math.max(0, Math.round(toNum(tr.cropTop, 0))),
    cropBottom: Math.max(0, Math.round(toNum(tr.cropBottom, 0))),
    cropLeft: Math.max(0, Math.round(toNum(tr.cropLeft, 0))),
    cropRight: Math.max(0, Math.round(toNum(tr.cropRight, 0)))
  };
}

/** Снимок ЖИВОЙ раскладки OBS. Предполагает уже открытое соединение. */
async function collectSnapshot(port, sendLog) {
  const log = logger(sendLog);
  const canvas = await readCanvas(log);
  const browsers = await collectBrowserInputs(port, log);

  let sceneNames = [];
  try {
    sceneNames = ((await obs.call('GetSceneList')).scenes || []).map(s => s.sceneName);
  } catch (e) {
    throw new Error(`Не удалось получить список сцен: ${e.message}`);
  }

  const scenes = {};
  const restoreItems = [];
  const shutdownMap = new Map();

  for (const sceneName of PACK_SCENES) {
    if (!sceneNames.includes(sceneName)) {
      log(`Сцена «${sceneName}» не найдена — пропуск.`, 'warn');
      continue;
    }

    let items = [];
    try {
      items = (await listItems(sceneName)).slice().sort((a, b) => a.sceneItemIndex - b.sceneItemIndex);
    } catch (e) {
      log(`Сцена «${sceneName}»: не читается список элементов (${e.message}).`, 'warn');
      continue;
    }

    const classified = [];
    for (const item of items) {
      const info = browsers.get(item.sourceName);
      if (!info) { classified.push({ kind: 'other' }); continue; }
      let transform = null;
      try {
        const res = await obs.call('GetSceneItemTransform', { sceneName, sceneItemId: item.sceneItemId });
        transform = res.sceneItemTransform || {};
      } catch (e) {
        log(`«${item.sourceName}» на «${sceneName}»: трансформ не прочитан (${e.message}).`, 'warn');
        classified.push({ kind: 'other' });
        continue;
      }
      classified.push({
        kind: 'widget',
        sourceName: item.sourceName,
        index: item.sceneItemIndex,
        enabled: item.sceneItemEnabled !== false,
        info,
        transform
      });
    }

    // Прогоны подряд идущих виджетов: всё чужое — разделитель.
    const runs = [];
    let current = null;
    for (const c of classified) {
      if (c.kind !== 'widget') { current = null; continue; }
      if (!current) { current = { startIndex: c.index, entries: [] }; runs.push(current); }
      current.entries.push(c);
    }

    if (!runs.length) {
      log(`«${sceneShortName(sceneName)}»: виджетов нет — слой не нужен.`, 'info');
      scenes[sceneName] = { layers: [] };
      continue;
    }

    const layers = runs.map((run, i) => ({
      id: `${sceneSlug(sceneName)}-l${i + 1}`,
      name: layerName(sceneName, i, runs.length),
      index: run.startIndex,
      items: run.entries.map(entry => makeItem(entry, log))
    }));
    scenes[sceneName] = { layers };

    for (const run of runs) {
      for (const entry of run.entries) {
        restoreItems.push({ sceneName, sourceName: entry.sourceName, enabled: entry.enabled });
        if (!shutdownMap.has(entry.sourceName)) {
          shutdownMap.set(entry.sourceName, entry.info.shutdown === true);
        }
      }
    }
    log(`«${sceneShortName(sceneName)}»: слоёв ${layers.length}, виджетов ${runs.reduce((s, r) => s + r.entries.length, 0)}.`, 'success');
  }

  return {
    canvas,
    scenes,
    restore: {
      items: restoreItems,
      shutdown: Array.from(shutdownMap.entries()).map(([inputName, shutdown]) => ({ inputName, shutdown }))
    }
  };
}

/* ------------------------------------------------------- запись в OBS */

async function applyLayers(state, port, sendLog) {
  const log = logger(sendLog);
  const canvas = state.canvas || { width: 1920, height: 1080 };

  let inputNames = new Set();
  try {
    inputNames = new Set(((await obs.call('GetInputList')).inputs || []).map(i => i.inputName));
  } catch (e) {
    log(`Список источников не прочитан: ${e.message}`, 'warn');
  }

  let sceneNames = [];
  try {
    sceneNames = ((await obs.call('GetSceneList')).scenes || []).map(s => s.sceneName);
  } catch (e) {
    throw new Error(`Не удалось получить список сцен: ${e.message}`);
  }

  let placed = 0;
  for (const [sceneName, sc] of Object.entries(state.scenes || {})) {
    if (!sceneNames.includes(sceneName)) continue;
    const layers = Array.isArray(sc.layers) ? sc.layers : [];

    for (let k = 0; k < layers.length; k++) {
      const layer = layers[k];
      const url = buildLayerUrl(port, sceneName, layer.id, state.updatedAt);
      const settings = {
        url,
        width: canvas.width,
        height: canvas.height,
        css: BROWSER_CSS,
        shutdown: false,
        reroute_audio: true
      };

      try {
        if (!inputNames.has(layer.name)) {
          await obs.call('CreateInput', {
            sceneName, inputName: layer.name, inputKind: 'browser_source', inputSettings: settings
          });
          inputNames.add(layer.name);
          log(`Создан источник «${layer.name}»`, 'success');
        } else {
          await obs.call('SetInputSettings', { inputName: layer.name, inputSettings: settings, overlay: true });
        }

        const { itemId } = await ensureItem(sceneName, layer.name);
        await applyTransform(sceneName, itemId, {
          positionX: 0, positionY: 0, scaleX: 1, scaleY: 1,
          cropTop: 0, cropBottom: 0, cropLeft: 0, cropRight: 0
        });
        await obs.call('SetSceneItemEnabled', { sceneName, sceneItemId: itemId, sceneItemEnabled: true });
        // Каждый уже установленный слой сдвигает индексы на +1 — учитываем это.
        await obs.call('SetSceneItemIndex', {
          sceneName, sceneItemId: itemId,
          sceneItemIndex: Math.max(0, Math.round(toNum(layer.index, 0)) + k)
        });
        placed++;
      } catch (e) {
        log(`Слой «${layer.name}» не размещён: ${e.message}`, 'error');
      }
    }
  }
  return placed;
}

async function hideOriginals(state, sendLog) {
  const log = logger(sendLog);
  const restore = state.restore || { items: [], shutdown: [] };

  for (const rec of restore.shutdown || []) {
    try {
      await obs.call('SetInputSettings', {
        inputName: rec.inputName, inputSettings: { shutdown: true }, overlay: true
      });
    } catch (e) {
      console.warn('[Composite] shutdown:true не применён для', rec.inputName, e.message);
    }
  }

  const byScene = new Map();
  for (const rec of restore.items || []) {
    if (!byScene.has(rec.sceneName)) byScene.set(rec.sceneName, []);
    byScene.get(rec.sceneName).push(rec);
  }

  let hidden = 0;
  for (const [sceneName, recs] of byScene) {
    let items = [];
    try { items = await listItems(sceneName); }
    catch (e) { log(`«${sceneName}»: список элементов не прочитан (${e.message}).`, 'warn'); continue; }
    for (const rec of recs) {
      for (const item of items.filter(i => i.sourceName === rec.sourceName)) {
        try {
          await obs.call('SetSceneItemEnabled', {
            sceneName, sceneItemId: item.sceneItemId, sceneItemEnabled: false
          });
          hidden++;
        } catch (e) {
          console.warn('[Composite] не скрыт', rec.sourceName, e.message);
        }
      }
    }
  }
  log(`Оригиналы скрыты (не удалены): элементов ${hidden}, источников выгружено ${restore.shutdown.length}.`, 'info');
  return hidden;
}

/**
 * Ремонт «осиротевшего» shutdown. Если файл раскладки потерян, оригиналы могли
 * остаться выгружаемыми — это и есть мерцание при переключении сцен.
 * Вызывается ТОЛЬКО при возврате в «Раздельно».
 */
async function repairOrphanShutdown(known, sendLog) {
  const log = logger(sendLog);
  let inputs = [];
  try { inputs = (await obs.call('GetInputList')).inputs || []; }
  catch (e) { return 0; }

  let repaired = 0;
  for (const input of inputs) {
    const kind = input.unversionedInputKind || input.inputKind;
    if (kind !== 'browser_source') continue;
    if (!layout.isWidgetName(input.inputName)) continue;
    if (isLayerName(input.inputName)) continue;
    if (known.has(input.inputName)) continue;
    try {
      const st = (await obs.call('GetInputSettings', { inputName: input.inputName })).inputSettings || {};
      if (st.shutdown !== true) continue;
      await obs.call('SetInputSettings', {
        inputName: input.inputName, inputSettings: { shutdown: false }, overlay: true
      });
      repaired++;
      log(`«${input.inputName}»: выгрузка при скрытии отключена (не было в снимке).`, 'warn');
    } catch (e) {
      console.warn('[Composite] shutdown не отремонтирован:', input.inputName, e.message);
    }
  }
  return repaired;
}

/** Возврат в «Раздельно»: удаляем слои, возвращаем видимость и shutdown. */
async function restoreOriginals(state, sendLog) {
  const log = logger(sendLog);
  const safe = state || emptyState();

  let inputs = [];
  try { inputs = (await obs.call('GetInputList')).inputs || []; }
  catch (e) { log(`Список источников не прочитан: ${e.message}`, 'warn'); }

  const names = new Set(inputs.map(i => i.inputName));
  const layerNames = inputs.filter(i => isLayerName(i.inputName)).map(i => i.inputName);
  for (const sc of Object.values(safe.scenes || {})) {
    for (const layer of (sc.layers || [])) {
      if (names.has(layer.name) && !layerNames.includes(layer.name)) layerNames.push(layer.name);
    }
  }

  for (const name of layerNames) {
    try {
      await obs.call('RemoveInput', { inputName: name });
      log(`Слой удалён: «${name}»`, 'info');
    } catch (e) {
      log(`Слой «${name}» не удалён: ${e.message}`, 'warn');
    }
  }

  const known = new Set();
  for (const rec of (safe.restore && safe.restore.shutdown) || []) {
    known.add(rec.inputName);
    if (!names.has(rec.inputName)) continue;
    try {
      await obs.call('SetInputSettings', {
        inputName: rec.inputName,
        inputSettings: { shutdown: rec.shutdown === true },
        overlay: true
      });
    } catch (e) {
      console.warn('[Composite] shutdown не восстановлен для', rec.inputName, e.message);
    }
  }

  const repaired = await repairOrphanShutdown(known, log);

  const byScene = new Map();
  for (const rec of (safe.restore && safe.restore.items) || []) {
    if (!byScene.has(rec.sceneName)) byScene.set(rec.sceneName, []);
    byScene.get(rec.sceneName).push(rec);
  }

  let shown = 0;
  for (const [sceneName, recs] of byScene) {
    let items = [];
    try { items = await listItems(sceneName); } catch (e) { continue; }
    for (const rec of recs) {
      for (const item of items.filter(i => i.sourceName === rec.sourceName)) {
        try {
          await obs.call('SetSceneItemEnabled', {
            sceneName, sceneItemId: item.sceneItemId, sceneItemEnabled: rec.enabled !== false
          });
          shown++;
        } catch (e) {
          console.warn('[Composite] видимость не восстановлена', rec.sourceName, e.message);
        }
      }
    }
  }

  log(`Оригиналы возвращены: элементов ${shown}, слоёв убрано ${layerNames.length}, shutdown repaired ${repaired}.`, 'success');
  return { shown, removed: layerNames.length, repaired };
}

/** Страховка для «Авто-настройки OBS»: вызвать ВНУТРИ уже открытого соединения. */
async function ensureSplitInside(sendLog) {
  const state = readState();
  if (state.mode !== 'layers') return false;
  logger(sendLog)('Обнаружен режим «Слои» — сначала разбираю слои, чтобы авто-настройка ничего не сломала.', 'warn');
  await restoreOriginals(state, sendLog);
  writeState({ ...emptyState(state.port), canvas: state.canvas, updatedAt: Date.now() });
  return true;
}

/* --------------------------------------------------- публичные операции */

async function runAssemble(customPath, portHttp, sendLog) {
  const log = logger(sendLog);
  const port = Number(portHttp) || DEFAULT_PORT;
  const result = { status: 'ok', mode: 'layers', layers: 0, widgets: 0, scenes: 0, message: '' };
  let connected = false;

  try {
    if (!layout.isReady()) {
      const st = layout.getStatus();
      result.status = 'error';
      result.mode = getMode();
      result.message = `Манифест раскладки недоступен (${st.error}). Сборка отменена, ничего не изменено.`;
      log(result.message, 'error');
      return result;
    }

    log('Слои: подключение к OBS WebSocket...', 'info');
    connected = await connectObs(customPath, log, { label: 'composite-assemble' });
    if (!connected) throw new Error('OBS не отвечает. Проверьте WebSocket: порт 4455, аутентификация снята.');

    // Всегда начинаем с чистого «Раздельно»: иначе снимок прочитает уже скрытые
    // нами источники как «выключенные стримером».
    const prev = readState();
    await restoreOriginals(prev, log);

    log('Снимаю живую раскладку сцен из OBS...', 'info');
    const snapshot = await collectSnapshot(port, log);
    const counts = countState({ scenes: snapshot.scenes });

    if (counts.widgets === 0) {
      result.status = 'nothing';
      result.mode = 'split';
      result.message = 'В сценах пака не найдено ни одного виджета лаунчера. Сначала выполните «Авто-настройка OBS».';
      log(result.message, 'warn');
      writeState({ ...emptyState(port), canvas: snapshot.canvas, updatedAt: Date.now() });
      return result;
    }

    const baking = {
      version: STATE_VERSION,
      mode: 'split',
      updatedAt: Date.now(),
      port,
      canvas: snapshot.canvas,
      scenes: snapshot.scenes,
      restore: snapshot.restore
    };

    // Файл пишем ДО создания источников: страница-слой должна успеть его прочитать.
    if (!writeState(baking)) throw new Error('Не удалось записать data/composite-layout.json');

    const placed = await applyLayers(baking, port, log);
    if (placed === 0) throw new Error('Ни один слой не удалось разместить в OBS.');

    await hideOriginals(baking, log);
    writeState({ ...baking, mode: 'layers', updatedAt: Date.now() });

    result.layers = counts.layers;
    result.widgets = counts.widgets;
    result.scenes = counts.scenes.filter(s => s.layers > 0).length;
    result.message = `Собрано слоёв: ${counts.layers} на ${result.scenes} сценах. Виджетов внутри: ${counts.widgets}. Раскладка сохранена один в один.`;
    log(`✅ ${result.message}`, 'success');
    return result;
  } catch (error) {
    result.status = 'error';
    result.mode = getMode();
    result.message = error.message;
    log(`Ошибка сборки слоёв: ${error.message}`, 'error');
    return result;
  } finally {
    if (connected) await safeDisconnect();
  }
}

async function runDisassemble(customPath, sendLog) {
  const log = logger(sendLog);
  const result = { status: 'ok', mode: 'split', removed: 0, restored: 0, repaired: 0, message: '' };
  let connected = false;

  try {
    log('Слои: подключение к OBS WebSocket...', 'info');
    connected = await connectObs(customPath, log, { label: 'composite-disassemble' });
    if (!connected) throw new Error('OBS не отвечает. Проверьте WebSocket: порт 4455, аутентификация снята.');

    const state = readState();
    const res = await restoreOriginals(state, log);
    writeState({ ...emptyState(state.port), canvas: state.canvas, updatedAt: Date.now() });

    result.removed = res.removed;
    result.restored = res.shown;
    result.repaired = res.repaired || 0;
    result.message = `Слои разобраны. Отдельных источников возвращено: ${res.shown}. Раскладка не изменялась.`;
    if (result.repaired) result.message += ` Дополнительно снята выгрузка у ${result.repaired} ист.`;
    log(`✅ ${result.message}`, 'success');
    return result;
  } catch (error) {
    result.status = 'error';
    result.mode = getMode();
    result.message = error.message;
    log(`Ошибка разборки слоёв: ${error.message}`, 'error');
    return result;
  } finally {
    if (connected) await safeDisconnect();
  }
}

module.exports = {
  LAYER_PREFIX,
  STATE_PATH,
  DEFAULT_PORT,
  isLayerName,
  readState,
  writeState,
  getStatus,
  getMode,
  isLayersMode,
  ensureSplitInside,
  runAssemble,
  runDisassemble
};