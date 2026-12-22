// ФАЙЛ: js/views/perf/probes.js
/* ФАЙЛ: js/views/perf/probes.js — v1
* АГРЕГАЦИЯ ЗОНДА ВИДЖЕТОВ. Без DOM.
*
* Принимает телеметрию шины (*_STATE с полем perf), хранит последнее значение
* по ключу «виджет:источник», отдаёт свежие строки для таблицы и полный
* свежий срез для накопления в замере.
*
* Важно: rows() — витрина (сортировка + лимит PROBE_ROWS),
* fresh() — ВСЕ свежие записи без лимита: замер обязан учитывать каждый виджет,
* а не только верхушку таблицы.
*/
import { TELEMETRY_RE, REQUEST_RE, PROBE_TTL, PROBE_ROWS } from './constants.js';

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

export function createProbes() {
  const map = new Map();
  let supported = null;

  /** Приём кадра шины. true — кадр был телеметрией с зондом. */
  function ingest(action, payload) {
    const a = String(action || '');
    if (!TELEMETRY_RE.test(a) || REQUEST_RE.test(a) || !payload) return false;
    const perf = payload.perf;
    if (!perf || typeof perf !== 'object') return false;

    const id = a.replace(/_STATE$/, '').toLowerCase();
    const source = payload.source === 'obs' ? 'obs' : 'preview';
    map.set(`${id}:${source}`, {
      id,
      source,
      load: num(perf.load),
      tasks: num(perf.tasks),
      maxTask: num(perf.maxTask),
      anims: num(perf.anims),
      nodes: num(perf.nodes),
      heapMb: num(perf.heapMb),
      hidden: Boolean(perf.hidden),
      ts: Number(payload.ts) || Date.now()
    });
    if (supported === null) supported = perf.load !== null && perf.load !== undefined;
    return true;
  }

  /** Все свежие записи (для накопления замера). */
  function fresh(now = Date.now()) {
    const out = [];
    map.forEach((p, key) => {
      if (now - p.ts > PROBE_TTL) return;
      out.push({ key, ...p });
    });
    return out;
  }

  /** Витрина: свежие, сортировка по нагрузке → анимациям, лимит строк. */
  function rows(now = Date.now()) {
    const list = fresh(now).map(p => ({ ...p, stale: now - p.ts > PROBE_TTL / 2 }));
    list.sort((a, b) => {
      const la = a.load === null ? -1 : a.load;
      const lb = b.load === null ? -1 : b.load;
      if (lb !== la) return lb - la;
      return (b.anims || 0) - (a.anims || 0);
    });
    return list.slice(0, PROBE_ROWS);
  }

  return {
    ingest,
    fresh,
    rows,
    get supported() { return supported; },
    get size() { return map.size; }
  };
}