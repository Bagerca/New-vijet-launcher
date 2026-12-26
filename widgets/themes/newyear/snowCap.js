// ФАЙЛ: widgets/themes/newyear/snowCap.js
/* ФАЙЛ: widgets/themes/newyear/snowCap.js — v1
 * ЕДИНЫЙ ГЕНЕРАТОР СНЕЖНОЙ ШАПКИ ДЛЯ КАПСУЛ.
 *
 * ЗАЧЕМ ОДИН МОДУЛЬ: шапка стоит на трёх виджетах (таймер, шкала цели,
 * ротатор соцсетей). Раньше каждая рисовала свой контур, и обе реализации
 * имели один и тот же дефект.
 *
 * ЧТО ИСПРАВЛЕНО — «СНЕГ НА УГЛАХ ИМЕЕТ ПРОСВЕТЫ»:
 *   Нижняя граница шапки была ПРЯМОЙ линией, заходящей на капсулу на пару
 *   пикселей. Но у капсулы скруглённые углы: её верхняя кромка у угла
 *   уходит вниз на весь радиус. Прямая линия снега не доставала до этой
 *   дуги — между снегом и стеклом оставался тёмный клин, а боковой язык
 *   висел отдельно от шапки, отделённый просветом.
 *
 *   Теперь нижняя граница ПОВТОРЯЕТ форму капсулы: прямая по центру,
 *   затем квадратичная дуга вокруг каждого угла, гарантированно лежащая
 *   НИЖЕ настоящей кромки стекла, и только потом язык,inner-край которого
 *   заходит на 2px внутрь капсулы. Зазор невозможен геометрически.
 *
 *   Второй дефект того же кадра — «игла» сверху: последний бугор мог
 *   получить ширину в 1px при полной высоте. Теперь число бугорков
 *   считается от ширины, ширина у всех одинаковая, а органика достигается
 *   высотой вершины и сдвигом контрольной точки — тонких пиков не бывает.
 *
 * Модуль чистый: возвращает строку SVG и метрики, DOM не трогает.
 */
import { mulberry32, f1, f2 } from './svg.js';

/**
 * @param {object} s  спека шапки (ширина, радиус капсулы, вылеты, бугорки, палитра)
 * @returns {{svg:string, width:number, height:number, top:number, left:number,
 *            crown:{xL:number,xR:number,base:number,peakMin:number,peakMax:number}}}
 */
