// ФАЙЛ: preload.js
/* ФАЙЛ: preload.js — v4 (+ мост сброса метрик производительности) */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('obsAPI', {
  setup: (customPath) => ipcRenderer.invoke('setup-obs', customPath),
  selectObsPath: () => ipcRenderer.invoke('select-obs-path'),
  getConfig: () => ipcRenderer.invoke('get-config'),
  saveConfig: (config) => ipcRenderer.invoke('save-config', config),
  getLocalIP: () => ipcRenderer.invoke('get-local-ip'),
  toggleTunnel: () => ipcRenderer.invoke('toggle-tunnel'),
  getTunnelStatus: () => ipcRenderer.invoke('get-tunnel-status'),
  exportLayout: () => ipcRenderer.invoke('export-layout'),
  getExternalSources: () => ipcRenderer.invoke('external-status'),
  createExternalSources: () => ipcRenderer.invoke('external-create'),
  importExternalSources: (text, fileName) => ipcRenderer.invoke('external-import', text, fileName),
  revealExternalSources: () => ipcRenderer.invoke('external-reveal'),
  applyExternalSources: (customPath) => ipcRenderer.invoke('external-apply', customPath),
  saveMediaCover: (payload) => ipcRenderer.invoke('media-cover-save', payload),
  deleteMediaCover: (relPath) => ipcRenderer.invoke('media-cover-delete', relPath),
  checkForUpdates: () => ipcRenderer.invoke('check-updates'),
  startUpdate: (downloadUrl) => ipcRenderer.invoke('start-update', downloadUrl),
  onUpdateProgress: (callback) => ipcRenderer.on('update-progress', (event, data) => callback(data)),
  getPackStatus: () => ipcRenderer.invoke('pack-status'),
  checkPackUpdate: () => ipcRenderer.invoke('pack-check'),
  applyPackUpdate: (opts) => ipcRenderer.invoke('pack-apply', opts),
  rollbackPack: () => ipcRenderer.invoke('pack-rollback'),
  onPackProgress: (callback) => ipcRenderer.on('pack-progress', (event, data) => callback(data)),
  refreshScenes: (payload) => ipcRenderer.invoke('scenes-refresh', payload),
  resetMetrics: () => ipcRenderer.invoke('reset-metrics'),
  getCompositeStatus: () => ipcRenderer.invoke('composite-status'),
  assembleLayers: (customPath) => ipcRenderer.invoke('composite-assemble', customPath),
  disassembleLayers: (customPath) => ipcRenderer.invoke('composite-disassemble', customPath),
  onCompositeStatus: (callback) => ipcRenderer.on('composite-status', (event, status) => callback(status)),
  onLog: (callback) => ipcRenderer.on('obs-log', (event, data) => callback(data)),
  onRemoteConfigUpdate: (callback) => ipcRenderer.on('remote-config-update', (event, config) => callback(config))
});