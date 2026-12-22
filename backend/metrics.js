// ФАЙЛ: backend/metrics.js
/* ФАЙЛ: backend/metrics.js — v2
* МЕТРИКИ ШИНЫ И ПРОЦЕССА.
*
* НОВОЕ В v2 (фаза 1 наблюдения):
*  • АТРИБУЦИЯ ДОСТАВОК. outbound() принимает метку кадра (действие или событие).
*    Раньше мы знали «кто шумит» (byWidget, входящие), но не знали, КАКОЕ действие
*    стоит дороже всех по исходящим. Теперь byActionOut отвечает на этот вопрос:
*    одно действие виджета × 18 клиентов = 18 доставок, и они видны по имени.
*  • cost() — таблица «действие → входящие / доставки / усиление». Это прямой
*    аргумент для адресной телеметрии: видно, что *_STATE даёт основную массу.
*  • uptimeSec больше не содержит бессмысленного `startedAt / 1`.
*
* СОХРАНЕНО ИЗ v1: кольцевой буфер 60 с, окно скорости 10 с, один таймер 1 с,
* инкременты целых без аллокаций в горячем пути, snapshot() только по запросу.
*
* Модуль ничего не решает и не меняет: только наблюдает. Ноль побочных эффектов
* на конфиг, сцены, очередь и плеер.
*/
const os = require('os');

const WINDOW_SEC = 60;      // глубина истории для графика и пиков
const RATE_SEC = 10;        // окно для «мгновенной» скорости
const TICK_MS = 1000;
const TOP_ACTIONS = 12;
const TOP_WIDGETS = 12;
const TOP_EVENTS = 10;
const TOP_COST = 12;

function emptySlot() {
  return { t: 0, in: 0, out: 0, act: 0, bi: 0, bo: 0 };
}

const state = {
  startedAt: Date.now(),
  cursor: 0,
  slots: Array.from({ length: WINDOW_SEC }, emptySlot),
  totals: {
    in: 0, out: 0, act: 0, broadcasts: 0,
    bytesIn: 0, bytesOut: 0, configWrites: 0, hellos: 0, malformed: 0
  },
  byEvent: new Map(),
  byAction: new Map(),
  byActionOut: new Map(),
  byWidget: new Map(),
  peak: { in: 0, out: 0, cpu: 0 },
  cpu: { pct: 0, usage: process.cpuUsage(), at: Date.now() },
  mem: { rssMb: 0, heapMb: 0 },
  cores: 1
};

try { state.cores = Math.max(1, os.cpus().length); } catch (e) { state.cores = 1; }

let timer = null;

function bump(map, key, n = 1) {
  if (!key) return;
  map.set(key, (map.get(key) || 0) + n);
}

function slot() { return state.slots[state.cursor]; }

/* ------------------------------------------------------------ регистрация */

/** Входящий кадр. widget может быть неизвестен (клиент ещё не поздоровался). */
function inbound({ event, action, widget, bytes } = {}) {
  const s = slot();
  state.totals.in++; s.in++;
  const size = Number(bytes) || 0;
  state.totals.bytesIn += size; s.bi += size;
  bump(state.byEvent, event || 'UNKNOWN');
  if (event === 'WIDGET_HELLO') state.totals.hellos++;
  if (action) {
    state.totals.act++; s.act++;
    bump(state.byAction, action);
  }
  if (widget) {
    const w = state.byWidget.get(widget) || { in: 0, act: 0 };
    w.in++;
    if (action) w.act++;
    state.byWidget.set(widget, w);
  }
}

/**
* Исходящие доставки.
* @param {number} frames сколько сокетов реально получили кадр
* @param {number} bytes размер кадра
* @param {string} [label] метка атрибуции: действие (WIDGET_ACTION.action) или событие
*/
function outbound(frames, bytes, label) {
  const n = Number(frames) || 0;
  if (n <= 0) return;
  const s = slot();
  state.totals.out += n; s.out += n;
  const size = (Number(bytes) || 0) * n;
  state.totals.bytesOut += size; s.bo += size;
  if (label) bump(state.byActionOut, String(label), n);
}

function broadcastCalled() { state.totals.broadcasts++; }
function configWrite() { state.totals.configWrites++; }
function malformed() { state.totals.malformed++; }

/* ------------------------------------------------------------------- тик */

function tick() {
  // Пики считаем по только что закрытой секунде.
  const closed = slot();
  if (closed.in > state.peak.in) state.peak.in = closed.in;
  if (closed.out > state.peak.out) state.peak.out = closed.out;

  state.cursor = (state.cursor + 1) % WINDOW_SEC;
  state.slots[state.cursor] = emptySlot();
  state.slots[state.cursor].t = Date.now();

  // CPU процесса: доля одного ядра за интервал (может быть >100% на многопоточных участках).
  try {
    const now = Date.now();
    const usage = process.cpuUsage();
    const wallSec = Math.max(0.001, (now - state.cpu.at) / 1000);
    const micros = (usage.user - state.cpu.usage.user) + (usage.system - state.cpu.usage.system);
    const pct = Math.max(0, (micros / 1e6) / wallSec * 100);
    state.cpu = { pct, usage, at: now };
    if (pct > state.peak.cpu) state.peak.cpu = pct;

    const m = process.memoryUsage();
    state.mem = {
      rssMb: Math.round(m.rss / 1048576 * 10) / 10,
      heapMb: Math.round(m.heapUsed / 1048576 * 10) / 10
    };
  } catch (e) { /* метрики не имеют права ронять процесс */ }
}

