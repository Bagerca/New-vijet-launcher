// ФАЙЛ: js/views/perf/measure.js
/* ФАЙЛ: js/views/perf/measure.js — v1
* АЛГЕБРА ЗАМЕРА. Без DOM и без обращений к Store.
*
* Снимок хранит карты счётчиков (actions/cost/widgets), отчёт считает ДельТЫ
* внутри окна — замер B не наследует цифры замера A. Пики — по секундным
* дельтам между соседними снимками. Зонд копится раз в секунду по всем
* свежим записям (среднее по нагрузке, пики по анимациям/DOM/heap).
*
* Функции мутируют только переданную сессию; результат возвращается данными.
* Прогресс-бар, кнопки и журнал — забота фасада и dom.js.
*/
import { TOP_ROWS } from './constants.js';

/* ------------------------------------------------------- карты счётчиков */

/** Пары [key, value] → plain object. Нужно для диффа между снимками. */
function mapOf(pairs) {
  const out = {};
  (Array.isArray(pairs) ? pairs : []).forEach(([k, v]) => { out[String(k)] = Number(v) || 0; });
  return out;
}

/** cost: [name, in, out, ratio] → { name: { in, out } } */
function costMapOf(rows) {
  const out = {};
  (Array.isArray(rows) ? rows : []).forEach(([name, inc, o]) => {
    out[String(name)] = { in: Number(inc) || 0, out: Number(o) || 0 };
  });
  return out;
}

/** widgets: [id, in, act] → { id: { in, act } } */
function widgetMapOf(rows) {
  const out = {};
  (Array.isArray(rows) ? rows : []).forEach(([id, inc, act]) => {
    out[String(id)] = { in: Number(inc) || 0, act: Number(act) || 0 };
  });
  return out;
}

function deltaPairs(base, end, limit) {
  const keys = new Set([...Object.keys(base || {}), ...Object.keys(end || {})]);
  const rows = [];
  keys.forEach(k => {
    const d = (Number(end && end[k]) || 0) - (Number(base && base[k]) || 0);
    if (d > 0) rows.push([k, d]);
  });
  return rows.sort((a, b) => b[1] - a[1]).slice(0, limit);
}

/* --------------------------------------------------------------- снимок */

export function snapshot(data, launcher) {
  if (!data) return null;
  const m = data.metrics || {};
  const bus = data.bus || {};
  return {
    ts: Date.now(),
    clients: bus.clients || data.clients || 0,
    obs: bus.obs || 0,
    preview: bus.preview || 0,
    cores: m.cores || 1,
    totals: { ...(m.totals || {}) },
    cpu: (m.cpu && m.cpu.pct) || 0,
    rssMb: (m.mem && m.mem.rssMb) || 0,
    launcherEvents: launcher.count,
    particlesFps: launcher.fps,
    actions: mapOf(m.actions),
    cost: costMapOf(m.cost),
    widgets: widgetMapOf(m.widgets)
  };
}

/* --------------------------------------------------------------- сессия */

export function createSession(durationSec, base) {
  return {
    durationSec,
    startedAt: Date.now(),
    base,
    samples: [],
    cpuSum: 0,
    cpuCount: 0,
    peakIn: 0,
    peakOut: 0,
    probes: new Map()
  };
}

