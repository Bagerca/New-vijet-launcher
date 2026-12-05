/* ФАЙЛ: backend/obs/hardware.js — v1.1
* ПРОВИЖИНИНГ ЖЕЛЕЗА СТРИМЕРА + ГЕОМЕТРИЯ ВЕБКИ.
*
* ЗАЧЕМ:
*  setupScenes v5 только ИСКАЛ устройства (detectHardware) и пропускал строки
*  device:webcam / device:screen, если их нет. Теперь модуль:
*   1. ADOPT-OR-CREATE: существующие устройства подхватываются по kind
*      (имена стримера не меняются), отсутствующие создаются с каноническими
*      именами из data/pack-manifest.json → devices.
*   2. Микро/звук системы: громкость, снятие mute, ПОЛНАЯ синхронизация нашей
*      цепочки фильтров (создание, settings, enabled, порядок). Чужие фильтры
*      вне цепочки сохраняются и уходят вниз списка.
*   3. Вебка: выбор физического устройства (если пусто), пиннинг разрешения из
*      preferred-списка → детерминированная геометрия.
*   4. Экран: method из манифеста (WGC), фолбэк DXGI при отказе создания.
*
* НОВОЕ В v1.1 (фикс «вебка торчит из рамки»):
*  Геометрия считается от ФАКТИЧЕСКОГО разрешения источника, а не от запрошенного.
*  Камера может не принять пиннинг (драйвер/формат) и остаться, например, в 4:3.
*  readWebcamSize() читает sourceWidth/sourceHeight из GetSceneItemTransform —
*  это авторитетные пиксели источника. resolveWebcamSize() сканирует сцены.
*  ensureDevices() сверяет запрошенное и фактическое разрешение и предупреждает
*  при расхождении; возвращает фактическое. Золотые строки применяются ТОЛЬКО
*  когда фактический размер совпадает с baseline; иначе — cover-fit.
*
* ГЕОМЕТРИЯ («вебка идеально в рамке, прямых углов не видно»):
*  • Фактический размер == baseline (1280×720): золотые строки манифеста один-в-один.
*  • Любое другое разрешение: cover-fit окна рамки + напуск (bleed) под бортик,
*    центральный кроп в пикселях реального разрешения. Квадратные углы камеры
*    всегда спрятаны под скруглённым кольцом рамки.
*  • Viewport рамки берётся из манифеста (devices.frameViewport): контейнер
*    1280×720 стоит в виджете на (60, 0) — body frame-виджета не растянут по высоте.
*
* Все операции идемпотентны и по диффу. RemoveInput не вызывается никогда.
*/
const { obs, delay } = require('./connection');
const layout = require('./layout');
const { INPUT_KINDS } = layout;

const LABELS = { mic: 'Микрофон', desktop: 'Звук системы', webcam: 'Вебка', screen: 'Захват экрана' };
const DEVICE_KEYS = ['desktop', 'mic', 'webcam', 'screen'];

function logger(sendLog) {
  return (message, type = 'info') => {
    try {
      if (typeof sendLog === 'function') sendLog(message, type);
      else console.log(`[Hardware:${type}] ${message}`);
    } catch (e) {
      console.log(`[Hardware:${type}] ${message}`);
    }
  };
}

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function round(value, digits) {
  const k = Math.pow(10, digits);
  return Math.round(num(value, 0) * k) / k;
}

/* ------------------------------------------------------------ детект */
/** Собирает ВСЕ устройства каждого типа (перенесено из setupScenes v5 без изменений). */
function detectHardware(inputs) {
  const found = { mics: [], desktops: [], webcams: [], screens: [] };
  for (const input of inputs || []) {
    const kind = input.unversionedInputKind || input.inputKind;
    if ((INPUT_KINDS.mic || []).includes(kind)) found.mics.push(input.inputName);
    if ((INPUT_KINDS.desktop || []).includes(kind)) found.desktops.push(input.inputName);
    if ((INPUT_KINDS.webcam || []).includes(kind)) found.webcams.push(input.inputName);
    if ((INPUT_KINDS.screen || []).includes(kind)) found.screens.push(input.inputName);
  }
  return found;
}

