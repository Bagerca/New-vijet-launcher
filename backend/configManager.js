/* ФАЙЛ: backend/configManager.js — v2
 * ЕДИНСТВЕННЫЙ ПИСАТЕЛЬ КОНФИГА.
 *
 * Инварианты:
 *  1. getConfig() всегда отдаёт ПОЛНЫЙ нормализованный конфиг (виджет не может «исчезнуть»).
 *  2. Любая запись — это СЛИЯНИЕ по ключам, а не замена объекта. Ключи не теряются.
 *  3. Запись на диск атомарна: tmp → rename, предыдущий хороший файл уходит в бэкап.
 *  4. Битый файл не затирается молча: он уходит в карантин, конфиг восстанавливается из бэкапа.
 *  5. Запись асинхронная и коалесцированная — event loop не блокируется на drag слайдера.
 *  6. На выходе из приложения — синхронный flush, чтобы не потерять последние изменения.
 */

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const schema = require('./config/schema');

const ROOT = path.join(__dirname, '..');
const FILE_PATH = path.join(ROOT, 'config.json');
const TMP_PATH = `${FILE_PATH}.tmp`;
const BACKUP_PATH = path.join(ROOT, 'config.backup.json');

const WRITE_DEBOUNCE_MS = 150;

let cfg = null;
let rev = 0;
let ready = false;
let dirty = false;
let writeChain = Promise.resolve();
let flushTimer = null;
let lastWriteAt = 0;
let writeCount = 0;

/* ------------------------------------------------------------------ утилиты */

function stripBom(text) { return String(text || '').replace(/^\uFEFF/, ''); }

function readJsonSync(file) {
  const raw = stripBom(fs.readFileSync(file, 'utf-8'));
  if (!raw.trim()) throw new Error('файл пуст');
  return JSON.parse(raw);
}

function quarantine(file) {
  try {
    const target = path.join(ROOT, `config.corrupt-${Date.now()}.json`);
    fs.copyFileSync(file, target);
    console.warn(`[Config] Битый файл сохранён в карантин: ${path.basename(target)}`);
    return target;
  } catch (e) {
    console.warn('[Config] Не удалось сохранить карантинную копию:', e.message);
    return null;
  }
}

/* ------------------------------------------------------------------ запись */

async function writeAtomic(text) {
  await fsp.writeFile(TMP_PATH, text, 'utf-8');
  try {
    if (fs.existsSync(FILE_PATH)) await fsp.copyFile(FILE_PATH, BACKUP_PATH);
  } catch (e) {
    console.warn('[Config] Бэкап не создан:', e.message);
  }
  try {
    await fsp.rename(TMP_PATH, FILE_PATH);
  } catch (e) {
    console.warn('[Config] Атомарный rename не удался, пишу напрямую:', e.message);
    await fsp.writeFile(FILE_PATH, text, 'utf-8');
    try { await fsp.unlink(TMP_PATH); } catch (e2) { /* tmp уберётся следующей записью */ }
  }
  dirty = false;
  lastWriteAt = Date.now();
  writeCount++;
}

function enqueueWrite() {
  const snapshot = JSON.stringify(cfg, null, 2);
  writeChain = writeChain
    .then(() => writeAtomic(snapshot))
    .catch((e) => { console.error('[Config] Запись на диск провалена:', e.message); });
  return writeChain;
}

function schedulePersist() {
  dirty = true;
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    flushTimer = null;
    enqueueWrite();
  }, WRITE_DEBOUNCE_MS);
}

/** Синхронный сброс на диск — вызывается перед выходом из приложения. */
function flushSync() {
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  if (!dirty || !cfg) return { status: 'clean' };
  try {
    const text = JSON.stringify(cfg, null, 2);
    fs.writeFileSync(TMP_PATH, text, 'utf-8');
    try { fs.renameSync(TMP_PATH, FILE_PATH); }
    catch (e) {
      fs.writeFileSync(FILE_PATH, text, 'utf-8');
      try { fs.unlinkSync(TMP_PATH); } catch (e2) { /* ignore */ }
    }
    dirty = false;
    lastWriteAt = Date.now();
    console.log('[Config] Финальный сброс на диск выполнен');
    return { status: 'ok' };
  } catch (e) {
    console.error('[Config] Финальный сброс не удался:', e.message);
    return { status: 'error', message: e.message };
  }
}

function awaitPending() { return writeChain; }

/* ------------------------------------------------------------ инициализация */

