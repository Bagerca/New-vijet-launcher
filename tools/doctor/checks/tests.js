// ФАЙЛ: tools/doctor/checks/tests.js
/* ФАЙЛ: tools/doctor/checks/tests.js — v1
* СЕКЦИЯ 13. ТЕСТЫ КОНТРАКТА: node --test tests/.
* Вынесено из tools/doctor.js v2.3 без изменения вердиктов и текстов.
* Восстановлены escape-последовательности \n в склейке stdout/stderr
* и в разборе строк отчёта.
*/
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { ROOT } = require('../constants');
const { walk } = require('../util');
const report = require('../report');
function checkTests() {
report.section('13. ТЕСТЫ КОНТРАКТА');
const dir = path.join(ROOT, 'tests');
if (!fs.existsSync(dir)) {
report.warn('Каталог tests/ не найден — поведение алгебры конфига ничем не защищено.');
return;
}
const files = walk(dir).filter(f => f.endsWith('.test.js'));
if (!files.length) {
report.warn('В tests/ нет ни одного *.test.js.');
return;
}
report.info(`Файлов тестов: ${files.length}. Запуск: node --test tests/`);
let r;
try {
r = spawnSync(process.execPath, ['--test', 'tests/'], { cwd: ROOT, encoding: 'utf8', timeout: 180000 });
} catch (e) {
report.fail('Тесты не запустились: ' + e.message);
return;
}
if (r.error) {
report.fail('Тесты не запустились: ' + r.error.message);
return;
}
const out = String(r.stdout || '') + '\n' + String(r.stderr || '');
const pass = (out.match(/^# pass (\d+)\s*$/m) || [])[1];
const failed = (out.match(/^# fail (\d+)\s*$/m) || [])[1];
if (r.status === 0) {
report.ok(`Тесты контракта пройдены${pass ? `: ${pass} проверок` : ''}, провалов 0`);
return;
}
report.fail(`Тесты контракта провалены (код ${r.status})${failed ? `, провалов ${failed}` : ''}`);
out.split(/\r?\n/)
.filter(l => /^not ok\s|^\s*(error|expected|actual|operator):/.test(l))
.slice(0, 14)
.forEach(l => report.info(l.trim().slice(0, 160)));
report.info('Полный отчёт: npm test');
}
module.exports = { checkTests };