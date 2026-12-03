/* ФАЙЛ: tools/doctor.js — v2.2
 * АВТОНОМНАЯ ДИАГНОСТИКА ПРОЕКТА. Запуск: npm run doctor  (OBS-аудит: npm run doctor:obs)
 *
 * ЧТО ПРОТИВ v1:
 *  1. Синтаксис проверяется ПАРСЕРОМ БЕЗ ИСПОЛНЕНИЯ: vm.Script (CJS) + vm.SourceTextModule (ESM).
 *  2. Браузерный код больше НЕ импортируется в Node.
 *  3. Чистые data-модули грузятся в изолированном vm-контексте.
 *  4. Проверяется АКТИВНЫЙ ПАК: его файлы перекрывают корень при отдаче в OBS.
 *  5. Живой сервер: скачивается и парсится ТО, что сервер реально отдаёт.
 *  6. Аудит OBS: «глаз выключен», лишние источники на сцене, фон выше контента.
 *  7. Реестры читаются как данные; белый список {pet, bg} симметричен.
 *  8. Секция «Шрифты»: наличие woff2, на которые ссылается fonts.css.
 *
 * НОВОЕ В v2.2:
 *  9. Маркер js/package.json (type=module) — детерминированный ESM для тестов.
 * 10. Секция 13 «ТЕСТЫ КОНТРАКТА»: node --test tests/. Поведение алгебры конфига,
 *     паритет клиент↔сервер, раскладка OBS и очередь плеера проверяются автоматически.
 *
 * Ничего не изменяет и не удаляет. Код выхода: 1 при ошибках, 0 иначе.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const net = require('net');
const http = require('http');
const { spawnSync } = require('child_process');

// Парсер ESM живёт под флагом. Если доктор запущен напрямую — перезапускаем себя с флагом.
if (typeof vm.SourceTextModule !== 'function') {
  const r = spawnSync(process.execPath, ['--experimental-vm-modules', __filename, ...process.argv.slice(2)], { stdio: 'inherit' });
  process.exit(r.status === null ? 1 : r.status);
}

const ROOT = path.join(__dirname, '..');
const PORT = 42069;
const OBS_URL = 'ws://127.0.0.1:4455';
const WITH_OBS = process.argv.includes('--obs');
const SKIP_DIRS = new Set(['node_modules', '.git', '.electron-data', 'dist', 'packs', '.idea', '.vscode']);
const CJK_RE = /[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/;
const REGISTRY_EXPECTED = new Set(['pet', 'bg']);
const BACKGROUND_IDS = new Set(['bg', 'startscreen', 'endscreen']);
const OVERLAY_IDS = new Set(['blur', 'particles', 'emotes', 'alerts', 'shoutout', 'tts']);

let countOk = 0;
let countWarn = 0;
let countErr = 0;

function section(title) {
  console.log('\n' + '='.repeat(72));
  console.log('  ' + title);
  console.log('='.repeat(72));
}
function ok(msg) { countOk++; console.log('  [OK]  ' + msg); }
function warn(msg) { countWarn++; console.log('  [!]   ' + msg); }
function fail(msg) { countErr++; console.log('  [X]   ' + msg); }
function info(msg) { console.log('        ' + msg); }
function rel(file) { return path.relative(ROOT, file).replace(/\\/g, '/'); }

function walk(dir, out = []) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
  catch (e) { return out; }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), out);
    } else if (entry.isFile()) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

function readText(file) {
  return fs.readFileSync(file, 'utf-8').replace(/^\uFEFF/, '');
}

function isInsideRoot(target) {
  const r = path.resolve(ROOT);
  const t = path.resolve(target);
  return t === r || t.startsWith(r + path.sep);
}

/* ---------------------------------------------------- синтаксис без исполнения */
const ESM_HINT_RE = /^\s*(?:import|export)\b/m;

function syntaxErrorOf(code, label) {
  let scriptError = null;
  try {
    new vm.Script(code, { filename: label });
    return null;
  } catch (e) {
    scriptError = e;
  }
  try {
    new vm.SourceTextModule(code, { identifier: label });
    return null;
  } catch (e) {
    return ESM_HINT_RE.test(code) ? e : scriptError;
  }
}

function checkJsFiles(files, originLabel) {
  let broken = 0;
  for (const file of files) {
    let code;
    try { code = readText(file); }
    catch (e) { fail(`${rel(file)}: не читается — ${e.message}`); broken++; continue; }
    const err = syntaxErrorOf(code, file);
    if (err) {
      fail(`${rel(file)}: СИНТАКСИС — ${err.message}`);
      broken++;
    }
  }
  if (broken === 0) ok(`${originLabel}: ${files.length} .js проверено — синтаксических ошибок нет`);
  else info(`${originLabel}: битых модулей — ${broken} из ${files.length}. Такие файлы не исполняются: виджеты исчезают молча.`);
  return broken;
}