async function init() {
  if (ready) return getStatus();

  const schemaStatus = await schema.init();
  let source = 'defaults';
  let parsed = null;

  try {
    if (fs.existsSync(FILE_PATH)) {
      parsed = readJsonSync(FILE_PATH);
      source = 'config.json';
    } else {
      console.warn('[Config] config.json не найден — создаю из дефолтов манифеста');
    }
  } catch (e) {
    console.error('[Config] config.json повреждён:', e.message);
    quarantine(FILE_PATH);
    try {
      if (fs.existsSync(BACKUP_PATH)) {
        parsed = readJsonSync(BACKUP_PATH);
        source = 'backup';
        console.warn('[Config] Конфиг восстановлен из config.backup.json');
      }
    } catch (e2) {
      console.error('[Config] Бэкап тоже повреждён:', e2.message);
    }
  }

  const base = parsed && schema.isPlainObject(parsed) ? parsed : schema.defaults();
  const normalized = schema.normalize(base);
  cfg = normalized.config;
  rev = Number(parsed && parsed.rev) || 0;
  cfg.rev = rev;

  normalized.warnings.slice(0, 8).forEach(w => console.log(`[Config] ${w}`));

  const changed = JSON.stringify({ ...cfg, rev: 0 }) !== JSON.stringify({ ...base, rev: 0 });
  ready = true;

  if (changed || source !== 'config.json') {
    console.log('[Config] Конфиг нормализован под схему — сохраняю полную версию');
    schedulePersist();
  }

  const check = schema.validate(cfg);
  check.errors.forEach(e => console.error(`[Config] ${e}`));

  console.log(`[Config] Готов: источник=${source}, rev=${rev}, виджетов=${Object.keys(cfg.widgets).length}, схема=${schemaStatus.passthrough ? 'PASSTHROUGH' : 'v' + schemaStatus.version}`);
  return getStatus();
}

/* ------------------------------------------------------------------ чтение */

/** Полный конфиг копией — для IPC и HTTP. Мутирование вызывающим не ломает кэш. */
function getConfig() {
  if (!cfg) {
    console.warn('[Config] getConfig() до init() — отдаю дефолты схемы');
    return schema.normalize(schema.defaults()).config;
  }
  return schema.clone(cfg);
}

/** Ссылка только для чтения внутри бэкенда. НЕ мутировать. Дешевле clone на горячих путях. */
function peek() {
  if (!cfg) return schema.normalize(schema.defaults()).config;
  return cfg;
}

function getRev() { return rev; }

function getStatus() {
  return {
    ready,
    rev,
    dirty,
    writes: writeCount,
    lastWriteAt,
    widgets: cfg ? Object.keys(cfg.widgets).length : 0,
    schema: schema.getStatus(),
    path: FILE_PATH
  };
}

/** Перечитать файл с диска (внешняя правка). Ревизия не откатывается назад. */
function reload() {
  try {
    const parsed = readJsonSync(FILE_PATH);
    const normalized = schema.normalize(parsed);
    cfg = normalized.config;
    rev = Math.max(rev, Number(parsed.rev) || 0);
    cfg.rev = rev;
    dirty = false;
    console.log(`[Config] Перечитан с диска: rev=${rev}`);
  } catch (e) {
    console.error('[Config] Перечитать не удалось, оставляю текущий:', e.message);
  }
  return getConfig();
}

/* ------------------------------------------------------------------ запись */

function commit(nextRaw, source) {
  const normalized = schema.normalize(nextRaw);
  const next = normalized.config;
  const ops = schema.diff(cfg || {}, next);
  const keys = Object.keys(ops);

  if (keys.length === 0) {
    return { config: getConfig(), rev, ops: {}, changed: false };
  }

  cfg = next;
  rev += 1;
  cfg.rev = rev;
  schedulePersist();

  normalized.warnings.slice(0, 4).forEach(w => console.log(`[Config] ${w}`));
  console.log(`[Config] rev ${rev} ← ${source}: изменено ключей ${keys.length}${keys.length <= 6 ? ' (' + keys.join(', ') + ')' : ''}`);

  return { config: getConfig(), rev, ops, changed: true };
}

/**
 * Слияние объекта (полного или частичного) в конфиг.
 * Ключи, которых нет во входном объекте, СОХРАНЯЮТСЯ.
 */
function mergeConfig(input, { source = 'unknown' } = {}) {
  if (!schema.isPlainObject(input)) {
    console.warn(`[Config] mergeConfig от ${source}: вход не объект, игнорирую`);
    return { config: getConfig(), rev, ops: {}, changed: false };
  }
  if (!cfg) cfg = schema.normalize(schema.defaults()).config;
  try {
    return commit(schema.merge(cfg, input), source);
  } catch (e) {
    console.error(`[Config] mergeConfig от ${source} упал:`, e.message);
    return { config: getConfig(), rev, ops: {}, changed: false, error: e.message };
  }
}

/** Патч путей: { 'widgets.chat.fontSize': 26 }. Значение null удаляет ключ. */
function applyPatch(ops, { source = 'unknown' } = {}) {
  if (!schema.isPlainObject(ops)) {
    console.warn(`[Config] applyPatch от ${source}: патч не объект, игнорирую`);
    return { config: getConfig(), rev, ops: {}, changed: false };
  }
  if (!cfg) cfg = schema.normalize(schema.defaults()).config;
  try {
    return commit(schema.applyOps(cfg, ops), source);
  } catch (e) {
    console.error(`[Config] applyPatch от ${source} упал:`, e.message);
    return { config: getConfig(), rev, ops: {}, changed: false, error: e.message };
  }
}

/** Legacy-совместимость: updateManager и старые вызовы. Теперь это merge, а не замена. */
function saveConfig(newConfig) {
  const res = mergeConfig(newConfig, { source: 'legacy-save' });
  return { status: res.error ? 'error' : 'ok', rev: res.rev, message: res.error || '' };
}

module.exports = {
  init,
  getConfig,
  peek,
  getRev,
  getStatus,
  reload,
  mergeConfig,
  applyPatch,
  saveConfig,
  flushSync,
  awaitPending,
  FILE_PATH,
  BACKUP_PATH
};