/* ------------------------------------------------------- разрешение */
/** "1280x720" | {width,height} → {width,height} | null. */
function parseResolution(value) {
  if (typeof value === 'string') {
    const m = value.trim().match(/^(\d+)\s*[x×]\s*(\d+)$/i);
    if (m) {
      const w = parseInt(m[1], 10);
      const h = parseInt(m[2], 10);
      if (w > 0 && h > 0) return { width: w, height: h };
    }
    return null;
  }
  if (value && typeof value === 'object') {
    const w = num(value.width, num(value.x, 0));
    const h = num(value.height, num(value.y, 0));
    if (w > 0 && h > 0) return { width: Math.round(w), height: Math.round(h) };
  }
  return null;
}

function sameRes(a, b) {
  return Boolean(a) && Boolean(b) && a.width === b.width && a.height === b.height;
}

/** Список значений list-свойства источника. Никогда не бросает. */
async function listPropertyItems(inputName, propertyName) {
  try {
    const res = await obs.call('GetInputPropertiesListPropertyItems', { inputName, propertyName });
    return (res.propertyItems || []).filter(i => i && i.itemEnabled !== false);
  } catch (e) {
    console.warn(`[Hardware] Свойство «${propertyName}» источника «${inputName}» не перечислено: ${e.message}`);
    return [];
  }
}

/**
* ФАКТИЧЕСКИЙ размер источника в пикселях (authoritative).
* GetSceneItemTransform.sourceWidth/sourceHeight — то, что реально отдаёт камера,
* независимо от того, какое разрешение мы запросили через SetInputSettings.
* @returns {Promise<{width:number,height:number}|null>}
*/
async function readWebcamSize(sceneName, sourceName) {
  if (!sceneName || !sourceName) return null;
  try {
    const items = (await obs.call('GetSceneItemList', { sceneName })).sceneItems || [];
    const item = items.find(i => i.sourceName === sourceName);
    if (!item) return null;
    const tr = (await obs.call('GetSceneItemTransform', {
      sceneName, sceneItemId: item.sceneItemId
    })).sceneItemTransform || {};
    const w = Math.round(num(tr.sourceWidth, 0));
    const h = Math.round(num(tr.sourceHeight, 0));
    if (w > 0 && h > 0) return { width: w, height: h };
  } catch (e) {
    console.warn(`[Hardware] Фактический размер «${sourceName}» на «${sceneName}» не прочитан: ${e.message}`);
  }
  return null;
}

/** Первый найденный фактический размер по сценам; иначе fallback. */
async function resolveWebcamSize(sceneNames, sourceName, fallback) {
  const order = layout.PACK_SCENES.filter(s => (sceneNames || []).includes(s));
  const list = order.length ? order : (sceneNames || []);
  for (const scene of list) {
    const real = await readWebcamSize(scene, sourceName);
    if (real) return real;
  }
  return fallback || null;
}

