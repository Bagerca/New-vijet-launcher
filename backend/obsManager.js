// ФАЙЛ: backend/obsManager.js
/* ФАЙЛ: backend/obsManager.js — v7 (ФАСАД: операции OBS + режимы сцен + наблюдатель активной сцены)
*
* НОВОЕ В v7: наружу отдан read-only наблюдатель активной сцены
* (backend/obs/sceneWatcher.js). Он живёт на ОТДЕЛЬНОМ сокете и не занимает
* мьютекс операций — авто-настройка, слои и рефреш работают как раньше.
*/
const { runObsSetup } = require('./obs/setupScenes');
const { runExternalApply } = require('./obs/applyExternal');
const { exportLayout } = require('./obs/exportLayout');
const composite = require('./obs/composite');
const sceneWatcher = require('./obs/sceneWatcher');

module.exports = {
  // Классические операции OBS
  runObsSetup,
  runExternalApply,
  exportLayout,

  // Режимы сцен (композитные слои)
  LAYER_PREFIX: composite.LAYER_PREFIX,
  COMPOSITE_STATE_PATH: composite.STATE_PATH,
  getCompositeStatus: composite.getStatus,
  getCompositeMode: composite.getMode,
  isLayersMode: composite.isLayersMode,
  isLayerName: composite.isLayerName,
  /** Собрать слои по ЖИВОЙ раскладке OBS. portHttp обязателен. */
  assembleLayers: (customPath, portHttp, sendLog) => composite.runAssemble(customPath, portHttp, sendLog),
  /** Разобрать слои, вернуть отдельные источники на их места. */
  disassembleLayers: (customPath, sendLog) => composite.runDisassemble(customPath, sendLog),

  // Наблюдатель активной сцены (для «сна» неактивных виджетов)
  startSceneWatcher: () => sceneWatcher.start(),
  stopSceneWatcher: () => sceneWatcher.stop(),
  getSceneState: () => sceneWatcher.state(),
  onSceneChange: (cb) => sceneWatcher.on('change', cb)
};