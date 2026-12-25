// ФАЙЛ: tools/center-frame.js
/* ФАЙЛ: tools/center-frame.js — v1
* ЦЕНТРОВКА РАМКИ ВЕБКИ В СВОЁМ ИСТОЧНИКЕ + КОМПЕНСАЦИЯ ПОЗИЦИИ В СЦЕНАХ.
*
* ЗАЧЕМ: контейнер рамки 1280×720 стоял в верху браузер-источника 1400×850
* (devices.frameViewport.y = 0). Новогодний декор рисуется выше контейнера
* и срезался границей источника. После фикса widgets/frame/style.css
* контейнер центрируется, то есть уезжает вниз на (850-720)/2 = 65px.
*
* ЧТО ДЕЛАЕТ СКРИПТ:
*   1. считает целевой viewport по фактическим размерам источника и контейнера;
*   2. сдвигает devices.frameViewport в центр;
*   3. компенсирует позицию КАЖДОЙ строки widget:frame во всех сценах:
*        newY = y - deltaY * sy,   newX = x - deltaX * sx
*      благодаря чему проём рамки на экране не смещается ни на пиксель;
*   4. ПРОВЕРЯЕТ проём до/после для каждой сцены и отказывается писать,
*      если хоть один расходится больше чем на 0.02px;
*   5. пишет атомарно, оставив рядом pack-manifest.json.bak.
*
* Геометрия вебки не трогается: hardware.computeWebcamTransform считает проём
* как frameRow + frameViewport, а сумма сохраняется. Золотые строки
* device:webcam и cover-fit остаются прежними.
*
* Запуск:
*   node tools/center-frame.js            применить
*   node tools/center-frame.js --dry      только показать план
*   node tools/center-frame.js --revert   откатить из .bak
*
* Идемпотентно: повторный запуск — no-op.
*/
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FILE = path.join(ROOT, 'data', 'pack-manifest.json');
const BACKUP = FILE + '.bak';
const TMP = FILE + '.tmp';
const DRY = process.argv.includes('--dry');
const REVERT = process.argv.includes('--revert');
/** Минимальный запас под декор: хвойные искры углов уходят до −43px. */
const MIN_HEADROOM = 44;
const EPS = 0.02;

function num(value, fallback) {
const n = Number(value);
return Number.isFinite(n) ? n : fallback;
}
function round2(value) { return Math.round(num(value, 0) * 100) / 100; }

function readJson(file) {
const raw = fs.readFileSync(file, 'utf-8').replace(/^\uFEFF/, '');
if (!raw.trim()) throw new Error('файл пуст');
return JSON.parse(raw);
}

function writeAtomic(file, text) {
fs.writeFileSync(TMP, text, 'utf-8');
try {
fs.renameSync(TMP, file);
} catch (e) {
console.warn('[frame] Атомарный rename не удался, пишу напрямую:', e.message);
fs.writeFileSync(file, text, 'utf-8');
try { fs.unlinkSync(TMP); } catch (e2) { /* tmp уберётся следующей записью */ }
}
}

/** Проём рамки в координатах сцены — зеркало hardware.computeWebcamTransform. */
function opening(row, vp) {
const b = Math.max(0, num(vp.border, 0));
const sx = Math.abs(num(row.sx, 1)) || 1;
const sy = Math.abs(num(row.sy, 1)) || 1;
const left = num(row.x, 0) + (num(vp.x, 0) + b) * sx;
const top = num(row.y, 0) + (num(vp.y, 0) + b) * sy;
return {
left, top,
right: left + (num(vp.w, 0) - 2 * b) * sx,
bottom: top + (num(vp.h, 0) - 2 * b) * sy
};
}
function fmt(o) {
return `(${round2(o.left)}, ${round2(o.top)})–(${round2(o.right)}, ${round2(o.bottom)})`;
}
function sameOpening(a, b) {
return Math.abs(a.left - b.left) < EPS
&& Math.abs(a.top - b.top) < EPS
&& Math.abs(a.right - b.right) < EPS
&& Math.abs(a.bottom - b.bottom) < EPS;
}

function frameRows(pack) {
const out = [];
for (const [scene, rows] of Object.entries(pack.layout || {})) {
if (!Array.isArray(rows)) continue;
rows.forEach((row) => {
if (String((row && row.ref) || '') === 'widget:frame') out.push({ scene, row });
});
}
return out;
}

function revert() {
if (!fs.existsSync(BACKUP)) {
console.error('[frame] Откат невозможен: нет резервной копии pack-manifest.json.bak');
process.exitCode = 1;
return;
}
const current = fs.readFileSync(FILE, 'utf-8');
fs.writeFileSync(BACKUP + '.undo', current, 'utf-8');
fs.copyFileSync(BACKUP, FILE);
console.log('[frame] Манифест восстановлен из pack-manifest.json.bak');
console.log('[frame] Прежнее состояние сохранено в pack-manifest.json.bak.undo');
console.log('[frame] Не забудь: Дашборд → «Авто-настройка OBS», чтобы вернуть позиции в OBS.');
}

