/* ФАЙЛ: backend/obs/exportLayout.js — v2
 * ГЛУБОКИЙ ЭКСПОРТ РАСКЛАДКИ + ДИАГНОСТИКА. Только чтение, ничего не меняет.
 *
 * Ключевое исправление: раньше модуль открывал сокет напрямую через obs.connect(),
 * а в конце вызывал safeDisconnect() — и рвал соединение ЧУЖОЙ операции
 * (сборка слоёв, авто-настройка). Теперь вход только через connectObs(),
 * который берёт мьютекс жизненного цикла, и парный safeDisconnect().
 *
 * Новое: аудит браузер-источников. Для каждого видно shutdown / reroute_audio /
 * распознанный id виджета — это прямой инструмент диагностики «мерцания».
 */

const { obs, connectObs, safeDisconnect } = require('./connection');
const { listItems } = require('./sceneItems');
const layout = require('./layout');
const externalSources = require('../externalSources');

function logger(sendLog) {
  return (message, type = 'info') => {
    try {
      if (typeof sendLog === 'function') sendLog(message, type);
      else console.log(`[Export:${type}] ${message}`);
    } catch (e) {
      console.log(`[Export:${type}] ${message}`);
    }
  };
}

async function readVolume(inputName) {
  try {
    const v = await obs.call('GetInputVolume', { inputName });
    return Number(Number(v.inputVolumeDb).toFixed(2));
  } catch (e) { return 0; }
}

async function readMute(inputName) {
  try {
    const m = await obs.call('GetInputMute', { inputName });
    return Boolean(m.inputMuted);
  } catch (e) { return false; }
}

async function readSettings(inputName) {
  try {
    const s = await obs.call('GetInputSettings', { inputName });
    return s.inputSettings || {};
  } catch (e) { return {}; }
}

async function readFilters(sourceName) {
  const detailed = [];
  try {
    const fList = await obs.call('GetSourceFilterList', { sourceName });
    for (const fl of fList.filters || []) {
      let settings = {};
      try {
        const fData = await obs.call('GetSourceFilter', { sourceName, filterName: fl.filterName });
        settings = fData.filterSettings || {};
      } catch (e) { /* фильтр мог исчезнуть между вызовами */ }
      detailed.push({ name: fl.filterName, kind: fl.filterKind, enabled: fl.filterEnabled, settings });
    }
  } catch (e) { /* фильтров нет или источник недоступен */ }
  return detailed;
}

/** Классификация источника для отчёта: наш виджет, внешний, слой, аудио или чужой. */
function classify(sourceName, extPrefix) {
  if (layout.isLayerName(sourceName)) return 'layer';
  if (layout.isWidgetName(sourceName)) return 'widget';
  if (externalSources.isExternalName(sourceName, extPrefix)) return 'external';
  if (sourceName === layout.SYS_AUDIO_SCENE || sourceName === layout.MIC_AUDIO_SCENE || sourceName === layout.LEGACY_AUDIO_SCENE) return 'audio';
  return 'foreign';
}

async function collectSceneLayout(sceneNames, sendLog) {
  const log = logger(sendLog);
  const result = {};
  const extManifest = externalSources.load();
  const extPrefix = extManifest.namePrefix || externalSources.EXTERNAL_PREFIX;
  const utility = new Set([layout.SYS_AUDIO_SCENE, layout.MIC_AUDIO_SCENE, layout.LEGACY_AUDIO_SCENE].filter(Boolean));

  for (const sceneName of sceneNames) {
    if (utility.has(sceneName)) continue;
    result[sceneName] = {};
    try {
      const items = await listItems(sceneName);
      for (const item of items) {
        if (utility.has(item.sourceName)) continue;
        let tr = {};
        try {
          tr = (await obs.call('GetSceneItemTransform', { sceneName, sceneItemId: item.sceneItemId })).sceneItemTransform || {};
        } catch (e) {
          log(`«${item.sourceName}» на «${sceneName}»: трансформ не прочитан (${e.message}).`, 'warn');
          continue;
        }
        const exportItem = {
          index: item.sceneItemIndex,
          enabled: item.sceneItemEnabled !== false,
          kind: classify(item.sourceName, extPrefix),
          positionX: Math.round(Number(tr.positionX) || 0),
          positionY: Math.round(Number(tr.positionY) || 0),
          scaleX: Number((Number(tr.scaleX) || 0).toFixed(3)),
          scaleY: Number((Number(tr.scaleY) || 0).toFixed(3))
        };
        if (tr.cropTop) exportItem.cropTop = tr.cropTop;
        if (tr.cropBottom) exportItem.cropBottom = tr.cropBottom;
        if (tr.cropLeft) exportItem.cropLeft = tr.cropLeft;
        if (tr.cropRight) exportItem.cropRight = tr.cropRight;
        result[sceneName][item.sourceName] = exportItem;
      }
    } catch (err) {
      log(`Сцена ${sceneName} не найдена или пуста.`, 'warn');
    }
  }
  return result;
}

