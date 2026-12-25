// ФАЙЛ: tools/doctor/checks/files.js
/* ФАЙЛ: tools/doctor/checks/files.js — v1
* СЕКЦИИ 2–6. Файловое здоровье проекта:
*   2. синтаксис модулей корня;
*   3. активный пак сцен (его файлы перекрывают корень при отдаче в OBS);
*   4. следы порчи копипастой (посторонние CJK-символы);
*   5. целостность JSON;
*   6. локальные шрифты.
*
* Вынесено из tools/doctor.js v2.3 без изменения вердиктов и текстов.
* Восстановлены escape-последовательности \n в разборе строк (checkCorruption).
*/
const fs = require('fs');
const path = require('path');
const { ROOT, CJK_RE } = require('../constants');
const { rel, walk, readText } = require('../util');
const { checkJsFiles } = require('../syntax');
const report = require('../report');
/* ------------------------------------------------------------- 2. синтаксис */
function checkSyntax(files) {
report.section('2. СИНТАКСИС МОДУЛЕЙ (корень проекта)');
report.info('Парсинг без исполнения: vm.Script + vm.SourceTextModule. Строка ExperimentalWarning про VM Modules — ожидаемая, не ошибка.');
const jsFiles = files.filter(f => f.endsWith('.js'));
checkJsFiles(jsFiles, 'Корень');
}
/* --------------------------------------------------------- 3. активный пак */
function checkActivePack() {
report.section('3. АКТИВНЫЙ ПАК СЦЕН');
const pointerPath = path.join(ROOT, 'packs', 'active.json');
if (!fs.existsSync(pointerPath)) {
report.info('Пак не установлен — сервер отдаёт встроенные файлы корня.');
return;
}
let pointer = null;
try { pointer = JSON.parse(readText(pointerPath)); }
catch (e) {
report.warn('packs/active.json повреждён: ' + e.message + ' — сервер работает с корнем.');
return;
}
const activeDir = pointer && pointer.active ? path.join(ROOT, 'packs', String(pointer.active)) : null;
if (!activeDir || !fs.existsSync(activeDir)) {
report.warn('Указатель пака ссылается на несуществующую папку: ' + (pointer && pointer.active));
return;
}
let meta = null;
try { meta = JSON.parse(readText(path.join(activeDir, '_pack-meta.json'))); }
catch (e) { /* мета необязательна */ }
report.ok(`Активный пак: ${meta && meta.version ? 'v' + meta.version : path.basename(activeDir)}. Его /widgets, /data, /css, /js/utils ПЕРЕКРЫВАЮТ корень при отдаче в OBS.`);
const packFiles = walk(activeDir).filter(f => f.endsWith('.js'));
const broken = checkJsFiles(packFiles, 'Активный пак');
if (broken > 0) report.info('OBS получает из пака битые файлы — это и есть причина «виджеты исчезли». Откат пака: Дашборд → Пак сцен → Откат.');
}
/* --------------------------------------------------------- 4. порча текста */
function checkCorruption(files) {
report.section('4. СЛЕДЫ ПОРЧИ КОПИПАСТОЙ');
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
report.warn(`${rel(file)}:${i + 1} — посторонние CJK-символы: ${snippet}`);
});
}
if (hits === 0) report.ok('Посторонних CJK-вставок не найдено');
else report.info(`Найдено вставок: ${hits}. Это мусор от копирования — вычистить вручную.`);
}
/* -------------------------------------------------------------- 5. JSON */
function checkJson(files) {
report.section('5. ЦЕЛОСТНОСТЬ JSON');
const jsonFiles = files.filter(f => f.endsWith('.json'));
let broken = 0;
for (const file of jsonFiles) {
try {
const text = readText(file);
if (!text.trim()) throw new Error('файл пуст');
JSON.parse(text);
} catch (e) {
report.fail(`${rel(file)}: ${e.message}`);
broken++;
}
}
if (broken === 0) report.ok(`Проверено ${jsonFiles.length} JSON — все валидны`);
const backup = path.join(ROOT, 'config.backup.json');
const corrupt = files.filter(f => /config\.corrupt-\d+\.json$/.test(f));
if (fs.existsSync(backup)) report.info('Есть config.backup.json — конфиг восстанавливался или сохранялся штатно.');
if (corrupt.length) report.warn(`Карантин битых конфигов: ${corrupt.length} файл(ов). Проверь, не терялись ли настройки.`);
}
/* ------------------------------------------------------------ 6. шрифты */
function checkFonts() {
report.section('6. ЛОКАЛЬНЫЕ ШРИФТЫ');
const cssFile = path.join(ROOT, 'widgets', 'shared', 'fonts.css');
if (!fs.existsSync(cssFile)) {
report.warn('widgets/shared/fonts.css отсутствует — виджеты делают @import этого файла.');
return;
}
let css = '';
try { css = readText(cssFile); }
catch (e) { report.fail('fonts.css не читается: ' + e.message); return; }
const urls = [...css.matchAll(/src:\s*url\(([^)]+)\)/g)].map(m => m[1].replace(/['"]/g, '').trim());
if (urls.length === 0) {
report.ok('fonts.css: режим системных фолбэков (локальных @font-face нет). Виджеты работают без woff2.');
return;
}
let missing = 0;
for (const u of urls) {
if (/^(https?:|data:)/i.test(u)) {
report.warn('fonts.css ссылается на внешний шрифт: ' + u);
continue;
}
const file = path.resolve(path.dirname(cssFile), u);
if (!fs.existsSync(file)) {
report.warn('Нет файла шрифта: ' + rel(file));
missing++;
}
}
if (missing === 0) report.ok(`fonts.css: ${urls.length} @font-face, все woff2 на месте`);
else report.info('Недостающие woff2 НЕ ломают виджеты (font-display: swap → системный шрифт). Скачать: npm run fonts');
}
module.exports = { checkSyntax, checkActivePack, checkCorruption, checkJson, checkFonts };