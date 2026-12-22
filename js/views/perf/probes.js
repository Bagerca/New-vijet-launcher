// ФАЙЛ: js/views/perf/probes.js
/* ФАЙЛ: js/views/perf/probes.js — v3
* АГРЕГАЦИЯ ЗОНДА ВИДЖЕТОВ. Без DOM.
*
* НОВОЕ В v3:
*  • rows() больше НЕ режет выборку до PROBE_ROWS. Прежний лимит прятал именно
*    спящие виджеты (сортировка «бодрствующие выше»), и счётчик «N спят» считал
*    только показанные строки — на сцене «Игра» он показывал «0 спят», хотя
*    трое спали. Теперь витрина получает ВСЕ свежие записи, а ограничение
*    показа — забота панели, где оно управляется пользователем.
*  • История на виджет (кольцо из 48 снимков) для спарклайнов в карточке.
*  • stats() — totals по ВСЕМ свежим пробам, а не по витрине.
*
* СОХРАНЕНО: ingest() принимает только телеметрию *_STATE (не *_REQUEST_STATE),
* fresh() отдаёт все свежие записи для накопления замера, supported определяется
* по первому же кадру.
*/
import { TELEMETRY_RE, REQUEST_RE, PROBE_TTL } from './constants.js';

const HISTORY_MAX = 48;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

export function createProbes() {
  const map = new Map();
  const hist = new Map();
  let supported = null;

  function pushHistory(key, p) {
    let arr = hist.get(key);
    if (!arr) { arr = []; hist.set(key, arr); }
    const last = arr[arr.length - 1];
    if (last && last.ts === p.ts) return;
    arr.push({ ts: p.ts, load: p.load, anims: p.anims, nodes: p.nodes, heapMb: p.heapMb, asleep: p.asleep });
    if (arr.length > HISTORY_MAX) arr.shift();
  }

  /** Приём кадра шины. true — кадр был телеметрией с зондом. */
  function ingest(action, payload) {
    const a = String(action || '');
    if (!TELEMETRY_RE.test(a) || REQUEST_RE.test(a) || !payload) return false;
    const perf = payload.perf;
    if (!perf || typeof perf !== 'object') return false;

    const id = a.replace(/_STATE$/, '').toLowerCase();
    const source = payload.source === 'obs' ? 'obs' : 'preview';
    const key = `${id}:${source}`;
    const entry = {
      id,
      source,
      load: num(perf.load),
      tasks: num(perf.tasks),
      maxTask: num(perf.maxTask),
      anims: num(perf.anims),
      animsTotal: num(perf.animsTotal),
      nodes: num(perf.nodes),
      heapMb: num(perf.heapMb),
      hidden: Boolean(perf.hidden),
      asleep: Boolean(perf.asleep),
      win: num(perf.win),
      ts: Number(payload.ts) || Date.now()
    };
    map.set(key, entry);
    pushHistory(key, entry);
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

  /** Витрина: ВСЕ свежие записи. Порядок — бодрствующие выше, затем нагрузка. */
  function rows(now = Date.now()) {
    const list = fresh(now).map(p => ({ ...p, stale: now - p.ts > PROBE_TTL / 2, age: now - p.ts }));
    list.sort((a, b) => {
      if (a.asleep !== b.asleep) return a.asleep ? 1 : -1;
      const la = a.load === null ? -1 : a.load;
      const lb = b.load === null ? -1 : b.load;
      if (lb !== la) return lb - la;
      return (b.anims || 0) - (a.anims || 0);
    });
    return list;
  }

  function stats(now = Date.now()) {
    const list = fresh(now);
    const s = {
      total: list.length, awake: 0, asleep: 0, stale: 0,
      anims: 0, animsTotal: 0, nodes: 0, heapMb: 0,
      loadMax: 0, loadKnown: false, obs: 0, preview: 0
    };
    for (const p of list) {
      if (p.asleep) s.asleep++; else s.awake++;
      if (now - p.ts > PROBE_TTL / 2) s.stale++;
      if (p.source === 'obs') s.obs++; else s.preview++;
      s.anims += p.anims || 0;
      s.animsTotal += p.animsTotal || 0;
      s.nodes += p.nodes || 0;
      s.heapMb += p.heapMb || 0;
      if (p.load !== null) { s.loadKnown = true; s.loadMax = Math.max(s.loadMax, p.load); }
    }
    s.heapMb = Math.round(s.heapMb * 10) / 10;
    return s;
  }

  function historyOf(key) { return hist.get(String(key || '')) || []; }

  return {
    ingest, fresh, rows, stats, historyOf,
    get supported() { return supported; },
    get size() { return map.size; }
  };
}