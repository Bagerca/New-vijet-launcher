// ФАЙЛ: js/views/perfView.js
/* ФАЙЛ: js/views/perfView.js — v3 (ФАСАД: декомпозиция на js/views/perf/*)
*
* Экран «Производительность» разобран по обязанностям:
*   perf/constants.js — тайминги, ключи, пороги;
*   perf/format.js    — чистые форматтеры;
*   perf/probes.js    — агрегация зонда виджетов (без DOM);
*   perf/measure.js   — алгебра замера: снимки, дельты окна, отчёт (без DOM);
*   perf/findings.js  — правила диагностики (чистая функция);
*   perf/reports.js   — слоты A/B в localStorage + текст отчёта;
*   perf/template.js  — чистая разметка;
*   perf/dom.js       — единственный модуль, пишущий в документ.
*
* Здесь остаётся только жизненный цикл: ctx, опрос /api/ping раз в секунду
* (пауза при document.hidden), роутинг кликов, подписка на шину и склейка
* модулей. Поведение и цифры идентичны монолитному v2 — это чистый перенос.
* Путь импорта из js/app.js не изменился.
*/
import { store } from '../store.js';
import { copyText } from '../utils/clipboard.js';
import {
  PING_URL, TICK_MS, FETCH_TIMEOUT, DEFAULT_DURATION
} from './perf/constants.js';
import { n1, dash } from './perf/format.js';
import { createProbes } from './perf/probes.js';
import * as measure from './perf/measure.js';
import { buildFindings } from './perf/findings.js';
import { readReports, writeReports, reportText } from './perf/reports.js';
import { renderScreen } from './perf/template.js';
import * as dom from './perf/dom.js';

let ctx = null;

/* ------------------------------------------------------------- транспорт */

async function fetchPing() {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) { /* ignore */ } }, FETCH_TIMEOUT) : null;
  try {
    const res = await fetch(`${PING_URL}?t=${Date.now()}`, ctrl ? { signal: ctrl.signal } : {});
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } catch (e) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ тик */

async function tick() {
  if (!ctx) return;
  // Инструмент не должен сам греть ноутбук: в свёрнутом окне не опрашиваем.
  if (document.hidden) {
    dom.setLive('idle', 'Пауза (окно свёрнуто)');
    dom.setPoll('пауза');
    return;
  }
  dom.setPoll('1 req/с');
  const data = await fetchPing();
  if (!ctx) return;
  if (!data) {
    dom.setLive('off', 'Сервер недоступен');
    dom.setHint('Нет ответа /api/ping. Лаунчер должен быть запущен через npm start — сервер поднимается вместе с ним.');
    return;
  }

  ctx.last = data;
  const m = data.metrics || null;
  const bus = data.bus || {};
  dom.setLive('on', m ? 'Замер активен' : 'Сервер без метрик');

  if (m) {
    dom.setTile('in', n1(m.rate.in), `${m.totals.in} всего · пик ${m.peak.in}/с`, 'info');
    dom.setTile('out', n1(m.rate.out), `${m.totals.out} доставок · пик ${m.peak.out}/с`, m.rate.out > 40 ? 'hot' : 'info');
    dom.setTile('amp', `×${n1(m.rate.amp)}`, `${n1(m.rate.act)} действий/с`, m.rate.amp >= 6 ? 'bad' : (m.rate.amp > 2 ? 'warn' : 'ok'));
    dom.setTile('cpu', `${n1(m.cpu.pct)}%`, `пик ${n1(m.cpu.peak)}% · ядер ${m.cores}`, m.cpu.pct > 12 ? 'warn' : 'ok');
    dom.setTile('rss', `${n1(m.mem.rssMb)}`, `heap ${n1(m.mem.heapMb)} МБ`, 'info');
    dom.setTile('clients', String(bus.clients || data.clients || 0), `OBS ${bus.obs || 0} · превью ${bus.preview || 0}`, 'info');
    dom.setHint(`Окно ${m.windowSec} с · скорость за ${m.rateSec} с · трафик вход ${m.rate.kbpsIn} КБ/с, выход ${m.rate.kbpsOut} КБ/с · записей конфига ${m.totals.configWrites} · битых кадров ${m.totals.malformed}`);
    dom.renderChart(m.series);

    const actTotal = m.totals.act || 0;
    dom.renderTable('pf-actions', 'pf-actions-empty', (m.actions || []).map(([name, value]) => ({
      name, value, share: actTotal ? `${Math.round(value / actTotal * 100)}%` : '—'
    })), 'pf-act-total', actTotal);

    const outTotal = m.totals.out || 0;
    dom.renderTable('pf-cost', 'pf-cost-empty', (m.cost || []).map(([name, inc, out, ratio]) => ({
      name,
      value: out,
      share: ratio === null ? (outTotal ? `${Math.round(out / outTotal * 100)}%` : '—') : `×${n1(ratio)}`
    })), 'pf-cost-total', outTotal);

    const wTotal = (m.widgets || []).reduce((s, w) => s + w[1], 0);
    dom.renderTable('pf-widgets', 'pf-widgets-empty', (m.widgets || []).map(([id, inCount, act]) => ({
      name: `${id} · ${act} действ.`, value: inCount, share: wTotal ? `${Math.round(inCount / wTotal * 100)}%` : '—'
    })), 'pf-widget-total', wTotal);
  }

  const rows = ctx.probes.rows();
  dom.renderProbes(rows, ctx.probes.supported);

  const l = ctx.launcher;
  const elapsed = Math.max(1, (Date.now() - l.since) / 1000);
  const rate = l.count / elapsed;
  dom.setLauncher({ count: l.count, rate, obs: bus.obs || 0, fps: l.fps });

  dom.renderFindings(buildFindings(data, rate, rows));

  const sample = measure.snapshot(ctx.last, ctx.launcher);
  if (sample) tickMeasure(sample);
}