/**
* Пиннинг разрешения вебки: preferred-список → доступные разрешения камеры.
* Возвращает { width, height, changed } — ЗАПРОШЕННЫЙ размер (может не примениться).
* Фактический размер читается отдельно через resolveWebcamSize().
*/
async function ensureWebcamResolution(name, spec, log, report) {
  const res = (spec && spec.resolution) || {};
  const baseline = res.baseline || { width: 1280, height: 720 };
  const preferred = (res.preferred && res.preferred.length) ? res.preferred : [baseline];

  let current = null;
  try {
    const st = (await obs.call('GetInputSettings', { inputName: name })).inputSettings || {};
    current = parseResolution(st.resolution);
  } catch (e) {
    log(`Настройки вебки «${name}» не прочитаны: ${e.message}`, 'warn');
  }

  const items = (await listPropertyItems(name, 'resolution'))
    .map(i => parseResolution(i.itemValue))
    .filter(Boolean);

  let pick = null;
  if (items.length) {
    for (const p of preferred) {
      if (items.some(i => sameRes(i, p))) { pick = p; break; }
    }
    if (!pick && current && items.some(i => sameRes(i, current))) pick = current;
    if (!pick) pick = items[0];
  } else {
    // Перечисление недоступно (старый OBS / драйвер) — не форсируем, геометрия подстроится.
    pick = current;
    if (!current) log('Разрешение вебки неизвестно — геометрия считается по фактическому размеру источника.', 'warn');
  }

  let changed = false;
  if (res.pin !== false && pick && !sameRes(pick, current)) {
    try {
      await obs.call('SetInputSettings', {
        inputName: name,
        inputSettings: { resolution: `${pick.width}x${pick.height}` },
        overlay: true
      });
      changed = true;
      log(`Вебка «${name}»: запрошено разрешение ${pick.width}×${pick.height}${current ? ` (было ${current.width}×${current.height})` : ''}`, 'success');
    } catch (e) {
      log(`Не удалось зафиксировать разрешение вебки: ${e.message}. Геометрия подстроится под фактическое.`, 'warn');
      report.warnings.push(`resolution: ${e.message}`);
      if (current) pick = current;
    }
  }

  const size = pick || current || baseline;
  report.resolution = { width: size.width, height: size.height, changed, actual: null };
  return report.resolution;
}

/** Выбор физического устройства вебки, если video_device_id пуст (после CreateInput). */
async function ensureWebcamDevice(name, log, report) {
  let current = '';
  try {
    const st = (await obs.call('GetInputSettings', { inputName: name })).inputSettings || {};
    current = String(st.video_device_id || '');
  } catch (e) { /* прочитается ниже через перечисление */ }
  if (current && current !== 'default') return;

  const items = (await listPropertyItems(name, 'video_device_id'))
    .filter(i => i.itemValue && String(i.itemValue) !== 'disable' && String(i.itemValue) !== 'default');
  if (!items.length) {
    log('Камера в системе не найдена — источник создан, но изображения не будет. Подключите камеру и повторите авто-настройку.', 'warn');
    report.warnings.push('webcam: физическое устройство не найдено');
    return;
  }
  try {
    await obs.call('SetInputSettings', {
      inputName: name,
      inputSettings: { video_device_id: String(items[0].itemValue) },
      overlay: true
    });
    log(`Вебка «${name}»: выбрано устройство «${items[0].itemName || items[0].itemValue}»`, 'success');
  } catch (e) {
    log(`Не удалось выбрать устройство вебки: ${e.message}`, 'warn');
    report.warnings.push(`webcam device: ${e.message}`);
  }
}

/* --------------------------------------------------------- фильтры */
function settingsPatch(desired, current) {
  const patch = {};
  let differs = false;
  for (const key of Object.keys(desired || {})) {
    const want = desired[key];
    const have = current ? current[key] : undefined;
    if (typeof want === 'number') {
      if (Math.abs(num(have, NaN) - want) > 0.001 || !Number.isFinite(Number(have))) { patch[key] = want; differs = true; }
    } else if (have !== want) {
      patch[key] = want; differs = true;
    }
  }
  return differs ? patch : null;
}