function main() {
console.log('\nSTREAM PACK — центровка рамки вебки');
console.log('Манифест: ' + FILE + '\n');

if (REVERT) { revert(); return; }

const pack = readJson(FILE);
const widget = (pack.widgets || []).find(w => String(w && w.id).toLowerCase() === 'frame');
if (!widget) throw new Error('в манифесте нет виджета frame');
const vp = pack.devices && pack.devices.frameViewport;
if (!vp) throw new Error('в манифесте нет devices.frameViewport — центровка невозможна');

const sourceW = num(widget.width, 1400);
const sourceH = num(widget.height, 850);
const camW = num(vp.w, 1280);
const camH = num(vp.h, 720);
if (camW > sourceW || camH > sourceH) {
throw new Error(`контейнер ${camW}×${camH} больше источника ${sourceW}×${sourceH}`);
}

const targetX = Math.round((sourceW - camW) / 2);
const targetY = Math.round((sourceH - camH) / 2);
const oldVp = { ...vp };
const dx = targetX - num(vp.x, 0);
const dy = targetY - num(vp.y, 0);

console.log(`  Источник рамки:   ${sourceW}×${sourceH}`);
console.log(`  Контейнер:        ${camW}×${camH}`);
console.log(`  viewport сейчас:  (${num(vp.x, 0)}, ${num(vp.y, 0)})`);
console.log(`  viewport центра:  (${targetX}, ${targetY})`);
console.log(`  Сдвиг:            dx=${dx}, dy=${dy}\n`);

if (dx === 0 && dy === 0) {
console.log('[frame] Контейнер уже центрирован — изменений не требуется.');
console.log(`[frame] Запас сверху ${targetY}px, снизу ${sourceH - targetY - camH}px (нужно ≥ ${MIN_HEADROOM}px).`);
return;
}

const rows = frameRows(pack);
if (!rows.length) {
console.warn('[frame] ВНИМАНИЕ: строк widget:frame в раскладке нет — компенсирую только viewport.');
}

const plan = rows.map(({ scene, row }) => {
const before = opening(row, oldVp);
const nextX = round2(num(row.x, 0) - dx * num(row.sx, 1));
const nextY = round2(num(row.y, 0) - dy * num(row.sy, 1));
const after = opening({ ...row, x: nextX, y: nextY }, { ...vp, x: targetX, y: targetY });
return { scene, row, nextX, nextY, before, after, ok: sameOpening(before, after) };
});

let failed = 0;
for (const p of plan) {
const sy = num(p.row.sy, 1);
console.log(`  «${p.scene}»  scale ${sy}`);
console.log(`    y: ${num(p.row.y, 0)} → ${p.nextY}   (компенсация ${round2(dy * sy)}px)`);
if (dx !== 0) console.log(`    x: ${num(p.row.x, 0)} → ${p.nextX}`);
console.log(`    проём до:    ${fmt(p.before)}`);
console.log(`    проём после: ${fmt(p.after)}`);
console.log(`    ${p.ok ? '[OK] проём не сместился' : '[X] ПРОЁМ СМЕСТИЛСЯ'}`);
if (!p.ok) failed++;
}

if (failed > 0) {
console.error(`\n[frame] Отменено: проём сместился в ${failed} сцене(ах). Манифест не изменён.`);
process.exitCode = 1;
return;
}

const headroomTop = targetY;
const headroomBottom = sourceH - targetY - camH;
console.log(`\n  Запас сверху под декор: ${headroomTop}px ${headroomTop >= MIN_HEADROOM ? '[OK]' : '[!] мало'}`);
console.log(`  Запас снизу под лису:   ${headroomBottom}px ${headroomBottom >= MIN_HEADROOM ? '[OK]' : '[!] мало'}`);
if (headroomTop < MIN_HEADROOM || headroomBottom < MIN_HEADROOM) {
console.warn(`[frame] Увеличь высоту браузер-источника рамки (сейчас ${sourceH}) — декор снова обрежется.`);
}

if (DRY) {
console.log('\n[frame] --dry: план показан, манифест НЕ изменён.');
return;
}

for (const p of plan) {
p.row.x = p.nextX;
p.row.y = p.nextY;
}
vp.x = targetX;
vp.y = targetY;

fs.copyFileSync(FILE, BACKUP);
writeAtomic(FILE, JSON.stringify(pack, null, 2) + '\n');

console.log('\n[frame] Манифест обновлён. Резервная копия: pack-manifest.json.bak');
console.log('[frame] Дальше: Дашборд → «Авто-настройка OBS» (позиции рамки применятся по диффу).');
console.log('[frame] Проверка: npm test — регрессии проёмов «Общения» и «Игры» должны быть зелёными.');
}

try {
main();
} catch (e) {
console.error('\n[frame] Сбой:', e.message);
process.exitCode = 1;
}