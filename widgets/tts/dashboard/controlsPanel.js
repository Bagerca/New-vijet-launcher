/* ФАЙЛ: widgets/tts/dashboard/controlsPanel.js — v2 (+ движок/голос, адресат по умолчанию «Везде») */
import { copyText } from '../../../js/utils/clipboard.js';
import {
  ic, PRESETS, STORM, STORM_GAP, TARGETS, ACCENTS, LIMITS, TTS_DEFAULTS, BRAND_ACCENT, ENGINES,
  clampInt, clampNum, normalizeHex, ttsOf, ttsEnabled, engineOf, voiceOf, paintRange, setText, val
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
    this._syncLabVoice();
    console.log('[TTSDash:controls] v2 смонтирован, адресат по умолчанию:', this.target);
  }

  unmount() {
    this._mounted = false;
    if (this.stormTimer) { clearTimeout(this.stormTimer); this.stormTimer = null; }
    for (const t of this.chipTimers.values()) clearTimeout(t);
    this.chipTimers.clear();
  }

  _set(patch) {
    try { this.store.updateConfig({ widgets: { tts: patch } }); return true; }
    catch (e) {
      console.error('[TTSDash:controls] Не сохранилось:', e);
      this.toast.error('Настройка не сохранилась.');
      return false;
    }
  }

  _syncTarget() {
    this.root.querySelectorAll('[data-tt-act="target"]').forEach(b => {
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
      preview: '«Озвучить» звучит только в превью лаунчера.',
      obs: '«Озвучить» звучит в OBS — на живом стриме.',
      all: '«Озвучить» звучит и в превью, и в OBS.'
    }[id]);
  }

  setSegment(key, value) {
    if (key === 'engine') {
      if (!ENGINES.some(e => e.id === value)) return;
      if (this._set({ engine: value })) {
        this.toast.info(value === 'audio'
          ? 'Аудио-движок StreamElements — работает и в OBS.'
          : value === 'webspeech'
            ? 'Web Speech принудительно. В OBS может молчать.'
            : 'Авто: Web Speech в браузере, аудио в OBS.');
      }
      this._syncEngine();
    }
  }

  _syncEngine() {
    const engine = engineOf(ttsOf(this.store.getState()));
    this.root.querySelectorAll('[data-tt-set="engine"]').forEach(b => {
      const on = b.getAttribute('data-tt-value') === engine;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  _syncLabVoice() {
    const on = document.getElementById('tt-lab-voice-on');
    const box = document.getElementById('tt-lab-voice');
    if (box) box.classList.toggle('is-hidden', !(on && on.checked));
  }

  _queueMax() { return clampInt(ttsOf(this.store.getState()).queueMax, LIMITS.queueMax[0], LIMITS.queueMax[1], 8); }
  stepQueue(delta) {
    const next = clampInt(this._queueMax() + delta, LIMITS.queueMax[0], LIMITS.queueMax[1], 8);
    this._set({ queueMax: next });
  }

  _guard(target) {
    const state = this.store.getState();
    if (!ttsEnabled(ttsOf(state))) { this.toast.info('Сначала включите TTS мастер-тумблером.'); return false; }
    if (target !== 'preview' && !state.serverOnline) { this.toast.error('Нет связи с сервером — фраза в OBS не доставлена.'); return false; }
    return true;
  }

  _emit(user, text, pitch, rate) {
    const emitId = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const payload = { user, text, target: this.target, emitId };
    if (pitch !== undefined && pitch !== null) payload.pitch = pitch;
    if (rate !== undefined && rate !== null) payload.rate = rate;
    this.store.broadcastAction('TTS_TEST', payload);
  }

  send() {
    if (!this._guard(this.target)) return;
    const text = val('tt-lab-text').trim();
    if (!text) { this.toast.info('Введите текст фразы.'); return; }
    const user = val('tt-lab-user', 'Зритель').trim() || 'Зритель';
    const override = document.getElementById('tt-lab-voice-on');
    let pitch, rate;
    if (override && override.checked) {
      pitch = clampNum(val('tt-lab-pitch', '1'), LIMITS.pitch[0], LIMITS.pitch[1], 1);
      rate = clampNum(val('tt-lab-rate', '1.1'), LIMITS.rate[0], LIMITS.rate[1], 1.1);
    }
    this._emit(user, text, pitch, rate);
    const where = { preview: 'в превью', obs: 'в OBS — на стрим', all: 'в превью и OBS' }[this.target];
    this.toast.success(`Фраза отправлена ${where}.`);
  }

  applyPreset(id) {
    const p = PRESETS.find(x => x.id === id);
    if (!p) return;
    if (!this._guard(this.target)) return;
    const u = document.getElementById('tt-lab-user');
    const t = document.getElementById('tt-lab-text');
    if (u) u.value = p.user;
    if (t) t.value = p.text;
    this._emit(p.user, p.text);
    this.toast.success(`«${p.label}» отправлено.`);
  }

  storm() {
    if (!this._guard(this.target)) return;
    if (this.stormTimer) { clearTimeout(this.stormTimer); this.stormTimer = null; }
    let i = 0;
    const step = () => {
      if (!this._mounted) return;
      if (i >= STORM.length) { this.stormTimer = null; return; }
      this._emit(STORM[i].user, STORM[i].text);
      i++;
      this.stormTimer = setTimeout(step, STORM_GAP);
    };
    step();
    this.toast.info('Шторм из 3 фраз пошёл — проверьте очередь.');
  }

  setAccent(id) {
    const a = ACCENTS.find(x => x.id === id);
    if (!a) return;
    if (this._set({ accentColor: a.color })) this.toast.success(`Акцент «${a.label}» применён.`);
  }

  randomize() {
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const rnd = (min, max, step) => Math.round((min + Math.random() * (max - min)) / step) * step;
    this._set({
      pitch: Number(rnd(0.5, 1.7, 0.1).toFixed(1)),
      rate: Number(rnd(0.8, 1.6, 0.1).toFixed(1)),
      accentColor: pick(ACCENTS).color
    });
    this.toast.success('Случайный голос применён.');
  }

  reset() {
    try {
      this.store.resetWidgetToDefaults('tts');
      this.toast.success('Настройки озвучки сброшены.');
    } catch (e) {
      console.error('[TTSDash:controls] Сброс не удался:', e);
      this.toast.error('Сброс не удался.');
    }
  }

  _applyVoices() {
    const ta = document.getElementById('tt-voices');
    const note = document.getElementById('tt-voices-note');
    if (!ta) return;
    const raw = ta.value.trim();
    if (!raw) {
      this._set({ customVoices: '{}' });
      if (note) { note.textContent = 'Персональных голосов нет — все звучат общим голосом.'; note.classList.remove('is-error'); }
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('ожидался объект { "ник": { … } }');
      const count = Object.keys(parsed).length;
      this._set({ customVoices: JSON.stringify(parsed) });
      if (note) { note.textContent = `Персональных голосов: ${count}. Применяется к новым фразам (Web Speech).`; note.classList.remove('is-error'); }
      this.toast.success('Персональные голоса сохранены.');
    } catch (e) {
      if (note) { note.textContent = 'JSON повреждён: ' + e.message + '. Настройка не изменена.'; note.classList.add('is-error'); }
      this.toast.error('JSON голосов повреждён — не сохранено.');
    }
  }

  onInput(e) {
    const t = e.target;
    if (t.id === 'tt-lab-pitch' || t.id === 'tt-lab-rate') {
      const isPitch = t.id === 'tt-lab-pitch';
      const [min, max] = isPitch ? LIMITS.pitch : LIMITS.rate;
      const v = clampNum(t.value, min, max, isPitch ? 1 : 1.1);
      paintRange(t);
      setText(`${t.id}-val`, `${v.toFixed(1)}×`);
      return true;
    }
    if (!t.hasAttribute || !t.hasAttribute('data-tt-key')) return false;
    const key = t.getAttribute('data-tt-key');
    if (t.type === 'range') {
      const [min, max] = LIMITS[key] || [0, 100];
      const isFloat = key === 'pitch' || key === 'rate';
      const value = isFloat ? clampNum(t.value, min, max, TTS_DEFAULTS[key]) : clampInt(t.value, min, max, TTS_DEFAULTS[key]);
      paintRange(t);
      const unit = key === 'volume' ? '%' : (isFloat ? '×' : '');
      setText(`${t.id}-val`, `${isFloat ? value.toFixed(1) : value}${unit}`);
      this._set({ [key]: value });
      return true;
    }
    if (t.type === 'color') {
      setText('tt-color-hex', t.value);
      this._set({ [key]: t.value });
      return true;
    }
    return false;
  }

  onChange(e) {
    const t = e.target;
    if (t.id === 'tt-lab-voice-on') { this._syncLabVoice(); return true; }
    if (t.id === 'tt-voices') { this._applyVoices(); return true; }
    if (!t.hasAttribute || !t.hasAttribute('data-tt-key')) return false;
    if (t.tagName === 'SELECT') {
      const key = t.getAttribute('data-tt-key');
      this._set({ [key]: t.value });
      if (key === 'voice') this.toast.success(`Аудио-голос: ${t.value}.`);
      return true;
    }
    if (t.type !== 'checkbox') return false;
    const key = t.getAttribute('data-tt-key');
    this._set({ [key]: t.checked });
    if (key === 'enabled') this.toast.show(t.checked ? 'TTS снова в эфире.' : 'TTS выключен, очередь сброшена.', t.checked ? 'success' : 'info');
    if (key === 'showVisual') this.toast.info(t.checked ? 'Карточка с ником показывается.' : 'Карточка скрыта — звук остаётся.');
    if (key === 'filterLinks') this.toast.info(t.checked ? 'Ссылки заменяются словом «ссылка».' : 'Ссылки читаются как есть.');
    return true;
  }

  async copyChip(chip, text) {
    const ok = await copyText(text);
    if (!ok) { this.toast.error(`Не удалось скопировать. Команда: ${text}`); return; }
    this.toast.success(`Скопировано: ${text}`);
    const iconEl = chip.querySelector('.tt-chip-ic');
    if (iconEl) iconEl.innerHTML = ic('check');
    chip.classList.add('is-copied');
    const old = this.chipTimers.get(chip);
    if (old) clearTimeout(old);
    this.chipTimers.set(chip, setTimeout(() => {
      this.chipTimers.delete(chip);
      if (!chip.isConnected) return;
      chip.classList.remove('is-copied');
      const el = chip.querySelector('.tt-chip-ic');
      if (el) el.innerHTML = ic('copy');
    }, 1400));
  }

  render(state, live) {
    if (!this._mounted) return;
    const c = ttsOf(state);
    const enabled = ttsEnabled(c);
    const master = document.getElementById('tt-master');
    if (master && document.activeElement !== master && master.checked !== enabled) master.checked = enabled;

    [['tt-volume', 'volume', '%', false], ['tt-maxlen', 'maxLength', '', false], ['tt-pitch', 'pitch', '×', true], ['tt-rate', 'rate', '×', true]].forEach(([id, key, unit, isFloat]) => {
      const input = document.getElementById(id);
      const [min, max] = LIMITS[key];
      const value = isFloat ? clampNum(c[key], min, max, TTS_DEFAULTS[key]) : clampInt(c[key], min, max, TTS_DEFAULTS[key]);
      if (input && document.activeElement !== input) {
        if (input.value !== String(value)) input.value = String(value);
        paintRange(input);
      }
      setText(`${id}-val`, `${isFloat ? value.toFixed(1) : value}${unit}`);
    });

    const q = this._queueMax();
    setText('tt-queue-val', q);
    const minus = document.getElementById('tt-queue-minus');
    const plus = document.getElementById('tt-queue-plus');
    if (minus) minus.disabled = q <= LIMITS.queueMax[0];
    if (plus) plus.disabled = q >= LIMITS.queueMax[1];

    this._syncEngine();
    const voiceSel = document.getElementById('tt-voice');
    const voice = voiceOf(c);
    if (voiceSel && document.activeElement !== voiceSel && voiceSel.value !== voice) voiceSel.value = voice;

    [['tt-visual', 'showVisual'], ['tt-links', 'filterLinks']].forEach(([id, key]) => {
      const el = document.getElementById(id);
      const on = c[key] === undefined ? true : (c[key] === true || String(c[key]) === 'true');
      if (el && document.activeElement !== el && el.checked !== on) el.checked = on;
    });

    const accent = normalizeHex(c.accentColor, BRAND_ACCENT);
    const color = document.getElementById('tt-color');
    if (color && document.activeElement !== color && color.value !== accent) color.value = accent;
    setText('tt-color-hex', accent);
    this.root.querySelectorAll('[data-tt-act="accent"]').forEach(b => {
      const a = ACCENTS.find(x => x.id === b.getAttribute('data-arg'));
      const on = Boolean(a) && a.color === accent;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    const voices = document.getElementById('tt-voices');
    const raw = typeof c.customVoices === 'string' ? c.customVoices : JSON.stringify(c.customVoices || {});
    if (voices && document.activeElement !== voices && voices.value !== raw) voices.value = raw;

    const note = document.getElementById('tt-lab-note');
    if (note) {
      let text;
      if (!enabled) text = 'TTS выключен мастер-тумблером — тесты не зазвучат, пока не включите.';
      else if (live && live.engineActive === 'audio') text = `Источник озвучивает аудио-движком (голос ${live.voiceName || c.voice || 'Maxim'}). Лимит очереди: ${q}.`;
      else if (live && live.playing) text = `Сейчас звучит фраза, в очереди ещё ${live.queue}. Лимит очереди: ${q}.`;
      else text = `В превью звук разблокируется первым кликом по странице. Лимит очереди: ${q}.`;
      if (note.textContent !== text) note.textContent = text;
    }
  }
}