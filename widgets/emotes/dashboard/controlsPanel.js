/* ФАЙЛ: widgets/emotes/dashboard/controlsPanel.js — v1 (лаборатория + тюнинг + чипы) */
import { copyText } from '../../../js/utils/clipboard.js';
import {
  ic, PRESETS, STORM, TARGETS, MODES, LIMITS, EMOTES_DEFAULTS,
  clampInt, emotesOf, emotesEnabled, modeOf, paintRange, setText, val
} from './constants.js';

export class ControlsPanel {
  constructor({ root, store, toast }) {
    this.root = root;
    this.store = store;
    this.toast = toast;
    this.target = 'all';
    this.stormTimer = null;
    this.chipTimers = new Map();
    this._mounted = false;
  }

  mount() {
    this._mounted = true;
    this._syncTarget();
    console.log('[EmotesDash:controls] смонтирован');
  }

  unmount() {
    this._mounted = false;
    if (this.stormTimer) { clearTimeout(this.stormTimer); this.stormTimer = null; }
    for (const t of this.chipTimers.values()) clearTimeout(t);
    this.chipTimers.clear();
  }

  _set(patch) {
    try { this.store.updateConfig({ widgets: { emotes: patch } }); return true; }
    catch (e) {
      console.error('[EmotesDash:controls] Не сохранилось:', e);
      this.toast.error('Настройка не сохранилась.');
      return false;
    }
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
      preview: '«Отправить» шлёт только в превью лаунчера.',
      obs: '«Отправить» шлёт в OBS — на живой стрим.',
      all: '«Отправить» шлёт и в превью, и в OBS.'
    }[id]);
  }

  setMode(id) {
    if (!MODES.some(m => m.id === id)) return;
    this._set({ mode: id });
    this.toast.info(id === 'fountain' ? 'Режим «Фонтан».' : 'Режим «Пузыри».');
  }

  _max() { return clampInt(emotesOf(this.store.getState()).maxEmotes, LIMITS.maxEmotes[0], LIMITS.maxEmotes[1], 20); }
  stepMax(delta) {
    const next = clampInt(this._max() + delta, LIMITS.maxEmotes[0], LIMITS.maxEmotes[1], 20);
    this._set({ maxEmotes: next });
  }

  _emit(emotes, user) {
    const emitId = 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    this.store.broadcastAction('TEST_EMOTES', { emotes, user: user || 'Тест', target: this.target, emitId });
  }

  sendPreset(id) {
    const p = PRESETS.find(x => x.id === id);
    if (!p) return;
    this._emit(p.emotes, 'Тест');
    this.toast.success(`«${p.label}» отправлено.`);
  }

  sendDefault() { this.sendPreset('kappa'); }

  storm() {
    if (this.stormTimer) { clearTimeout(this.stormTimer); this.stormTimer = null; }
    let i = 0;
    const step = () => {
      if (!this._mounted) return;
      if (i >= STORM.length) { this.stormTimer = null; return; }
      this._emit(STORM[i], 'Шторм');
      i++;
      this.stormTimer = setTimeout(step, 700);
    };
    step();
    this.toast.info('Шторм из 5 залпов пошёл.');
  }

  randomize() {
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const ri = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
    this._set({
      mode: pick(['bubble', 'fountain']),
      size: ri(70, 180),
      speed: ri(60, 180),
      glow: ri(20, 100),
      blur: ri(0, 80),
      sway: ri(20, 100)
    });
    this.toast.success('Случайный стиль применён.');
  }

  reset() {
    try {
      this.store.resetWidgetToDefaults('emotes');
      this.toast.success('Настройки смайлов сброшены.');
    } catch (e) {
      console.error('[EmotesDash:controls] Сброс не удался:', e);
      this.toast.error('Сброс не удался.');
    }
  }

  onInput(e) {
    const t = e.target;
    if (!t.hasAttribute || !t.hasAttribute('data-em-key')) return false;
    if (t.type !== 'range') return false;
    const key = t.getAttribute('data-em-key');
    const [min, max] = LIMITS[key] || [0, 100];
    const value = clampInt(t.value, min, max, min);
    paintRange(t);
    setText(`${t.id}-val`, `${value}%`);
    this._set({ [key]: value });
    return true;
  }

  onChange(e) {
    const t = e.target;
    if (!t.hasAttribute || !t.hasAttribute('data-em-key')) return false;
    if (t.type !== 'checkbox') return false;
    const key = t.getAttribute('data-em-key');
    this._set({ [key]: t.checked });
    if (key === 'enabled') this.toast.show(t.checked ? 'Смайлы снова на экране.' : 'Смайлы выключены.', t.checked ? 'success' : 'info');
    return true;
  }

  async copyChip(chip, text) {
    const ok = await copyText(text);
    if (!ok) { this.toast.error(`Не удалось скопировать. Команда: ${text}`); return; }
    this.toast.success(`Скопировано: ${text}`);
    const iconEl = chip.querySelector('.em-chip-ic');
    if (iconEl) iconEl.innerHTML = ic('check');
    chip.classList.add('is-copied');
    const old = this.chipTimers.get(chip);
    if (old) clearTimeout(old);
    this.chipTimers.set(chip, setTimeout(() => {
      this.chipTimers.delete(chip);
      if (!chip.isConnected) return;
      chip.classList.remove('is-copied');
      const el = chip.querySelector('.em-chip-ic');
      if (el) el.innerHTML = ic('copy');
    }, 1400));
  }

  render(state, live) {
    if (!this._mounted) return;
    const c = emotesOf(state);
    const enabled = emotesEnabled(c);
    const mode = modeOf(c);
    const master = document.getElementById('em-master');
    if (master && document.activeElement !== master && master.checked !== enabled) master.checked = enabled;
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
    ['size', 'speed', 'glow', 'blur', 'sway'].forEach(key => {
      const input = document.getElementById(`em-${key}`);
      const [min, maxV] = LIMITS[key];
      const value = clampInt(c[key], min, maxV, EMOTES_DEFAULTS[key]);
      if (input && document.activeElement !== input) {
        if (input.value !== String(value)) input.value = String(value);
        paintRange(input);
      }
      setText(`em-${key}-val`, `${value}%`);
    });
    const note = document.getElementById('em-lab-note');
    if (note) {
      const text = !enabled
        ? 'Смайлы выключены мастер-тумблером — тесты не покажутся, пока не включите.'
        : (live && live.active > 0 ? `Сейчас в кадре ${live.active} смайлов. Лимит за сообщение: ${max}.` : `Смайлы берутся из чата автоматически. Лимит за сообщение: ${max}.`);
      if (note.textContent !== text) note.textContent = text;
    }
  }
}