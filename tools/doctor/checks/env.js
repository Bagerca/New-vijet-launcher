// ФАЙЛ: tools/doctor/checks/env.js
/* ФАЙЛ: tools/doctor/checks/env.js — v1
* СЕКЦИЯ 1. ОКРУЖЕНИЕ: версия Node и установленные зависимости.
* Вынесено из tools/doctor.js v2.3 без изменения вердиктов и текстов.
*/
const fs = require('fs');
const path = require('path');
const { ROOT } = require('../constants');
const report = require('../report');
function checkEnv() {
report.section('1. ОКРУЖЕНИЕ');
const major = Number(process.versions.node.split('.')[0]);
if (major >= 18) report.ok(`Node ${process.versions.node} (${process.platform})`);
else report.fail(`Node ${process.versions.node} — нужен 18+ (structuredClone, ESM-парсер)`);
for (const dep of ['obs-websocket-js', 'ws', 'electron']) {
const p = path.join(ROOT, 'node_modules', dep);
if (fs.existsSync(p)) report.ok(`Зависимость ${dep} установлена`);
else if (dep === 'electron') report.warn(`${dep} не найден — npm install`);
else report.fail(`${dep} не найден — npm install`);
}
}
module.exports = { checkEnv };