/* ------------------------- загрузка ЧИСТЫХ data-модулей в изолированном контексте */
const dataModuleCache = new Map();
const dataContext = vm.createContext({ console });

async function loadPureDataModule(file) {
  const key = path.resolve(file);
  if (dataModuleCache.has(key)) return dataModuleCache.get(key);
  const code = readText(key);
  const mod = new vm.SourceTextModule(code, { identifier: key, context: dataContext });
  dataModuleCache.set(key, mod);
  await mod.link(async (specifier, referencing) => {
    const resolved = path.resolve(path.dirname(referencing.identifier), specifier);
    if (!isInsideRoot(resolved)) throw new Error('импорт за пределы проекта: ' + specifier);
    return loadPureDataModule(resolved);
  });
  await mod.evaluate();
  return mod;
}

/* ------------------------------------------------------------ 1. окружение */
function checkEnv() {
  section('1. ОКРУЖЕНИЕ');
  const major = Number(process.versions.node.split('.')[0]);
  if (major >= 18) ok(`Node ${process.versions.node} (${process.platform})`);
  else fail(`Node ${process.versions.node} — нужен 18+ (structuredClone, ESM-парсер)`);
  for (const dep of ['obs-websocket-js', 'ws', 'electron']) {
    const p = path.join(ROOT, 'node_modules', dep);
    if (fs.existsSync(p)) ok(`Зависимость ${dep} установлена`);
    else if (dep === 'electron') warn(`${dep} не найден — npm install`);
    else fail(`${dep} не найден — npm install`);
  }
}

/* ------------------------------------------------------------- 2. синтаксис */
function checkSyntax(files) {
  section('2. СИНТАКСИС МОДУЛЕЙ (корень проекта)');
  info('Парсинг без исполнения: vm.Script + vm.SourceTextModule. Строка ExperimentalWarning про VM Modules — ожидаемая, не ошибка.');
  const jsFiles = files.filter(f => f.endsWith('.js'));
  checkJsFiles(jsFiles, 'Корень');
}

/* --------------------------------------------------------- 3. активный пак */
function checkActivePack() {
  section('3. АКТИВНЫЙ ПАК СЦЕН');
  const pointerPath = path.join(ROOT, 'packs', 'active.json');
  if (!fs.existsSync(pointerPath)) {
    info('Пак не установлен — сервер отдаёт встроенные файлы корня.');
    return;
  }
  let pointer = null;
  try { pointer = JSON.parse(readText(pointerPath)); }
  catch (e) {
    warn('packs/active.json повреждён: ' + e.message + ' — сервер работает с корнем.');
    return;
  }
  const activeDir = pointer && pointer.active ? path.join(ROOT, 'packs', String(pointer.active)) : null;
  if (!activeDir || !fs.existsSync(activeDir)) {
    warn('Указатель пака ссылается на несуществующую папку: ' + (pointer && pointer.active));
    return;
  }
  let meta = null;
  try { meta = JSON.parse(readText(path.join(activeDir, '_pack-meta.json'))); }
  catch (e) { /* мета необязательна */ }
  ok(`Активный пак: ${meta && meta.version ? 'v' + meta.version : path.basename(activeDir)}. Его /widgets, /data, /css, /js/utils ПЕРЕКРЫВАЮТ корень при отдаче в OBS.`);
  const packFiles = walk(activeDir).filter(f => f.endsWith('.js'));
  const broken = checkJsFiles(packFiles, 'Активный пак');
  if (broken > 0) info('OBS получает из пака битые файлы — это и есть причина «виджеты исчезли». Откат пака: Дашборд → Пак сцен → Откат.');
}

/* --------------------------------------------------------- 4. порча текста */
function checkCorruption(files) {
  section('4. СЛЕДЫ ПОРЧИ КОПИПАСТОЙ');
  const targets = files.filter(f => /\.(js|css|json|html|md)$/.test(f));
  let hits = 0;
  for (const file of targets) {
    let code;
    try { code = readText(file); } catch (e) { continue; }
    const lines = code.split(/\r?\n/);
    lines.forEach((line, i) => {
      if (!CJK_RE.test(line)) return;
      hits++;
      const snippet = line.trim().slice(0, 90);
      warn(`${rel(file)}:${i + 1} — посторонние CJK-символы: ${snippet}`);
    });
  }
  if (hits === 0) ok('Посторонних CJK-вставок не найдено');
  else info(`Найдено вставок: ${hits}. Это мусор от копирования — вычистить вручную.`);
}

