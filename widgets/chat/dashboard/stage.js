// ФАЙЛ: widgets/chat/dashboard/stage.js
/* ФАЙЛ: widgets/chat/dashboard/stage.js — v3
* Стенд чата ПОВЕРХ общего кита: только акцентная подсветка, когда сообщения
* реально в кадре (класс is-live по живой телеметрии CHAT_STATE.count > 0).
*
* Кастомный стенд v2 (режимы «Крупно/Сцена», мок, HUD, ResizeObserver вручную)
* удалён целиком — масштабирование, off-оверлей, таймаут загрузки и
* CHAT_REQUEST_STATE после onload делает DashboardStage кита.
* Селекторы scoped внутри .cd-main (styles/stage.css) — общий .dk-stage не меняется.
*/
import { DashboardStage } from '../../shared/dashboardKit/index.js';
import { normalizeChatConfig } from '../config.js';
import { STAGE_CFG } from './constants.js';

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
    const c = normalizeChatConfig(state.config.widgets.chat);
    const active = live ? Number(live.count) || 0 : 0;
    const stage = document.getElementById('dk-stage');
    if (stage) stage.classList.toggle('is-live', c.isActive && active > 0);
    this.kit.evaluate(c.isActive);
  }
}