export function capSvg(s) {
  const pw = Math.max(60, Number(s.width) || 280);
  const o = Math.max(4, Number(s.over) || 9);
  const base = Math.max(10, Number(s.rise) || 20);
  const d = Math.max(2, Number(s.dip) || 5);
  const tail = Math.max(4, Number(s.tail) || 9);
  // Радиус не может превышать половину ширины — иначе дуги вывернутся.
  const r = Math.max(4, Math.min(Number(s.radius) || 18, pw / 2 - 6));

  const W = pw + o * 2;
  const L = o;
  const R = o + pw;
  const tipY = base + r + tail + 4;
  const H = tipY + 2;

  const rnd = mulberry32(Number(s.seed) || 20261226);
  const peakMin = Number(s.peakMin) || 10;
  const peakMax = Number(s.peakMax) || 17;
  const valleyMin = Number(s.valleyMin) || 3;
  const valleyMax = Number(s.valleyMax) || 6;

  const xL = L + r * 0.5;
  const xR = R - r * 0.5;
  const cornerCtrl = base - r * 0.62;
  const edgeY = base - 2;
  const wrapY = base + r + d;

  /* ---- вершина: равные по ширине бугорки, органика высотой и сдвигом ---- */
  const span = Math.max(24, xR - xL);
  const avg = ((Number(s.bumpMin) || 18) + (Number(s.bumpMax) || 26)) / 2;
  const count = Math.max(4, Math.round(span / avg));
  const bw = span / count;
  let crown = '';
  for (let i = 0; i < count; i++) {
    const x0 = xL + i * bw;
    const x1 = xL + (i + 1) * bw;
    const cx = x0 + bw * (0.34 + rnd() * 0.32);
    const peak = base - (peakMin + rnd() * (peakMax - peakMin));
    const ny = i === count - 1
      ? base - 5
      : base - (valleyMin + rnd() * (valleyMax - valleyMin));
    crown += ` Q ${f1(cx)} ${f1(peak)} ${f1(x1)} ${f1(ny)}`;
  }

  /* ---- нижняя линия: лёгкая волна строго между углами ---- */
  const floorL = L + r;
  const floorR = R - r;
  const steps = 4;
  const fw = (floorR - floorL) / steps;
  let floor = '';
  for (let i = 0; i < steps; i++) {
    const x0 = floorR - i * fw;
    const x1 = floorR - (i + 1) * fw;
    const dy = base + d + (rnd() - 0.5) * 2.2;
    floor += ` Q ${f1((x0 + x1) / 2)} ${f1(dy)} ${f1(x1)} ${f1(base + d)}`;
  }

  /* ---- замкнутый контур: верх → правый язык → обход угла → низ → левый язык ----
   * Дуги углов (Q) намеренно проходят НИЖЕ настоящей кромки капсулы,
   * а языки заходят на 2px внутрь стекла — просвет исключён. */
  const path =
    `M ${f1(L - o)} ${f1(base + r + tail)}` +
    ` L ${f1(L - o)} ${f1(edgeY)}` +
    ` Q ${f1(L - o)} ${f1(cornerCtrl)} ${f1(xL)} ${f1(base - 5)}` +
    crown +
    ` Q ${f1(R + o)} ${f1(cornerCtrl)} ${f1(R + o)} ${f1(edgeY)}` +
    ` L ${f1(R + o)} ${f1(base + r + tail)}` +
    ` Q ${f1(R + o)} ${f1(tipY)} ${f1(R + o - 6)} ${f1(tipY)}` +
    ` Q ${f1(R - 2)} ${f1(tipY)} ${f1(R - 2)} ${f1(base + r + tail)}` +
    ` L ${f1(R - 2)} ${f1(wrapY)}` +
    ` Q ${f1(R - r * 0.45)} ${f1(wrapY)} ${f1(floorR)} ${f1(base + d)}` +
    floor +
    ` Q ${f1(L + r * 0.45)} ${f1(wrapY)} ${f1(L + 2)} ${f1(wrapY)}` +
    ` L ${f1(L + 2)} ${f1(base + r + tail)}` +
    ` Q ${f1(L + 2)} ${f1(tipY)} ${f1(L - 4)} ${f1(tipY)}` +
    ` Q ${f1(L - o)} ${f1(tipY)} ${f1(L - o)} ${f1(base + r + tail)} Z`;

  /* ---- иней: статичные точки на гребне и на обходах углов ---- */
  let frost = '';
  const n = Math.max(0, Number(s.frost) || 6);
  for (let i = 0; i < n; i++) {
    const fx = xL + 4 + rnd() * Math.max(1, span - 8);
    const fy = base - 5 - rnd() * Math.max(2, peakMax - 6);
    const cold = i % 3 === 0;
    frost += `<circle cx="${f1(fx)}" cy="${f1(fy)}" r="${f2(0.7 + rnd() * 0.8)}" fill="${cold ? s.shade : '#ffffff'}" opacity="${cold ? '0.5' : '0.95'}"/>`;
  }
  [L + r * 0.3, R - r * 0.3].forEach((fx, i) => {
    frost += `<circle cx="${f1(fx)}" cy="${f1(base - 3 - i)}" r="0.9" fill="#ffffff" opacity="0.85"/>`;
  });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false">
<defs><linearGradient id="nysc" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="${s.color}"/><stop offset="0.55" stop-color="${s.mid}"/><stop offset="1" stop-color="${s.bottom}"/>
</linearGradient></defs>
<path d="${path}" transform="translate(1.4 2.4)" fill="${s.shade}" opacity="0.45"/>
<path d="${path}" fill="url(#nysc)"/>
${frost}
</svg>`;

  return {
    svg,
    width: W,
    height: H,
    top: -base,
    left: -o,
    crown: { xL, xR, base, peakMin, peakMax }
  };
}