/* -------------------------------------------------------------- 5. JSON */
function checkJson(files) {
  section('5. ЦЕЛОСТНОСТЬ JSON');
  const jsonFiles = files.filter(f => f.endsWith('.json'));
  let broken = 0;
  for (const file of jsonFiles) {
    try {
      const text = readText(file);
      if (!text.trim()) throw new Error('файл пуст');
      JSON.parse(text);
    } catch (e) {
      fail(`${rel(file)}: ${e.message}`);
      broken++;
    }
  }
  if (broken === 0) ok(`Проверено ${jsonFiles.length} JSON — все валидны`);
  const backup = path.join(ROOT, 'config.backup.json');
  const corrupt = files.filter(f => /config\.corrupt-\d+\.json$/.test(f));
  if (fs.existsSync(backup)) info('Есть config.backup.json — конфиг восстанавливался или сохранялся штатно.');
  if (corrupt.length) warn(`Карантин битых конфигов: ${corrupt.length} файл(ов). Проверь, не терялись ли настройки.`);
}

/* ------------------------------------------------------------ 6. шрифты */
function checkFonts() {
  section('6. ЛОКАЛЬНЫЕ ШРИФТЫ');
  const cssFile = path.join(ROOT, 'widgets', 'shared', 'fonts.css');
  if (!fs.existsSync(cssFile)) {
    warn('widgets/shared/fonts.css отсутствует — виджеты делают @import этого файла.');
    return;
  }
  let css = '';
  try { css = readText(cssFile); }
  catch (e) { fail('fonts.css не читается: ' + e.message); return; }
  const urls = [...css.matchAll(/src:\s*url\(([^)]+)\)/g)].map(m => m[1].replace(/['"]/g, '').trim());
  if (urls.length === 0) {
    ok('fonts.css: режим системных фолбэков (локальных @font-face нет). Виджеты работают без woff2.');
    return;
  }
  let missing = 0;
  for (const u of urls) {
    if (/^(https?:|data:)/i.test(u)) {
      warn('fonts.css ссылается на внешний шрифт: ' + u);
      continue;
    }
    const file = path.resolve(path.dirname(cssFile), u);
    if (!fs.existsSync(file)) {
      warn('Нет файла шрифта: ' + rel(file));
      missing++;
    }
  }
  if (missing === 0) ok(`fonts.css: ${urls.length} @font-face, все woff2 на месте`);
  else info('Недостающие woff2 НЕ ломают виджеты (font-display: swap → системный шрифт). Скачать: npm run fonts');
}

/* ------------------------------------------------- 7. маркеры ESM для Electron */
function checkModuleMarkers() {
  const markers = [
    { dir: 'data', why: 'configContract.js и widgetsManifest.js', critical: true },
    { dir: 'widgets', why: 'media-db.js и модули виджетов', critical: true },
    { dir: 'js', why: 'configOps.js и клиентские модули в тестах', critical: false }
  ];
  for (const m of markers) {
    const file = path.join(ROOT, m.dir, 'package.json');
    const bad = (msg) => { if (m.critical) fail(msg); else warn(msg); };
    if (!fs.existsSync(file)) {
      bad(`${m.dir}/package.json отсутствует — ${m.why} будут прочитаны как CommonJS.`);
      continue;
    }
    try {
      const json = JSON.parse(readText(file));
      if (json && json.type === 'module') ok(`${m.dir}/package.json: type=module — ESM читается и Node, и Electron`);
      else bad(`${m.dir}/package.json без "type":"module" — ${m.why} не загрузятся как ESM.`);
    } catch (e) {
      bad(`${m.dir}/package.json повреждён: ${e.message}`);
    }
  }
}

/* ------------------------------------------- 7-9. контракт, раскладка, реестры */
async function checkManifests() {
  section('7. КОНТРАКТ И МАНИФЕСТ ВИДЖЕТОВ');
  checkModuleMarkers();
  try {
    const mod = await loadPureDataModule(path.join(ROOT, 'data', 'configContract.js'));
    const contract = mod.namespace;
    ok(`configContract.js: версия схемы ${contract.CONFIG_VERSION}, протокол ${contract.PROTOCOL_VERSION}`);
    const structured = Object.keys(contract.STRUCTURED || {});
    info(`Атомарные пути: ${structured.length ? structured.join(', ') : 'нет'}`);
  } catch (e) {
    fail(`configContract.js не загрузился: ${e.message}`);
  }

  let manifestIds = [];
  try {
    const mod = await loadPureDataModule(path.join(ROOT, 'data', 'widgetsManifest.js'));
    const list = Array.isArray(mod.namespace.widgetsManifest) ? mod.namespace.widgetsManifest : [];
    if (!list.length) throw new Error('манифест пуст');
    manifestIds = list.map(w => String(w.id).toLowerCase());
    ok(`widgetsManifest.js: ${list.length} виджетов`);
    const noControls = list.filter(w => !Array.isArray(w.controls) || w.controls.length === 0);
    if (noControls.length) warn(`Без контролов: ${noControls.map(w => w.id).join(', ')}`);
  } catch (e) {
    fail(`widgetsManifest.js не загрузился: ${e.message}`);
    info('Бэкенд уйдёт в PASSTHROUGH: конфиг не нормализуется, дефолты не подставляются.');
    return { manifestIds, packIds: [], pack: null };
  }

  section('8. МАНИФЕСТ РАСКЛАДКИ OBS');
  let pack = null;
  let packIds = [];
  const packPath = path.join(ROOT, 'data', 'pack-manifest.json');
  try {
    pack = JSON.parse(readText(packPath));
    packIds = (pack.widgets || []).map(w => String(w.id).toLowerCase());
    ok(`pack-manifest.json v${pack.version}: ${packIds.length} виджетов, ${(pack.scenes || []).length} сцен`);
    const known = new Set(packIds);
    let badRefs = 0;
    for (const [scene, rows] of Object.entries(pack.layout || {})) {
      if (!(pack.scenes || []).includes(scene)) {
        warn(`Раскладка есть, а сцены нет в списке scenes: «${scene}»`);
      }
      for (const row of rows || []) {
        const ref = String(row.ref || '');
        if (ref.startsWith('widget:') && !known.has(ref.slice(7).toLowerCase())) {
          fail(`«${scene}»: ссылка на неизвестный виджет ${ref}`);
          badRefs++;
        }
        if (!/^(widget|audio|device):/.test(ref)) {
          fail(`«${scene}»: некорректная ссылка раскладки ${ref}`);
          badRefs++;
        }
      }
    }
    if (badRefs === 0) ok('Все ссылки раскладки резолвятся');
    const noLayout = packIds.filter(id => {
      return !Object.values(pack.layout || {}).some(rows => (rows || []).some(r => r.ref === 'widget:' + id));
    });
    if (noLayout.length) warn(`Виджеты без размещения ни на одной сцене: ${noLayout.join(', ')}`);
  } catch (e) {
    fail(`pack-manifest.json: ${e.message}`);
    info('Авто-настройка OBS будет заблокирована (это безопасно, но сцены не создать).');
  }

  section('9. РАСХОЖДЕНИЕ РЕЕСТРОВ');
  if (manifestIds.length && packIds.length) {
    const onlyManifest = manifestIds.filter(id => !packIds.includes(id) && !REGISTRY_EXPECTED.has(id));
    const onlyPack = packIds.filter(id => !manifestIds.includes(id) && !REGISTRY_EXPECTED.has(id));
    if (onlyManifest.length) warn(`Есть в манифесте, нет в раскладке: ${onlyManifest.join(', ')}`);
    if (onlyPack.length) warn(`Есть в раскладке, нет в манифесте: ${onlyPack.join(', ')}`);
    if (!onlyManifest.length && !onlyPack.length) ok('Манифест виджетов и раскладка согласованы (pet/bg — ожидаемые исключения)');
  }
  try {
    const code = readText(path.join(ROOT, 'js', 'dashboardRegistry.js'));
    const ids = [...code.matchAll(/^\s*([a-z0-9_]+):\s*[a-zA-Z0-9_]+Dash\s*,?\s*$/gm)].map(m => m[1]);
    const v2mod = await loadPureDataModule(path.join(ROOT, 'data', 'v2Registry.js'));
    const v2ids = Array.isArray(v2mod.namespace.V2_IDS) ? v2mod.namespace.V2_IDS : [];
    if (!v2ids.length) throw new Error('V2_IDS пуст');
    const missingInRegistry = v2ids.filter(id => !ids.includes(id));
    const missingInV2 = ids.filter(id => !v2ids.includes(id));
    if (missingInRegistry.length) fail(`v2Registry обещает, а dashboardRegistry не грузит: ${missingInRegistry.join(', ')}`);
    if (missingInV2.length) warn(`Загружен, но не в навигации: ${missingInV2.join(', ')}`);
    if (!missingInRegistry.length && !missingInV2.length) ok(`Дашборды согласованы: ${ids.length} шт. (v2Registry ↔ dashboardRegistry)`);
  } catch (e) {
    warn(`Реестры дашбордов не прочитаны: ${e.message}`);
  }
  return { manifestIds, packIds, pack };
}

/* ------------------------------------------------------------- 10. конфиг */
function checkConfig(manifestIds) {
  section('10. ПОЛНОТА CONFIG.JSON');
  const file = path.join(ROOT, 'config.json');
  if (!fs.existsSync(file)) {
    warn('config.json не найден — будет создан из дефолтов при первом старте');
    return;
  }
  let cfg;
  try { cfg = JSON.parse(readText(file)); }
  catch (e) { fail(`config.json повреждён: ${e.message}. При старте будет восстановлен из бэкапа.`); return; }
  const widgets = (cfg && typeof cfg.widgets === 'object' && cfg.widgets) ? cfg.widgets : {};
  const keys = Object.keys(widgets);
  ok(`Ревизия ${Number(cfg.rev) || 0}, виджетов в конфиге: ${keys.length}, канал: ${cfg.twitchChannel || 'не задан'}`);
  if (!manifestIds.length) return;
  const missing = manifestIds.filter(id => !keys.includes(id));
  if (missing.length) {
    fail(`Отсутствуют ключи виджетов: ${missing.join(', ')}`);
    info('Лечится автоматически при старте — сервер нормализует конфиг по манифесту.');
  } else {
    ok('Все виджеты из манифеста присутствуют в конфиге');
  }
  const empty = keys.filter(id => widgets[id] && typeof widgets[id] === 'object' && Object.keys(widgets[id]).length === 0);
  if (empty.length) warn(`Пустые объекты виджетов (дефолты не применены): ${empty.join(', ')}`);
}

/* ------------------------------------------------------------- 11. сервер */
function pingPort(port, timeout = 800) {
  return new Promise((resolve) => {
    const sock = net.connect({ host: '127.0.0.1', port });
    const done = (v) => { try { sock.destroy(); } catch (e) { /* ignore */ } resolve(v); };
    sock.setTimeout(timeout);
    sock.once('connect', () => done(true));
    sock.once('timeout', () => done(false));
    sock.once('error', () => done(false));
  });
}

function getJson(url, timeout = 2500) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return; }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(e); } });
      res.on('error', reject);
    });
    req.setTimeout(timeout, () => req.destroy(new Error('таймаут')));
    req.on('error', reject);
  });
}

