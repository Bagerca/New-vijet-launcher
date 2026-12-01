/* ФАЙЛ: widgets/shared/sceneScreens.js — v1 (общие данные экранов сцен: дефолты, лимиты, палитры, safe-зоны, sanitize) */
import { icons } from '../../js/utils/icons.js';

export const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const SCENE_W = 1920;
export const SCENE_H = 1080;
export const LIVE_TTL = 14000;

export const BRAND_PINK = '#ff007f';
export const BRAND_GREEN = '#00ff66';

export const START_DEFAULTS = {
  text1: 'Ало,',
  text2: 'Здравствуйте,',
  text3: 'Добрый вечер',
  timerMinutes: 5,
  accentPink: BRAND_PINK,
  accentGreen: BRAND_GREEN,
  statusText: 'ОЖИДАНИЕ ТРАНСЛЯЦИИ',
  footerText: 'Заваривайте чаёк, скоро начинаем',
  doneText: 'ПОГНАЛИ!',
  chatTitle: 'Чат трансляции',
  chatHint: 'Здесь появится чат трансляции',
  showChatPanel: true
};

export const END_DEFAULTS = {
  title: 'Спасибо за просмотр!',
  subtitle: 'Увидимся на следующем стриме 💜',
  titleSize: 85,
  accentPink: BRAND_PINK,
  accentGreen: BRAND_GREEN,
  statusText: 'ТРАНСЛЯЦИЯ ЗАВЕРШЕНА',
  chatTitle: 'Чат трансляции',
  chatHint: 'Спасибо, что были в чате 💜',
  showChatPanel: true
};

export const LIMITS = { timerMinutes: [0, 180], titleSize: [40, 120] };

export const TEXT_MAX = {
  line: 60, title: 120, subtitle: 160, status: 48,
  footer: 80, chatTitle: 32, chatHint: 60, done: 24
};

export const PALETTES = [
  { id: 'brand', label: 'Фирменная', pink: '#ff007f', green: '#00ff66' },
  { id: 'ice', label: 'Лёд', pink: '#00e5ff', green: '#6a11cb' },
  { id: 'sunset', label: 'Закат', pink: '#ee0979', green: '#ff6a00' },
  { id: 'lava', label: 'Лава', pink: '#ff0050', green: '#ff8c00' },
  { id: 'matrix', label: 'Матрица', pink: '#00ff66', green: '#00e5ff' },
  { id: 'grape', label: 'Виноград', pink: '#9146ff', green: '#ff4d85' }
];

export const TEXT_PRESETS_START = [
  { id: 'aloha', label: 'Ало', text1: 'Ало,', text2: 'Здравствуйте,', text3: 'Добрый вечер' },
  { id: 'soon', label: 'Скоро', text1: 'Скоро', text2: 'начинаем,', text3: 'не расходимся' },
  { id: 'coffee', label: 'Кофе', text1: 'Наливай', text2: 'кофе,', text3: 'я уже иду' },
  { id: 'go', label: 'Погнали', text1: 'Ну что,', text2: 'погнали', text3: 'катку?' }
];

export const TEXT_PRESETS_END = [
  { id: 'thanks', label: 'Спасибо', title: 'Спасибо за просмотр!', subtitle: 'Увидимся на следующем стриме 💜' },
  { id: 'late', label: 'А всё', title: 'А всё,\nа надо было раньше', subtitle: 'Спасибо всем, кто был сегодня на стриме 💜' },
  { id: 'hug', label: 'Обнимаю', title: 'Обнимаю\nкаждого', subtitle: 'Вы лучшие. До связи в чате!' },
  { id: 'gg', label: 'GG', title: 'GG,\nэто было мощно', subtitle: 'Клипайте моменты — увидимся завтра' }
];

export const COMMANDS_START = [
  { cmd: '!st1', copy: '!st1 Ало,', title: 'Первая строка приветствия' },
  { cmd: '!st2', copy: '!st2 Здравствуйте,', title: 'Вторая строка приветствия' },
  { cmd: '!st3', copy: '!st3 Добрый вечер', title: 'Третья строка приветствия' },
  { cmd: '!timer', copy: '!timer 5', title: 'Минут до старта (0–180). !timer reset — перезапустить отсчёт' },
  { cmd: '!startreset', copy: '!startreset', title: 'Перезапустить обратный отсчёт с текущими минутами' },
  { cmd: '!sc1', copy: '!sc1 #ff007f', title: 'Акцент 1 (розовый): hex' },
  { cmd: '!sc2', copy: '!sc2 #00ff66', title: 'Акцент 2 (зелёный): hex' }
];

export const COMMANDS_END = [
  { cmd: '!endtitle', copy: '!endtitle Спасибо за просмотр!', title: 'Главный текст. Перенос строки: <br>' },
  { cmd: '!endsub', copy: '!endsub Увидимся на следующем стриме', title: 'Подзаголовок' },
  { cmd: '!ec1', copy: '!ec1 #ff007f', title: 'Акцент 1 (розовый): hex' },
  { cmd: '!ec2', copy: '!ec2 #00ff66', title: 'Акцент 2 (зелёный): hex' }
];

/**
 * Направляющие слоёв: зеркало backend/obs/layout.js для сцен «Начало» и «Конец».
 * Дашборд их только показывает — раскладку OBS он не меняет.
 */
