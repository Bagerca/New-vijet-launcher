/* ФАЙЛ: widgets/emotes/dashboard/logPanel.js — v1 (журнал залпов + метрики) */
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
    this.stats = { bursts: 0, total: 0, max: 0 };
    this.paused = false;
    this.armed = false;
    this.armTimer = null;
    this._sig = '';
    this._mounted = false;
  }

  mount() { this._mounted = true; this.load(); this.render(); console.log('[EmotesDash:log] смонтирован'); }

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
      this.stats = { bursts: Number(p.bursts) || 0, total: Number(p.total) || 0, max: Number(p.max) || 0 };
      console.log(`[EmotesDash:log] записей: ${this.entries.length}`);
    } catch (e) {
      console.warn('[EmotesDash:log] журнал не читается:', e);
      this.entries = [];
    }
  }

  save() {
    try {
      localStorage.setItem(LOG_KEY, JSON.stringify({
        entries: this.entries.slice(0, LOG_MAX),
        bursts: this.stats.bursts, total: this.stats.total, max: this.stats.max
      }));
    } catch (e) { console.warn('[EmotesDash:log] не сохранился:', e); }
  }

  push(p) {
    if (!this._mounted || this.paused || !p) return;
    const count = Number(p.count) || 0;
    this.stats.bursts++;
    this.stats.total += count;
    this.stats.max = Math.max(this.stats.max, count);
    this.entries.unshift({
      ts: Number(p.ts) || Date.now(),
      source: p.source === 'obs' ? 'obs' : 'preview',
      user: String(p.user || 'Чат'),
      count,
      mode: p.mode === 'fountain' ? 'fountain' : 'bubble',
      names: Array.isArray(p.names) ? p.names.slice(0, 6) : []
    });
    if (this.entries.length > LOG_MAX) this.entries.length = LOG_MAX;
    this.save();
    this.render();
  }

  _disarm() {
    this.armed = false;
    if (this.armTimer) { clearTimeout(this.armTimer); this.armTimer = null; }
    const btn = document.getElementById('em-log-clear');
    if (btn) { btn.classList.remove('is-armed'); btn.innerHTML = ic('trash'); }
  }

  handleAction(act) {
    if (act === 'log-pause') {
      this.paused = !this.paused;
      const btn = document.getElementById('em-log-pause');
      if (btn) { btn.classList.toggle('is-armed', this.paused); btn.innerHTML = this.paused ? ic('play') : ic('pause'); }
      this.toast.info(this.paused ? 'Журнал на паузе.' : 'Журнал снова пишет.');
      return true;
    }
    if (act === 'log-clear') {
      if (this.entries.length === 0 && this.stats.bursts === 0) { this.toast.info('Журнал уже пуст.'); return true; }
      if (!this.armed) {
        this.armed = true;
        const btn = document.getElementById('em-log-clear');
        if (btn) { btn.classList.add('is-armed'); btn.innerHTML = ic('check'); }
        this.toast.info('Очистка журнала — подтвердите повторным нажатием.');
        if (this.armTimer) clearTimeout(this.armTimer);
        this.armTimer = setTimeout(() => this._disarm(), ARM_MS);
        return true;
      }
      this._disarm();
      this.entries = [];
      this.stats = { bursts: 0, total: 0, max: 0 };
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
    setText('em-stat-bursts', fmtInt(this.stats.bursts));
    setText('em-stat-total', fmtInt(this.stats.total));
    setText('em-stat-max', fmtInt(this.stats.max));
    setText('em-log-count', this.entries.length);
    const empty = document.getElementById('em-log-empty');
    if (empty) empty.classList.toggle('is-hidden', this.entries.length > 0);
    const sig = `${this.entries.length}:${this.entries[0]?.ts || 0}`;
    if (sig === this._sig) return;
    this._sig = sig;
    const list = document.getElementById('em-log');
    if (!list) return;
    list.innerHTML = this.entries.map(e => `
<div class="em-log-row ${e.mode === 'fountain' ? 'is-fountain' : ''}">
<span class="em-log-time">${fmtTime(e.ts)}</span>
<span class="em-log-count">×${e.count}</span>
<span class="em-log-body">
<span class="em-log-user">${esc(e.user)}<em class="em-log-src">${e.source === 'obs' ? 'OBS' : 'PREVIEW'}</em></span>
<span class="em-log-text">${esc(e.names.join(', ') || (e.mode === 'fountain' ? 'Фонтан' : 'Пузыри'))}</span>
</span>
<span class="em-log-tag">${e.mode === 'fountain' ? 'ФОНТАН' : 'ПУЗЫРИ'}</span>
</div>`).join('');
    const scroll = document.getElementById('em-log-scroll');
    if (scroll) scroll.scrollTop = 0;
  }
}