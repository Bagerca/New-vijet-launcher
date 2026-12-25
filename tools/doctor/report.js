// ФАЙЛ: tools/doctor/report.js
/* ФАЙЛ: tools/doctor/report.js — v1
* ОТЧЁТ ДИАГНОСТИКИ. Единственный писатель в консоль и единственный
* владелец счётчиков OK / WARN / FAIL.
*
* Вынесено из tools/doctor.js v2.3 без изменения форматов строк.
* Счётчики живут на уровне модуля: require-кэш Node даёт один экземпляр
* на весь процесс, поэтому все чеки инкрементят одни и те же числа.
*
* printSummary() печатает итог и ВОЗВРАЩАЕТ код выхода — процессом
* по-прежнему управляет входная точка (tools/doctor.js).
*/
let countOk = 0;
let countWarn = 0;
let countErr = 0;
function banner(version, rootDir) {
console.log(`\nSTREAM PACK — DOCTOR ${version}`);
console.log('Корень проекта: ' + rootDir);
}
function section(title) {
console.log('\n' + '='.repeat(72));
console.log('  ' + title);
console.log('='.repeat(72));
}
function ok(msg) { countOk++; console.log('  [OK]  ' + msg); }
function warn(msg) { countWarn++; console.log('  [!]   ' + msg); }
function fail(msg) { countErr++; console.log('  [X]   ' + msg); }
function info(msg) { console.log('        ' + msg); }
function crash(e) { console.error('\n[DOCTOR] Необработанный сбой:', e); }
function counts() {
return { ok: countOk, warn: countWarn, err: countErr };
}
/** Итоговая секция. @returns {number} код выхода: 1 при ошибках, иначе 0. */
function printSummary() {
section('ИТОГ');
console.log(`  OK: ${countOk}   Предупреждений: ${countWarn}   Ошибок: ${countErr}`);
if (countErr > 0) {
console.log('\nЕсть ошибки. Начни с них: они ломают запуск или прячут виджеты.\n');
return 1;
}
if (countWarn > 0) {
console.log('\nКритических ошибок нет. Предупреждения стоит разобрать до эфира.\n');
return 0;
}
console.log('\nПроект здоров. Можно выходить в эфир.\n');
return 0;
}
module.exports = { banner, section, ok, warn, fail, info, crash, counts, printSummary };