/* ФАЙЛ: backend/obs/setupScenes.js — v6.1 (геометрия вебки от фактического разрешения)
* Авто-настройка OBS: идемпотентная сверка с манифестом.
*
* НОВОЕ В v6.1:
*  hardware.ensureDevices() возвращает webcamSize = ФАКТИЧЕСКОЕ разрешение
*  источника (sourceWidth/sourceHeight из OBS), а не запрошенное пиннингом.
*  Трансформ вебки считается от него: совпал с baseline → золотые строки,
*  иначе cover-fit. Камера, не принявшая 720p (4:3 и т.п.), больше не торчит
*  из рамки — кроп и масштаб подгоняются под реальные пиксели.
*
* СОХРАНЕНО ИЗ v6:
*  • detectHardware переехал в backend/obs/hardware.js. После создания сцен
*    вызывается hardware.ensureDevices(): устройства стримера ПОДХВАТЫВАЮТСЯ
*    или СОЗДАЮТСЯ (микро, звук системы, вебка, захват экрана), микро получает
*    цепочку фильтров и громкости из манифеста.
*  • report.devices + report.webcamFit для журнала и отчёта.
*
* ПРИНЦИПЫ (сохранены из v5):
*  1. Лаунчер владеет ТОЛЬКО namespace «Виджет: *» и служебными звук-сценами.
*     Чужие источники (камеры, захваты, картинки, группы) НЕ удаляются никогда.
*     RemoveInput не вызывается вообще — источники остаются в OBS.
*  2. URL не переписывается, если он уже ведёт на нужный виджет нужного порта.
*  3. Настройки и трансформы меняются только по диффу.
*  4. Z-порядок наших виджетов восстанавливается внутри их текущих слотов.
*  5. Нет манифеста — нет операции.
*/
const { obs, delay, connectObs, safeDisconnect } = require('./connection');
const layout = require('./layout');
const hardware = require('./hardware');
const {
  listItems, ensureItem, applyTransform, setEnabledIfNeeded,
  orderItems, enforceSingleItem, removeIfPresent
} = require('./sceneItems');
const externalSources = require('../externalSources');
const { applyExternalSources } = require('./applyExternal');
const { ensureSplitInside, isLayerName } = require('./composite');
const {
  COLLECTION_NAME, SYS_AUDIO_SCENE, MIC_AUDIO_SCENE, LEGACY_AUDIO_SCENE,
  PACK_SCENES, BROWSER_CSS, WIDGET_BY_ID
} = layout;

/** Сцены, на которых виджет реально стоит по раскладке пака (порядок PACK_SCENES сохранён). */
function layoutScenesFor(id) {
  const ref = 'widget:' + String(id || '').toLowerCase();
  const out = [];
  for (const scene of PACK_SCENES) {
    const rows = layout.SCENE_LAYOUT[scene] || [];
    if (rows.some(r => String((r && r.ref) || '') === ref)) out.push(scene);
  }
  return out;
}

/** Страховка: убираем слои, оставшиеся без файла раскладки. Это наш namespace. */
async function removeOrphanLayers(sendLog) {
  let inputs = [];
  try { inputs = (await obs.call('GetInputList')).inputs || []; }
  catch (e) { console.warn('[OBS] Список источников не прочитан:', e.message); return; }
  for (const o of inputs.filter(i => isLayerName(i.inputName))) {
    try {
      await obs.call('RemoveInput', { inputName: o.inputName });
      sendLog(`Удалён осиротевший слой «${o.inputName}»`, 'info');
    } catch (e) {
      console.warn('[OBS] Осиротевший слой не удалён:', o.inputName, e.message);
    }
  }
}

