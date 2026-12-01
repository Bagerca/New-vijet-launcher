/* ФАЙЛ: widgets/tts/script.js — v4 (фикс «вспыхнул и исчез»: защищённый жизненный цикл фразы,
   минимальное время показа карточки, OBS всегда аудио-движок, отмена устаревших колбэков) */
import { WidgetCore } from '../shared/WidgetCore.js';

const PARAMS = new URLSearchParams(window.location.search);
const IS_PREVIEW = PARAMS.get('preview') === '1';
const DEBUG = PARAMS.get('debug') === '1';
const SOURCE = IS_PREVIEW ? 'preview' : 'obs';
const HEARTBEAT_MS = 4000;
const NEXT_GAP_MS = 400;
const ROSTER_TTL = 16000;
const AUDIO_TIMEOUT_MS = 20000;
const AUDIO_BASE = 'https://api.streamelements.com/kappa/v2/speech';
const HOLD_MIN_MS = 2400;
const HOLD_MAX_MS = 14000;
const HOLD_PER_CHAR = 78;

const DEFAULTS = {
  enabled: true, volume: 100, maxLength: 150,
  pitch: 1, rate: 1.1, queueMax: 8,
  accentColor: '#ff4477', showVisual: true, filterLinks: true,
  engine: 'auto', voice: 'Maxim', customVoices: {}
};
const LIMITS = { volume: [0, 100], maxLength: [10, 500], pitch: [0.1, 2], rate: [0.5, 2], queueMax: [1, 20] };
const ENGINES = ['auto', 'webspeech', 'audio'];
const AUDIO_VOICES = ['Maxim', 'Tatyana', 'Brian', 'Amy', 'Russell', 'Nicole', 'Emma', 'Raveena'];

function isTrue(v) { return v === true || String(v) === 'true'; }
function clampInt(v, min, max, fb) { const n = parseInt(v, 10); return isNaN(n) ? fb : Math.max(min, Math.min(max, n)); }
function clampNum(v, min, max, fb) { const n = parseFloat(v); return isNaN(n) ? fb : Math.max(min, Math.min(max, n)); }
function normalizeHex(value, fallback) {
  let h = String(value ?? '').trim();
  if (!h) return fallback;
  if (!h.startsWith('#')) h = '#' + h;
  if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : fallback;
}
function hexToRgb(hex) {
  const h = normalizeHex(hex, DEFAULTS.accentColor).slice(1);
  return `${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)}`;
}
function normalizeVoices(raw) {
  let src = raw;
  if (typeof src === 'string') { try { src = JSON.parse(src); } catch (e) { src = {}; } }
  if (!src || typeof src !== 'object' || Array.isArray(src)) return {};
  const out = {};
  let n = 0;
  for (const key of Object.keys(src)) {
    if (n >= 40) break;
    const nick = String(key).trim().toLowerCase();
    if (!nick) continue;
    const v = src[key];
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
    const entry = {};
    if (v.pitch !== undefined) entry.pitch = clampNum(v.pitch, LIMITS.pitch[0], LIMITS.pitch[1], DEFAULTS.pitch);
    if (v.rate !== undefined) entry.rate = clampNum(v.rate, LIMITS.rate[0], LIMITS.rate[1], DEFAULTS.rate);
    out[nick] = entry;
    n++;
  }
  return out;
}
function normalize(raw) {
  const c = { ...DEFAULTS, ...(raw || {}) };
  return {
    enabled: c.enabled === undefined ? DEFAULTS.enabled : isTrue(c.enabled),
    volume: clampInt(c.volume, LIMITS.volume[0], LIMITS.volume[1], DEFAULTS.volume),
    maxLength: clampInt(c.maxLength, LIMITS.maxLength[0], LIMITS.maxLength[1], DEFAULTS.maxLength),
    pitch: clampNum(c.pitch, LIMITS.pitch[0], LIMITS.pitch[1], DEFAULTS.pitch),
    rate: clampNum(c.rate, LIMITS.rate[0], LIMITS.rate[1], DEFAULTS.rate),
    queueMax: clampInt(c.queueMax, LIMITS.queueMax[0], LIMITS.queueMax[1], DEFAULTS.queueMax),
    accentColor: normalizeHex(c.accentColor, DEFAULTS.accentColor),
    showVisual: c.showVisual === undefined ? DEFAULTS.showVisual : isTrue(c.showVisual),
    filterLinks: c.filterLinks === undefined ? DEFAULTS.filterLinks : isTrue(c.filterLinks),
    engine: ENGINES.includes(String(c.engine)) ? String(c.engine) : DEFAULTS.engine,
    voice: AUDIO_VOICES.includes(String(c.voice)) ? String(c.voice) : DEFAULTS.voice,
    customVoices: normalizeVoices(c.customVoices)
  };
}
function cleanText(text, c) {
  let t = String(text || '');
  if (c.filterLinks) t = t.replace(/https?:\/\/[^\s]+/gi, 'ссылка').replace(/www\.[^\s]+/gi, 'ссылка');
  t = t.replace(/(.)\1{10,}/g, '$1$1$1').trim();
  if (t.length > c.maxLength) t = t.substring(0, c.maxLength) + '…';
  return t;
}

