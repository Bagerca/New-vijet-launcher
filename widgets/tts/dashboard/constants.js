/* ФАЙЛ: widgets/tts/dashboard/constants.js — v2 (+ движки озвучки и аудио-голоса) */
import { icons } from '../../../js/utils/icons.js';

export const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const BRAND_ACCENT = '#ff4477';
export const TTS_DEFAULTS = {
  enabled: true, volume: 100, maxLength: 150,
  pitch: 1, rate: 1.1, queueMax: 8,
  accentColor: BRAND_ACCENT, showVisual: true, filterLinks: true,
  engine: 'auto', voice: 'Maxim',
  customVoices: '{"bagercaa":{"pitch":0.2,"rate":0.8}}'
};
export const LIMITS = { volume: [0, 100], maxLength: [10, 500], pitch: [0.1, 2], rate: [0.5, 2], queueMax: [1, 20] };

export const ENGINES = [
  { id: 'auto', label: 'Авто', title: 'Web Speech в браузере, аудио-движок в OBS — выбирается сам' },
  { id: 'webspeech', label: 'Web Speech', title: 'Системный синтезатор браузера. В OBS (CEF) недоступен' },
  { id: 'audio', label: 'Аудио', title: 'StreamElements TTS → MP3. Работает везде, включая OBS' }
];
export const AUDIO_VOICES = [
  { id: 'Maxim', label: 'Maxim — русский, мужской' },
  { id: 'Tatyana', label: 'Tatyana — русский, женский' },
  { id: 'Brian', label: 'Brian — английский, мужской' },
  { id: 'Amy', label: 'Amy — английский, женский' }
];

export const LIVE_TTL = 14000;
export const WIDGET_W = 1920;
export const WIDGET_H = 1080;
export const LOG_KEY = 'tt_tts_log_v1';
export const LOG_MAX = 60;
export const ARM_MS = 3000;
export const STORM_GAP = 900;

export const CSS_VERSION = 'v2';
export const CSS_TIMEOUT = 3000;
export const CSS_FILES = [
  { id: 'tt-css-base', href: `widgets/tts/dashboard/styles/base.css?${CSS_VERSION}` },
  { id: 'tt-css-stage', href: `widgets/tts/dashboard/styles/stage.css?${CSS_VERSION}` },
  { id: 'tt-css-panels', href: `widgets/tts/dashboard/styles/panels.css?${CSS_VERSION}` }
];

export const TARGETS = [
  { id: 'preview', label: 'Превью', title: 'Только превью лаунчера — на стрим ничего не уйдёт' },
  { id: 'obs', label: 'OBS', title: 'Только OBS — на живой стрим' },
  { id: 'all', label: 'Везде', title: 'И превью, и OBS' }
];

export const ACCENTS = [
  { id: 'pink', label: 'Розовый', color: '#ff4477' },
  { id: 'cyan', label: 'Циан', color: '#00e5ff' },
  { id: 'green', label: 'Зелёный', color: '#00ff66' },
  { id: 'purple', label: 'Фиолетовый', color: '#9146ff' },
  { id: 'amber', label: 'Янтарь', color: '#f59e0b' }
];

export const PRESETS = [
  { id: 'hello', label: 'Приветствие', user: 'Зритель', text: 'Привет, стрим! Отличного вечера и хорошей катки!' },
  { id: 'hype', label: 'Хайп', user: 'Фанат', text: 'Ксюша, ты лучшая! Погнали к победе, мы в тебя верим!' },
  { id: 'link', label: 'Ссылка', user: 'Спамер', text: 'Смотри https://youtu.be/dQw4w9WgXcQ это просто топчик, обязательно открой!' },
  { id: 'long', label: 'Лонгрид', user: 'Болтун', text: 'Я вчера играл до четырёх утра и потом не мог уснуть, прокручивал в голове тот клатч на миде, где ты вытащила один в три. Пересматривал клип раз десять подряд, это было невероятно, расскажи как ты это сделала!' },
  { id: 'spam', label: 'Спам-тест', user: 'Капсер', text: 'ААААААААААААААААААААААААА ПОГНАЛИИИИИИИИИИИИИИИИИ!' }
];

export const STORM = [
  { user: 'fast_one', text: 'Первый на стриме, всем привет!' },
  { user: 'night_fox', text: 'Ахахах, что это было только что?' },
  { user: 'kind_soul', text: 'Лучший стрим за неделю, спасибо за вечер!' }
];

export const COMMANDS = [
  { cmd: '!tts', copy: '!tts Привет, стрим!', title: 'Озвучить текст — может любой зритель' },
  { cmd: '!tts stop', copy: '!tts stop', title: 'Остановить озвучку и очистить очередь (модератор). Алиас: !tts clear' },
  { cmd: '!tts skip', copy: '!tts skip', title: 'Пропустить текущую фразу (модератор)' },
  { cmd: '!ttson', copy: '!ttson on', title: 'Включить / выключить TTS: on, off' },
  { cmd: '!ttsvol', copy: '!ttsvol 100', title: 'Громкость озвучки (0–100)' },
  { cmd: '!ttsmax', copy: '!ttsmax 150', title: 'Максимум символов во фразе (10–500)' },
  { cmd: '!ttsvoice', copy: '!ttsvoice {"nick":{"pitch":0.5,"rate":1.2}}', title: 'Персональный голос зрителя: JSON с pitch и rate' }
];

export function isTrue(v) { return v === true || String(v) === 'true'; }
export function clampInt(v, min, max, fb) { const n = parseInt(v, 10); return isNaN(n) ? fb : Math.max(min, Math.min(max, n)); }
export function clampNum(v, min, max, fb) { const n = parseFloat(v); return isNaN(n) ? fb : Math.max(min, Math.min(max, n)); }
export function normalizeHex(value, fallback) {
  let h = String(value ?? '').trim();
  if (!h) return fallback;
  if (!h.startsWith('#')) h = '#' + h;
  if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : fallback;
}
export function ttsOf(state) { return state.config.widgets.tts || {}; }
export function ttsEnabled(c) { return c.enabled === undefined ? true : isTrue(c.enabled); }
export function engineOf(c) { return ENGINES.some(e => e.id === c.engine) ? c.engine : 'auto'; }
export function voiceOf(c) { return AUDIO_VOICES.some(v => v.id === c.voice) ? c.voice : 'Maxim'; }
export function fmtInt(n) { try { return (Number(n) || 0).toLocaleString('ru-RU'); } catch (e) { return String(Number(n) || 0); } }
export function setText(id, value) {
  const el = document.getElementById(id);
  const next = String(value);
  if (el && el.textContent !== next) el.textContent = next;
}
export function val(id, fb = '') { const el = document.getElementById(id); return el ? el.value : fb; }
export function paintRange(input) {
  if (!input) return;
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const value = Number(input.value);
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  input.style.setProperty('--range-fill', `${Math.max(0, Math.min(100, pct)).toFixed(2)}%`);
}