function getText(url, timeout = 2500) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.setTimeout(timeout, () => req.destroy(new Error('таймаут')));
    req.on('error', reject);
  });
}

async function checkServer(pack) {
  section('11. ЛОКАЛЬНЫЙ СЕРВЕР');
  const alive = await pingPort(PORT);
  if (!alive) {
    warn(`Порт ${PORT} закрыт — лаунчер не запущен. Проверки живого состояния и отдаваемых файлов пропущены.`);
    return;
  }
  ok(`Порт ${PORT} отвечает`);
  try {
    const d = await getJson(`http://127.0.0.1:${PORT}/api/ping`);
    const c = d.config || {};
    const s = c.schema || {};
    if (s.passthrough) fail(`Схема в PASSTHROUGH: ${(s.errors || []).join('; ') || 'причина не указана'}`);
    else ok(`Схема v${s.version}: ${s.widgets} виджетов, атомарных путей ${s.atomicPaths}`);
    info(`Конфиг: rev ${c.rev}, записей на диск ${c.writes}, «грязный» ${c.dirty ? 'да' : 'нет'}`);
    info(`WS-клиентов: ${d.clients}`);
    const roster = (d.widgets && d.widgets.widgets) || [];
    const obs = roster.filter(w => w.source === 'obs').map(w => w.widget);
    if (obs.length) ok(`В OBS на связи: ${[...new Set(obs)].join(', ')}`);
    else warn('Ни один виджет не зарегистрирован из OBS. Открой OBS со сценами пака.');
    if (d.httpCache) info(`HTTP-кэш: 304 = ${d.httpCache.hits304}, полных = ${d.httpCache.served}, байт = ${d.httpCache.bytes}`);
    if (d.emoteHub) info(`Хаб смайлов: каналов ${d.emoteHub.channels.length}, запросов к провайдерам ${d.emoteHub.emoteFetches}, из кэша ${d.emoteHub.hits}`);
    if (d.composite) info(`Режим сцен: ${d.composite.mode}${d.composite.busy ? ' (занят)' : ''}`);
    if (d.pack) info(`Пак на сервере: ${d.pack.installedVersion ? 'v' + d.pack.installedVersion : 'встроенный'}${d.pack.activeDir ? ' (' + d.pack.activeDir + ')' : ''}`);
  } catch (e) {
    fail(`/api/ping не ответил: ${e.message}`);
  }

  const urls = [
    '/js/utils/configOps.js',
    '/js/utils/icons.js',
    '/data/configContract.js',
    '/widgets/shared/WidgetCore.js',
    '/widgets/shared/twitchHub.js',
    '/widgets/shared/sceneScreens.js',
    '/widgets/shared/tmi.min.js'
  ];
  if (pack && Array.isArray(pack.widgets)) {
    for (const w of pack.widgets) {
      const p = String(w.path || '').replace(/index\.html$/, 'script.js');
      if (p && !urls.includes(p)) urls.push(p);
    }
  }
  let servedBroken = 0;
  let servedChecked = 0;
  for (const u of urls) {
    let res;
    try { res = await getText(`http://127.0.0.1:${PORT}${u}`); }
    catch (e) { fail(`Сервер не отдал ${u}: ${e.message}`); servedBroken++; continue; }
    if (res.status !== 200) {
      fail(`Сервер не отдал ${u} (HTTP ${res.status}) — страница виджета в OBS останется без скрипта`);
      servedBroken++;
      continue;
    }
    servedChecked++;
    const err = syntaxErrorOf(res.body, u);
    if (err) {
      fail(`СЕРВЕР ОТДАЁТ БИТЫЙ ${u}: ${err.message}`);
      servedBroken++;
    }
  }
  if (servedBroken === 0) ok(`Сервер отдаёт ${servedChecked} критических .js — все парсятся. OBS получает здоровые файлы.`);
  else info('Это прямой ответ на «виджеты не появились»: OBS грузит именно эти URL. Смотри строки [X] выше.');
  try {
    const r = await getText(`http://127.0.0.1:${PORT}/widgets/shared/fonts.css`);
    if (r.status !== 200) warn(`Сервер не отдаёт /widgets/shared/fonts.css (HTTP ${r.status})`);
  } catch (e) { /* порт уже проверен выше */ }
}