/**
* Полная синхронизация НАШЕЙ цепочки фильтров источника:
* создать недостающие → обновить settings/enabled → выставить порядок.
* Чужие фильтры не удаляются и не изменяются — они уходят ниже нашей цепочки.
*/
async function syncSourceFilters(sourceName, desired, report, log) {
  if (!Array.isArray(desired) || desired.length === 0) return;
  let existing = [];
  try {
    existing = (await obs.call('GetSourceFilterList', { sourceName })).filters || [];
  } catch (e) {
    log(`Фильтры «${sourceName}» не прочитаны: ${e.message}`, 'warn');
    report.filters.skipped.push(`${sourceName}: список недоступен`);
    return;
  }
  const byName = new Map(existing.map(f => [f.filterName, f]));
  const ourNames = [];

  for (const f of desired) {
    const cur = byName.get(f.name);
    if (!cur) {
      try {
        await obs.call('CreateSourceFilter', {
          sourceName, filterName: f.name, filterKind: f.kind, filterSettings: f.settings
        });
        report.filters.created++;
        ourNames.push(f.name);
        log(`Фильтр создан: «${sourceName}» → ${f.name}`, 'success');
      } catch (e) {
        // Старый OBS без этого вида фильтра — цепочка продолжается.
        report.filters.skipped.push(f.name);
        log(`Фильтр «${f.name}» не создан (${e.message}) — пропущен, цепочка продолжается.`, 'warn');
      }
      continue;
    }
    if (cur.filterKind !== f.kind) {
      report.filters.skipped.push(f.name);
      log(`Фильтр «${f.name}» существует с другим типом (${cur.filterKind}) — не трогаю.`, 'warn');
      continue;
    }
    ourNames.push(f.name);
    try {
      const curSettings = (await obs.call('GetSourceFilter', { sourceName, filterName: f.name })).filterSettings || {};
      const patch = settingsPatch(f.settings, curSettings);
      if (patch) {
        await obs.call('SetSourceFilterSettings', { sourceName, filterName: f.name, filterSettings: patch, overlay: true });
        report.filters.updated++;
        log(`Фильтр обновлён: «${sourceName}» → ${f.name} (${Object.keys(patch).join(', ')})`);
      }
      if (Boolean(cur.filterEnabled) !== f.enabled) {
        await obs.call('SetSourceFilterEnabled', { sourceName, filterName: f.name, filterEnabled: f.enabled });
        report.filters.enabled++;
      }
    } catch (e) {
      report.filters.skipped.push(f.name);
      log(`Фильтр «${f.name}» не синхронизирован: ${e.message}`, 'warn');
    }
  }

  // Порядок: наша цепочка сверху в порядке манифеста, чужие — ниже, в своём порядке.
  try {
    const list = ((await obs.call('GetSourceFilterList', { sourceName })).filters || [])
      .slice().sort((a, b) => a.filterIndex - b.filterIndex);
    const ours = ourNames.filter(n => list.some(f => f.filterName === n));
    const foreign = list.filter(f => !ours.includes(f.filterName)).map(f => f.filterName);
    const target = [...ours, ...foreign];
    for (let i = 0; i < target.length; i++) {
      const fresh = (await obs.call('GetSourceFilterList', { sourceName })).filters || [];
      const cur = fresh.find(f => f.filterName === target[i]);
      if (!cur || cur.filterIndex === i) continue;
      await obs.call('SetSourceFilterIndex', { sourceName, filterName: target[i], filterIndex: i });
      report.filters.reordered++;
    }
  } catch (e) {
    log(`Порядок фильтров «${sourceName}» не выставлен: ${e.message}`, 'warn');
  }
}

/* ----------------------------------------------------------- громкость */
async function ensureAudio(name, spec, report, log) {
  if (spec.volumeDb !== null) {
    try {
      const v = await obs.call('GetInputVolume', { inputName: name });
      if (Math.abs(num(v.inputVolumeDb, 0) - spec.volumeDb) > 0.05) {
        await obs.call('SetInputVolume', { inputName: name, inputVolumeDb: spec.volumeDb });
        report.volume.push({ name, db: spec.volumeDb });
        log(`Громкость «${name}» → ${spec.volumeDb} dB`, 'success');
      }
    } catch (e) {
      log(`Громкость «${name}» не применена: ${e.message}`, 'warn');
    }
  }
  if (spec.mute === false) {
    try {
      const m = await obs.call('GetInputMute', { inputName: name });
      if (m.inputMuted) {
        await obs.call('SetInputMute', { inputName: name, inputMuted: false });
        report.unmuted.push(name);
        log(`«${name}»: mute снят`, 'success');
      }
    } catch (e) { /* mute не критичен */ }
  }
  await syncSourceFilters(name, spec.filters, report, log);
}

