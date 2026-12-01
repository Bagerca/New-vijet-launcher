/* ФАЙЛ: widgets/particles/dashboard/controlsPanel.js — v1 (лаборатория + тюнинг поля + палитры + чипы) */
import { copyText } from '../../../js/utils/clipboard.js';
import {
  ic, PRESETS, TARGETS, LIMITS, PARTICLES_DEFAULTS,
  clampInt, clampNum, normalizeHex, particlesOf, particlesEnabled, paintRange, setText
} from './constants.js';

export class ControlsPanel {
  constructor({ root, store, toast }) {
    this.root = root;
    this.store = store;
    this.toast = toast;
    this.target = 'all';
    this.chipTimers = new Map();
    this._mounted = false;
  }

  mount() {
    this._mounted = true;
    this._syncTarget();
    console.log('[ParticlesDash:controls] смонтирован');
  }

  unmount() {
    this._mounted = false;
    for (const t of this.chipTimers.values()) clearTimeout(t);
    this.chipTimers.clear();
  }

  _set(patch) {
    try { this.store.updateConfig({ widgets: { particles: patch } }); return true; }
    catch (e) {
      console.error('[ParticlesDash:controls] Не сохранилось:', e);
      this.toast.error('Настройка не сохранилась.');
      return false;
    }
  }

  _syncTarget() {
    this.root.querySelectorAll('[data-pt-act="target"]').forEach(b => {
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
      preview: 'Действия уходят только в превью лаунчера.',
      obs: 'Действия уходят в OBS — на живой стрим.',
      all: 'Действия уходят и в превью, и в OBS.'
    }[id]);
  }

  _count() { return clampInt(particlesOf(this.store.getState()).count, LIMITS.count[0], LIMITS.count[1], 30); }
  stepCount(delta) {
    const next = clampInt(this._count() + delta, LIMITS.count[0], LIMITS.count[1], 30);
    this._set({ count: next });
  }

  _guard() {
    const state = this.store.getState();
    if (!particlesEnabled(particlesOf(state))) { this.toast.info('Сначала включите частицы мастер-тумблером.'); return false; }
    if (this.target !== 'preview' && !state.serverOnline) { this.toast.error('Нет связи с сервером — действие в OBS не доставлено.'); return false; }
    return true;
  }

  _emit(action, extra) {
    const emitId = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    this.store.broadcastAction(action, { target: this.target, emitId, ...(extra || {}) });
  }

  burst() {
    if (!this._guard()) return;
    this._emit('PARTICLES_BURST', { count: 12 });
    this.toast.success('Всплеск +12 отправлен.');
  }

  shock() {
    if (!this._guard()) return;
    this._emit('PARTICLES_SHOCK', {});
    this.toast.info('Ударная волна отправлена.');
  }

  reseed() {
    if (!this._guard()) return;
    this._emit('PARTICLES_RESEED', {});
    this.toast.info('Поле пересобрано.');
  }

  setPreset(id) {
    const p = PRESETS.find(x => x.id === id);
    if (!p) return;
    if (this._set({ color: p.color, color2: p.color2, duo: true })) {
      this.toast.success(`Палитра «${p.label}» применена.`);
    }
  }

  randomize() {
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const ri = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
    const preset = pick(PRESETS);
    this._set({
      color: preset.color,
      color2: preset.color2,
      duo: Math.random() > 0.35,
      count: ri(20, 70),
      distance: ri(50, 160),
      speed: Number((0.1 + Math.random() * 0.9).toFixed(1)),
      size: ri(70, 170),
      glow: ri(25, 100),
      links: ri(15, 80),
      twinkle: ri(10, 90)
    });
    this.toast.success('Случайный стиль поля применён.');
  }

  reset() {
    try {
      this.store.resetWidgetToDefaults('particles');
      this.toast.success('Настройки частиц сброшены.');
    } catch (e) {
      console.error('[ParticlesDash:controls] Сброс не удался:', e);
      this.toast.error('Сброс не удался.');
    }
  }

  onInput(e) {
    const t = e.target;
    if (!t.hasAttribute || !t.hasAttribute('data-pt-key')) return false;
    const key = t.getAttribute('data-pt-key');
    if (t.type === 'range') {
      const [min, max] = LIMITS[key] || [0, 100];
      const isFloat = key === 'speed';
      const value = isFloat ? clampNum(t.value, min, max, PARTICLES_DEFAULTS[key]) : clampInt(t.value, min, max, PARTICLES_DEFAULTS[key]);
      paintRange(t);
      const unit = key === 'distance' ? 'px' : (isFloat ? '×' : '%');
      setText(`${t.id}-val`, `${isFloat ? value.toFixed(1) : value}${unit}`);
      this._set({ [key]: value });
      return true;
    }
    if (t.type === 'color') {
      setText(key === 'color' ? 'pt-color-hex' : 'pt-color2-hex', t.value);
      this._set({ [key]: t.value });
      return true;
    }
    return false;
  }