const Dbg = {
  el: null,
  init() {
    if (!DEBUG) return;
    this.el = document.createElement('div');
    this.el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;padding:8px 12px;border-radius:10px;background:rgba(6,7,10,.92);border:1px solid #ff4477;color:#ff4477;font:700 12px/1.5 monospace;pointer-events:none;max-width:720px;';
    document.body.appendChild(this.el);
    this.set('загрузка…');
  },
  set(t) { if (this.el) this.el.textContent = `TTS ${SOURCE} · ${t}`; }
};

const AppTTS = {
  container: document.getElementById('tts-container'),
  userText: document.getElementById('tts-user'),
  bars: document.querySelectorAll('.tts-bar'),
  synth: window.speechSynthesis || null,
  config: normalize({}),
  queue: [],
  isPlaying: false,
  current: null,
  spoken: 0,
  dropped: 0,
  lastError: null,
  lastEngine: null,
  lastFinish: null,
  audioOk: true,
  voiceName: null,
  lastAction: null,
  lastAdd: null,
  seen: new Set(),
  obsTtsPresent: false,
  obsRosterTs: 0,
  _token: 0,
  _attempt: null,
  _finish: null,
  _audio: null,
  _audioSafety: null,
  _nextTimer: null,
  _keepAlive: null,
  _eqTimer: null,
  _hideTimer: null,
  _holdUntil: 0,
  _lastReport: 0,
  _reportTimer: null,

  init() {
    if (this.synth) {
      const loadVoices = () => {
        const n = this.synth.getVoices().length;
        if (n > 0) console.log(`[TTS:${SOURCE}] Web Speech голосов: ${n}`);
        this.report();
        this.debug();
      };
      loadVoices();
      this.synth.onvoiceschanged = loadVoices;
      setTimeout(loadVoices, 2500);
      if (this.synth.speaking || this.synth.pending) { try { this.synth.cancel(); } catch (e) {} }
    } else {
      console.warn(`[TTS:${SOURCE}] Web Speech API отсутствует — используется аудио-движок.`);
    }
    window.addEventListener('click', () => {
      if (!this.synth) return;
      try {
        const unlock = new SpeechSynthesisUtterance('');
        unlock.volume = 0;
        this.synth.speak(unlock);
      } catch (e) {}
    }, { once: true });
    window.addEventListener('pagehide', () => this.stopAll(true));
    this.applyConfig({});
  },

  applyConfig(raw) {
    this.config = normalize(raw);
    const c = this.config;
    const root = document.documentElement;
    root.style.setProperty('--tts-accent', c.accentColor);
    root.style.setProperty('--tts-accent-rgb', hexToRgb(c.accentColor));
    if (!c.enabled) this.stopAll(true);
    if (!c.showVisual) this.hideVisual(true);
    this.report();
    this.debug();
  },

  /**
   * OBS (CEF) нестабилен для Web Speech: движок может оборвать фразу сразу после старта.
   * Поэтому в OBS «авто» всегда выбирает аудио-движок. В браузере лаунчера — Web Speech.
   */
  pickEngine() {
    const want = this.config.engine;
    if (want === 'audio') return 'audio';
    const webReady = Boolean(this.synth) && this.synth.getVoices().length > 0;
    if (want === 'webspeech') return webReady ? 'webspeech' : 'audio';
    if (SOURCE === 'obs') return 'audio';
    return webReady ? 'webspeech' : 'audio';
  },

  obsAlive() {
    if (this.obsTtsPresent && Date.now() - this.obsRosterTs < ROSTER_TTL) return true;
    try {
      const hb = parseInt(localStorage.getItem('TMI_OBS_HEARTBEAT') || '0', 10);
      if (Date.now() - hb < 6000) return true;
    } catch (e) {}
    return false;
  },

  add(user, text, origin = 'live', opts = {}) {
    if (!this.config.enabled) { this.dropped++; this.lastAdd = false; this.report(); this.debug(); return false; }
    if (opts.emitId) {
      if (this.seen.has(opts.emitId)) { this.lastAdd = false; this.debug(); return false; }
      this.seen.add(opts.emitId);
      if (this.seen.size > 300) this.seen.clear();
    }
    if (origin !== 'test' && IS_PREVIEW && this.obsAlive()) { this.lastAdd = false; this.debug(); return false; }
    const clean = cleanText(text, this.config);
    if (!clean) { this.lastAdd = false; this.debug(); return false; }
    if (this.queue.length >= this.config.queueMax) {
      this.dropped++; this.lastAdd = false;
      console.warn(`[TTS:${SOURCE}] Очередь переполнена (${this.config.queueMax}) — фраза отброшена.`);
      this.report(); this.debug();
      return false;
    }
    const nick = String(user || 'Зритель').substring(0, 40);
    this.queue.push({
      id: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      user: nick,
      text: clean,
      origin,
      pitch: opts.pitch !== undefined && opts.pitch !== null ? clampNum(opts.pitch, LIMITS.pitch[0], LIMITS.pitch[1], this.config.pitch) : null,
      rate: opts.rate !== undefined && opts.rate !== null ? clampNum(opts.rate, LIMITS.rate[0], LIMITS.rate[1], this.config.rate) : null
    });
    this.lastAdd = true;
    console.log(`[TTS:${SOURCE}] В очередь (${origin}): [${nick}] ${clean}`);
    if (!this.isPlaying) this.playNext();
    this.report(); this.debug();
    return true;
  },

  _clearMedia() {
    if (this._audioSafety) { clearTimeout(this._audioSafety); this._audioSafety = null; }
    if (this._audio) {
      const a = this._audio;
      this._audio = null;
      a.onplaying = a.onended = a.onerror = a.onpause = null;
      try { a.pause(); a.removeAttribute('src'); a.load(); } catch (e) {}
    }
    if (this._keepAlive) { clearInterval(this._keepAlive); this._keepAlive = null; }
  },

  playNext() {
    if (!this.config.enabled) { this.stopAll(true); return; }
    if (this.queue.length === 0) {
      this.isPlaying = false;
      this.current = null;
      this._attempt = null;
      this._finish = null;
      this.hideVisual();
      this.report(); this.debug();
      return;
    }
    this.isPlaying = true;
    const item = this.queue.shift();
    this.current = item;
    const token = ++this._token;
    const c = this.config;
    const personal = c.customVoices[item.user.toLowerCase()] || {};
    const pitch = item.pitch !== null ? item.pitch : (personal.pitch !== undefined ? personal.pitch : c.pitch);
    const rate = item.rate !== null ? item.rate : (personal.rate !== undefined ? personal.rate : c.rate);

    // Карточка живёт не меньше времени чтения фразы — даже если движок сорвётся мгновенно.
    const holdMs = Math.max(HOLD_MIN_MS, Math.min(HOLD_MAX_MS, item.text.length * HOLD_PER_CHAR));
    this._holdUntil = Date.now() + holdMs;
    if (c.showVisual) this.showVisual(item.user);

    const attempt = { cancelled: false, started: false, engine: null, fellBack: false };
    this._attempt = attempt;
    let finished = false;

    const finish = (reason) => {
      if (finished || attempt.cancelled || token !== this._token) return;
      finished = true;
      this.lastFinish = reason || 'end';
      this._clearMedia();
      this.stopEq();
      this.pet(false);
      this._attempt = null;
      this._finish = null;
      const wait = Math.max(0, this._holdUntil - Date.now()) + NEXT_GAP_MS;
      console.log(`[TTS:${SOURCE}] Фраза завершена (${this.lastFinish}), карточка ещё ${Math.round(wait)}мс`);
      clearTimeout(this._nextTimer);
      this._nextTimer = setTimeout(() => {
        this._nextTimer = null;
        if (token !== this._token) return;
        this.isPlaying = false;
        this.current = null;
        this.playNext();
      }, wait);
      this.report(); this.debug();
    };
    this._finish = finish;

    const engine = this.pickEngine();
    attempt.engine = engine;
    this.lastEngine = engine;
    console.log(`[TTS:${SOURCE}] Озвучка «${engine}»: [${item.user}] ${item.text}`);
    if (engine === 'webspeech') this.playWeb(item, token, pitch, rate, finish, attempt);
    else this.playAudio(item, token, rate, finish, attempt);
    this.report(); this.debug();
  },

  playWeb(item, token, pitch, rate, finish, attempt) {
    const c = this.config;
    let utterance;
    try {
      utterance = new SpeechSynthesisUtterance(item.text);
    } catch (e) {
      this.lastError = 'Utterance не создан: ' + (e && e.message);
      this.lastEngine = 'audio';
      attempt.engine = 'audio';
      this.playAudio(item, token, rate, finish, attempt);
      return;
    }
    utterance.lang = 'ru-RU';
    utterance.volume = Math.max(0, Math.min(1, c.volume / 100));
    utterance.pitch = pitch;
    utterance.rate = rate;
    const voices = this.synth.getVoices();
    const voice = voices.find(v => v.lang === 'ru-RU' && v.name.includes('Google'))
      || voices.find(v => v.lang && v.lang.toLowerCase().startsWith('ru'))
      || null;
    if (voice) utterance.voice = voice;
    this.voiceName = voice ? voice.name : 'системный';

    const detach = () => {
      utterance.onstart = utterance.onboundary = utterance.onend = utterance.onerror = null;
    };
    const fallback = (why) => {
      if (attempt.fellBack || attempt.cancelled || token !== this._token) return;
      attempt.fellBack = true;
      detach();
      this._clearMedia();
      try { this.synth.cancel(); } catch (e) {}
      this.lastEngine = 'audio';
      attempt.engine = 'audio';
      attempt.started = false;
      console.warn(`[TTS:${SOURCE}] Web Speech сорвался (${why}) — переключаюсь на аудио-движок.`);
      this.playAudio(item, token, rate, finish, attempt);
    };

    utterance.onstart = () => {
      if (attempt.cancelled || token !== this._token || attempt.started) return;
      attempt.started = true;
      this.spoken++;
      this.lastError = null;
      this.emitEvent(item, pitch, rate);
      if (c.showVisual) this.startEq();
      this.pet(true);
      if (this._keepAlive) clearInterval(this._keepAlive);
      this._keepAlive = setInterval(() => {
        if (this.synth && this.synth.speaking) { try { this.synth.pause(); this.synth.resume(); } catch (e) {} }
      }, 10000);
      this.report(); this.debug();
    };
    utterance.onboundary = (event) => {
      if (event.name === 'word' && c.showVisual && !attempt.cancelled) this.spikeEq();
    };
    utterance.onend = () => {
      if (attempt.fellBack) return;
      detach();
      finish('webspeech-end');
    };
    utterance.onerror = (e) => {
      const code = (e && e.error) || 'unknown';
      if (code === 'interrupted' || code === 'canceled') { detach(); finish('webspeech-' + code); return; }
      this.lastError = 'Web Speech: ' + code;
      fallback(code);
    };

    try {
      this.synth.speak(utterance);
      // Страховка: если движок не подал ни одного события — уходим на аудио.
      setTimeout(() => {
        if (!attempt.started && !attempt.fellBack && !attempt.cancelled && token === this._token) {
          this.lastError = 'Web Speech: нет событий от движка';
          fallback('silent');
        }
      }, 2500);
    } catch (err) {
      this.lastError = 'synth.speak упал: ' + (err && err.message);
      fallback('throw');
    }
  },

  /** Аудио-движок: StreamElements TTS → MP3 → new Audio(). Работает в OBS CEF без CORS. */
  playAudio(item, token, rate, finish, attempt) {
    const c = this.config;
    const url = `${AUDIO_BASE}?voice=${encodeURIComponent(c.voice)}&text=${encodeURIComponent(item.text)}`;
    this.voiceName = `${c.voice} · аудио`;
    let audio;
    try {
      audio = new Audio();
      audio.preload = 'auto';
      audio.src = url;
    } catch (e) {
      this.lastError = 'Audio не создан: ' + (e && e.message);
      this.audioOk = false;
      finish('audio-create-fail');
      return;
    }
    this._audio = audio;
    audio.volume = Math.max(0, Math.min(1, c.volume / 100));
    try { audio.playbackRate = Math.max(0.5, Math.min(2, rate)); } catch (e) {}

    audio.onplaying = () => {
      if (attempt.cancelled || token !== this._token || attempt.started) return;
      attempt.started = true;
      this.audioOk = true;
      this.lastError = null;
      this.spoken++;
      this.emitEvent(item, c.pitch, rate);
      if (c.showVisual) this.startEq();
      this.pet(true);
      this.report(); this.debug();
    };
    audio.onended = () => finish('audio-end');
    audio.onerror = () => {
      if (attempt.cancelled || token !== this._token) return;
      this.audioOk = false;
      this.lastError = 'Аудио-движок не ответил (сеть или api.streamelements.com недоступен)';
      console.warn(`[TTS:${SOURCE}] ${this.lastError}`);
      finish('audio-error');
    };

    if (this._audioSafety) clearTimeout(this._audioSafety);
    this._audioSafety = setTimeout(() => {
      this._audioSafety = null;
      if (attempt.cancelled || token !== this._token) return;
      if (!attempt.started) {
        this.audioOk = false;
        this.lastError = 'Аудио-движок: таймаут 20 с';
      }
      finish('audio-timeout');
    }, AUDIO_TIMEOUT_MS);

    audio.play().catch(e => {
      if (attempt.cancelled || token !== this._token) return;
      this.audioOk = false;
      this.lastError = 'audio.play() отклонён: ' + (e && e.message);
      console.warn(`[TTS:${SOURCE}] ${this.lastError}`);
      finish('audio-play-reject');
    });
  },

  emitEvent(item, pitch, rate) {
    WidgetCore.sendAction('TTS_EVENT', {
      source: SOURCE, id: item.id, user: item.user, text: item.text,
      origin: item.origin, pitch, rate, engine: this.lastEngine, ts: Date.now()
    });
  },

  skip() {
    if (this._attempt) this._attempt.cancelled = true;
    if (this._finish) {
      const f = this._finish;
      this._finish = null;
      this._clearMedia();
      try { if (this.synth) this.synth.cancel(); } catch (e) {}
      this._holdUntil = 0;
      f('skip');
      return true;
    }
    if (this._nextTimer) {
      clearTimeout(this._nextTimer);
      this._nextTimer = null;
      this.isPlaying = false;
      this.current = null;
      this.playNext();
      return true;
    }
    return false;
  },

  clearQueue() {
    const n = this.queue.length;
    this.queue = [];
    console.log(`[TTS:${SOURCE}] Очередь очищена: ${n}`);
    this.report(); this.debug();
    return n;
  },

  stopAll(silent) {
    this._token++;
    if (this._attempt) this._attempt.cancelled = true;
    this._attempt = null;
    this._finish = null;
    this._holdUntil = 0;
    if (this._nextTimer) { clearTimeout(this._nextTimer); this._nextTimer = null; }
    this._clearMedia();
    this.stopEq();
    this.queue = [];
    this.isPlaying = false;
    this.current = null;
    if (this.synth) { try { this.synth.cancel(); } catch (e) {} }
    this.hideVisual(true);
    this.pet(false);
    if (!silent) console.log(`[TTS:${SOURCE}] Полная остановка.`);
    this.report(); this.debug();
  },

  pet(active) {
    WidgetCore.sendAction('PET_BASE_STATE', { state: 'listen', active });
  },

  showVisual(user) {
    if (!this.container || !this.userText) return;
    if (this._hideTimer) { clearTimeout(this._hideTimer); this._hideTimer = null; }
    this.userText.textContent = user;
    this.container.classList.remove('hidden', 'tts-out', 'tts-in');
    void this.container.offsetWidth;
    this.container.classList.add('tts-in');
  },

  hideVisual(immediate) {
    if (!this.container) return;
    if (this._hideTimer) { clearTimeout(this._hideTimer); this._hideTimer = null; }
    if (immediate) {
      this.container.classList.remove('tts-in', 'tts-out');
      this.container.classList.add('hidden');
      return;
    }
    if (this.container.classList.contains('hidden')) return;
    this.container.classList.remove('tts-in');
    void this.container.offsetWidth;
    this.container.classList.add('tts-out');
    this._hideTimer = setTimeout(() => {
      this._hideTimer = null;
      if (this.container) this.container.classList.add('hidden');
    }, 500);
  },

  startEq() {
    if (this._eqTimer) clearInterval(this._eqTimer);
    this._eqTimer = setInterval(() => {
      this.bars.forEach(bar => {
        bar.style.height = `${20 + Math.random() * 40}%`;
        bar.classList.remove('active-spike');
      });
      if (Math.random() > 0.6) this.spikeEq();
    }, 120);
  },

  spikeEq() {
    this.bars.forEach(bar => {
      bar.style.height = `${70 + Math.random() * 30}%`;
      bar.classList.add('active-spike');
    });
  },

  stopEq() {
    if (this._eqTimer) { clearInterval(this._eqTimer); this._eqTimer = null; }
    this.bars.forEach(bar => {
      bar.style.height = '15%';
      bar.classList.remove('active-spike');
    });
  },

  report(force) {
    const now = Date.now();
    if (!force && now - this._lastReport < 300) {
      if (this._reportTimer) return;
      this._reportTimer = setTimeout(() => { this._reportTimer = null; this.report(true); }, 320);
      return;
    }
    this._lastReport = now;
    const c = this.config;
    const voices = this.synth ? this.synth.getVoices().length : 0;
    WidgetCore.sendAction('TTS_STATE', {
      source: SOURCE,
      enabled: c.enabled,
      engine: c.engine,
      engineActive: this.lastEngine,
      webAvailable: Boolean(this.synth) && voices > 0,
      voices,
      voiceName: this.voiceName,
      audioOk: this.audioOk,
      volume: c.volume, maxLength: c.maxLength,
      pitch: c.pitch, rate: c.rate, queueMax: c.queueMax,
      accentColor: c.accentColor, showVisual: c.showVisual, filterLinks: c.filterLinks,
      voice: c.voice,
      playing: this.isPlaying,
      queue: this.queue.length,
      current: this.current ? { user: this.current.user, text: this.current.text } : null,
      holdLeft: Math.max(0, this._holdUntil - now),
      spoken: this.spoken, dropped: this.dropped,
      lastError: this.lastError,
      lastFinish: this.lastFinish,
      master: WidgetCore.isMaster,
      ts: now
    });
    this.debug();
  },

  debug() {
    if (!DEBUG) return;
    const last = this.lastAction ? `${this.lastAction}${this.lastAdd === false ? '(отфильтровано)' : this.lastAdd === true ? '(принято)' : ''}` : '—';
    Dbg.set(`engine=${this.config.engine}→${this.lastEngine || '?'} web=${this.synth ? this.synth.getVoices().length : 'нет'} q=${this.queue.length} play=${this.isPlaying} hold=${Math.max(0, this._holdUntil - Date.now())} finish=${this.lastFinish || '—'} ws=${WidgetCore.ws ? WidgetCore.ws.readyState : 'null'} last=${last} err=${this.lastError || 'нет'}`);
  },

  handleAction(action, payload = {}) {
    this.lastAction = action;
    if (action === 'TTS_REQUEST_STATE') { this.report(true); return; }
    if (action === 'TTS_SKIP') { this.skip(); return; }
    if (action === 'TTS_CLEAR') { this.clearQueue(); return; }
    if (action === 'TTS_STOP') { this.stopAll(false); return; }
    if (action === 'WIDGET_ROSTER') {
      const list = Array.isArray(payload.widgets) ? payload.widgets : [];
      this.obsTtsPresent = list.some(w => w && w.widget === 'tts' && w.source === 'obs');
      this.obsRosterTs = Number(payload.ts) || Date.now();
      return;
    }
    if (action === 'TTS_TEST' || action === 'TTS_EMIT') {
      const target = String(payload.target || 'all').toLowerCase();
      console.log(`[TTS:${SOURCE}] Получено ${action} target=${target}`);
      if (target !== 'all' && target !== SOURCE) { this.lastAdd = false; this.debug(); return; }
      this.add(payload.user || 'Тест', payload.text || 'Привет, стрим!', 'test', {
        pitch: payload.pitch, rate: payload.rate, emitId: payload.emitId || null
      });
    }
  },

  handleChat(cmd, args) {
    if (cmd === '!tts') {
      const arg = (args[0] || '').toLowerCase();
      if (arg === 'stop' || arg === 'clear') { this.stopAll(false); return; }
      if (arg === 'skip') { this.skip(); return; }
      return;
    }
    if (!WidgetCore.isMaster) return;
    const conf = { ...(WidgetCore.globalConfig?.widgets?.tts || {}) };
    let changed = false;
    if (cmd === '!ttson') {
      const arg = (args[0] || '').toLowerCase();
      const cur = conf.enabled === undefined ? true : isTrue(conf.enabled);
      conf.enabled = arg === 'on' ? true : (arg === 'off' ? false : !cur);
      changed = true;
    } else if (cmd === '!ttsvol') {
      const v = clampInt(args[0], LIMITS.volume[0], LIMITS.volume[1], NaN);
      if (!isNaN(v)) { conf.volume = v; changed = true; }
    } else if (cmd === '!ttsmax') {
      const v = clampInt(args[0], LIMITS.maxLength[0], LIMITS.maxLength[1], NaN);
      if (!isNaN(v)) { conf.maxLength = v; changed = true; }
    } else if (cmd === '!ttsvoice') {
      const raw = (args || []).join(' ').trim();
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('ожидался объект');
        conf.customVoices = JSON.stringify(parsed);
        changed = true;
      } catch (e) {
        console.warn('[TTS] !ttsvoice: невалидный JSON, команда проигнорирована:', e.message);
      }
    }
    if (changed) {
      WidgetCore.updateWidgetConfig('tts', conf);
      console.log(`[TTS] ${cmd} применена`);
    }
  }
};