/* ------------------------------------------------- оркестрация замера */

function startMeasure() {
  if (!ctx || ctx.session) return;
  const base = measure.snapshot(ctx.last, ctx.launcher);
  if (!base) {
    store.addLog('Замер не начат: нет данных от сервера. Откройте лаунчер через npm start.', 'warn');
    return;
  }
  ctx.session = measure.createSession(ctx.duration, base);
  dom.setMeasureUI(true, ctx.duration);
  store.addLog(`Замер производительности начат: ${ctx.duration} с. Не переключайте экран.`, 'info');
}

function cancelMeasure(reason) {
  if (!ctx || !ctx.session) return;
  ctx.session = null;
  dom.setMeasureUI(false, ctx.duration);
  if (reason) store.addLog(`Замер прерван: ${reason}`, 'warn');
}

function finishMeasure() {
  if (!ctx || !ctx.session) return;
  const s = ctx.session;
  const end = measure.snapshot(ctx.last, ctx.launcher);
  ctx.session = null;
  dom.setMeasureUI(false, ctx.duration);

  const peak = ((ctx.last && ctx.last.metrics) || {}).peak;
  const report = measure.finish(s, end, (peak && peak.cpu) || 0);
  if (!report) {
    store.addLog('Замер не завершён: связь с сервером потеряна.', 'error');
    return;
  }

  ctx.lastReport = report;
  dom.renderReports(ctx.reports);
  store.addLog(
    `Замер готов: вход ${n1(report.inRate)}/с · доставки ${n1(report.outRate)}/с · усиление ×${n1(report.amp)} · CPU ${n1(report.cpuAvg)}% · анимаций максимум ${dash(report.animsMax)}`,
    report.amp >= 6 ? 'warn' : 'success'
  );
}

function tickMeasure(sample) {
  if (!ctx || !ctx.session) return;
  const res = measure.tick(ctx.session, sample, ctx.probes.fresh());
  dom.setProgress(res.ratio, res.remaining);
  if (res.done) finishMeasure();
}

/* ------------------------------------------------------- действия UI */

async function doCopy(text, label) {
  if (!text) { store.addLog('Нечего копировать: данных ещё нет.', 'warn'); return; }
  const ok = await copyText(text);
  if (ok) store.addLog(`${label} скопирован в буфер обмена.`, 'success');
  else store.addLog('Не удалось скопировать — выделите текст отчёта вручную.', 'error');
}

/**
* Сброс счётчиков. Единственный писатель метрик — backend, поэтому команда
* идёт через IPC. В браузере моста нет: честно говорим, что там спасают дельты.
*/
async function resetCounters() {
  const api = window.obsAPI;
  if (!api || typeof api.resetMetrics !== 'function') {
    store.addLog('Сброс счётчиков доступен только в лаунчере (Electron). В браузере снимите замер — он считает дельты сам.', 'info');
    return;
  }
  try {
    const res = await api.resetMetrics();
    if (res && res.status === 'error') throw new Error(res.message || 'отказ IPC');
    if (ctx) {
      ctx.launcher = { count: 0, since: Date.now(), fps: ctx.launcher.fps };
      ctx.last = null;
    }
    store.addLog('Счётчики шины сброшены. Снимайте замер A заново.', 'success');
    console.log('[Perf] Счётчики сброшены через IPC');
    tick();
  } catch (e) {
    console.error('[Perf] Сброс счётчиков упал:', e);
    store.addLog(`Сброс не удался: ${e.message}`, 'error');
  }
}