export const SAFE_ZONES = [
  { id: 'card', label: 'КАРТОЧКА ЭКРАНА', x: 100, y: 190, w: 1260, h: 700, tone: 'own' },
  { id: 'chatwell', label: 'КОЛОДЕЦ ЧАТА', x: 1390, y: 70, w: 500, h: 980, tone: 'own' },
  { id: 'chat', label: 'ЧАТ TWITCH', x: 1410, y: 163, w: 460, h: 867, tone: 'chat' },
  { id: 'player', label: 'ПЛЕЕР', x: 1410, y: 149, w: 462, h: 344, tone: 'player' },
  { id: 'goal', label: 'ШКАЛА ЦЕЛИ', x: 472, y: 0, w: 568, h: 129, tone: 'goal' },
  { id: 'uptime', label: 'ТАЙМЕР', x: 606, y: 980, w: 300, h: 100, tone: 'misc' },
  { id: 'socials', label: 'СОЦСЕТИ', x: 0, y: 960, w: 400, h: 120, tone: 'misc' }
];

export const TARGETS = [
  { id: 'preview', label: 'Превью', title: 'Только превью лаунчера' },
  { id: 'obs', label: 'OBS', title: 'Только OBS — на живой стрим' },
  { id: 'all', label: 'Везде', title: 'И превью, и OBS' }
];

export const QUICK_SECONDS = [
  { id: 'q300', label: '5:00', seconds: 300 },
  { id: 'q60', label: '1:00', seconds: 60 },
  { id: 'q10', label: '0:10', seconds: 10 },
  { id: 'q0', label: 'ПОГНАЛИ', seconds: 0 }
];

export function isTrue(v) { return v === true || String(v) === 'true'; }

export function clampInt(v, min, max, fb) {
  const n = parseInt(v, 10);
  return isNaN(n) ? fb : Math.max(min, Math.min(max, n));
}

export function normalizeHex(value, fallback) {
  let h = String(value ?? '').trim();
  if (!h) return fallback;
  if (!h.startsWith('#')) h = '#' + h;
  if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : fallback;
}

/**
 * Безопасный текст сцены: всё экранируется, наружу уходит только plain text с \n.
 *Legacy-значения с <br> приводятся к переносу строки.
 */
export function sanitizeSceneText(raw, maxLen, multiline = false) {
  let s = String(raw ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/\r\n?/g, '\n');
  if (!multiline) s = s.replace(/\n+/g, ' ');
  s = s.replace(/[<>]/g, '').trim();
  return s.slice(0, maxLen);
}

/** Единственное место, где текст сцены превращается в HTML: esc + <br>. */
export function sceneTextToHtml(text) {
  return esc(text).replace(/\n/g, '<br>');
}

export function normalizeStart(raw) {
  const c = { ...START_DEFAULTS, ...(raw || {}) };
  return {
    text1: sanitizeSceneText(c.text1, TEXT_MAX.line),
    text2: sanitizeSceneText(c.text2, TEXT_MAX.line),
    text3: sanitizeSceneText(c.text3, TEXT_MAX.line),
    timerMinutes: clampInt(c.timerMinutes, LIMITS.timerMinutes[0], LIMITS.timerMinutes[1], START_DEFAULTS.timerMinutes),
    accentPink: normalizeHex(c.accentPink, BRAND_PINK),
    accentGreen: normalizeHex(c.accentGreen, BRAND_GREEN),
    statusText: sanitizeSceneText(c.statusText, TEXT_MAX.status),
    footerText: sanitizeSceneText(c.footerText, TEXT_MAX.footer),
    doneText: sanitizeSceneText(c.doneText, TEXT_MAX.done),
    chatTitle: sanitizeSceneText(c.chatTitle, TEXT_MAX.chatTitle),
    chatHint: sanitizeSceneText(c.chatHint, TEXT_MAX.chatHint),
    showChatPanel: c.showChatPanel === undefined ? true : isTrue(c.showChatPanel)
  };
}

export function normalizeEnd(raw) {
  const c = { ...END_DEFAULTS, ...(raw || {}) };
  return {
    title: sanitizeSceneText(c.title, TEXT_MAX.title, true),
    subtitle: sanitizeSceneText(c.subtitle, TEXT_MAX.subtitle, true),
    titleSize: clampInt(c.titleSize, LIMITS.titleSize[0], LIMITS.titleSize[1], END_DEFAULTS.titleSize),
    accentPink: normalizeHex(c.accentPink, BRAND_PINK),
    accentGreen: normalizeHex(c.accentGreen, BRAND_GREEN),
    statusText: sanitizeSceneText(c.statusText, TEXT_MAX.status),
    chatTitle: sanitizeSceneText(c.chatTitle, TEXT_MAX.chatTitle),
    chatHint: sanitizeSceneText(c.chatHint, TEXT_MAX.chatHint),
    showChatPanel: c.showChatPanel === undefined ? true : isTrue(c.showChatPanel)
  };
}

export function startOf(state) { return state.config.widgets.startscreen || {}; }
export function endOf(state) { return state.config.widgets.endscreen || {}; }

export function fmtClock(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function setText(id, value) {
  const el = document.getElementById(id);
  const next = String(value);
  if (el && el.textContent !== next) el.textContent = next;
}

export function val(id, fb = '') {
  const el = document.getElementById(id);
  return el ? el.value : fb;
}

export function paintRange(input) {
  if (!input) return;
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const value = Number(input.value);
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  input.style.setProperty('--range-fill', `${Math.max(0, Math.min(100, pct)).toFixed(2)}%`);
}