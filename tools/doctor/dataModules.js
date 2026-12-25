// ФАЙЛ: tools/doctor/dataModules.js
/* ФАЙЛ: tools/doctor/dataModules.js — v1
* ЗАГРУЗКА ЧИСТЫХ data-МОДУЛЕЙ в изолированном vm-контексте.
* Вынесено из tools/doctor.js v2.3 без изменения поведения.
*
* Зачем не import(): браузерный код не должен исполняться в Node-контексте
* приложения. Здесь отдельный контекст только с console, кэш модулей
* и защита от выхода за пределы проекта при линковке.
*
* Кэш и контекст — уровень модуля (один экземпляр на процесс через require-кэш).
*/
const path = require('path');
const vm = require('vm');
const { readText, isInsideRoot } = require('./util');
const dataModuleCache = new Map();
const dataContext = vm.createContext({ console });
async function loadPureDataModule(file) {
const key = path.resolve(file);
if (dataModuleCache.has(key)) return dataModuleCache.get(key);
const code = readText(key);
const mod = new vm.SourceTextModule(code, { identifier: key, context: dataContext });
dataModuleCache.set(key, mod);
await mod.link(async (specifier, referencing) => {
const resolved = path.resolve(path.dirname(referencing.identifier), specifier);
if (!isInsideRoot(resolved)) throw new Error('импорт за пределы проекта: ' + specifier);
return loadPureDataModule(resolved);
});
await mod.evaluate();
return mod;
}
module.exports = { loadPureDataModule };