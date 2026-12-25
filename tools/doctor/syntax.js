// ФАЙЛ: tools/doctor/syntax.js
/* ФАЙЛ: tools/doctor/syntax.js — v1
* ПАРСИНГ БЕЗ ИСПОЛНЕНИЯ. vm.Script (CJS) + vm.SourceTextModule (ESM).
* Вынесено из tools/doctor.js v2.3 без изменения логики и текстов.
*
* Порядок важен: сначала пробуем CJS, затем ESM. Если в файле есть
* import/export — показываем ошибку ESM-парсера, иначе ошибку CJS.
* Иначе браузерный модуль давал бы ложный «Unexpected token 'export'».
*
* vm.SourceTextModule доступен только под --experimental-vm-modules;
* флаг обеспечивает входная точка (self-reexec в tools/doctor.js).
*/
const vm = require('vm');
const { rel, readText } = require('./util');
const report = require('./report');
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
/** @returns {number} количество битых файлов */
function checkJsFiles(files, originLabel) {
let broken = 0;
for (const file of files) {
let code;
try { code = readText(file); }
catch (e) { report.fail(`${rel(file)}: не читается — ${e.message}`); broken++; continue; }
const err = syntaxErrorOf(code, file);
if (err) {
report.fail(`${rel(file)}: СИНТАКСИС — ${err.message}`);
broken++;
}
}
if (broken === 0) report.ok(`${originLabel}: ${files.length} .js проверено — синтаксических ошибок нет`);
else report.info(`${originLabel}: битых модулей — ${broken} из ${files.length}. Такие файлы не исполняются: виджеты исчезают молча.`);
return broken;
}
module.exports = { syntaxErrorOf, checkJsFiles };