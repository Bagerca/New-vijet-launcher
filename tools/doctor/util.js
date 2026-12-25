// ФАЙЛ: tools/doctor/util.js
/* ФАЙЛ: tools/doctor/util.js — v1
* ФАЙЛОВЫЕ УТИЛИТЫ: обход дерева, чтение без BOM, границы проекта.
* Вынесено из tools/doctor.js v2.3 без изменения поведения.
*
* walk() молча проглатывает ошибки чтения каталога — диагностика не имеет
* права падать на недоступной папке. SKIP_DIRS берётся из constants.
*/
const fs = require('fs');
const path = require('path');
const { ROOT, SKIP_DIRS } = require('./constants');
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
module.exports = { rel, walk, readText, isInsideRoot };