function start() {
  if (timer) return;
  state.slots[state.cursor].t = Date.now();
  timer = setInterval(tick, TICK_MS);
  if (timer.unref) timer.unref();
  console.log(`[Metrics] Сбор метрик запущен: окно ${WINDOW_SEC} с, ядер ${state.cores}, атрибуция доставок включена`);
}

function stop() {
  if (timer) { clearInterval(timer); timer = null; }
}

function reset() {
  state.startedAt = Date.now();
  state.cursor = 0;
  state.slots = Array.from({ length: WINDOW_SEC }, emptySlot);
  state.slots[0].t = Date.now();
  state.totals = {
    in: 0, out: 0, act: 0, broadcasts: 0,
    bytesIn: 0, bytesOut: 0, configWrites: 0, hellos: 0, malformed: 0
  };
  state.byEvent.clear();
  state.byAction.clear();
  state.byActionOut.clear();
  state.byWidget.clear();
  state.peak = { in: 0, out: 0, cpu: 0 };
  console.log('[Metrics] Счётчики сброшены оператором');
}

/* --------------------------------------------------------------- снимок */

function topOf(map, limit) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([k, v]) => [k, v]);
}

/**
* Стоимость действий: deliveries / inbound.
* ratio === null означает «входящих с таким именем не было» — это служебная
* рассылка сервера (CONFIG_UPDATED, WIDGET_ROSTER и т.п.), а не команда виджета.
*/
function costTable() {
  return [...state.byActionOut.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP_COST)
    .map(([name, out]) => {
      const inc = state.byAction.get(name) || 0;
      return [name, inc, out, inc > 0 ? Math.round((out / inc) * 10) / 10 : null];
    });
}

/** Хронологический ряд (от старого к новому), пустые будущие слоты отброшены. */
function series() {
  const out = { step: 1, count: 0, t0: 0, in: [], out: [], act: [] };
  for (let i = 1; i <= WINDOW_SEC; i++) {
    const s = state.slots[(state.cursor + i) % WINDOW_SEC];
    if (!s || !s.t) continue;
    if (!out.t0) out.t0 = s.t;
    out.in.push(s.in);
    out.out.push(s.out);
    out.act.push(s.act);
    out.count++;
  }
  return out;
}

function rates() {
  // Средняя за последние RATE_SEC заполненных секунд (без текущего неполного).
  const vals = [];
  for (let i = 1; i <= RATE_SEC; i++) {
    const s = state.slots[(state.cursor - i + WINDOW_SEC * 2) % WINDOW_SEC];
    if (s && s.t) vals.push(s);
  }
  const n = vals.length || 1;
  const sum = vals.reduce((a, s) => ({
    in: a.in + s.in, out: a.out + s.out, act: a.act + s.act,
    bi: a.bi + s.bi, bo: a.bo + s.bo
  }), { in: 0, out: 0, act: 0, bi: 0, bo: 0 });
  const round = (v) => Math.round(v * 10) / 10;
  return {
    in: round(sum.in / n),
    out: round(sum.out / n),
    act: round(sum.act / n),
    amp: sum.act > 0 ? round(sum.out / sum.act) : 0,
    kbpsIn: round(sum.bi / n / 1024),
    kbpsOut: round(sum.bo / n / 1024)
  };
}

function snapshot() {
  const t = state.totals;
  return {
    ok: true,
    uptimeSec: Math.max(0, Math.round((Date.now() - state.startedAt) / 1000)),
    windowSec: WINDOW_SEC,
    rateSec: RATE_SEC,
    cores: state.cores,
    totals: {
      in: t.in, out: t.out, act: t.act, broadcasts: t.broadcasts,
      bytesIn: t.bytesIn, bytesOut: t.bytesOut,
      configWrites: t.configWrites, hellos: t.hellos, malformed: t.malformed
    },
    rate: rates(),
    peak: { in: state.peak.in, out: state.peak.out, cpu: Math.round(state.peak.cpu * 10) / 10 },
    cpu: { pct: Math.round(state.cpu.pct * 10) / 10, peak: Math.round(state.peak.cpu * 10) / 10 },
    mem: { ...state.mem },
    events: topOf(state.byEvent, TOP_EVENTS),
    actions: topOf(state.byAction, TOP_ACTIONS),
    actionsOut: topOf(state.byActionOut, TOP_ACTIONS),
    cost: costTable(),
    widgets: [...state.byWidget.entries()]
      .sort((a, b) => b[1].in - a[1].in)
      .slice(0, TOP_WIDGETS)
      .map(([id, v]) => [id, v.in, v.act]),
    series: series()
  };
}

start();

module.exports = { inbound, outbound, broadcastCalled, configWrite, malformed, snapshot, reset, start, stop };