/* -------------------------------------------------------- захват экрана */
async function ensureScreenMonitor(name, log) {
  // monitor_id стримера НЕ трогаем. Только если пусто — берём первый монитор.
  try {
    const st = (await obs.call('GetInputSettings', { inputName: name })).inputSettings || {};
    if (st.monitor_id) return;
    const items = (await listPropertyItems(name, 'monitor_id')).filter(i => i.itemValue);
    if (!items.length) return;
    await obs.call('SetInputSettings', {
      inputName: name, inputSettings: { monitor_id: String(items[0].itemValue) }, overlay: true
    });
    log(`Захват экрана «${name}»: выбран монитор «${items[0].itemName || 'основной'}»`);
  } catch (e) {
    console.warn(`[Hardware] Монитор для «${name}» не выбран автоматически: ${e.message}`);
  }
}

/* ------------------------------------------------------------- создание */
function hostSceneFor(key, sceneNames) {
  if (key === 'mic' && sceneNames.includes(layout.MIC_AUDIO_SCENE)) return layout.MIC_AUDIO_SCENE;
  if (key === 'desktop' && sceneNames.includes(layout.SYS_AUDIO_SCENE)) return layout.SYS_AUDIO_SCENE;
  const ref = 'device:' + key;
  for (const scene of layout.PACK_SCENES) {
    if (!sceneNames.includes(scene)) continue;
    if ((layout.SCENE_LAYOUT[scene] || []).some(r => r.ref === ref)) return scene;
  }
  return sceneNames.find(s => layout.PACK_SCENES.includes(s)) || layout.PACK_SCENES[0] || sceneNames[0];
}

async function createDevice(key, spec, sceneNames, report, log) {
  const host = hostSceneFor(key, sceneNames);
  if (!host) throw new Error('нет сцены для размещения устройства');
  const attempts = [
    { name: spec.name, settings: spec.settings },
    { name: `${spec.name} [SP]`, settings: spec.settings }
  ];
  if (spec.fallbackSettings) attempts.push({ name: spec.name, settings: spec.fallbackSettings });
  let lastError = null;
  for (const attempt of attempts) {
    try {
      await obs.call('CreateInput', {
        sceneName: host,
        inputName: attempt.name,
        inputKind: spec.kind,
        inputSettings: attempt.settings,
        sceneItemEnabled: true
      });
      report.created.push({ key, name: attempt.name });
      log(`✅ ${LABELS[key]}: создан источник «${attempt.name}» на сцене «${host}»`, 'success');
      return attempt.name;
    } catch (e) {
      lastError = e;
      console.warn(`[Hardware] CreateInput «${attempt.name}» (${spec.kind}) не удался: ${e.message}`);
    }
  }
  throw lastError || new Error('CreateInput не удался');
}