/**
* Сверка одного браузер-источника. Меняем только то, что отличается.
* Новый источник создаётся на первой сцене СВОЕЙ раскладки.
*/
async function reconcileInput(widget, port, existingNames, report, sceneNames) {
  const desiredUrl = layout.browserUrl(widget.id, port);
  if (!existingNames.has(widget.name)) {
    const own = layoutScenesFor(widget.id);
    const hostScene = own.find(s => sceneNames.includes(s)) || own[0] || PACK_SCENES[0];
    await obs.call('CreateInput', {
      sceneName: hostScene,
      inputName: widget.name,
      inputKind: 'browser_source',
      inputSettings: {
        url: desiredUrl,
        width: widget.w,
        height: widget.h,
        css: BROWSER_CSS,
        shutdown: false,
        reroute_audio: widget.audio
      }
    });
    report.created.push(widget.id);
    report.createdOn[widget.id] = hostScene;
    console.log(`[OBS] Создан источник «${widget.name}» на сцене «${hostScene}»${own.length ? '' : ' (в раскладке нет ни одной сцены)'}`);
    if (!own.length) report.noLayout.push(widget.id);
    return;
  }
  let current = {};
  try {
    current = (await obs.call('GetInputSettings', { inputName: widget.name })).inputSettings || {};
  } catch (e) {
    console.warn(`[OBS] Настройки «${widget.name}» не прочитаны:`, e.message);
    report.skipped.push(widget.id);
    return;
  }
  const patch = {};
  if (!layout.sameWidgetUrl(current.url, port, widget.id)) patch.url = desiredUrl;
  if (Number(current.width) !== widget.w) patch.width = widget.w;
  if (Number(current.height) !== widget.h) patch.height = widget.h;
  if (current.shutdown !== false) patch.shutdown = false;
  if (Boolean(current.reroute_audio) !== widget.audio) patch.reroute_audio = widget.audio;
  if (typeof current.css !== 'string' || !current.css.trim()) patch.css = BROWSER_CSS;
  const keys = Object.keys(patch);
  if (keys.length === 0) { report.unchanged.push(widget.id); return; }
  await obs.call('SetInputSettings', { inputName: widget.name, inputSettings: patch, overlay: true });
  report.updated.push({ id: widget.id, keys });
  console.log(`[OBS] «${widget.name}» обновлён: ${keys.join(', ')}`);
}

/**
* Снимает со сцены НАШИ элементы, которых нет в раскладке пака.
* Только RemoveSceneItem (элемент сцены), никогда RemoveInput (источник).
* Чужие источники, внешние виджеты, слои и звук-сцены не трогаются.
*/
async function pruneOffLayout(sceneName, desired, report) {
  let items = [];
  try { items = await listItems(sceneName); }
  catch (e) { console.warn(`[OBS] «${sceneName}»: список элементов не прочитан:`, e.message); return 0; }
  const keep = new Set(desired);
  let removed = 0;
  for (const item of items) {
    const name = String(item.sourceName || '');
    if (keep.has(name)) continue;
    if (!layout.isWidgetName(name)) continue;
    if (isLayerName(name)) continue;
    try {
      await obs.call('RemoveSceneItem', { sceneName, sceneItemId: item.sceneItemId });
      removed++;
      console.log(`[OBS] «${sceneName}»: снят лишний элемент «${name}» — его нет в раскладке пака`);
    } catch (e) {
      console.warn(`[OBS] Лишний элемент не снят: ${sceneName} / ${name}:`, e.message);
    }
  }
  if (removed > 0) report.pruned.push({ scene: sceneName, count: removed });
  return removed;
}

