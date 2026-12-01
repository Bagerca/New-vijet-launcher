/* ФАЙЛ: widgets/shoutout/dashboard/settingsPanel.js — v1 (длительность, звук, громкость, сброс, чипы) */
import { copyText } from '../../../js/utils/clipboard.js';
import { LIMITS, clampInt, ic, paintRange, setText, shoutoutOf, durationOf, soundOnOf, volumeOf } from './constants.js';

export class SettingsPanel {
  constructor({ root, store, toast }) {
    this.root = root;
    this.store = store;
    this.toast = toast;
    this.chipTimers = new Map();
  }

  mount() { console.log('[ShoutoutDash:settings] смонтирован'); }

  unmount() {
    for (const t of this.chipTimers.values()) clearTimeout(t);
    this.chipTimers.clear();
  }

  _set(patch) {
    try { this.store.updateConfig({ widgets: { shoutout: patch } }); return true; }
    catch (e) {
      console.error('[ShoutoutDash:settings] Не сохранилось:', e);
      this.toast.error('Настройка не сохранилась.');
      return false;
    }
  }

  onInput(e) {
    const t = e.target;
    if (!t.hasAttribute || !t.hasAttribute('data-so-key')) return false;
    if (t.type !== 'range') return false;
    const key = t.getAttribute('data-so-key');
    const [min, max] = LIMITS[key] || [0, 100];
    const value = clampInt(t.value, min, max, min);
    paintRange(t);
    setText(`${t.id}-val`, `${value}${key === 'duration' ? ' с' : '%'}`);
    this._set({ [key]: value });
    return true;
  }

  onChange(e) {
    const t = e.target;
    if (!t.hasAttribute || !t.hasAttribute('data-so-key')) return false;
    if (t.type !== 'checkbox') return false;
    const key = t.getAttribute('data-so-key');
    this._set({ [key]: t.checked });
    if (key === 'soundEnabled') {
      this.toast.show(t.checked ? 'Звук включён.' : 'Звук выключен.', t.checked ? 'success' : 'info');
    }
    return true;
  }

  reset() {
    try {
      this.store.resetWidgetToDefaults('shoutout');
      this.toast.success('Настройки рекламы сброшены.');
    } catch (e) {
      console.error('[ShoutoutDash:settings] Сброс не удался:', e);
      this.toast.error('Сброс не удался.');
    }
  }

  async copyChip(chip, text) {
    const ok = await copyText(text);
    if (!ok) { this.toast.error(`Не удалось скопировать. Команда: ${text}`); return; }
    this.toast.success(`Скопировано: ${text}`);
    const iconEl = chip.querySelector('.so-chip-ic');
    if (iconEl) iconEl.innerHTML = ic('check');
    chip.classList.add('is-copied');
    const old = this.chipTimers.get(chip);
    if (old) clearTimeout(old);
    this.chipTimers.set(chip, setTimeout(() => {
      this.chipTimers.delete(chip);
      if (!chip.isConnected) return;
      chip.classList.remove('is-copied');
      const el = chip.querySelector('.so-chip-ic');
      if (el) el.innerHTML = ic('copy');
    }, 1400));
  }

  render(state) {
    const c = shoutoutOf(state);
    const duration = durationOf(c);
    const soundOn = soundOnOf(c);
    const volume = volumeOf(c);
    const sound = document.getElementById('so-sound');
    if (sound && document.activeElement !== sound && sound.checked !== soundOn) sound.checked = soundOn;
    [['so-duration', duration, ' с'], ['so-volume', volume, '%']].forEach(([id, value, unit]) => {
      const input = document.getElementById(id);
      if (input && document.activeElement !== input) {
        if (input.value !== String(value)) input.value = String(value);
        paintRange(input);
      }
      setText(`${id}-val`, `${value}${unit}`);
    });
    const volRow = document.getElementById('so-volume-row');
    if (volRow) volRow.classList.toggle('is-muted', !soundOn);
    const vol = document.getElementById('so-volume');
    if (vol) vol.disabled = !soundOn;
  }
}