/**
* Один тик замера. freshProbes — ВСЕ свежие записи зонда (probes.fresh()).
* @returns {{elapsed:number, ratio:number, remaining:number, done:boolean}}
*/
export function tick(session, sample, freshProbes, now = Date.now()) {
  const prev = session.samples.length ? session.samples[session.samples.length - 1] : session.base;
  const dIn = Math.max(0, (sample.totals.in || 0) - (prev.totals.in || 0));
  const dOut = Math.max(0, (sample.totals.out || 0) - (prev.totals.out || 0));
  if (dIn > session.peakIn) session.peakIn = dIn;
  if (dOut > session.peakOut) session.peakOut = dOut;
  session.cpuSum += sample.cpu;
  session.cpuCount++;
  session.samples.push(sample);

  for (const p of freshProbes) {
    let acc = session.probes.get(p.key);
    if (!acc) {
      acc = { id: p.id, source: p.source, n: 0, loadSum: 0, loadN: 0, animsMax: null, nodesMax: null, heapMax: null };
      session.probes.set(p.key, acc);
    }
    acc.n++;
    if (p.load !== null && p.load !== undefined) { acc.loadSum += p.load; acc.loadN++; }
    if (p.anims !== null && p.anims !== undefined) acc.animsMax = Math.max(acc.animsMax || 0, p.anims);
    if (p.nodes !== null && p.nodes !== undefined) acc.nodesMax = Math.max(acc.nodesMax || 0, p.nodes);
    if (p.heapMb !== null && p.heapMb !== undefined) acc.heapMax = Math.max(acc.heapMax || 0, p.heapMb);
  }

  const elapsed = (now - session.startedAt) / 1000;
  const ratio = Math.max(0, Math.min(1, elapsed / session.durationSec));
  return {
    elapsed,
    ratio,
    remaining: Math.max(0, Math.ceil(session.durationSec - elapsed)),
    done: elapsed >= session.durationSec
  };
}

/** Агрегат зонда за окно: среднее по нагрузке, пики по анимациям/DOM/heap. */
function collectProbes(session) {
  const out = [];
  session.probes.forEach((acc, key) => {
    if (!acc.n) return;
    out.push({
      key,
      id: acc.id,
      source: acc.source,
      load: acc.loadN ? Math.round((acc.loadSum / acc.loadN) * 10) / 10 : null,
      anims: acc.animsMax,
      nodes: acc.nodesMax,
      heapMb: acc.heapMax
    });
  });
  out.sort((a, b) => (b.anims || 0) - (a.anims || 0));
  return out;
}

/**
* Финальный отчёт. end=null (связь потеряна) → null, фасад залогирует ошибку.
* peakCpu — пик CPU из последних метрик сервера; 0/отсутствует → end.cpu.
*/
export function finish(session, end, peakCpu) {
  if (!end) return null;
  const elapsed = Math.max(1, (end.ts - session.base.ts) / 1000);
  const d = (key) => Math.max(0, (end.totals[key] || 0) - (session.base.totals[key] || 0));
  const inTotal = d('in');
  const outTotal = d('out');
  const actTotal = d('act');

  const topActions = deltaPairs(session.base.actions, end.actions, TOP_ROWS);

  const costKeys = new Set([...Object.keys(session.base.cost), ...Object.keys(end.cost)]);
  const topCost = [];
  costKeys.forEach(k => {
    const a = session.base.cost[k] || { in: 0, out: 0 };
    const b = end.cost[k] || { in: 0, out: 0 };
    const dIn = Math.max(0, b.in - a.in);
    const dOut = Math.max(0, b.out - a.out);
    if (dOut > 0) topCost.push([k, dIn, dOut, dIn > 0 ? Math.round((dOut / dIn) * 10) / 10 : null]);
  });
  topCost.sort((a, b) => b[2] - a[2]);

  const widgetKeys = new Set([...Object.keys(session.base.widgets), ...Object.keys(end.widgets)]);
  const noisy = [];
  widgetKeys.forEach(k => {
    const a = session.base.widgets[k] || { in: 0, act: 0 };
    const b = end.widgets[k] || { in: 0, act: 0 };
    const dIn = Math.max(0, b.in - a.in);
    const dAct = Math.max(0, b.act - a.act);
    if (dIn > 0) noisy.push([k, dIn, dAct]);
  });
  noisy.sort((a, b) => b[1] - a[1]);

  const probes = collectProbes(session);
  const animsSorted = probes.slice().sort((a, b) => (b.anims || 0) - (a.anims || 0));
  const loadSorted = probes.filter(p => p.load !== null).sort((a, b) => b.load - a.load);

  return {
    ts: Date.now(),
    durationSec: Math.round(elapsed),
    clients: end.clients, obs: end.obs, preview: end.preview, cores: end.cores,
    inTotal, outTotal, actTotal,
    bytesIn: d('bytesIn'), bytesOut: d('bytesOut'),
    inRate: inTotal / elapsed,
    outRate: outTotal / elapsed,
    actRate: actTotal / elapsed,
    amp: actTotal > 0 ? outTotal / actTotal : 0,
    peakIn: session.peakIn,
    peakOut: session.peakOut,
    cpuAvg: session.cpuCount ? session.cpuSum / session.cpuCount : end.cpu,
    cpuPeak: peakCpu || end.cpu,
    rssMb: end.rssMb,
    launcherEvents: Math.max(0, end.launcherEvents - session.base.launcherEvents),
    launcherRate: Math.max(0, end.launcherEvents - session.base.launcherEvents) / elapsed,
    particlesFps: end.particlesFps,
    probes,
    animsMax: animsSorted.length ? animsSorted[0].anims : null,
    animsLeader: animsSorted.length ? `${animsSorted[0].id}:${animsSorted[0].source}` : null,
    loadMax: loadSorted.length ? loadSorted[0].load : null,
    loadLeader: loadSorted.length ? `${loadSorted[0].id}:${loadSorted[0].source}` : null,
    nodesMax: probes.reduce((m, p) => Math.max(m, p.nodes || 0), 0) || null,
    topActions,
    topCost: topCost.slice(0, TOP_ROWS),
    noisy: noisy.slice(0, TOP_ROWS)
  };
}