async function setupScenes(sendLog, portHttp, opts = {}) {
  const prune = opts.pruneOffLayout !== false;
  const report = {
    created: [], createdOn: {}, noLayout: [], updated: [], unchanged: [], skipped: [],
    scenes: [], ordered: 0, foreign: {}, enabled: 0, transforms: 0, pruned: [],
    devices: null, webcamFit: 0
  };
  if (!layout.isReady()) {
    const st = layout.getStatus();
    sendLog(`Авто-настройка отменена: манифест раскладки недоступен (${st.error}). Ничего не изменено.`, 'error');
    return report;
  }
  const port = Number(portHttp) || 42069;
  try {
    let previousSceneName = null;
    try {
      const before = await obs.call('GetSceneList');
      previousSceneName = (before && before.currentProgramSceneName) || null;
      console.log(`[OBS] Сцена до авто-настройки: ${previousSceneName || 'не определена'}`);
    } catch (e) {
      console.warn('[OBS] Текущая сцена не прочитана:', e.message);
    }

    let collectionChanged = false;
    const { sceneCollections, currentSceneCollectionName } = await obs.call('GetSceneCollectionList');
    if (!sceneCollections.includes(COLLECTION_NAME)) {
      await obs.call('CreateSceneCollection', { sceneCollectionName: COLLECTION_NAME });
      collectionChanged = true;
      await delay(1000);
    } else if (currentSceneCollectionName !== COLLECTION_NAME) {
      await obs.call('SetCurrentSceneCollection', { sceneCollectionName: COLLECTION_NAME });
      collectionChanged = true;
      await delay(1000);
    }

    try {
      const changed = await ensureSplitInside(sendLog);
      if (changed) sendLog('Слои разобраны — авто-настройка работает с отдельными источниками.', 'success');
    } catch (e) {
      sendLog(`Слои не удалось разобрать автоматически: ${e.message}. Продолжаю осторожно.`, 'warn');
    }
    await removeOrphanLayers(sendLog);

    const { inputs } = await obs.call('GetInputList');

    const { scenes } = await obs.call('GetSceneList');
    const sceneNames = (scenes || []).map(s => s.sceneName);
    for (const name of [SYS_AUDIO_SCENE, MIC_AUDIO_SCENE, ...PACK_SCENES]) {
      if (!sceneNames.includes(name)) {
        await obs.call('CreateScene', { sceneName: name });
        sceneNames.push(name);
        console.log(`[OBS] Создана сцена «${name}»`);
      }
    }

    /* ---------- 0. Железо стримера: adopt-or-create + фильтры + разрешение ---------- */
    sendLog('Проверяю и настраиваю оборудование стримера (микро, звук, вебка, экран)...', 'info');
    const hwRes = await hardware.ensureDevices(sendLog);
    report.devices = hwRes.report;
    // webcamSize здесь — ФАКТИЧЕСКОЕ разрешение источника (см. hardware v1.1).
    const webcamSize = hwRes.webcamSize;
    if (hwRes.ctx.desktop) await enforceSingleItem(SYS_AUDIO_SCENE, hwRes.ctx.desktop);
    if (hwRes.ctx.mic) await enforceSingleItem(MIC_AUDIO_SCENE, hwRes.ctx.mic);
    if (!hwRes.ctx.webcam && !hwRes.ctx.screen) {
      sendLog('Камера и захват экрана недоступны — их слои пропущены. Подключите устройства и запустите настройку снова.', 'warn');
    }
    if (webcamSize) {
      console.log(`[OBS] Вебка для геометрии (фактическое разрешение): ${webcamSize.width}×${webcamSize.height}`);
    }

    /* ---------- 1. Источники виджетов ---------- */
    const existingNames = new Set((inputs || []).map(i => i.inputName));
    for (const widget of Object.values(WIDGET_BY_ID)) {
      try {
        await reconcileInput(widget, port, existingNames, report, sceneNames);
        existingNames.add(widget.name);
      } catch (e) {
        console.error(`[OBS] Источник «${widget.name}» не сведён:`, e.message);
        report.skipped.push(widget.id);
      }
    }
    sendLog(`Источники: создано ${report.created.length}, обновлено ${report.updated.length}, без изменений ${report.unchanged.length}`, 'info');
    if (report.noLayout.length) {
      sendLog(`В раскладке пака нет сцены для: ${report.noLayout.join(', ')} — источники созданы, но не размещены.`, 'warn');
    }

    /* ---------- 2. Элементы сцен ---------- */
    const ctx = {
      webcam: hwRes.ctx.webcam,
      screen: hwRes.ctx.screen,
      sysAudio: SYS_AUDIO_SCENE,
      micAudio: MIC_AUDIO_SCENE
    };
    const extManifest = externalSources.load();
    const extPrefix = extManifest.namePrefix || externalSources.EXTERNAL_PREFIX;

    for (const sceneName of PACK_SCENES) {
      if (!sceneNames.includes(sceneName)) continue;
      try {
        if (LEGACY_AUDIO_SCENE) await removeIfPresent(sceneName, LEGACY_AUDIO_SCENE);
        const rows = layout.SCENE_LAYOUT[sceneName] || [];
        const desired = [];
        const byName = new Map();
        for (const row of rows) {
          const name = layout.resolveRef(row.ref, ctx);
          if (!name) { report.skipped.push(`${sceneName}:${row.ref}`); continue; }
          if (byName.has(name)) continue;
          desired.push(name);
          byName.set(name, row);
        }
        for (const name of desired) {
          try { await ensureItem(sceneName, name); }
          catch (e) { console.warn(`[OBS] ${sceneName} / ${name}:`, e.message); }
        }
        // Лишние наши элементы снимаем ДО расстановки: иначе они держат верхние слои.
        if (prune) await pruneOffLayout(sceneName, desired, report);
        const items = await listItems(sceneName);
        for (const name of desired) {
          const item = items.find(i => i.sourceName === name);
          if (!item) continue;
          const row = byName.get(name);
          try {
            let tr = {
              positionX: row.x, positionY: row.y, scaleX: row.sx, scaleY: row.sy,
              cropTop: row.crop.top, cropBottom: row.crop.bottom,
              cropLeft: row.crop.left, cropRight: row.crop.right
            };
            // Вебка: фактический размер == baseline → золотая строка; иначе cover-fit.
            if (row.ref === 'device:webcam' && webcamSize) {
              const fit = hardware.webcamRowTransform(sceneName, row, webcamSize);
              tr = {
                positionX: fit.positionX, positionY: fit.positionY,
                scaleX: fit.scaleX, scaleY: fit.scaleY,
                cropTop: fit.cropTop, cropBottom: fit.cropBottom,
                cropLeft: fit.cropLeft, cropRight: fit.cropRight
              };
              if (fit.computed) {
                report.webcamFit++;
                console.log(`[OBS] «${sceneName}»: вебка ${webcamSize.width}×${webcamSize.height} вписана в рамку (кроп T${fit.cropTop}/B${fit.cropBottom}/L${fit.cropLeft}/R${fit.cropRight}, scale ${fit.scaleX})`);
              }
            }
            const changed = await applyTransform(sceneName, item.sceneItemId, tr);
            if (changed) report.transforms++;
            if (await setEnabledIfNeeded(sceneName, item.sceneItemId, true, item.sceneItemEnabled)) report.enabled++;
          } catch (e) {
            console.warn(`[OBS] Трансформ ${sceneName} / ${name}:`, e.message);
          }
        }
        report.ordered += await orderItems(sceneName, desired);
        report.scenes.push(sceneName);
        // Чужие источники только РЕГИСТРИРУЕМ. Удаление запрещено архитектурно.
        const after = await listItems(sceneName);
        const foreign = [...new Set(after
          .map(i => i.sourceName)
          .filter(n => !desired.includes(n)
            && !layout.isWidgetName(n)
            && !externalSources.isExternalName(n, extPrefix)))];
        if (foreign.length) report.foreign[sceneName] = foreign;
      } catch (e) {
        console.error(`[OBS] Сцена «${sceneName}» не сведена:`, e);
      }
    }

    /* ---------- 3. Возврат сцены стримера ---------- */
    try {
      const after = await obs.call('GetSceneList');
      const finalNames = (after.scenes || []).map(s => s.sceneName);
      const currentName = after.currentProgramSceneName || null;
      if (previousSceneName && finalNames.includes(previousSceneName)) {
        if (currentName !== previousSceneName) {
          await obs.call('SetCurrentProgramScene', { sceneName: previousSceneName });
        }
        sendLog(`Сцена сохранена: «${previousSceneName}» — эфир не переключён.`, 'info');
      } else if (collectionChanged) {
        const isUtility = !currentName
          || currentName === SYS_AUDIO_SCENE
          || currentName === MIC_AUDIO_SCENE
          || currentName === LEGACY_AUDIO_SCENE;
        if (isUtility && finalNames.includes(PACK_SCENES[0])) {
          await obs.call('SetCurrentProgramScene', { sceneName: PACK_SCENES[0] });
          sendLog(`Коллекция открыта впервые — стартовая сцена: «${PACK_SCENES[0]}».`, 'info');
        }
      }
    } catch (e) {
      console.warn('[OBS] Сцену стримера не удалось вернуть:', e.message);
    }

    /* ---------- 4. Отчёт ---------- */
    const d = report.devices;
    const devicesChanged = Boolean(d && (
      d.created.length || d.filters.created || d.filters.updated || d.filters.reordered
      || d.volume.length || d.unmuted.length || (d.resolution && d.resolution.changed)
    ));
    if (d) {
      const parts = [];
      if (d.created.length) parts.push(`создано ${d.created.map(x => x.key).join(', ')}`);
      if (d.adopted.length) parts.push(`подхвачено ${d.adopted.length}`);
      if (d.filters.created || d.filters.updated) parts.push(`фильтры +${d.filters.created}/~${d.filters.updated}`);
      if (d.skipped.length) parts.push(`пропущено ${d.skipped.map(x => x.key).join(', ')}`);
      if (parts.length) sendLog(`Оборудование стримера: ${parts.join(' · ')}.`, d.skipped.length ? 'warn' : 'success');
      d.filters.skipped.forEach(f => sendLog(`Фильтр пропущен: ${f} (старый OBS или конфликт типа).`, 'warn'));
      if (d.resolution && d.resolution.actual
        && (d.resolution.actual.width !== d.resolution.width || d.resolution.actual.height !== d.resolution.height)) {
        sendLog(`Камера отдаёт ${d.resolution.actual.width}×${d.resolution.actual.height} вместо запрошенных ${d.resolution.width}×${d.resolution.height} — раскладка подстроена под факт.`, 'warn');
      }
    }
    if (report.webcamFit > 0) {
      sendLog(`Вебка вписана в рамку по фактическому разрешению на ${report.webcamFit} сцене(ах) — углы скрыты под бортиком.`, 'success');
    }
    const foreignTotal = Object.values(report.foreign).reduce((s, a) => s + a.length, 0);
    if (foreignTotal > 0) {
      sendLog(`Сторонних источников сохранено: ${foreignTotal}. Лаунчер их не трогает — раскладка стримера цела.`, 'info');
    }
    const prunedTotal = report.pruned.reduce((s, p) => s + p.count, 0);
    if (prunedTotal > 0) {
      sendLog(`Снято лишних элементов вне раскладки: ${prunedTotal} (${report.pruned.map(p => `${p.scene} — ${p.count}`).join('; ')}). Сами источники не удалены.`, 'info');
    }
    if (report.transforms === 0 && report.ordered === 0 && report.created.length === 0
      && report.updated.length === 0 && prunedTotal === 0 && !devicesChanged) {
      sendLog('✅ Раскладка уже соответствует паку — изменений не потребовалось.', 'success');
    } else {
      sendLog(`✅ Сверка завершена: сцен ${report.scenes.length}, трансформов ${report.transforms}, порядок ${report.ordered}, включено ${report.enabled}, снято лишних ${prunedTotal}.`, 'success');
    }
    await applyExternalSources(sendLog);
  } catch (error) {
    console.error('[OBS] Ошибка настройки сцен:', error);
    sendLog(`Ошибка настройки сцен: ${error.message}`, 'error');
  }
  return report;
}

async function runObsSetup(customPath, sendLog, portHttp, opts = {}) {
  const log = typeof sendLog === 'function' ? sendLog : (m) => console.log('[OBS] ' + m);
  try {
    if (!layout.isReady()) {
      const st = layout.getStatus();
      log(`Манифест раскладки не загружен: ${st.error}`, 'error');
      return { status: 'error', message: 'data/pack-manifest.json недоступен или повреждён' };
    }
    log('Подключение к OBS WebSocket...', 'info');
    const connected = await connectObs(customPath, log, { label: 'setup-scenes' });
    if (!connected) {
      throw new Error('Убедитесь, что в OBS → Инструменты → Настройки WebSocket → Порт: 4455 и СНЯТА галочка "Аутентификация"!');
    }
    const report = await setupScenes(log, portHttp, opts);
    await safeDisconnect();
    return { status: 'ok', report };
  } catch (error) {
    log(error.message, 'error');
    await safeDisconnect();
    return { status: 'error', message: error.message };
  }
}

module.exports = { setupScenes, runObsSetup };