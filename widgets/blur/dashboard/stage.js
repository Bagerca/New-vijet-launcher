// ФАЙЛ: widgets/blur/dashboard/stage.js
/* ФАЙЛ: widgets/blur/dashboard/stage.js — v2
* Стенд приватного режима ПОВЕРХ общего кита (scene-режим): мок сцены под
* настоящим виджетом + акцентная подсветка рамки цветом заглушки, когда экран скрыт.
* Инвертированная семантика: enabled=true → заглушка на экране (is-covered),
* enabled=false → off-оверлей кита «Эфир открыт» с кнопкой «Скрыть экран».
* Селекторы scoped внутри .bl-main (styles/stage.css) — общий .dk-stage не меняется.
*/
import { DashboardStage } from '../../shared/dashboardKit/index.js';
import { STAGE_CFG, BRAND_ACCENT, normalizeHex, blurOf, blurEnabled } from './constants.js';

export class StageView {
  constructor({ store, toast, onShow }) {
    this.store = store;
    this.toast = toast;
    this.kit = new DashboardStage({ store, toast, cfg: { ...STAGE_CFG, onShow } });
  }

  mount(root) { this.kit.mount(root); }
  unmount() { this.kit.unmount(); }
  refresh() { this.kit.refresh(); }

  evaluate(state) {
    const c = blurOf(state);
    const enabled = blurEnabled(c);
    const accent = normalizeHex(c.accentColor, BRAND_ACCENT);
    const stage = document.getElementById('dk-stage');
    if (stage) {
      stage.style.setProperty('--stage-accent', accent);
      stage.classList.toggle('is-covered', enabled);
    }
    this.kit.evaluate(enabled);
  }
}