/** Мгновенный срез (не замер): то, что сервер показывает прямо сейчас. */
export function instantReport(data, launcher, rows) {
  if (!data) return null;
  const m = data.metrics || {};
  const t = m.totals || {};
  const bus = data.bus || {};
  const elapsed = Math.max(1, (Date.now() - launcher.since) / 1000);
  const animsSorted = rows.slice().sort((a, b) => (b.anims || 0) - (a.anims || 0));
  const loadSorted = rows.filter(r => r.load !== null).sort((a, b) => b.load - a.load);
  return {
    ts: Date.now(),
    durationSec: m.windowSec || 60,
    clients: bus.clients || 0, obs: bus.obs || 0, preview: bus.preview || 0,
    cores: m.cores || 1,
    inTotal: t.in || 0, outTotal: t.out || 0, actTotal: t.act || 0,
    bytesIn: t.bytesIn || 0, bytesOut: t.bytesOut || 0,
    inRate: (m.rate && m.rate.in) || 0,
    outRate: (m.rate && m.rate.out) || 0,
    actRate: (m.rate && m.rate.act) || 0,
    amp: (m.rate && m.rate.amp) || 0,
    peakIn: (m.peak && m.peak.in) || 0,
    peakOut: (m.peak && m.peak.out) || 0,
    cpuAvg: (m.cpu && m.cpu.pct) || 0,
    cpuPeak: (m.cpu && m.cpu.peak) || 0,
    rssMb: (m.mem && m.mem.rssMb) || 0,
    launcherEvents: launcher.count,
    launcherRate: launcher.count / elapsed,
    particlesFps: launcher.fps,
    probes: rows.map(r => ({ key: r.key, id: r.id, source: r.source, load: r.load, anims: r.anims, nodes: r.nodes, heapMb: r.heapMb })),
    animsMax: animsSorted.length ? animsSorted[0].anims : null,
    animsLeader: animsSorted.length ? `${animsSorted[0].id}:${animsSorted[0].source}` : null,
    loadMax: loadSorted.length ? loadSorted[0].load : null,
    loadLeader: loadSorted.length ? `${loadSorted[0].id}:${loadSorted[0].source}` : null,
    nodesMax: rows.reduce((mx, r) => Math.max(mx, r.nodes || 0), 0) || null,
    topActions: (m.actions || []).slice(0, TOP_ROWS),
    topCost: (m.cost || []).slice(0, TOP_ROWS),
    noisy: (m.widgets || []).slice(0, TOP_ROWS)
  };
}