  onChange(e) {
    const t = e.target;
    if (!t.hasAttribute || !t.hasAttribute('data-pt-key')) return false;
    if (t.type !== 'checkbox') return false;
    const key = t.getAttribute('data-pt-key');
    this._set({ [key]: t.checked });
    if (key === 'enabled') this.toast.show(t.checked ? 'Частицы снова на экране.' : 'Частицы выключены, цикл остановлен.', t.checked ? 'success' : 'info');
    if (key === 'interactive') this.toast.info(t.checked ? 'Поле реагирует на курсор.' : 'Реакция на курсор выключена.');
    if (key === 'duo') this.toast.info(t.checked ? 'Двухцветная палитра включена.' : 'Одноцветная палитра.');
    return true;
  }

  async copyChip(chip, text) {
    const ok = await copyText(text);
    if (!ok) { this.toast.error(`Не удалось скопировать. Команда: ${text}`); return; }
    this.toast.success(`Скопировано: ${text}`);
    const iconEl = chip.querySelector('.pt-chip-ic');
    if (iconEl) iconEl.innerHTML = ic('check');
    chip.classList.add('is-copied');
    const old = this.chipTimers.get(chip);
    if (old) clearTimeout(old);
    this.chipTimers.set(chip, setTimeout(() => {
      this.chipTimers.delete(chip);
      if (!chip.isConnected) return;
      chip.classList.remove('is-copied');
      const el = chip.querySelector('.pt-chip-ic');
      if (el) el.innerHTML = ic('copy');
    }, 1400));
  }

  render(state, live) {
    if (!this._mounted) return;
    const c = particlesOf(state);
    const enabled = particlesEnabled(c);
    const master = document.getElementById('pt-master');
    if (master && document.activeElement !== master && master.checked !== enabled) master.checked = enabled;

    const count = this._count();
    setText('pt-count-val', count);
    const minus = document.getElementById('pt-count-minus');
    const plus = document.getElementById('pt-count-plus');
    if (minus) minus.disabled = count <= LIMITS.count[0];
    if (plus) plus.disabled = count >= LIMITS.count[1];

    [['pt-distance', 'distance', 'px', false], ['pt-speed', 'speed', '×', true], ['pt-size', 'size', '%', false], ['pt-glow', 'glow', '%', false], ['pt-links', 'links', '%', false], ['pt-twinkle', 'twinkle', '%', false]].forEach(([id, key, unit, isFloat]) => {
      const input = document.getElementById(id);
      const [min, max] = LIMITS[key];
      const value = isFloat ? clampNum(c[key], min, max, PARTICLES_DEFAULTS[key]) : clampInt(c[key], min, max, PARTICLES_DEFAULTS[key]);
      if (input && document.activeElement !== input) {
        if (input.value !== String(value)) input.value = String(value);
        paintRange(input);
      }
      setText(`${id}-val`, `${isFloat ? value.toFixed(1) : value}${unit}`);
    });

    const duo = c.duo === true || String(c.duo) === 'true';
    const interactive = c.interactive === undefined ? true : (c.interactive === true || String(c.interactive) === 'true');
    const duoEl = document.getElementById('pt-duo');
    if (duoEl && document.activeElement !== duoEl && duoEl.checked !== duo) duoEl.checked = duo;
    const intEl = document.getElementById('pt-interactive');
    if (intEl && document.activeElement !== intEl && intEl.checked !== interactive) intEl.checked = interactive;

    const color = normalizeHex(c.color, '#ff007f');
    const color2 = normalizeHex(c.color2, '#00e5ff');
    const colorInput = document.getElementById('pt-color');
    if (colorInput && document.activeElement !== colorInput && colorInput.value !== color) colorInput.value = color;
    setText('pt-color-hex', color);
    const color2Input = document.getElementById('pt-color2');
    if (color2Input && document.activeElement !== color2Input && color2Input.value !== color2) color2Input.value = color2;
    if (color2Input) color2Input.disabled = !duo;
    setText('pt-color2-hex', color2);
    const color2Row = document.getElementById('pt-color2-row');
    if (color2Row) color2Row.classList.toggle('is-disabled', !duo);

    this.root.querySelectorAll('[data-pt-act="preset"]').forEach(btn => {
      const p = PRESETS.find(x => x.id === btn.getAttribute('data-arg'));
      const on = Boolean(p) && p.color === color && p.color2 === color2 && duo;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    const note = document.getElementById('pt-lab-note');
    if (note) {
      const text = !enabled
        ? 'Частицы выключены мастер-тумблером — действия не сработают, пока не включите.'
        : (live && live.alive > 0
          ? `Сейчас в кадре ${live.alive} частиц и ${live.links} связей. Лимит поля: 160.`
          : 'Частицы рисуются на прозрачном фоне поверх сцены. В превью поле реагирует на курсор.');
      if (note.textContent !== text) note.textContent = text;
    }
  }
}