// widgets/socials/script.js
/* ФАЙЛ: widgets/socials/script.js — v4
* РОТАТОР СОЦСЕТЕЙ.
*
* ГЛАВНЫЙ ФИКС v4 — ПРЕВЬЮ БОЛЬШЕ НЕ ВРЁТ.
*   Раньше превью-iframe крутил свою собственную ротацию по своему таймеру.
*   OBS-страница открыта давно и стоит, например, на TikTok (2/3), а свежий
*   iframe только что загрузился и начал с Telegram (1/3) — карточка на стенде
*   не совпадала с флагом «В ЭФИРЕ» в списке. Теперь:
*     • есть живой OBS-экземпляр → превью НЕ крутит свою ротацию, а зеркалит
*       текущую платформу из SOCIALS_STATE (source: obs);
*     • OBS нет (или он замолчал на 15 с) → превью снова живёт сам, чтобы
*       дашборд не был мёртвым;
*     • ручной показ в превью («плей» / «Следующая» с адресатом «Превью»)
*       держит выбранный кадр 12 с, потом превью возвращается к OBS.
*
* СОХРАНЕНО ИЗ v3: canWriteConfig вместо TMI-лидерства, дедуп по cmdId,
* команды !socialsnext / !socialshow / !social / !socials <id> on|off,
* алиасы !stg / !stt / !svk, расширенная телеметрия, target-адресация.
*/
import { WidgetCore } from '../shared/WidgetCore.js';
import { icons } from '../../js/utils/icons.js';
import {
  activeNetworks, normalizeNetworks, serializeNetworks, legacyPatch,
  intervalFrom, getPlatform, socialsActive, resolvePlatformId, LEGACY_COMMANDS
} from './networks.js';

const PARAMS = new URLSearchParams(window.location.search);
const IS_PREVIEW = PARAMS.get('preview') === '1';
const SOURCE = IS_PREVIEW ? 'preview' : 'obs';
const FADE_MS = 420;
const HEARTBEAT_MS = 5000;
const SYNC_MS = 2000;
const OBS_STATE_TTL = 15000;
const MANUAL_HOLD_MS = 12000;
const SEEN_MAX = 200;

