/* ФАЙЛ: backend/obsManager.js — v6 (ФАСАД: публичный API OBS + режимы сцен «Раздельно ↔ Слои») */
const { runObsSetup } = require('./obs/setupScenes');
const { runExternalApply } = require('./obs/applyExternal');
const { exportLayout } = require('./obs/exportLayout');
const composite = require('./obs/composite');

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
  disassembleLayers: (customPath, sendLog) => composite.runDisassemble(customPath, sendLog)
};