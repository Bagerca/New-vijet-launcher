/* ФАЙЛ: backend/mediaCovers.js — v1 (IPC-хранилище обложек своих карточек: data/covers/custom/) */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'data', 'covers', 'custom');
const MAX_BYTES = 600 * 1024;
const ALLOWED = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

function ensureDir() {
  fs.mkdirSync(DIR, { recursive: true });
}

function safeName(raw) {
  const s = String(raw || 'cover').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return (s || 'cover').slice(0, 40);
}

/** dataUrl → файл на диске. Возвращает относительный путь для конфига/виджета. */
function saveCover(dataUrl, baseName) {
  try {
    const m = String(dataUrl || '').match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return { status: 'error', message: 'Ожидался dataURL изображения (jpeg/png/webp).' };
    const mime = m[1];
    const buf = Buffer.from(m[2], 'base64');
    if (!buf.length) return { status: 'error', message: 'Пустое изображение.' };
    if (buf.length > MAX_BYTES) return { status: 'error', message: `Обложка больше ${Math.round(MAX_BYTES / 1024)} КБ.` };
    ensureDir();
    const name = `${safeName(baseName)}-${Date.now().toString(36)}.${ALLOWED[mime]}`;
    fs.writeFileSync(path.join(DIR, name), buf);
    const rel = `/data/covers/custom/${name}`;
    console.log(`[MediaCovers] обложка сохранена: ${rel} (${buf.length} байт)`);
    return { status: 'ok', path: rel, bytes: buf.length };
  } catch (e) {
    console.error('[MediaCovers] saveCover упал:', e);
    return { status: 'error', message: e.message };
  }
}

/** Удаляет только файлы внутри data/covers/custom/. Чужие пути игнорируются. */
function deleteCover(relPath) {
  try {
    const s = String(relPath || '');
    if (!s.startsWith('/data/covers/custom/')) return { status: 'skip', message: 'Не наш путь.' };
    const base = path.basename(s);
    if (!base || base.includes('..')) return { status: 'error', message: 'Некорректное имя.' };
    const full = path.join(DIR, base);
    if (!full.startsWith(DIR + path.sep)) return { status: 'error', message: 'Выход за папку.' };
    if (fs.existsSync(full)) fs.unlinkSync(full);
    console.log(`[MediaCovers] обложка удалена: ${base}`);
    return { status: 'ok' };
  } catch (e) {
    console.error('[MediaCovers] deleteCover упал:', e);
    return { status: 'error', message: e.message };
  }
}

module.exports = { saveCover, deleteCover, DIR };