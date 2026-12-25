// ФАЙЛ: widgets/emotes/dashboard/labPanel.js
/* ФАЙЛ: widgets/emotes/dashboard/labPanel.js — v2
* Лаборатория смайлов: адресат тестов, пресеты-карточки (клик = залп), шторм.
*
* НОВОЕ В v2: строка лаборатории сообщает и о потере связи с сервером —
* она заменила удалённый блок «Связь с OBS» одной динамической фразой.
*/
import { PRESETS, STORM, TARGETS, emotesOf, emotesEnabled } from './constants.js';

const STORM_GAP_MS = 700;
const FLASH_MS = 500;

export class LabPanel {
  constructor({ root, store, toast }) {
    this.root = root;
    this.store = store;
    this.toast = toast;
    this.target = 'all';
    this.stormTimer = null;
    this.flashTimers = new Map();
    this._mounted = false;
  }

  mount() {
    this._mounted = true;
    this._syncTarget();
    // Битая картинка пресета (офлайн / CDN недоступен) не должна ломать карточку.
    this.root.querySelectorAll('.em-preset-img').forEach(img => {
      img.onerror = () => img.classList.add('is-broken');
    });
    console.log('[EmotesDash:lab] смонтирован');
  }

  unmount() {
    this._mounted = false;
    if (this.stormTimer) { clearTimeout(this.stormTimer); this.stormTimer = null; }
    for (const t of this.flashTimers.values()) clearTimeout(t);
    this.flashTimers.clear();
  }

  _syncTarget() {
    this.root.querySelectorAll('[data-em-act="target"]').forEach(b => {
      const on = b.getAttribute('data-arg') === this.target;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  setTarget(id) {
    if (!TARGETS.some(t => t.id === id)) return;
    this.target = id;
    this._syncTarget();
    this.toast.info({
      preview: 'Тесты уходят только в превью лаунчера.',
      obs: 'Тесты уходят в OBS — на живой стрим.',
      all: 'Тесты уходят и в превью, и в OBS.'
    }[id]);
  }

  _emit(emotes, user) {
    const emitId = 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    this.store.broadcastAction('TEST_EMOTES', { emotes, user: user || 'Тест', target: this.target, emitId });
  }

  sendPreset(id) {
    const p = PRESETS.find(x => x.id === id);
    if (!p) return;
    this._emit(p.emotes, 'Тест');
    const card = this.root.querySelector(`.em-preset-card[data-arg="${id}"]`);
    if (card) {
      card.classList.remove('is-picked');
      void card.offsetWidth;
      card.classList.add('is-picked');
      const old = this.flashTimers.get(card);
      if (old) clearTimeout(old);
      this.flashTimers.set(card, setTimeout(() => {
        this.flashTimers.delete(card);
        if (card.isConnected) card.classList.remove('is-picked');
      }, FLASH_MS));
    }
    this.toast.success(`«${p.label}» отправлено.`);
  }

  storm() {
    if (this.stormTimer) { clearTimeout(this.stormTimer); this.stormTimer = null; }
    let i = 0;
    const step = () => {
      if (!this._mounted) return;
      if (i >= STORM.length) { this.stormTimer = null; return; }
      this._emit(STORM[i], 'Шторм');
      i++;
      this.stormTimer = setTimeout(step, STORM_GAP_MS);
    };
    step();
    this.toast.info('Шторм из 5 залпов пошёл.');
  }

  render(state, live) {
    if (!this._mounted) return;
    const online = this.store.getState().serverOnline;
    const enabled = emotesEnabled(emotesOf(state));
    const active = live ? Number(live.active) || 0 : 0;
    const note = document.getElementById('em-lab-note');
    if (!note) return;
    const text = !online
      ? 'Нет связи с сервером лаунчера — тесты не доставляются. Запустите лаунчер через npm start.'
      : !enabled
        ? 'Смайлы выключены мастер-тумблером — тесты не покажутся, пока не включите.'
        : (active > 0
          ? `Сейчас в кадре ${active} смайлов. Отправьте ещё залп или очистите экран слева.`
          : 'Смайлы берутся из чата автоматически: нативные Twitch + 7TV / BTTV / FFZ.');
    if (note.textContent !== text) note.textContent = text;
  }
}