const AppSocials = {
  container: document.getElementById('social-rotator'),
  list: [],
  currentId: null,
  intervalSec: 30,
  enabled: true,
  timer: null,
  fadeTimer: null,
  transitioning: false,
  lastCommand: null,
  seenCmd: new Set(),

  // Состояние OBS-экземпляра: превью следует за ним.
  obsId: null,
  obsTs: 0,
  holdUntil: 0,

  _sig: '',
  _lastReport: 0,
  _reportTimer: null,

  applyConfig(conf) {
    if (!this.container) return;
    const config = conf || {};
    const on = socialsActive(config);
    const next = activeNetworks(config);
    const interval = intervalFrom(config);
    const sig = JSON.stringify([on, interval, next.map(n => [n.id, n.handle, n.color])]);
    if (sig === this._sig) return;
    this._sig = sig;
    this.enabled = on;
    this.intervalSec = interval;
    this.list = next;

    if (!on || next.length === 0) {
      this.stopRotation();
      this.cancelFade();
      this.hide();
      this.report();
      return;
    }

    if (!next.some(n => n.id === this.currentId)) this.currentId = next[0].id;
    this.container.classList.remove('hidden');
    this.render();
    this.syncRotation();
    this.reveal();
    this.report();
  },

  stopRotation() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  },

  /** Превью зеркалит OBS, пока он жив; иначе крутит ротацию сам. */
  mirroring() {
    if (SOURCE !== 'preview') return false;
    if (Date.now() < this.holdUntil) return false;
    if (!WidgetCore.hasObsInstance('socials')) return false;
    return Boolean(this.obsId) && Date.now() - this.obsTs < OBS_STATE_TTL;
  },

  syncRotation() {
    this.stopRotation();
    if (!this.enabled || this.list.length === 0) return;

    if (this.mirroring()) {
      if (this.obsId !== this.currentId && this.list.some(n => n.id === this.obsId)) {
        this.show(this.obsId, true, false);
      }
      return;
    }

    // Ручной показ в превью: держим кадр, ротацию не запускаем.
    if (Date.now() < this.holdUntil) return;

    if (this.list.length > 1) {
      this.timer = setInterval(() => this.next(), this.intervalSec * 1000);
    }
  },

  cancelFade() {
    if (this.fadeTimer) { clearTimeout(this.fadeTimer); this.fadeTimer = null; }
    this.transitioning = false;
    if (this.container) this.container.classList.remove('fade-out');
  },

  reveal() {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (this.container) this.container.classList.remove('fade-out');
    }));
  },

  hide() {
    if (this.container) this.container.classList.add('hidden');
  },

  next() {
    if (this.transitioning || this.list.length < 2) return false;
    const idx = this.list.findIndex(n => n.id === this.currentId);
    const item = this.list[((idx < 0 ? 0 : idx) + 1) % this.list.length];
    if (!item) return false;
    this.show(item.id, true, false);
    return true;
  },

  show(id, animate = true, resetTimer = true) {
    const item = this.list.find(n => n.id === id);
    if (!item) return false;

    if (!animate) {
      this.currentId = item.id;
      this.render();
      this.reveal();
      if (resetTimer) this.syncRotation();
      this.report();
      return true;
    }

    if (this.transitioning) return false;
    this.transitioning = true;
    this.container.classList.add('fade-out');
    if (this.fadeTimer) clearTimeout(this.fadeTimer);
    this.fadeTimer = setTimeout(() => {
      this.fadeTimer = null;
      if (!this.list.some(n => n.id === item.id)) { this.transitioning = false; return; }
      this.currentId = item.id;
      this.render();
      requestAnimationFrame(() => requestAnimationFrame(() => {
        this.container.classList.remove('fade-out');
        this.transitioning = false;
      }));
      if (resetTimer) this.syncRotation();
      this.report();
    }, FADE_MS);
    return true;
  },

  render() {
    if (!this.container) return;
    const item = this.list.find(n => n.id === this.currentId) || this.list[0];
    if (!item) return;
    this.currentId = item.id;
    const p = getPlatform(item.id);
    const color = item.color;
    const iconFn = p && typeof icons[p.icon] === 'function' ? icons[p.icon] : null;
    const iconSvg = iconFn ? iconFn() : '';

    this.container.style.setProperty('--social-color', color);
    this.container.style.setProperty('--social-glow', `${color}26`);
    this.container.innerHTML = `
<div class="social-icon-wrapper" style="color: ${color}; background: ${color}15; border: 1px solid ${color}25;">${iconSvg}</div>
<div class="social-info">
<div class="social-badge">
<div class="social-dot" style="background: ${color}; box-shadow: 0 0 6px ${color};"></div>
<span style="color: ${color};"></span>
</div>
<span class="social-handle"></span>
</div>`;
    const titleEl = this.container.querySelector('.social-badge span');
    const handleEl = this.container.querySelector('.social-handle');
    if (titleEl) titleEl.textContent = p ? p.title : item.id;
    if (handleEl) handleEl.textContent = item.handle;
  },

  report(force) {
    const now = Date.now();
    if (!force && now - this._lastReport < 300) {
      if (this._reportTimer) return;
      this._reportTimer = setTimeout(() => { this._reportTimer = null; this.report(true); }, 320);
      return;
    }
    this._lastReport = now;
    const idx = this.list.findIndex(n => n.id === this.currentId);
    const item = idx >= 0 ? this.list[idx] : null;
    const p = item ? getPlatform(item.id) : null;
    WidgetCore.sendAction('SOCIALS_STATE', {
      source: SOURCE,
      id: this.currentId,
      index: idx,
      total: this.list.length,
      count: this.list.length,
      handle: item ? item.handle : '',
      title: p ? p.title : '',
      color: item ? item.color : '',
      interval: this.intervalSec,
      enabled: this.enabled,
      visible: this.enabled && this.list.length > 0,
      mirror: this.mirroring(),
      lastCommand: this.lastCommand,
      master: WidgetCore.isMaster,
      writer: WidgetCore.canWriteConfig('socials'),
      ts: now
    });
  },

  _scoped(payload) {
    const t = String((payload && payload.target) || 'all').toLowerCase();
    return t === 'all' || t === SOURCE;
  },

  handleAction(action, payload = {}) {
    // Превью получает состояние OBS и повторяет его выбор.
    if (action === 'SOCIALS_STATE') {
      if (SOURCE !== 'preview' || !payload || payload.source !== 'obs') return;
      this.obsId = payload.id || null;
      this.obsTs = Number(payload.ts || Date.now());
      this.syncRotation();
      return;
    }
    if (action === 'WIDGET_ROSTER') { this.syncRotation(); return; }

    if (action === 'SOCIALS_SHOW') {
      if (!this._scoped(payload)) return;
      if (SOURCE === 'preview') this.holdUntil = Date.now() + MANUAL_HOLD_MS;
      if (payload && payload.id) this.show(String(payload.id), true, true);
      return;
    }
    if (action === 'SOCIALS_NEXT') {
      if (!this._scoped(payload)) return;
      if (SOURCE === 'preview') this.holdUntil = Date.now() + MANUAL_HOLD_MS;
      this.next();
      this.syncRotation();
      return;
    }
    if (action === 'SOCIALS_REQUEST_STATE') this.report(true);
  },

  writeList(list, extra) {
    const networks = serializeNetworks(list);
    WidgetCore.updateWidgetConfig('socials', { networks, ...legacyPatch(networks), ...(extra || {}) });
  },

  _note(text, ok, result, reason, user) {
    this.lastCommand = {
      text, ok: Boolean(ok),
      result: result || '', reason: reason || '',
      user: user || 'модератор', ts: Date.now()
    };
    if (ok) console.log(`[Socials:${SOURCE}] ${text} → ${result}`);
    else console.warn(`[Socials:${SOURCE}] ${text} → ${reason}`);
    this.report(true);
  },

  handleChat(cmd, args, tags, message, meta) {
    // 1. Дедуп: команда приходит и по локальному TMI, и по шине (bus / WS).
    const cmdId = (meta && meta.cmdId) || `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    if (this.seenCmd.has(cmdId)) return;
    this.seenCmd.add(cmdId);
    if (this.seenCmd.size > SEEN_MAX) this.seenCmd.clear();

    const list0 = Array.isArray(args) ? args : [];
    const raw = list0.join(' ').trim();
    const text = cmd + (raw ? ' ' + raw : '');
    const user = (meta && meta.user) || (tags && (tags['display-name'] || tags.username)) || 'модератор';

    // 2. Действия эфира — исполняются независимо от права записи конфига.
    if (cmd === '!socialsnext' || cmd === '!socialnext') {
      const ok = this.next();
      this._note(text, ok, ok ? 'показана следующая соцсеть' : '', ok ? '' : 'ротация недоступна: меньше двух активных соцсетей или идёт переход', user);
      return;
    }
    if (cmd === '!socialshow') {
      const id = resolvePlatformId(list0[0]);
      if (!id) { this._note(text, false, '', 'укажите платформу: telegram, tiktok, vk, youtube, discord, instagram, twitch, website (или tg / tt / yt / ds / ig / tw / web)', user); return; }
      const ok = this.show(id, true, true);
      const p = getPlatform(id);
      this._note(text, ok, ok ? `на экране ${p.title}` : '', ok ? '' : `${p.title} не в ротации — включите платформу и заполните ссылку`, user);
      return;
    }

    // 3. Запись конфига: ровно один экземпляр (OBS, либо превью без OBS).
    if (!WidgetCore.canWriteConfig('socials')) return;

    const conf = { ...(WidgetCore.globalConfig?.widgets?.socials || {}) };
    const list = normalizeNetworks(conf);

    if (cmd === '!socials') {
      const a0 = String(list0[0] || '').toLowerCase();
      if (!a0 || a0 === 'on' || a0 === 'off' || a0 === 'toggle') {
        const cur = socialsActive(conf);
        const next = a0 === 'on' ? true : (a0 === 'off' ? false : !cur);
        WidgetCore.updateWidgetConfig('socials', { isActive: next });
        this._note(text, true, next ? 'ротатор включён' : 'ротатор скрыт', '', user);
        return;
      }
      const id = resolvePlatformId(a0);
      if (!id) { this._note(text, false, '', `«${a0}» не платформа. Нужно on / off либо имя платформы`, user); return; }
      const item = list.find(n => n.id === id);
      const p = getPlatform(id);
      if (!item) { this._note(text, false, '', `${p.title} нет в списке — добавьте платформу в дашборде или командой !social ${id} ссылка`, user); return; }
      const a1 = String(list0[1] || '').toLowerCase();
      item.enabled = a1 === 'on' ? true : (a1 === 'off' ? false : !item.enabled);
      this.writeList(list);
      this._note(text, true, `${p.title} ${item.enabled ? 'в ротации' : 'выключена'}`, '', user);
      return;
    }

    if (cmd === '!socialsint') {
      const n = parseInt(list0[0], 10);
      if (isNaN(n)) { this._note(text, false, '', 'укажите число секунд от 3 до 600', user); return; }
      const value = Math.max(3, Math.min(600, n));
      WidgetCore.updateWidgetConfig('socials', { interval: value });
      this._note(text, true, `интервал ${value} с`, '', user);
      return;
    }

    // Универсальная запись + сохранённые алиасы !stg / !stt / !svk.
    let platformId = null;
    let handleArgs = list0;
    if (cmd === '!social') {
      platformId = resolvePlatformId(list0[0]);
      handleArgs = list0.slice(1);
      if (!platformId) { this._note(text, false, '', 'формат: !social <платформа> <ссылка>. Пример: !social youtube youtube.com/@channel', user); return; }
    } else if (LEGACY_COMMANDS[cmd]) {
      platformId = LEGACY_COMMANDS[cmd];
    }
    if (!platformId) return;

    const value = handleArgs.join(' ').trim();
    const p = getPlatform(platformId);
    const existing = list.find(n => n.id === platformId);
    if (existing) existing.handle = value;
    else if (value) list.push({ id: platformId, handle: value, color: p.color, enabled: true });
    else { this._note(text, false, '', `${p.title} нет в списке — добавьте её со ссылкой`, user); return; }
    this.writeList(list);
    this._note(text, true, value ? `${p.title}: ${value}` : `${p.title}: ссылка очищена`, '', user);
  }
};

window.addEventListener('error', (e) => console.error('[Socials] Необработанная ошибка:', e.message));

if (!AppSocials.container) {
  console.error('[Socials] В DOM нет #social-rotator — проверь widgets/socials/index.html');
} else {
  WidgetCore.init({
    widgetId: 'socials',
    source: SOURCE,
    onConfigUpdate: (config) => {
      if (config?.widgets?.socials) AppSocials.applyConfig(config.widgets.socials);
    },
    onSocketOpen: () => AppSocials.report(true),
    onWidgetAction: (action, payload) => AppSocials.handleAction(action, payload),
    onTwitchCommand: (cmd, args, tags, message, meta) => AppSocials.handleChat(cmd, args, tags, message, meta)
  });
  setInterval(() => AppSocials.report(true), HEARTBEAT_MS);
  // Страховка синхронизации: OBS пропал/замолчал — превью возвращается к своей ротации.
  setInterval(() => AppSocials.syncRotation(), SYNC_MS);
  setTimeout(() => AppSocials.report(true), 600);
  console.log(`[Socials] v4 запущен (${SOURCE}): превью следует за OBS, canWriteConfig + дедуп команд`);
}