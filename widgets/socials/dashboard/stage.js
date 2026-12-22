// widgets/socials/dashboard/stage.js
/* ФАЙЛ: widgets/socials/dashboard/stage.js — v3
* Стенд ротатора ПОВЕРХ общего кита: только акцентная подсветка цветом текущей
* соцсети и два разных пустых состояния. HUD-чипы удалены — они дублировали
* список платформ и блок «Ротация».
*
* Акцент берётся из живой телеметрии (live.id). Превью теперь следует за OBS
* (см. widgets/socials/script.js v4), поэтому подсветка, флаг «В ЭФИРЕ» и сама
* карточка на стенде всегда показывают одну и ту же платформу.
*/
import { DashboardStage } from '../../shared/dashboardKit/index.js';
import { STAGE_CFG } from './constants.js';
import { activeNetworks, socialsActive } from '../networks.js';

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
    const c = state.config.widgets.socials || {};
    const on = socialsActive(c);
    const list = activeNetworks(c);
    const visible = on && list.length > 0;

    const current = live && live.id ? list.find(n => n.id === live.id) : null;
    const item = current || list[0] || null;
    const accent = item ? item.color : null;

    const stage = document.getElementById('dk-stage');
    if (stage) {
      if (accent) stage.style.setProperty('--stage-accent', accent);
      else stage.style.removeProperty('--stage-accent');
    }

    const off = !on
      ? { title: 'Ротатор скрыт', sub: 'Виджет работает, но не показывается на стриме. Настройки сохраняются.', canShow: list.length > 0 }
      : { title: 'Нет активных соцсетей', sub: 'Включите платформу слева и заполните ссылку — карточка появится сразу.', canShow: false };

    this.kit.evaluate(visible, off);
  }
}