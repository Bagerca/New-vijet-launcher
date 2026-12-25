// ФАЙЛ: tools/doctor.js
/* ФАЙЛ: tools/doctor.js — v2.4 (ВХОДНАЯ ТОЧКА: пайплайн чеков, инфраструктура в tools/doctor/)
* АВТОНОМНАЯ ДИАГНОСТИКА ПРОЕКТА. Запуск: npm run doctor  (OBS-аудит: npm run doctor:obs)
*
* НОВОЕ В v2.4 — ЧИСТО СТРУКТУРНЫЙ РЕФАКТОРИНГ. Поведение 1:1 с монолитом v2.3:
* тот же порядок секций 1–13, те же вердикты и тексты, тот же код выхода.
*
* СОСТАВ:
*   doctor/constants.js       — пути, порты, наборы классификации;
*   doctor/report.js          — счётчики и ЕДИНСТВЕННЫЙ писатель в консоль;
*   doctor/util.js            — обход дерева, чтение без BOM, границы проекта;
*   doctor/syntax.js          — парсинг без исполнения (CJS + ESM);
*   doctor/dataModules.js     — vm-загрузчик чистых data-модулей;
*   doctor/net.js             — TCP/HTTP пробники;
*   doctor/checks/env.js      — секция 1;
*   doctor/checks/files.js    — секции 2–6;
*   doctor/checks/manifests.js— секции 7–10;
*   doctor/checks/server.js   — секция 11;
*   doctor/checks/obs.js      — секция 12;
*   doctor/checks/tests.js    — секция 13.
*
* SELF-REEXEC ОСТАЁТСЯ ЗДЕСЬ: парсер ESM (vm.SourceTextModule) живёт под
* флагом --experimental-vm-modules. Если доктор запущен напрямую — он
* перезапускает сам себя с флагом, пробрасывая argv. npm-скрипты не меняются.
*
* Ничего не изменяет и не удаляет. Код выхода: 1 при ошибках, 0 иначе.
*/
const vm = require('vm');
const { spawnSync } = require('child_process');
// GUARD: до подключения чеков — они используют vm.SourceTextModule.
if (typeof vm.SourceTextModule !== 'function') {
const r = spawnSync(process.execPath, ['--experimental-vm-modules', __filename, ...process.argv.slice(2)], { stdio: 'inherit' });
process.exit(r.status === null ? 1 : r.status);
}
const { ROOT, WITH_OBS } = require('./doctor/constants');
const report = require('./doctor/report');
const { walk } = require('./doctor/util');
const { checkEnv } = require('./doctor/checks/env');
const { checkSyntax, checkActivePack, checkCorruption, checkJson, checkFonts } = require('./doctor/checks/files');
const { checkManifests, checkConfig } = require('./doctor/checks/manifests');
const { checkServer } = require('./doctor/checks/server');
const { checkObs } = require('./doctor/checks/obs');
const { checkTests } = require('./doctor/checks/tests');
(async function main() {
report.banner('v2.4', ROOT);
// Один обход дерева на все файловые чеки — как в монолите.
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
report.section('12. АУДИТ OBS');
report.info('Пропущен. Запусти с флагом --obs (npm run doctor:obs) при открытом OBS и запущенном лаунчере.');
}
checkTests();
process.exitCode = report.printSummary();
})().catch((e) => {
report.crash(e);
process.exitCode = 1;
});