/* ---------------------------------------------------------- оркестратор */
/**
* Провижининг железа. Предполагает уже открытое соединение и созданные сцены.
* @returns {Promise<{ctx:object, report:object, webcamSize:object|null}>}
*   webcamSize — ФАКТИЧЕСКОЕ разрешение источника (не запрошенное).
*/
async function ensureDevices(sendLog) {
  const log = logger(sendLog);
  const report = {
    created: [], adopted: [], skipped: [],
    resolution: null,
    filters: { created: 0, updated: 0, enabled: 0, reordered: 0, skipped: [] },
    volume: [], unmuted: [], warnings: []
  };
  const ctx = { webcam: null, screen: null, mic: null, desktop: null };
  let webcamSize = null;

  let inputs = [];
  let sceneNames = [];
  try { inputs = (await obs.call('GetInputList')).inputs || []; }
  catch (e) { log(`Список источников не прочитан: ${e.message}`, 'error'); return { ctx, report, webcamSize }; }
  try { sceneNames = ((await obs.call('GetSceneList')).scenes || []).map(s => s.sceneName); }
  catch (e) { log(`Список сцен не прочитан: ${e.message}`, 'warn'); }

  const hw = detectHardware(inputs);
  ctx.mic = hw.mics[0] || null;
  ctx.desktop = hw.desktops[0] || null;
  ctx.webcam = hw.webcams[0] || null;
  ctx.screen = hw.screens[0] || null;

  const spec = layout.DEVICES;
  if (!spec) {
    log('Секция devices отсутствует в манифесте — устройства только найдены, создание отключено.', 'warn');
    if (!ctx.webcam && !ctx.screen) {
      log('Камера и захват экрана не найдены — их слои пропущены. Добавьте устройства в OBS и запустите настройку снова.', 'warn');
    }
    return { ctx, report, webcamSize };
  }

  for (const key of DEVICE_KEYS) {
    const d = spec[key];
    if (!d) continue;
    let name = ctx[key];
    try {
      if (name) {
        report.adopted.push({ key, name });
        log(`✅ ${LABELS[key]}: подхвачен существующий «${name}»`);
        const all = key === 'mic' ? hw.mics : key === 'desktop' ? hw.desktops : key === 'webcam' ? hw.webcams : hw.screens;
        if (all.length > 1) log(`${LABELS[key]}: найдено ${all.length}, работаю с «${name}», остальные не трогаю.`);
      } else {
        name = await createDevice(key, d, sceneNames, report, log);
        ctx[key] = name;
      }

      if (key === 'mic' || key === 'desktop') {
        await ensureAudio(name, d, report, log);
      } else if (key === 'webcam') {
        await ensureWebcamDevice(name, log, report);
        const requested = await ensureWebcamResolution(name, d, log, report);
        // Даём драйверу renegotiate после смены разрешения, затем читаем ФАКТ.
        if (requested && requested.changed) await delay(400);
        const real = await resolveWebcamSize(sceneNames, name, null);
        if (real && requested && !sameRes(real, requested)) {
          log(`Камера не приняла ${requested.width}×${requested.height}: фактически ${real.width}×${real.height}. Геометрия считается по фактическому разрешению.`, 'warn');
          report.warnings.push(`webcam: факт ${real.width}×${real.height} вместо запрошенных ${requested.width}×${requested.height}`);
        }
        webcamSize = real || requested;
        if (report.resolution) {
          report.resolution.actual = real ? { width: real.width, height: real.height } : null;
        }
        if (webcamSize) {
          log(`Вебка для геометрии: фактическое разрешение ${webcamSize.width}×${webcamSize.height}`, 'info');
        }
      } else if (key === 'screen') {
        await ensureScreenMonitor(name, log);
      }
    } catch (e) {
      report.skipped.push({ key, reason: e.message });
      log(`${LABELS[key]}: не удалось создать/настроить — ${e.message}. Строки раскладки будут пропущены.`, 'warn');
    }
  }

  return { ctx, report, webcamSize };
}