/* ---------------------------------------------------------------- 12. OBS */
async function checkObs(pack) {
  section('12. АУДИТ OBS');
  let OBSWebSocket;
  try { OBSWebSocket = require('obs-websocket-js').default; }
  catch (e) { fail('obs-websocket-js не установлен — npm install'); return; }
  const obs = new OBSWebSocket();
  try {
    await obs.connect(OBS_URL, undefined, { rpcVersion: 1 });
    ok('Подключено к OBS WebSocket 4455');
  } catch (e) {
    warn(`OBS недоступен (${e.message}). Проверь: Инструменты → Настройки WebSocket, порт 4455, аутентификация снята.`);
    return;
  }
  try {
    const namespace = (pack && pack.namespace) || 'Виджет: ';
    const layerPrefix = (pack && pack.layerPrefix) || '🧩 [Слой] ';
    const externalPrefix = (pack && pack.externalPrefix) || '🔗 [Внешний] ';

    const nameToId = new Map();
    if (pack && Array.isArray(pack.widgets)) {
      for (const w of pack.widgets) nameToId.set(String(w.name), String(w.id).toLowerCase());
    }
    const layoutIds = new Map();
    if (pack && pack.layout) {
      for (const [scene, rows] of Object.entries(pack.layout)) {
        const set = new Set();
        for (const r of rows || []) {
          const ref = String((r && r.ref) || '');
          if (ref.startsWith('widget:')) set.add(ref.slice(7).toLowerCase());
        }
        layoutIds.set(scene, set);
      }
    }

    let compositeMode = 'split';
    try {
      const state = JSON.parse(readText(path.join(ROOT, 'data', 'composite-layout.json')));
      compositeMode = state && state.mode === 'layers' ? 'layers' : 'split';
    } catch (e) { /* файла нет — считаем split */ }

    const { inputs } = await obs.call('GetInputList');
    const browsers = (inputs || []).filter(i => (i.unversionedInputKind || i.inputKind) === 'browser_source');
    const byId = new Map();
    let shutdownCount = 0;
    let foreignUrl = 0;
    for (const b of browsers) {
      let st = {};
      try { st = (await obs.call('GetInputSettings', { inputName: b.inputName })).inputSettings || {}; }
      catch (e) { warn(`Настройки не прочитаны: ${b.inputName}`); continue; }
      const url = String(st.url || '');
      let id = null;
      try {
        const u = new URL(url);
        const m = u.pathname.match(/^\/(?:widgets\/)?([a-z0-9_-]+)\/index\.html$/i);
        if (m && String(u.port) === String(PORT)) id = m[1].toLowerCase();
      } catch (e) { /* не URL */ }
      const isOursByName = String(b.inputName || '').startsWith(namespace);
      if (st.shutdown === true && (id || isOursByName)) {
        shutdownCount++;
        fail(`«${b.inputName}»: включена выгрузка при скрытии (shutdown) — источник перезагружается на каждой смене сцены.`);
      }
      if (!id && isOursByName) {
        foreignUrl++;
        fail(`«${b.inputName}»: имя наше, а URL не распознан (${url || 'пусто'}). Лаунчер такой источник не видит и не чинит.`);
      }
      if (id) {
        if (!byId.has(id)) byId.set(id, []);
        byId.get(id).push(b.inputName);
      }
    }
    ok(`Браузер-источников всего: ${browsers.length}, распознано наших: ${byId.size}`);
    if (shutdownCount === 0) ok('Выгрузка при скрытии нигде не включена — мерцания при смене сцен быть не должно');
    if (foreignUrl === 0) ok('Все источники с нашим именем имеют корректный URL');
    for (const [id, names] of byId) {
      if (names.length > 1) fail(`Дубль виджета «${id}»: ${names.join(', ')} — двойной звук и двойная нагрузка.`);
    }
    if (pack && Array.isArray(pack.widgets)) {
      const missing = pack.widgets.map(w => w.id).filter(id => !byId.has(id) && id !== 'composite');
      if (missing.length) warn(`Не найдены в OBS: ${missing.join(', ')}. Запусти «Авто-настройка OBS».`);
      else ok('Все виджеты манифеста присутствуют в OBS');
    }

    const sceneList = await obs.call('GetSceneList');
    const scenes = sceneList.scenes || [];
    info(`Текущая программная сцена: «${sceneList.currentProgramSceneName || '?'}» · режим сцен: ${compositeMode}`);
    const packScenes = (pack && pack.scenes) || [];

    const isContentItem = (item) => {
      const n = String(item.sourceName || '');
      const wid = nameToId.get(n);
      if (wid) return !BACKGROUND_IDS.has(wid) && !OVERLAY_IDS.has(wid);
      if (n.startsWith(namespace) || n.startsWith(layerPrefix) || n.startsWith(externalPrefix) || n.startsWith('⚙️ [Ядро]')) return false;
      return true;
    };

    let hiddenTotal = 0;
    let strayTotal = 0;
    let coverTotal = 0;
    for (const scene of scenes) {
      if (!packScenes.includes(scene.sceneName)) continue;
      const raw = (await obs.call('GetSceneItemList', { sceneName: scene.sceneName })).sceneItems || [];
      const items = raw.slice().sort((a, b) => a.sceneItemIndex - b.sceneItemIndex);
      const ours = items.filter(i => String(i.sourceName || '').startsWith(namespace));
      const expected = layoutIds.get(scene.sceneName) || new Set();

      const hidden = ours.filter(i => i.sceneItemEnabled === false);
      if (compositeMode !== 'layers' && hidden.length) {
        hiddenTotal += hidden.length;
        fail(`«${scene.sceneName}»: СКРЫТЫ (глаз выключен): ${hidden.map(h => h.sourceName).join(', ')}.`);
      }

      const stray = [];
      for (const it of ours) {
        const wid = nameToId.get(String(it.sourceName)) || null;
        if (!wid || !expected.has(wid)) stray.push({ item: it, id: wid });
      }
      if (stray.length) {
        const heavy = stray.filter(o => o.id && (BACKGROUND_IDS.has(o.id) || o.id === 'blur'));
        const light = stray.filter(o => !(o.id && (BACKGROUND_IDS.has(o.id) || o.id === 'blur')));
        if (heavy.length) {
          strayTotal += heavy.length;
          fail(`«${scene.sceneName}»: вне раскладки полноэкранный слой: ${heavy.map(o => o.item.sourceName).join(', ')} — он способен накрыть сцену целиком. Убери ЭЛЕМЕНТ с этой сцены (источник не удаляй).`);
        }
        if (light.length) {
          strayTotal += light.length;
          warn(`«${scene.sceneName}»: вне раскладки пака: ${light.map(o => o.item.sourceName).join(', ')}`);
        }
      }

      for (const it of ours) {
        const wid = nameToId.get(String(it.sourceName));
        if (!wid || !BACKGROUND_IDS.has(wid)) continue;
        const below = items.filter(x => x.sceneItemIndex < it.sceneItemIndex && isContentItem(x));
        if (below.length) {
          coverTotal++;
          fail(`«${scene.sceneName}»: «${it.sourceName}» лежит ВЫШЕ контента (${below.map(b => b.sourceName).slice(0, 6).join(', ')}) — фон перекрывает виджеты. Опусти его в самый низ списка источников.`);
        }
      }

      const foreign = items.filter(i => {
        const n = String(i.sourceName || '');
        return !n.startsWith(namespace) && !n.startsWith(externalPrefix) && !n.startsWith('⚙️ [Ядро]') && !n.startsWith(layerPrefix);
      });
      info(`«${scene.sceneName}»: элементов ${items.length}, наших ${ours.length}, по раскладке ${expected.size}, скрытых наших ${hidden.length}, вне раскладки ${stray.length}, сторонних ${foreign.length}`);
    }

    if (compositeMode === 'layers') {
      info('Режим «Слои»: отдельные источники скрыты штатно — видимость проверяется у источников-слоёв.');
    } else if (hiddenTotal === 0) {
      ok('Все наши источники видимы на сценах пака (глаз включён)');
    } else {
      info('Скрытые источники лечатся кнопкой «Починить источник» в дашборде виджета или глазами в OBS.');
    }

    if (strayTotal === 0) ok('Раскладка сцен совпадает с паком: лишних наших источников нет');
    else info('Лишние элементы появились от старых «Починок» или ручных правок. Новая ensure() их больше не создаёт.');

    if (coverTotal === 0) ok('Фоны сцен лежат ниже контента — ничего не перекрыто');

    const layers = (inputs || []).filter(i => String(i.inputName || '').startsWith(layerPrefix));
    if (compositeMode !== 'layers' && layers.length) {
      warn(`Режим «Раздельно», но в OBS остались слои: ${layers.map(l => l.inputName).join(', ')}. Разбери/пересобери слои на Дашборде.`);
    }
  } catch (e) {
    fail(`Аудит OBS прерван: ${e.message}`);
  } finally {
    try { await obs.disconnect(); } catch (e) { /* ignore */ }
  }
}