function onClick(e) {
  if (!ctx) return;
  const t = e.target;

  const dur = t.closest('[data-pf-dur]');
  if (dur) {
    e.preventDefault();
    if (ctx.session) return;
    ctx.duration = Number(dur.getAttribute('data-pf-dur')) || DEFAULT_DURATION;
    dom.syncDuration(ctx.root, ctx.duration);
    return;
  }

  const save = t.closest('[data-pf-save]');
  if (save) {
    e.preventDefault();
    const slot = save.getAttribute('data-pf-save');
    const report = ctx.lastReport;
    if (!report) { store.addLog('Сначала снимите замер — сохранять пока нечего.', 'warn'); return; }
    ctx.reports[slot] = report;
    writeReports(ctx.reports);
    dom.renderReports(ctx.reports);
    store.addLog(`Отчёт замера сохранён в слот ${slot}.`, 'success');
    return;
  }

  const copySlot = t.closest('[data-pf-copy-slot]');
  if (copySlot) {
    e.preventDefault();
    const slot = copySlot.getAttribute('data-pf-copy-slot');
    doCopy(reportText(ctx.reports[slot]), `Отчёт ${slot}`);
    return;
  }

  if (t.closest('#pf-measure')) {
    e.preventDefault();
    if (ctx.session) cancelMeasure('отменено оператором');
    else startMeasure();
    return;
  }

  if (t.closest('#pf-reset')) {
    e.preventDefault();
    resetCounters();
    return;
  }

  if (t.closest('#pf-copy')) {
    e.preventDefault();
    const instant = measure.instantReport(ctx.last, ctx.launcher, ctx.probes.rows());
    doCopy(reportText(ctx.lastReport || instant), 'Текущий срез');
    return;
  }

  if (t.closest('#pf-clear-reports')) {
    e.preventDefault();
    ctx.reports = { A: null, B: null };
    writeReports(ctx.reports);
    dom.renderReports(ctx.reports);
    store.addLog('Слоты отчётов очищены.', 'info');
  }
}

/** Приём телеметрии виджетов: только инкременты и запись в Map, без DOM. */
function onBusAction(action, payload) {
  if (!ctx) return;
  ctx.launcher.count++;
  if (action === 'PARTICLES_STATE' && payload && payload.source === 'obs') {
    const fps = Number(payload.fps);
    ctx.launcher.fps = Number.isFinite(fps) ? fps : null;
  }
  ctx.probes.ingest(action, payload);
}

/* ------------------------------------------------------- жизненный цикл */

export const PerfView = {
  render() {
    return renderScreen();
  },

  mount() {
    const root = document.getElementById('pf-root');
    if (!root) return;
    if (ctx) PerfView.unmount();
    ctx = {
      root,
      duration: DEFAULT_DURATION,
      last: null,
      lastReport: null,
      reports: readReports(),
      session: null,
      launcher: { count: 0, since: Date.now(), fps: null },
      probes: createProbes(),
      timer: null,
      unsubAction: null,
      click: null,
      visibility: null
    };
    ctx.click = (e) => onClick(e);
    root.addEventListener('click', ctx.click);
    ctx.unsubAction = store.onAction(onBusAction);
    ctx.visibility = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', ctx.visibility);
    dom.renderReports(ctx.reports);
    ctx.timer = setInterval(tick, TICK_MS);
    tick();
    console.log('[Perf] v3 смонтирован: фасад + 8 модулей (constants/format/probes/measure/findings/reports/template/dom)');
  },

  unmount() {
    if (!ctx) return;
    if (ctx.session) cancelMeasure('экран закрыт');
    if (ctx.timer) clearInterval(ctx.timer);
    if (ctx.unsubAction) ctx.unsubAction();
    if (ctx.click && ctx.root) ctx.root.removeEventListener('click', ctx.click);
    if (ctx.visibility) document.removeEventListener('visibilitychange', ctx.visibility);
    ctx = null;
    console.log('[Perf] Размонтирован, опрос остановлен');
  }
};