Dbg.init();
window.addEventListener('error', (e) => {
  console.error('[TTS] Ошибка:', e.message);
  Dbg.set('ОШИБКА: ' + e.message);
});

if (!AppTTS.container) {
  console.error('[TTS] В DOM нет #tts-container — проверь widgets/tts/index.html');
  Dbg.set('НЕТ КОНТЕЙНЕРА');
} else {
  AppTTS.init();
  WidgetCore.init({
    widgetId: 'tts',
    source: SOURCE,
    onConfigUpdate: (config) => { if (config?.widgets?.tts) AppTTS.applyConfig(config.widgets.tts); },
    onSocketOpen: () => AppTTS.report(true),
    onWidgetAction: (action, payload) => AppTTS.handleAction(action, payload),
    onTwitchMessage: (tags, message) => {
      const t = String(message || '').trim();
      if (!t.toLowerCase().startsWith('!tts ')) return;
      const text = t.substring(5).trim();
      const low = text.toLowerCase();
      if (low === 'stop' || low === 'skip' || low === 'clear') return;
      AppTTS.add(tags['display-name'] || tags.username || 'Зритель', text, 'chat');
    },
    onTwitchCommand: (cmd, args) => AppTTS.handleChat(cmd, args)
  });
  setInterval(() => AppTTS.report(true), HEARTBEAT_MS);
  setTimeout(() => AppTTS.report(true), 600);
  if (DEBUG) setTimeout(() => AppTTS.add('Debug', 'Проверка озвучки в обс', 'test'), 1500);
  console.log(`[TTS] v4 запущен (${SOURCE}): защищённый цикл фразы + минимальный показ карточки`);
}