/* ФАЙЛ: widgets/tts/dashboard/logPanel.js — v1 (журнал озвученных фраз + метрики) */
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
    this.stats = { total: 0, chars: 0 };
    this.paused = false;
    this.armed = false;
    this.armTimer = null;
    this._sig = '';
    this._mounted = false;
  }

  mount() { this._mounted = true; this.load(); this.render(); console.log('[TTSDash:log] смонтирован'); }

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
      this.stats = { total: Number(p.total) || 0, chars: Number(p.chars) || 0 };
      console.log(`[TTSDash:log] записей: ${this.entries.length}`);
    } catch (e) {
      console.warn('[TTSDash:log] журнал не читается:', e);
      this.entries = [];
    }
  }

  save() {
    try {
      localStorage.setItem(LOG_KEY, JSON.stringify({
        entries: this.entries.slice(0, LOG_MAX),
        total: this.stats.total, chars: this.stats.chars
      }));
    } catch (e) { console.warn('[TTSDash:log] не сохранился:', e); }
  }

  push(p) {
    if (!this._mounted || this.paused || !p) return;
    const text = String(p.text || '');
    this.stats.total++;
    this.stats.chars += text.length;
    this.entries.unshift({
      ts: Number(p.ts) || Date.now(),
      source: p.source === 'obs' ? 'obs' : 'preview',
      user: String(p.user || 'Зритель'),
      text,
      origin: p.origin === 'test' ? 'test' : 'chat',
      pitch: Number(p.pitch) || 1,
      rate: Number(p.rate) || 1.1
    });
    if (this.entries.length > LOG_MAX) this.entries.length = LOG_MAX;
    this.save();
    this.render();
  }

  _disarm() {
    this.armed = false;
    if (this.armTimer) { clearTimeout(this.armTimer); this.armTimer = null; }
    const btn = document.getElementById('tt-log-clear');
    if (btn) { btn.classList.remove('is-armed'); btn.innerHTML = ic('trash'); }
  }

  handleAction(act) {
    if (act === 'log-pause') {
      this.paused = !this.paused;
      const btn = document.getElementById('tt-log-pause');
      if (btn) { btn.classList.toggle('is-armed', this.paused); btn.innerHTML = this.paused ? ic('play') : ic('pause'); }
      this.toast.info(this.paused ? 'Журнал на паузе.' : 'Журнал снова пишет.');
      return true;
    }
    if (act === 'log-clear') {
      if (this.entries.length === 0 && this.stats.total === 0) { this.toast.info('Журнал уже пуст.'); return true; }
      if (!this.armed) {
        this.armed = true;
        const btn = document.getElementById('tt-log-clear');
        if (btn) { btn.classList.add('is-armed'); btn.innerHTML = ic('check'); }
        this.toast.info('Очистка журнала — подтвердите повторным нажатием.');
        if (this.armTimer) clearTimeout(this.armTimer);
        this.armTimer = setTimeout(() => this._disarm(), ARM_MS);
        return true;
      }
      this._disarm();
      this.entries = [];
      this.stats = { total: 0, chars: 0 };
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
    setText('tt-stat-total', fmtInt(this.stats.total));
    setText('tt-stat-chars', fmtInt(this.stats.chars));
    setText('tt-stat-avg', this.stats.total ? `${Math.round(this.stats.chars / this.stats.total)} с.` : '—');
    setText('tt-log-count', this.entries.length);
    const empty = document.getElementById('tt-log-empty');
    if (empty) empty.classList.toggle('is-hidden', this.entries.length > 0);
    const sig = `${this.entries.length}:${this.entries[0]?.ts || 0}`;
    if (sig === this._sig) return;
    this._sig = sig;
    const list = document.getElementById('tt-log');
    if (!list) return;
    list.innerHTML = this.entries.map(e => `
<div class="tt-log-row ${e.origin === 'test' ? 'is-test' : ''}">
<span class="tt-log-time">${fmtTime(e.ts)}</span>
<span class="tt-log-body">
<span class="tt-log-user">${esc(e.user)}<em class="tt-log-src">${e.source === 'obs' ? 'OBS' : 'PREVIEW'}</em></span>
<span class="tt-log-text">${esc(e.text)}</span>
</span>
<span class="tt-log-tags">
<span class="tt-log-tag ${e.origin === 'test' ? 'is-test' : 'is-chat'}">${e.origin === 'test' ? 'ТЕСТ' : 'ЧАТ'}</span>
<span class="tt-log-tag">${e.pitch.toFixed(1)}× / ${e.rate.toFixed(1)}×</span>
</span>
</div>`).join('');
    const scroll = document.getElementById('tt-log-scroll');
    if (scroll) scroll.scrollTop = 0;
  }
}