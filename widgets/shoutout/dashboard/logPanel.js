/* ФАЙЛ: widgets/shoutout/dashboard/logPanel.js — v1 (журнал показов + метрики) */
import { ic, esc, setText, fmtInt, LOG_KEY, LOG_MAX, ARM_MS } from './constants.js';

function fmtTime(ts) {
  try { return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
  catch (e) { return '--:--:--'; }
}

export class LogPanel {
  constructor({ root, toast }) {
    this.root = root;
    this.toast = toast;
    this.entries = [];
    this.stats = { total: 0 };
    this.users = new Set();
    this.paused = false;
    this.armed = false;
    this.armTimer = null;
    this._sig = '';
    this._queue = 0;
    this._mounted = false;
  }

  mount() { this._mounted = true; this.load(); this.render(); console.log('[ShoutoutDash:log] смонтирован'); }

  unmount() {
    this._mounted = false;
    if (this.armTimer) { clearTimeout(this.armTimer); this.armTimer = null; }
    this.armed = false;
  }

  load() {
    try {
      const raw = localStorage.getItem(LOG_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (!p || !Array.isArray(p.entries)) return;
      this.entries = p.entries.slice(0, LOG_MAX);
      this.stats = { total: Number(p.total) || 0 };
      this.users = new Set(Array.isArray(p.users) ? p.users : []);
      console.log(`[ShoutoutDash:log] записей: ${this.entries.length}`);
    } catch (e) {
      console.warn('[ShoutoutDash:log] журнал не читается:', e);
      this.entries = [];
    }
  }

  save() {
    try {
      localStorage.setItem(LOG_KEY, JSON.stringify({
        entries: this.entries.slice(0, LOG_MAX),
        total: this.stats.total,
        users: Array.from(this.users).slice(0, 200)
      }));
    } catch (e) { console.warn('[ShoutoutDash:log] не сохранился:', e); }
  }

  push(p) {
    if (!this._mounted || this.paused || !p) return;
    this.stats.total++;
    this.users.add(String(p.user || '').toLowerCase());
    this.entries.unshift({
      ts: Number(p.ts) || Date.now(),
      source: p.source === 'obs' ? 'obs' : 'preview',
      user: String(p.user || '—'),
      displayName: String(p.displayName || p.user || '—'),
      followers: Number(p.followers) || 0,
      category: String(p.category || ''),
      color: /^#[0-9a-f]{6}$/i.test(String(p.color || '')) ? p.color : '#ff007f'
    });
    if (this.entries.length > LOG_MAX) this.entries.length = LOG_MAX;
    if (this.users.size > 200) this.users = new Set(Array.from(this.users).slice(-200));
    this.save();
    this.render();
  }

  setQueue(n) {
    this._queue = Number(n) || 0;
    setText('so-stat-queue', this._queue);
  }

  _disarm() {
    this.armed = false;
    if (this.armTimer) { clearTimeout(this.armTimer); this.armTimer = null; }
    const btn = document.getElementById('so-log-clear');
    if (btn) { btn.classList.remove('is-armed'); btn.innerHTML = ic('trash'); }
  }

  handleAction(act) {
    if (act === 'log-pause') {
      this.paused = !this.paused;
      const btn = document.getElementById('so-log-pause');
      if (btn) { btn.classList.toggle('is-armed', this.paused); btn.innerHTML = this.paused ? ic('play') : ic('pause'); }
      this.toast.info(this.paused ? 'Журнал на паузе.' : 'Журнал снова пишет.');
      return true;
    }
    if (act === 'log-clear') {
      if (this.entries.length === 0 && this.stats.total === 0) { this.toast.info('Журнал уже пуст.'); return true; }
      if (!this.armed) {
        this.armed = true;
        const btn = document.getElementById('so-log-clear');
        if (btn) { btn.classList.add('is-armed'); btn.innerHTML = ic('check'); }
        this.toast.info('Очистка журнала — подтвердите повторным нажатием.');
        if (this.armTimer) clearTimeout(this.armTimer);
        this.armTimer = setTimeout(() => this._disarm(), ARM_MS);
        return true;
      }
      this._disarm();
      this.entries = [];
      this.stats = { total: 0 };
      this.users.clear();
      this._sig = '';
      this.save();
      this.render();
      this.toast.success('Журнал очищен.');
      return true;
    }
    return false;
  }

  render() {
    if (!this._mounted) return;
    setText('so-stat-total', this.stats.total);
    setText('so-stat-uniq', this.users.size);
    setText('so-stat-queue', this._queue);
    setText('so-log-count', this.entries.length);
    const empty = document.getElementById('so-log-empty');
    if (empty) empty.classList.toggle('is-hidden', this.entries.length > 0);
    const sig = `${this.entries.length}:${this.entries[0]?.ts || 0}`;
    if (sig === this._sig) return;
    this._sig = sig;
    const list = document.getElementById('so-log');
    if (!list) return;
    list.innerHTML = this.entries.map(e => `
<div class="so-log-row" style="--row-color:${esc(e.color)}">
<span class="so-log-time">${fmtTime(e.ts)}</span>
<span class="so-log-dot"></span>
<span class="so-log-body">
<span class="so-log-user">${esc(e.displayName)}<em class="so-log-src">${e.source === 'obs' ? 'OBS' : 'PREVIEW'}</em></span>
<span class="so-log-text">${fmtInt(e.followers)} фолл. · ${esc(e.category || '—')}</span>
</span>
<span class="so-log-tags"><span class="so-log-tag">${esc(e.user)}</span></span>
</div>`).join('');
    const scroll = document.getElementById('so-log-scroll');
    if (scroll) scroll.scrollTop = 0;
  }
}