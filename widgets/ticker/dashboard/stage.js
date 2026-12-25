// ФАЙЛ: widgets/ticker/dashboard/stage.js
/* ФАЙЛ: widgets/ticker/dashboard/stage.js — v2
* Стенд строки ПОВЕРХ общего кита: акцентная подсветка цветом строки и
* флаг is-live, когда новость реально в эфире. HUD-чипы удалены.
* Селекторы scoped внутри .tk-main (styles/stage.css) — общий .dk-stage не меняется.
*/
import { DashboardStage } from '../../shared/dashboardKit/index.js';
import { STAGE_CFG, normalizeHex, tickerOf, tickerActive } from './constants.js';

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
    const c = tickerOf(state);
    const active = tickerActive(c);
    const accent = normalizeHex(c.accentColor, '#00ff66');
    const stage = document.getElementById('dk-stage');
    if (stage) {
      stage.style.setProperty('--stage-accent', accent);
      stage.classList.toggle('is-live', Boolean(active && live && live.state === 'showing'));
    }
    this.kit.evaluate(active);
  }
}