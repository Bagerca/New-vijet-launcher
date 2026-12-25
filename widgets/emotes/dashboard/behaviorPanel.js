// ФАЙЛ: widgets/emotes/dashboard/behaviorPanel.js
/* ФАЙЛ: widgets/emotes/dashboard/behaviorPanel.js — v1
* Режим и поведение: карточки режима (Пузыри / Фонтан), лимит за сообщение,
* очистка экрана. Визуальный тюнинг удалён — оформление задаётся паком.
* Блок связи с OBS (diag/roster/починка) рендерит оркестратор Dashboard.js.
*/
import { MODES, LIMITS, EMOTES_DEFAULTS, clampInt, emotesOf, modeOf, setText } from './constants.js';

export class BehaviorPanel {
  constructor({ root, store, toast }) {
    this.root = root;
    this.store = store;
    this.toast = toast;
  }

  mount() { console.log('[EmotesDash:behavior] смонтирован'); }
  unmount() { /* собственных слушателей и таймеров нет */ }

  _set(patch) {
    try {
      this.store.updateConfig({ widgets: { emotes: patch } });
      return true;
    } catch (e) {
      console.error('[EmotesDash:behavior] Настройка не сохранилась:', e);
      this.toast.error('Настройка не сохранилась.');
      return false;
    }
  }

  setMode(id) {
    if (!MODES.some(m => m.id === id)) return;
    if (this._set({ mode: id })) {
      this.toast.info(id === 'fountain' ? 'Режим «Фонтан»: резкий взрыв из центра.' : 'Режим «Пузыри»: плавное всплытие.');
    }
  }

  _max() {
    return clampInt(emotesOf(this.store.getState()).maxEmotes, LIMITS.maxEmotes[0], LIMITS.maxEmotes[1], EMOTES_DEFAULTS.maxEmotes);
  }

  stepMax(delta) {
    const next = clampInt(this._max() + delta, LIMITS.maxEmotes[0], LIMITS.maxEmotes[1], EMOTES_DEFAULTS.maxEmotes);
    this._set({ maxEmotes: next });
  }

  clearScreen() {
    this.store.broadcastAction('EMOTES_CLEAR', {});
    this.toast.info('Экран очищен от смайлов.');
  }

  render(state, live) {
    const mode = modeOf(emotesOf(state));
    this.root.querySelectorAll('[data-em-set="mode"]').forEach(b => {
      const on = b.getAttribute('data-em-value') === mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    const max = this._max();
    setText('em-max-val', max);
    const minus = document.getElementById('em-max-minus');
    const plus = document.getElementById('em-max-plus');
    if (minus) minus.disabled = max <= LIMITS.maxEmotes[0];
    if (plus) plus.disabled = max >= LIMITS.maxEmotes[1];

    const active = live ? Number(live.active) || 0 : 0;
    const clear = document.getElementById('em-clear');
    if (clear) {
      clear.disabled = active <= 0;
      clear.title = active > 0 ? 'Убрать все смайлы с экрана (превью и OBS)' : 'Сейчас на экране ничего не летает';
    }
  }
}