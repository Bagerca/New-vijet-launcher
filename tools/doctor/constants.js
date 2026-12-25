// ФАЙЛ: tools/doctor/constants.js
/* ФАЙЛ: tools/doctor/constants.js — v1
* ДАННЫЕ ДИАГНОСТИКИ. Пути, порты, наборы классификации.
*
* Вынесено из tools/doctor.js v2.3 без изменения значений.
* OVERLAY_IDS уже очищен от выведенных из пака виджетов
* (particles / alerts / shoutout / tts) — см. Часть 3 удаления.
*
* WITH_OBS вычисляется при загрузке модуля: входная точка перезапускает
* себя с флагом --experimental-vm-modules, пробрасывая argv, поэтому
* значение переживает reexec.
*/
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const PORT = 42069;
const OBS_URL = 'ws://127.0.0.1:4455';
const WITH_OBS = process.argv.includes('--obs');
const SKIP_DIRS = new Set(['node_modules', '.git', '.electron-data', 'dist', 'packs', '.idea', '.vscode']);
const CJK_RE = /[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/;
/** Ожидаемые расхождения реестров: лиса живёт в рамке, фон — только в раскладке. */
const REGISTRY_EXPECTED = new Set(['pet', 'bg']);
/** Полноэкранные фоны сцен: обязаны лежать НИЖЕ контента. */
const BACKGROUND_IDS = new Set(['bg', 'startscreen', 'endscreen']);
/** Полноэкранные оверлеи пака: контентом не считаются при проверке перекрытия. */
const OVERLAY_IDS = new Set(['blur', 'emotes']);
module.exports = {
ROOT,
PORT,
OBS_URL,
WITH_OBS,
SKIP_DIRS,
CJK_RE,
REGISTRY_EXPECTED,
BACKGROUND_IDS,
OVERLAY_IDS
};