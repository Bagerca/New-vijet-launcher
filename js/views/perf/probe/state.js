// ФАЙЛ: js/views/perf/probe/state.js
/* ФАЙЛ: js/views/perf/probe/state.js — v1
* ЕДИНСТВЕННЫЙ МУТАБЕЛЬНЫЙ СИНГЛТОН ПАНЕЛИ ЗОНДА.
*
* Все модули читают/пишут этот объект. Он импортирует только константы,
* поэтому циклических зависимостей не возникает.
*/
import { DEFAULTS } from './constants.js';
export const state = {
...DEFAULTS,
root: null,
rows: [],
supported: null,
scene: null,
sceneWidgets: null,
sceneOk: false,
sceneLayers: false,
sceneTs: 0,
manifest: null,
manifestState: 'idle',
manifestError: '',
membership: new Map(),
matrixScene: null,
drawerKey: null,
drawerJson: false,
views: [],
undo: null,
undoTimer: null,
toastTimer: null,
sceneBound: false,
bound: false,
sig: {},
probeHistory: null
};