/* ------------------------------------------------------------- геометрия */
/**
* ЧИСТАЯ функция: трансформ вебки для строки раскладки.
* Фактический размер == baseline → золотые числа строки один-в-один.
* Другое разрешение → cover-fit окна рамки + напуск под бортик, центральный кроп.
*
* @param {object} o
*   row      — строка device:webcam {x,y,sx,sy,crop:{top,bottom,left,right}}
*   frameRow — строка widget:frame той же сцены (или null)
*   viewport — {x,y,w,h,border} окна рамки внутри виджета (или null)
*   cam      — {width,height} ФАКТИЧЕСКОГО разрешения камеры (или null)
*   baseline — {width,height} эталонного разрешения (или null)
*   bleed    — напуск под бортик в пикселях сцены при масштабе рамки 1
* @returns {{positionX,positionY,scaleX,scaleY,cropTop,cropBottom,cropLeft,cropRight,computed:boolean}}
*/
function computeWebcamTransform({ row, frameRow, viewport, cam, baseline, bleed }) {
  const golden = {
    positionX: row.x, positionY: row.y, scaleX: row.sx, scaleY: row.sy,
    cropTop: row.crop.top, cropBottom: row.crop.bottom,
    cropLeft: row.crop.left, cropRight: row.crop.right,
    computed: false
  };
  if (!row || !cam || !(cam.width > 0) || !(cam.height > 0)) return golden;
  if (!viewport || !frameRow) return golden;
  if (baseline && cam.width === baseline.width && cam.height === baseline.height) return golden;

  const fsx = Math.abs(num(frameRow.sx, 1)) || 1;
  const fsy = Math.abs(num(frameRow.sy, 1)) || 1;
  const border = Math.max(0, num(viewport.border, 0));
  const ow = (num(viewport.w, 0) - 2 * border) * fsx;
  const oh = (num(viewport.h, 0) - 2 * border) * fsy;
  if (ow <= 0 || oh <= 0) return golden;

  // Окно рамки (внутренний проём) в координатах сцены.
  const ox = num(frameRow.x, 0) + (num(viewport.x, 0) + border) * fsx;
  const oy = num(frameRow.y, 0) + (num(viewport.y, 0) + border) * fsy;
  const b = Math.max(0, num(bleed, 2)) * Math.min(fsx, fsy);
  const tw = ow + 2 * b;
  const th = oh + 2 * b;

  // Cover: камера накрывает проём целиком, излишек уходит под бортик.
  const s = Math.max(tw / cam.width, th / cam.height);
  const visW = tw / s;
  const visH = th / s;
  if (visW <= 0 || visH <= 0 || visW > cam.width + 1 || visH > cam.height + 1) return golden;

  const totalX = Math.max(0, Math.round(cam.width - visW));
  const totalY = Math.max(0, Math.round(cam.height - visH));
  const cl = Math.floor(totalX / 2);
  const cr = totalX - cl;
  const ct = Math.floor(totalY / 2);
  const cb = totalY - ct;

  const left = ox - b;
  const top = oy - b;
  const mirrored = num(row.sx, 1) < 0;
  const flippedY = num(row.sy, 1) < 0;

  return {
    positionX: round(mirrored ? left + tw : left, 2),
    positionY: round(flippedY ? top + th : top, 2),
    scaleX: round(mirrored ? -s : s, 6),
    scaleY: round(flippedY ? -s : s, 6),
    cropTop: ct, cropBottom: cb, cropLeft: cl, cropRight: cr,
    computed: true
  };
}

/**
* Трансформ вебки для сцены по данным манифеста.
* cam — фактическое разрешение. Нет devices/viewport/строки рамки → золотая строка.
*/
function webcamRowTransform(sceneName, row, cam) {
  const spec = layout.DEVICES && layout.DEVICES.webcam;
  const frameRow = (layout.SCENE_LAYOUT[sceneName] || []).find(r => r.ref === 'widget:frame') || null;
  return computeWebcamTransform({
    row,
    frameRow,
    viewport: layout.FRAME_VIEWPORT,
    cam,
    baseline: spec ? spec.resolution.baseline : null,
    bleed: spec ? spec.fit.bleed : 2
  });
}

module.exports = {
  detectHardware,
  ensureDevices,
  computeWebcamTransform,
  webcamRowTransform,
  parseResolution,
  syncSourceFilters,
  readWebcamSize,
  resolveWebcamSize
};