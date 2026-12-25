// ФАЙЛ: widgets/emotes/dashboard/stage.js
/* ФАЙЛ: widgets/emotes/dashboard/stage.js — v3
* Стенд смайлов ПОВЕРХ общего кита: только акцентная подсветка, когда смайлы
* реально летят (класс is-live ставится по живой телеметрии).
*
* ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v2:
*   HUD-чипы «ПУЗЫРИ/ФОНТАН» и «N В КАДРЕ» удалены со стенда. Режим показывают
*   карточки режима в левой панели, счётчик — строка лаборатории и активность
*   кнопки «Очистить экран». Обновление чипов и их импорты (setText, modeOf,
*   fmtInt) убраны вместе с разметкой.
*
* Селекторы scoped внутри .em-main (styles/stage.css) — общий .dk-stage
* не меняется, остальные дашборды сохраняют свой вид.
*/
import { DashboardStage } from '../../shared/dashboardKit/index.js';
import { STAGE_CFG, emotesOf, emotesEnabled } from './constants.js';

export class StageView {
  constructor({ store, toast, onShow }) {
    this.store = store;
    this.toast = toast;
    this.kit = new DashboardStage({ store, toast, cfg: { ...STAGE_CFG, onShow } });
  }

  mount(root) { this.kit.mount(root); }
  unmount() { this.kit.unmount(); }
  refresh() { this.kit.refresh(); }

  evaluate(state, live) {
    const enabled = emotesEnabled(emotesOf(state));
    const active = live ? Number(live.active) || 0 : 0;
    const stage = document.getElementById('dk-stage');
    if (stage) stage.classList.toggle('is-live', enabled && active > 0);
    this.kit.evaluate(enabled);
  }
}