/* ------------------------------------------------------- 13. тесты контракта */
function checkTests() {
  section('13. ТЕСТЫ КОНТРАКТА');
  const dir = path.join(ROOT, 'tests');
  if (!fs.existsSync(dir)) {
    warn('Каталог tests/ не найден — поведение алгебры конфига ничем не защищено.');
    return;
  }
  const files = walk(dir).filter(f => f.endsWith('.test.js'));
  if (!files.length) {
    warn('В tests/ нет ни одного *.test.js.');
    return;
  }
  info(`Файлов тестов: ${files.length}. Запуск: node --test tests/`);
  let r;
  try {
    r = spawnSync(process.execPath, ['--test', 'tests/'], { cwd: ROOT, encoding: 'utf8', timeout: 180000 });
  } catch (e) {
    fail('Тесты не запустились: ' + e.message);
    return;
  }
  if (r.error) {
    fail('Тесты не запустились: ' + r.error.message);
    return;
  }
  const out = String(r.stdout || '') + '\n' + String(r.stderr || '');
  const pass = (out.match(/^# pass (\d+)\s*$/m) || [])[1];
  const failed = (out.match(/^# fail (\d+)\s*$/m) || [])[1];
  if (r.status === 0) {
    ok(`Тесты контракта пройдены${pass ? `: ${pass} проверок` : ''}, провалов 0`);
    return;
  }
  fail(`Тесты контракта провалены (код ${r.status})${failed ? `, провалов ${failed}` : ''}`);
  out.split(/\r?\n/)
    .filter(l => /^not ok\s|^\s*(error|expected|actual|operator):/.test(l))
    .slice(0, 14)
    .forEach(l => info(l.trim().slice(0, 160)));
  info('Полный отчёт: npm test');
}

/* ------------------------------------------------------------------ main */
(async function main() {
  console.log('\nSTREAM PACK — DOCTOR v2.2');
  console.log('Корень проекта: ' + ROOT);
  const files = walk(ROOT);
  checkEnv();
  checkSyntax(files);
  checkActivePack();
  checkCorruption(files);
  checkJson(files);
  checkFonts();
  const { manifestIds, pack } = await checkManifests();
  checkConfig(manifestIds);
  await checkServer(pack);
  if (WITH_OBS) await checkObs(pack);
  else {
    section('12. АУДИТ OBS');
    info('Пропущен. Запусти с флагом --obs (npm run doctor:obs) при открытом OBS и запущенном лаунчере.');
  }
  checkTests();
  section('ИТОГ');
  console.log(`  OK: ${countOk}   Предупреждений: ${countWarn}   Ошибок: ${countErr}`);
  if (countErr > 0) {
    console.log('\nЕсть ошибки. Начни с них: они ломают запуск или прячут виджеты.\n');
    process.exitCode = 1;
  } else if (countWarn > 0) {
    console.log('\nКритических ошибок нет. Предупреждения стоит разобрать до эфира.\n');
  } else {
    console.log('\nПроект здоров. Можно выходить в эфир.\n');
  }
})().catch((e) => {
  console.error('\n[DOCTOR] Необработанный сбой:', e);
  process.exitCode = 1;
});