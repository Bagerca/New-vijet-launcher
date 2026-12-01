/* ФАЙЛ: widgets/particles/dashboard/logPanel.js — v1 (журнал событий поля + метрики) */
import { ic, esc, setText, fmtInt, LOG_KEY, LOG_MAX, ARM_MS } from './constants.js';

function fmtTime(ts) {
  try { return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
  catch (e) { return '--:--:--'; }
}

const KIND_LABELS = { burst: 'ВСПЛЕСК', shock: 'ВОЛНА', reseed: 'ПЕРЕСБОРКА' };

export class LogPanel {
  constructor({ root, toast }) {
    this.root = root;
    this.toast = toast;
    this.entries = [];
    this.stats = { bursts: 0, shocks: 0, added: 0 };
    this.paused = false;
    this.armed = false;
    this.armTimer = null;
    this._sig = '';
    this._mounted = false;
  }

  mount() { this._mounted = true; this.load(); this.render(); console.log('[ParticlesDash:log] смонтирован'); }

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
      this.stats = { bursts: Number(p.bursts) || 0, shocks: Number(p.shocks) || 0, added: Number(p.added) || 0 };
      console.log(`[ParticlesDash:log] записей: ${this.entries.length}`);
    } catch (e) {
      console.warn('[ParticlesDash:log] журнал не читается:', e);
      this.entries = [];
    }
  }

  save() {
    try {
      localStorage.setItem(LOG_KEY, JSON.stringify({
        entries: this.entries.slice(0, LOG_MAX),
        bursts: this.stats.bursts, shocks: this.stats.shocks, added: this.stats.added
      }));
    } catch (e) { console.warn('[ParticlesDash:log] не сохранился:', e); }
  }

  push(p) {
    if (!this._mounted || this.paused || !p) return;
    const kind = ['burst', 'shock', 'reseed'].includes(p.kind) ? p.kind : 'burst';
    const count = Number(p.count) || 0;
    if (kind === 'burst') { this.stats.bursts++; this.stats.added += count; }
    if (kind === 'shock') this.stats.shocks++;
    this.entries.unshift({
      ts: Number(p.ts) || Date.now(),
      source: p.source === 'obs' ? 'obs' : 'preview',
      kind,
      count
    });
    if (this.entries.length > LOG_MAX) this.entries.length = LOG_MAX;
    this.save();
    this.render();
  }

  _disarm() {
    this.armed = false;
    if (this.armTimer) { clearTimeout(this.armTimer); this.armTimer = null; }
    const btn = document.getElementById('pt-log-clear');
    if (btn) { btn.classList.remove('is-armed'); btn.innerHTML = ic('trash'); }
  }

  handleAction(act) {
    if (act === 'log-pause') {
      this.paused = !this.paused;
      const btn = document.getElementById('pt-log-pause');
      if (btn) { btn.classList.toggle('is-armed', this.paused); btn.innerHTML = this.paused ? ic('play') : ic('pause'); }
      this.toast.info(this.paused ? 'Журнал на паузе.' : 'Журнал снова пишет.');
      return true;
    }
    if (act === 'log-clear') {
      if (this.entries.length === 0 && this.stats.bursts === 0) { this.toast.info('Журнал уже пуст.'); return true; }
      if (!this.armed) {
        this.armed = true;
        const btn = document.getElementById('pt-log-clear');
        if (btn) { btn.classList.add('is-armed'); btn.innerHTML = ic('check'); }
        this.toast.info('Очистка журнала — подтвердите повторным нажатием.');
        if (this.armTimer) clearTimeout(this.armTimer);
        this.armTimer = setTimeout(() => this._disarm(), ARM_MS);
        return true;
      }
      this._disarm();
      this.entries = [];
      this.stats = { bursts: 0, shocks: 0, added: 0 };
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
    setText('pt-stat-bursts', fmtInt(this.stats.bursts));
    setText('pt-stat-shocks', fmtInt(this.stats.shocks));
    setText('pt-stat-added', fmtInt(this.stats.added));
    setText('pt-log-count', this.entries.length);
    const empty = document.getElementById('pt-log-empty');
    if (empty) empty.classList.toggle('is-hidden', this.entries.length > 0);
    const sig = `${this.entries.length}:${this.entries[0]?.ts || 0}`;
    if (sig === this._sig) return;
    this._sig = sig;
    const list = document.getElementById('pt-log');
    if (!list) return;
    list.innerHTML = this.entries.map(e => `
<div class="pt-log-row is-${e.kind}">
<span class="pt-log-time">${fmtTime(e.ts)}</span>
<span class="pt-log-body">
<span class="pt-log-kind">${KIND_LABELS[e.kind] || e.kind}<em class="pt-log-src">${e.source === 'obs' ? 'OBS' : 'PREVIEW'}</em></span>
<span class="pt-log-text">${e.kind === 'burst' ? `Добавлено ${e.count} временных частиц` : (e.kind === 'shock' ? 'Частицы растолканы от центра' : 'Позиции частиц пересобраны')}</span>
</span>
<span class="pt-log-tag">${e.kind === 'burst' ? `+${e.count}` : (e.kind === 'shock' ? 'IMPULSE' : 'RESEED')}</span>
</div>`).join('');
    const scroll = document.getElementById('pt-log-scroll');
    if (scroll) scroll.scrollTop = 0;
  }
}