// widgets/shared/dashboardKit/header.js
/* ФАЙЛ: widgets/shared/dashboardKit/header.js — v4
* Единая шапка дашборда: заголовок + Команды + Обновить превью + Сброс + мастер-тумблер.
*
* СОСТАВ КНОПОК ЗАФИКСИРОВАН ПОД «КАРТОЧКУ АКТИВНОСТИ».
* Виджет-специфичные действия (починка источника OBS и т.п.) в шапку НЕ попадают —
* им место в панелях ниже, чтобы верх страницы был одинаковым у всех виджетов.
*
* Аддитивные возможности против v2 (вызовы v2 не меняются):
*   cfg.resetTitle — свой title у кнопки сброса;
*   cfg.resetToast — свой текст arm-подтверждения.
* Медиа их не передаёт → тексты прежние.
*/
import { icons } from '../../../js/utils/icons.js';

const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const RESET_ARM_MS = 3000;
const SPIN_MS = 900;
const DEFAULT_RESET_TITLE = 'Сбросить настройки виджета (свои карточки сохранятся)';
const DEFAULT_RESET_TOAST = 'Сброс настроек — подтвердите повторным нажатием. Свои карточки не удаляются.';

function masterOn(cfg, state) {
  const master = cfg.master || {};
  if (!master.key) return false;
  const conf = state?.config?.widgets?.[cfg.id] || {};
  const raw = conf[master.key];
  if (raw === undefined) return Boolean(master.default);
  return raw === true || String(raw) === 'true';
}

export function headerHtml(cfg, state) {
  const master = cfg.master || {};
  const on = masterOn(cfg, state);
  const hasCommands = Array.isArray(cfg.commands) && cfg.commands.length > 0;
  const resetTitle = cfg.resetTitle || DEFAULT_RESET_TITLE;
  return `
<header class="dk-head">
<div class="dk-head-left"><h3 class="dk-title">${ic(cfg.icon)} ${esc(cfg.title)}</h3></div>
<div class="dk-head-right">
${hasCommands ? `<button class="dk-btn dk-btn-ghost dk-btn-sm" type="button" data-dk-act="commands" aria-haspopup="dialog" aria-expanded="false" title="Команды чата — клик по строке копирует">${ic('twitch')} Команды</button>` : ''}
<button class="dk-icon-btn" type="button" data-dk-act="refresh" title="Перезапустить превью виджета" aria-label="Перезапустить превью">${ic('sync')}</button>
${cfg.reset ? `<button class="dk-icon-btn is-danger" type="button" data-dk-act="reset" title="${esc(resetTitle)}" aria-label="Сбросить настройки">${ic('trash')}</button>` : ''}
${master.key ? `
<label class="dk-toggle" title="${esc(master.title || 'Показать / скрыть виджет на стриме')}">
<span>${esc(master.label || 'ВКЛ.')}</span>
<input type="checkbox" data-dk-master="${esc(master.key)}" ${on ? 'checked' : ''}>
<div class="dk-track"></div>
</label>` : ''}
</div>
</header>`;
}

export class DashboardHeader {
  constructor({ store, toast, cfg, onRefresh, onCommands, onReset }) {
    this.store = store;
    this.toast = toast;
    this.cfg = cfg || {};
    this.onRefresh = onRefresh;
    this.onCommands = onCommands;
    this.onReset = onReset;
    this.root = null;
    this.resetArmed = false;
    this.resetTimer = null;
    this._click = null;
    this._change = null;
  }

  mount(root) {
    this.root = root;
    this._click = (e) => {
      const btn = e.target.closest('[data-dk-act]');
      if (!btn || btn.disabled) return;
      const act = btn.getAttribute('data-dk-act');
      if (act === 'refresh') {
        e.preventDefault();
        btn.classList.add('is-spin');
        setTimeout(() => { if (btn.isConnected) btn.classList.remove('is-spin'); }, SPIN_MS);
        try {
          if (this.onRefresh) this.onRefresh();
          this.toast?.info('Превью перезапущено.');
        } catch (err) {
          console.error('[Kit:header] refresh:', err);
          this.toast?.error('Не удалось перезапустить превью.');
        }
        return;
      }
      if (act === 'commands') {
        e.preventDefault();
        try { if (this.onCommands) this.onCommands(); }
        catch (err) { console.error('[Kit:header] commands:', err); }
        return;
      }
      if (act === 'reset') {
        e.preventDefault();
        this._resetClick(btn);
      }
    };
    this._change = (e) => {
      const t = e.target;
      if (!t.hasAttribute || !t.hasAttribute('data-dk-master')) return;
      const key = t.getAttribute('data-dk-master');
      const master = this.cfg.master || {};
      try {
        this.store.updateConfig({ widgets: { [this.cfg.id]: { [key]: t.checked } } });
        this.toast?.show(
          t.checked ? (master.toastOn || 'Виджет показан на стриме.') : (master.toastOff || 'Виджет скрыт со стрима.'),
          t.checked ? 'success' : 'info'
        );
      } catch (err) {
        console.error('[Kit:header] master:', err);
        this.toast?.error('Настройка не сохранилась.');
      }
    };
    root.addEventListener('click', this._click);
    root.addEventListener('change', this._change);
  }

  _disarmReset() {
    this.resetArmed = false;
    if (this.resetTimer) { clearTimeout(this.resetTimer); this.resetTimer = null; }
    const btn = this.root?.querySelector('[data-dk-act="reset"]');
    if (btn) {
      btn.classList.remove('is-armed');
      btn.innerHTML = ic('trash');
      btn.title = this.cfg.resetTitle || DEFAULT_RESET_TITLE;
    }
  }

  _resetClick(btn) {
    if (!this.resetArmed) {
      this.resetArmed = true;
      btn.classList.add('is-armed');
      btn.innerHTML = ic('check');
      btn.title = 'Подтвердите сброс';
      this.toast?.info(this.cfg.resetToast || DEFAULT_RESET_TOAST);
      if (this.resetTimer) clearTimeout(this.resetTimer);
      this.resetTimer = setTimeout(() => this._disarmReset(), RESET_ARM_MS);
      return;
    }
    this._disarmReset();
    try {
      if (this.onReset) this.onReset();
      else this.store.resetWidgetToDefaults(this.cfg.id);
    } catch (err) {
      console.error('[Kit:header] reset:', err);
      this.toast?.error('Сброс не удался.');
    }
  }

  unmount() {
    if (this.resetTimer) { clearTimeout(this.resetTimer); this.resetTimer = null; }
    this.resetArmed = false;
    if (this.root) {
      if (this._click) this.root.removeEventListener('click', this._click);
      if (this._change) this.root.removeEventListener('change', this._change);
    }
    this.root = null;
    this._click = null;
    this._change = null;
  }

  sync(state) {
    if (!this.root) return;
    const el = this.root.querySelector('[data-dk-master]');
    if (!el || document.activeElement === el) return;
    const on = masterOn(this.cfg, state);
    if (el.checked !== on) el.checked = on;
  }
}