/** Аудит браузер-источников: главный инструмент против «мерцания» и «пропавших» виджетов. */
async function collectBrowserAudit(portHint) {
  const audit = [];
  let inputs = [];
  try { inputs = (await obs.call('GetInputList')).inputs || []; }
  catch (e) { return { audit, error: e.message }; }

  for (const input of inputs) {
    const kind = input.unversionedInputKind || input.inputKind;
    if (kind !== 'browser_source') continue;
    const st = await readSettings(input.inputName);
    const url = String(st.url || '');
    let port = null;
    try { port = new URL(url).port || null; } catch (e) { /* не URL */ }
    const id = port ? layout.parseWidgetUrl(url, port) : null;
    audit.push({
      name: input.inputName,
      id: id || null,
      ours: Boolean(id) || layout.isWidgetName(input.inputName),
      layer: layout.isLayerName(input.inputName),
      url,
      width: Number(st.width) || 0,
      height: Number(st.height) || 0,
      shutdown: st.shutdown === true,
      rerouteAudio: Boolean(st.reroute_audio),
      port
    });
  }
  void portHint;
  return { audit };
}

async function collectDiagnostics() {
  const diagnostics = { globalAudio: [], localAudio: [], videoInputs: [], browserInputs: [], rawErrors: [] };

  try {
    const specialInputs = await obs.call('GetSpecialInputs');
    for (const [key, sourceName] of Object.entries(specialInputs)) {
      if (!sourceName) continue;
      diagnostics.globalAudio.push({
        type: key,
        name: sourceName,
        volumeDb: await readVolume(sourceName),
        muted: await readMute(sourceName),
        settings: await readSettings(sourceName),
        filters: await readFilters(sourceName)
      });
    }
  } catch (e) {
    diagnostics.rawErrors.push(`SpecialInputs: ${e.message}`);
  }

  try {
    const { inputs } = await obs.call('GetInputList');
    for (const input of inputs || []) {
      const kind = input.unversionedInputKind || input.inputKind;
      const sourceName = input.inputName;
      if ((layout.INPUT_KINDS.audioAny || []).includes(kind)) {
        diagnostics.localAudio.push({
          name: sourceName, kind,
          volumeDb: await readVolume(sourceName),
          muted: await readMute(sourceName),
          settings: await readSettings(sourceName),
          filters: await readFilters(sourceName)
        });
      }
      if ((layout.INPUT_KINDS.videoAny || []).includes(kind)) {
        diagnostics.videoInputs.push({
          name: sourceName, kind,
          settings: await readSettings(sourceName),
          filters: await readFilters(sourceName)
        });
      }
    }
  } catch (e) {
    diagnostics.rawErrors.push(`GetInputList: ${e.message}`);
  }

  const browser = await collectBrowserAudit();
  diagnostics.browserInputs = browser.audit;
  if (browser.error) diagnostics.rawErrors.push(`BrowserAudit: ${browser.error}`);

  return diagnostics;
}

/**
 * Экспорт раскладки. Никогда не бросает: при ошибке возвращает null.
 * @param {Function} sendLog
 * @returns {Promise<object|null>}
 */
async function exportLayout(sendLog) {
  const log = logger(sendLog);
  let connected = false;
  try {
    log('Подключение к OBS для глубокого экспорта и диагностики...', 'info');
    connected = await connectObs(null, log, { label: 'export-layout' });
    if (!connected) {
      log('OBS не отвечает. Проверьте WebSocket: порт 4455, аутентификация снята.', 'error');
      return null;
    }

    let allScenes = [];
    try {
      allScenes = ((await obs.call('GetSceneList')).scenes || []).map(s => s.sceneName);
    } catch (e) {
      log(`Список сцен не прочитан: ${e.message}`, 'error');
      return null;
    }

    // Манифест задаёт порядок сцен пака. Если он недоступен — экспортируем всё,
    // что есть в OBS: экспорт остаётся полезным даже без манифеста.
    const packScenes = layout.PACK_SCENES.filter(s => allScenes.includes(s));
    const sceneNames = packScenes.length ? packScenes : allScenes;
    if (!packScenes.length) {
      log('Манифест раскладки недоступен — экспортирую все сцены OBS.', 'warn');
    }

    const result = await collectSceneLayout(sceneNames, log);
    result._diagnostics = await collectDiagnostics();
    result._meta = {
      exportedAt: Date.now(),
      manifest: layout.getStatus(),
      scenesExported: sceneNames.length,
      scenesTotal: allScenes.length,
      mode: 'read-only'
    };

    const shutdownCount = result._diagnostics.browserInputs.filter(b => b.ours && b.shutdown).length;
    if (shutdownCount > 0) {
      log(`Внимание: у ${shutdownCount} наших источников включена выгрузка при скрытии (shutdown) — это даёт мерцание при смене сцен.`, 'warn');
    }
    log(`Экспорт готов: сцен ${sceneNames.length}, браузер-источников ${result._diagnostics.browserInputs.length}.`, 'success');
    return result;
  } catch (error) {
    log(`Ошибка экспорта: ${error.message}`, 'error');
    return null;
  } finally {
    if (connected) await safeDisconnect();
  }
}

module.exports = { exportLayout };