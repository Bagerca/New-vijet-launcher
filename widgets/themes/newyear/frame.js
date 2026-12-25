// ФАЙЛ: widgets/themes/newyear/frame.js
/* ФАЙЛ: widgets/themes/newyear/frame.js — v6
 * НОВОГОДНИЙ ДЕКОР РАМКИ ВЕБКИ: снежная шапка, хвойная мишура по кромкам,
 * витая гирлянда и УГЛОВЫЕ КОМПОЗИЦИИ (веер лап + бант + шары + ягоды).
 *
 * ЖИВЁТ ТОЛЬКО ЗДЕСЬ. В widgets/frame/index.html, script.js и style.css
 * нет ни строчки про Новый год — рантайм монтирует расширение через
 * generic decor-механизм (widgets/shared/core/decor.js).
 *
 * НОВОЕ В v6 — ОБЩИЕ ПРИМИТИВЫ ВЫНЕСЕНЫ В svg.js:
 *   mulberry32, f1, f2, rad и spark теперь одна копия на тему: их использует
 *   и новый модуль шапок капсул (pills.js). Геометрия и визуал не изменились —
 *   это чистое устранение дублирования, поведение 1:1 с v5.
 *
 * СОХРАНЕНО ИЗ v5 — ПУШИСТАЯ МИШУРА:
 *   • подшёрсток широкими полупрозрачными штрихами (без SVG-фильтров);
 *   • нити завиты: S-образный изгиб (два Q) + крючок на конце;
 *   • четыре слоя глубины по layerMix, золотая канитель ~12%, иней на кончиках;
 *   • витой канат: базовый штрих + светлый пунктир;
 *   • плотность / длина / веер / зоны — из данных (decor.js).
 *
 * ПРОИЗВОДИТЕЛЬНОСТЬ: геометрия строится один раз детерминированным PRNG,
 * дальше работает только CSS (opacity/transform) — ни одного JS-таймера.
 * prefers-reduced-motion → статичное свечение (frame.css).
 */
import { NEWYEAR_ID, NEWYEAR_FRAME_DECOR } from '../../../data/themes/newyear.js';
import { mulberry32, f1, f2, rad, spark } from './svg.js';

const ROOT_ID = 'ny-decor';
const CSS_ID = 'ny-decor-css';
const HOST_ID = 'webcam-container';
const LOG = '[NewYear:frame]';

/* ------------------------------------------------------------- утилиты */
function rgbOf(hex) {
  const h = String(hex || '#000000').replace('#', '');
  const s = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  return {
    r: parseInt(s.slice(0, 2), 16) || 0,
    g: parseInt(s.slice(2, 4), 16) || 0,
    b: parseInt(s.slice(4, 6), 16) || 0
  };
}

function toHex(r, g, b) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function lighten(hex, t) {
  const c = rgbOf(hex);
  return toHex(c.r + (255 - c.r) * t, c.g + (255 - c.g) * t, c.b + (255 - c.b) * t);
}

function darken(hex, t) {
  const c = rgbOf(hex);
  return toHex(c.r * (1 - t), c.g * (1 - t), c.b * (1 - t));
}

/** Стекло колбы + ореол. Префикс уникален для каждого SVG. */
function glassDefs(prefix, colors) {
  return colors.map((c, i) => `
<radialGradient id="${prefix}glass-${i}" cx="34%" cy="30%" r="78%">
<stop offset="0%" stop-color="${lighten(c, 0.72)}"/>
<stop offset="42%" stop-color="${lighten(c, 0.18)}"/>
<stop offset="82%" stop-color="${c}"/>
<stop offset="100%" stop-color="${darken(c, 0.42)}"/>
</radialGradient>
<radialGradient id="${prefix}halo-${i}" cx="50%" cy="50%" r="50%">
<stop offset="0%" stop-color="${lighten(c, 0.35)}" stop-opacity="0.95"/>
<stop offset="42%" stop-color="${c}" stop-opacity="0.42"/>
<stop offset="100%" stop-color="${c}" stop-opacity="0"/>
</radialGradient>`).join('');
}

/** Лента банта и золотой узел. */
function ribbonDefs(prefix, red, gold) {
  return `
<linearGradient id="${prefix}ribbon" x1="0" y1="0" x2="0" y2="1">
<stop offset="0%" stop-color="${lighten(red, 0.42)}"/>
<stop offset="46%" stop-color="${red}"/>
<stop offset="100%" stop-color="${darken(red, 0.42)}"/>
</linearGradient>
<linearGradient id="${prefix}knot" x1="0" y1="0" x2="1" y2="1">
<stop offset="0%" stop-color="${lighten(gold, 0.6)}"/>
<stop offset="50%" stop-color="${gold}"/>
<stop offset="100%" stop-color="${darken(gold, 0.4)}"/>
</linearGradient>`;
}

/* ------------------------------------------------------- угловая композиция */
/**
 * Композиция левого верхнего угла в координатах холста гирлянды.
 * Правый угол — тот же markup внутри зеркального <g>, поэтому композиция
 * строго симметрична, а фазы анимаций разводятся параметром delay.
 */
function cornerMarkup(g, greens, prefix, delay) {
  const X = (x) => x + g.pad;
  const Y = (y) => y - g.top;
  const c = g.cornerCenter;
  const r = g.cornerRadius;
  const k = g.corner;
  const rnd = mulberry32(90210);
  const knotX = c - r * Math.SQRT1_2;
  const knotY = knotX;

  /* Веер хвойных лап по дуге угла — закрывает стык провода и мишуры. */
  const fir = [];
  const [a0, a1] = k.firArc;
  for (let i = 0; i < k.firCount; i++) {
    const base = rad(a0 + (i / Math.max(1, k.firCount - 1)) * (a1 - a0));
    for (let n = 0; n < 2; n++) {
      const a = base + (rnd() - 0.5) * 0.17;
      const px = c + Math.cos(a) * r;
      const py = c + Math.sin(a) * r;
      const len = k.firLength[0] + rnd() * (k.firLength[1] - k.firLength[0]);
      const ex = px + Math.cos(a) * len;
      const ey = py + Math.sin(a) * len + 3;
      const mx = px + Math.cos(a) * len * 0.5 + (rnd() - 0.5) * 6;
      const my = py + Math.sin(a) * len * 0.5 + (rnd() - 0.5) * 6;
      const col = greens[Math.floor(rnd() * greens.length)];
      fir.push(`<path d="M ${f1(X(px))} ${f1(Y(py))} Q ${f1(X(mx))} ${f1(Y(my))} ${f1(X(ex))} ${f1(Y(ey))}" stroke="${col}" stroke-width="${f2(0.9 + rnd() * 1.7)}" opacity="${f2(0.55 + rnd() * 0.45)}"/>`);
    }
  }

  /* Ягоды на дуге. */
  let berries = '';
  for (let i = 0; i < k.berries; i++) {
    const a = rad(a0 + rnd() * (a1 - a0));
    const rr = r + 3 + rnd() * 7;
    const bx = c + Math.cos(a) * rr;
    const by = c + Math.sin(a) * rr;
    const br = 2.4 + rnd() * 1.1;
    berries += `<circle cx="${f1(X(bx))}" cy="${f1(Y(by))}" r="${f2(br)}" fill="${g.colors[0]}"/><circle cx="${f1(X(bx - br * 0.3))}" cy="${f1(Y(by - br * 0.34))}" r="${f2(br * 0.32)}" fill="#ffffff" opacity="0.6"/>`;
  }

  /* Бант: две петли, две ленты с V-образным срезом, золотой узел. */
  const s = k.scale;
  const light = lighten(g.colors[0], 0.5);
  const bow = `
<g transform="translate(${f1(X(knotX))} ${f1(Y(knotY))}) rotate(-45) scale(${f2(s)})">
<g class="ny-bow-sway" style="--d:${delay}s;--dur:${k.swaySeconds}s">
<path d="M -3 4 C -13 16 -19 30 -15 42 L -9 38 L -5 46 C -6 30 -1 16 3 5 Z" fill="url(#${prefix}ribbon)"/>
<path d="M 3 4 C 13 16 19 30 15 42 L 9 38 L 5 46 C 6 30 1 16 -3 5 Z" fill="url(#${prefix}ribbon)"/>
<path d="M 0 0 C -14 -20 -34 -20 -34 -6 C -34 6 -14 6 0 0 Z" fill="url(#${prefix}ribbon)"/>
<path d="M 0 0 C 14 -20 34 -20 34 -6 C 34 6 14 6 0 0 Z" fill="url(#${prefix}ribbon)"/>
<path d="M -6 -2 C -16 -12 -27 -12 -28 -6 C -27 -1 -16 -1 -6 -2 Z" fill="${light}" opacity="0.38"/>
<path d="M 6 -2 C 16 -12 27 -12 28 -6 C 27 -1 16 -1 6 -2 Z" fill="${light}" opacity="0.38"/>
<ellipse rx="7.5" ry="6.5" fill="url(#${prefix}knot)"/>
<ellipse cx="-2" cy="-2" rx="2.6" ry="1.8" fill="#ffffff" opacity="0.55"/>
</g>
</g>`;

  /* Шары на вертикальных шнурах — качаются от точки крепления. */
  const baubles = k.baubles.map((b, i) => {
    const ci = Math.max(0, g.colors.indexOf(b.color));
    const capY = b.y1 - b.r - 5;
    return `
<g class="ny-corner-bauble" style="--d:${(Number(delay) - i * 1.3).toFixed(2)}s;--dur:${k.swaySeconds}s">
<line x1="${f1(X(b.x))}" y1="${f1(Y(b.y0))}" x2="${f1(X(b.x))}" y2="${f1(Y(capY + 5))}" stroke="${g.wire}" stroke-width="1.5"/>
<rect x="${f1(X(b.x - 3))}" y="${f1(Y(capY))}" width="6" height="6" rx="1.6" fill="${g.capColor}"/>
<rect x="${f1(X(b.x - 3))}" y="${f1(Y(capY))}" width="6" height="2" rx="1" fill="${g.capHi}"/>
<circle class="ny-bhalo" cx="${f1(X(b.x))}" cy="${f1(Y(b.y1))}" r="${f1(b.r * 1.9)}" fill="url(#${prefix}halo-${ci})"/>
<circle cx="${f1(X(b.x))}" cy="${f1(Y(b.y1))}" r="${f1(b.r)}" fill="url(#${prefix}glass-${ci})"/>
<ellipse cx="${f1(X(b.x - b.r * 0.34))}" cy="${f1(Y(b.y1 - b.r * 0.4))}" rx="${f1(b.r * 0.3)}" ry="${f1(b.r * 0.19)}" fill="#ffffff" opacity="0.65"/>
</g>`;
  }).join('');

  let sparks = '';
  for (let i = 0; i < k.sparkles; i++) {
    const a = rad(a0 + rnd() * (a1 - a0));
    const rr = r + 12 + rnd() * 16;
    sparks += spark(X(c + Math.cos(a) * rr), Y(c + Math.sin(a) * rr), (Number(delay) - rnd() * 2.8).toFixed(2), 2.8, 0.8 + rnd() * 0.5);
  }

  return `
<g class="ny-corner">
<g class="ny-fringe" fill="none" stroke-linecap="round" style="--d:${delay}s;--dur:${NEWYEAR_FRAME_DECOR.tinsel.shimmerSeconds}s">${fir.join('')}</g>
${berries}${baubles}${bow}${sparks}
</g>`;
}

/* ------------------------------------------------------------- гирлянда */
function quadAngle(x0, x1, ay, sag, t) {
  const cx = (x0 + x1) / 2;
  const dx = 2 * (1 - t) * (cx - x0) + 2 * t * (x1 - cx);
  const dy = 2 * (1 - t) * (sag - ay) + 2 * t * (ay - sag);
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

function garlandSvg(g, tinsel) {
  const W = g.width;
  const VW = W + g.pad * 2;
  const VH = g.height;
  const X = (x) => x + g.pad;
  const Y = (y) => y - g.top;
  const prefix = 'nyg-';
  const c = g.cornerCenter;
  const r = g.cornerRadius;
  const ay = -g.top + c - r;          // верхний провод идёт по середине кромки
  const leftX = c - r;
  const rightX = W - c + r;
  const topStart = c;
  const topEnd = W - c;
  const spanW = (topEnd - topStart) / g.spans;
  const greens = tinsel.mid.concat(tinsel.hi);
  const defs = glassDefs(prefix, g.colors) + ribbonDefs(prefix, g.colors[0], g.colors[1]);

  /* Провод: подъём по левой кромке → дуга вокруг угла → провисы → дуга → спуск. */
  let wire = `M ${f1(X(leftX))} ${f1(Y(g.sideDrop))}`;
  wire += ` L ${f1(X(leftX))} ${f1(Y(c))}`;
  wire += ` A ${r} ${r} 0 0 1 ${f1(X(topStart))} ${f1(ay)}`;
  for (let s = 0; s < g.spans; s++) {
    const x0 = topStart + s * spanW;
    const x1 = x0 + spanW;
    wire += ` Q ${f1(X(x0 + spanW / 2))} ${g.sag} ${f1(X(x1))} ${f1(ay)}`;
  }
  wire += ` A ${r} ${r} 0 0 1 ${f1(X(rightX))} ${f1(Y(c))}`;
  wire += ` L ${f1(X(rightX))} ${f1(Y(g.sideDrop))}`;

  let bulbs = '';
  let micro = '';
  let index = 0;
  for (let s = 0; s < g.spans; s++) {
    const x0 = topStart + s * spanW;
    const x1 = x0 + spanW;
    for (let j = 0; j < g.bulbsPerSpan; j++) {
      const t = (j + 1) / (g.bulbsPerSpan + 1);
      const px = X(x0 + spanW * t);
      const py = ay + 2 * (1 - t) * t * (g.sag - ay);
      const ang = quadAngle(x0, x1, ay, g.sag, t);
      const ci = index % g.colors.length;
      const color = g.colors[ci];
      const rr = g.bulbRadius;
      const cy = py + g.hang + rr;
      const delay = -(index * g.staggerSeconds).toFixed(2);
      bulbs += `
<g class="ny-bulb" style="--d:${delay}s;--dur:${g.blinkSeconds}s">
<line x1="${f1(px)}" y1="${f1(py + 5)}" x2="${f1(px)}" y2="${f1(cy - rr + 1)}" stroke="${g.wire}" stroke-width="1.5"/>
<g transform="translate(${f1(px)} ${f1(py)}) rotate(${f1(ang)})">
<rect x="-3.4" y="-1.5" width="6.8" height="7.5" rx="2.2" fill="${g.capColor}"/>
<rect x="-3.4" y="-1.5" width="6.8" height="2.4" rx="1.1" fill="${g.capHi}"/>
</g>
<circle class="ny-halo" cx="${f1(px)}" cy="${f1(cy)}" r="${g.haloRadius}" fill="url(#${prefix}halo-${ci})"/>
<circle cx="${f1(px)}" cy="${f1(cy)}" r="${rr}" fill="url(#${prefix}glass-${ci})"/>
<circle class="ny-lit" cx="${f1(px)}" cy="${f1(cy)}" r="${f1(rr * 0.74)}" fill="${lighten(color, 0.6)}"/>
<ellipse cx="${f1(px - rr * 0.33)}" cy="${f1(cy - rr * 0.4)}" rx="${f1(rr * 0.3)}" ry="${f1(rr * 0.19)}" fill="#ffffff" opacity="0.7"/>
</g>`;
      index++;
    }
    for (let m = 0; m < g.micro.perSpan; m++) {
      const t = (m + 0.5) / g.micro.perSpan;
      const px = X(x0 + spanW * t);
      const py = ay + 2 * (1 - t) * t * (g.sag - ay);
      const delay = -((s * g.micro.perSpan + m) * 0.21).toFixed(2);
      micro += `<circle class="ny-micro" style="--d:${delay}s;--dur:${g.micro.seconds}s" cx="${f1(px)}" cy="${f1(py + 2.6)}" r="${g.micro.radius}" fill="${g.micro.color}"/>`;
    }
  }

  /* Снежные комочки под проводом в точках крепления провисов. */
  let caps = '';
  for (let s = 0; s <= g.spans; s++) {
    caps += `<ellipse cx="${f1(X(topStart + s * spanW))}" cy="${f1(ay + 3)}" rx="8" ry="3.4" fill="#ffffff" opacity="0.9"/>`;
  }

  const left = cornerMarkup(g, greens, prefix, '0s');
  const right = cornerMarkup(g, greens, prefix, '-2.7s');

  return `
<svg class="ny-garland" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" width="${VW}" height="${VH}" aria-hidden="true" focusable="false">
<defs>${defs}</defs>
<path d="${wire}" fill="none" stroke="${g.wire}" stroke-width="4" stroke-linecap="round"/>
<path d="${wire}" fill="none" stroke="${g.wireHi}" stroke-width="1.3" stroke-linecap="round" stroke-dasharray="5 9" opacity="0.55"/>
${caps}${micro}${bulbs}
${left}
<g transform="translate(${VW} 0) scale(-1 1)">${right}</g>
</svg>`;
}

/* -------------------------------------------------------------- мишура */
/**
 * ПУШИСТАЯ МИШУРА.
 *
 * Слои снизу вверх: витой канат → пуховая подложка → тень → тёмная хвоя →
 * средняя → яркие волосы (зональный shimmer) → иней → бусины → шары → искры.
 *
 * Нить — S-образная кривая (два Q) с крючком на конце: первый контроль
 * гнёт в одну сторону, второй — в другую, крючок продолжает второй изгиб.
 * Перпендикуляр к нити = (cos a, -sin a), амплитуда завитка ~36% длины.
 *
 * Золотая канитель (foil) подмешивается в mid/hi слои детерминированно;
 * золотые волосы в hi попадают в зоны мерцания — канитель поблёскивает
 * вместе с волной. Иней садится на кончик крючка части ярких нитей.
 *
 * Все новые элементы СТАТИЧНЫ. Движение — прежние классы frame.css.
 */
function tinselSvg(t, side) {
  const W = t.width;
  const H = t.height;
  const prefix = side === 'l' ? 'nyl-' : 'nyr-';
  const rnd = mulberry32(side === 'l' ? 20261222 : 73312026);
  const colors = NEWYEAR_FRAME_DECOR.garland.colors;
  const defs = glassDefs(prefix, colors);
  const spineAt = (y) => t.spineX + Math.sin((y / H) * Math.PI * 2 + (side === 'l' ? 0 : 1.4)) * 4;

  /* Витой канат: та же волнистая ось, что и раньше. */
  let rope = `M ${f1(spineAt(0))} 0`;
  for (let i = 1; i <= 24; i++) {
    const y = (H / 24) * i;
    rope += ` L ${f1(spineAt(y))} ${f1(y)}`;
  }

  /* Данные пушистости. Отсутствующие секции мягко отключают фичу. */
  const mix = Array.isArray(t.layerMix) && t.layerMix.length ? t.layerMix : ['under', 'mid', 'hi'];
  const foil = Array.isArray(t.foil) && t.foil.length ? t.foil : null;
  const foilShare = foil ? (Number(t.foilShare) || 0) : 0;
  const frostShare = Number(t.frostShare) || 0;
  const frostColor = t.frost || '#ffffff';
  const downCfg = t.down || null;
  const deepPalette = t.deep || t.under;

  /* Толщина/плотность штриха по слою: тень толстая, яркий волос тонкий. */
  const LAYER_STYLE = {
    deep: { w: [2.8, 3.8], o: [0.85, 1] },
    under: { w: [2.2, 3.1], o: [0.8, 1] },
    mid: { w: [1.4, 2.2], o: [0.75, 1] },
    hi: { w: [0.55, 1.25], o: [0.7, 1] }
  };

  const down = [];
  const deep = [];
  const under = [];
  const mid = [];
  const frost = [];
  const zones = [];
  for (let z = 0; z < t.zones; z++) zones.push([]);

  for (let c = 0; c < t.clusters; c++) {
    const y = (c + 0.5) * (H / t.clusters);
    const x = spineAt(y);

    /* Подшёрсток: мягкий объём вокруг кисти, без blur-фильтров. */
    if (downCfg) {
      for (let d = 0; d < downCfg.perCluster; d++) {
        const a = ((rnd() - 0.5) * 2 * t.fan * 0.8 * Math.PI) / 180;
        const len = downCfg.length[0] + rnd() * (downCfg.length[1] - downCfg.length[0]);
        const dx = Math.sin(a) * len;
        const dy = Math.cos(a) * len;
        const mx = x + dx * 0.4 + (rnd() - 0.5) * 4;
        const my = y + dy * 0.6;
        const w = downCfg.width[0] + rnd() * (downCfg.width[1] - downCfg.width[0]);
        const col = deepPalette[Math.floor(rnd() * deepPalette.length)];
        const op = Math.max(0.05, downCfg.opacity + (rnd() - 0.5) * 0.05);
        down.push(`<path d="M ${f1(x)} ${f1(y)} Q ${f1(mx)} ${f1(my)} ${f1(x + dx)} ${f1(y + dy + 3)}" stroke="${col}" stroke-width="${f2(w)}" opacity="${f2(op)}"/>`);
      }
    }

    /* Нити: S-образный завиток + крючок на конце. */
    for (let k = 0; k < t.strandsPerCluster; k++) {
      const base = ((k / Math.max(1, t.strandsPerCluster - 1)) - 0.5) * 2 * t.fan;
      const ang = ((base + (rnd() - 0.5) * 16) * Math.PI) / 180;
      const len = t.length[0] + rnd() * (t.length[1] - t.length[0]);
      const dx = Math.sin(ang);
      const dy = Math.cos(ang);
      const px = Math.cos(ang);
      const py = -Math.sin(ang);
      const curl = (rnd() - 0.5) * len * 0.36;

      const mx = x + dx * len * 0.55;
      const my = y + dy * len * 0.55;
      const ex = x + dx * len;
      const ey = y + dy * len + 4;
      const c1x = x + dx * len * 0.28 + px * curl;
      const c1y = y + dy * len * 0.28 + py * curl;
      const c2x = x + dx * len * 0.78 - px * curl * 0.8;
      const c2y = y + dy * len * 0.78 - py * curl * 0.8;

      const hook = (2.5 + rnd() * 3.5) * (curl >= 0 ? -1 : 1);
      const hx = px * hook;
      const hy = py * hook + 3;
      const d = `M ${f1(x)} ${f1(y)} Q ${f1(c1x)} ${f1(c1y)} ${f1(mx)} ${f1(my)} Q ${f1(c2x)} ${f1(c2y)} ${f1(ex)} ${f1(ey)} q ${f1(hx * 0.5)} ${f1(hy * 0.5 + 1)} ${f1(hx)} ${f1(hy)}`;

      const layerName = mix[k % mix.length];
      const style = LAYER_STYLE[layerName] || LAYER_STYLE.mid;
      const isFoil = Boolean(foil) && rnd() < foilShare && (layerName === 'mid' || layerName === 'hi');
      const palette = isFoil ? foil : (t[layerName] || t.under);
      const col = palette[Math.floor(rnd() * palette.length)];
      const w = (style.w[0] + rnd() * (style.w[1] - style.w[0])) * (isFoil ? 0.8 : 1);
      const op = style.o[0] + rnd() * (style.o[1] - style.o[0]);
      const stroke = `<path d="${d}" stroke="${col}" stroke-width="${f2(w)}" opacity="${f2(op)}"/>`;

      if (layerName === 'hi') {
        const z = Math.max(0, Math.min(t.zones - 1, Math.floor((y / H) * t.zones)));
        zones[z].push(stroke);
      } else if (layerName === 'deep') deep.push(stroke);
      else if (layerName === 'under') under.push(stroke);
      else mid.push(stroke);

      /* Иней на кончиках ярких нитей (не на золотых — канитель сама блестит). */
      if (layerName === 'hi' && !isFoil && rnd() < frostShare) {
        frost.push(`<circle cx="${f1(ex + hx)}" cy="${f1(ey + hy)}" r="${f2(0.7 + rnd() * 0.7)}" fill="${frostColor}" opacity="${f2(0.45 + rnd() * 0.4)}"/>`);
      }
    }
  }

  const zonePhase = t.shimmerSeconds / t.zones;
  const zoneMarkup = zones.map((arr, i) =>
    `<g class="ny-fringe" style="--d:${(-i * zonePhase).toFixed(2)}s;--dur:${t.shimmerSeconds}s">${arr.join('')}</g>`
  ).join('');

  const baubles = t.baubles.map((color, i) => {
    const y = 80 + (i * (H - 170)) / Math.max(1, t.baubles.length - 1);
    const px = spineAt(y - 16);
    const cx = px + (i % 2 ? 11 : -11);
    const ci = Math.max(0, colors.indexOf(color));
    const capY = y - t.baubleRadius - 5;
    return `
<g class="ny-bauble" style="--d:${(-i * 1.1).toFixed(2)}s;--dur:${t.baubleSwingSeconds}s;transform-origin:${f1(px)}px ${f1(y - 16)}px">
<line x1="${f1(px)}" y1="${f1(y - 16)}" x2="${f1(cx)}" y2="${f1(capY + 5)}" stroke="${t.under[0]}" stroke-width="1.6"/>
<rect x="${f1(cx - 3)}" y="${f1(capY)}" width="6" height="6" rx="1.6" fill="${foil ? foil[0] : t.beadColor}"/>
<circle class="ny-bhalo" cx="${f1(cx)}" cy="${f1(y)}" r="${f1(t.baubleRadius * 1.9)}" fill="url(#${prefix}halo-${ci})"/>
<circle cx="${f1(cx)}" cy="${f1(y)}" r="${f1(t.baubleRadius)}" fill="url(#${prefix}glass-${ci})"/>
<ellipse cx="${f1(cx - 2.6)}" cy="${f1(y - 3.2)}" rx="2.4" ry="1.6" fill="#ffffff" opacity="0.6"/>
</g>`;
  }).join('');

  let beads = '';
  for (let i = 0; i < t.beads; i++) {
    const y = 26 + rnd() * (H - 52);
    const x = spineAt(y) + (rnd() - 0.5) * 22;
    beads += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f2(1.6 + rnd() * 1.1)}" fill="${t.beadColor}" opacity="${f2(0.55 + rnd() * 0.4)}"/>`;
  }

  let sparks = '';
  for (let i = 0; i < t.sparkles; i++) {
    const y = 22 + rnd() * (H - 44);
    const x = spineAt(y) + (rnd() - 0.5) * 40;
    sparks += spark(x, y, (-rnd() * t.sparkleSeconds).toFixed(2), t.sparkleSeconds, 0.75 + rnd() * 0.5);
  }

  return `
<svg class="ny-tinsel ny-tinsel-${side}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true" focusable="false">
<defs>${defs}</defs>
<g class="ny-sway" style="--d:${side === 'l' ? '0s' : '-4s'};--dur:${t.swaySeconds}s">
<path d="${rope}" fill="none" stroke="${deepPalette[0]}" stroke-width="${t.ropeWidth}" stroke-linecap="round" opacity="0.92"/>
<path d="${rope}" fill="none" stroke="${t.hi[0]}" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="7 11" opacity="0.4"/>
<g fill="none" stroke-linecap="round">${down.join('')}</g>
<g fill="none" stroke-linecap="round">${deep.join('')}</g>
<g fill="none" stroke-linecap="round">${under.join('')}</g>
<g fill="none" stroke-linecap="round">${mid.join('')}</g>
<g fill="none" stroke-linecap="round">${zoneMarkup}</g>
<g>${frost.join('')}</g>
${beads}${baubles}${sparks}
</g>
</svg>`;
}

/* ------------------------------------------------------------------ снег */
/** Шапка огибает оба верхних угла: внешняя дуга 38, внутренняя 26, языки по кромкам. */
function snowSvg(s) {
  const W = s.width;
  const VW = W + s.pad * 2;
  const VH = s.height;
  const X = (x) => x + s.pad;
  const Y = (y) => y - s.top;
  const c = s.cornerCenter;
  const ro = s.outerRadius;
  const ri = s.innerRadius;
  const topStart = c;
  const topEnd = W - c;
  const rnd = mulberry32(31122026);
  const bw = (topEnd - topStart) / s.bumps;

  let d = `M ${f1(X(c - ro))} ${f1(Y(s.tailY))}`;
  d += ` L ${f1(X(c - ro))} ${f1(Y(c))}`;
  d += ` A ${ro} ${ro} 0 0 1 ${f1(X(topStart))} ${f1(Y(s.base))}`;
  for (let i = 0; i < s.bumps; i++) {
    const x0 = topStart + i * bw;
    const h = s.minH + rnd() * (s.maxH - s.minH);
    d += ` Q ${f1(X(x0 + bw / 2))} ${f1(Y(s.base - h))} ${f1(X(x0 + bw))} ${f1(Y(s.base))}`;
  }
  d += ` A ${ro} ${ro} 0 0 1 ${f1(X(W - c + ro))} ${f1(Y(c))}`;
  d += ` L ${f1(X(W - c + ro))} ${f1(Y(s.tailY))}`;
  d += ` Q ${f1(X(W - c + ro))} ${f1(Y(s.tailEnd))} ${f1(X(W - c + ro - 6))} ${f1(Y(s.tailEnd))}`;
  d += ` Q ${f1(X(W - c + ri))} ${f1(Y(s.tailEnd))} ${f1(X(W - c + ri))} ${f1(Y(s.tailY))}`;
  d += ` L ${f1(X(W - c + ri))} ${f1(Y(c))}`;
  d += ` A ${ri} ${ri} 0 0 0 ${f1(X(topEnd))} ${f1(Y(s.inner))}`;
  for (let i = s.bumps; i > 0; i--) {
    const x1 = topStart + (i - 1) * bw;
    const h = 1.5 + rnd() * 2;
    d += ` Q ${f1(X(x1 + bw / 2))} ${f1(Y(s.inner + h))} ${f1(X(x1))} ${f1(Y(s.inner))}`;
  }
  d += ` A ${ri} ${ri} 0 0 0 ${f1(X(c - ri))} ${f1(Y(c))}`;
  d += ` L ${f1(X(c - ri))} ${f1(Y(s.tailY))}`;
  d += ` Q ${f1(X(c - ri))} ${f1(Y(s.tailEnd))} ${f1(X(c - ri - 6))} ${f1(Y(s.tailEnd))}`;
  d += ` Q ${f1(X(c - ro))} ${f1(Y(s.tailEnd))} ${f1(X(c - ro))} ${f1(Y(s.tailY))}`;
  d += ' Z';

  let sparks = '';
  for (let i = 0; i < s.sparkles; i++) {
    const onCorner = i % 4 === 0;
    let sx;
    let sy;
    if (onCorner) {
      const a = rad(180 + rnd() * 90);
      const rr = (ro + ri) / 2;
      const left = i % 8 === 0;
      const cx = left ? c : W - c;
      sx = cx + Math.cos(a) * rr * (left ? 1 : -1);
      sy = c + Math.sin(a) * rr;
    } else {
      sx = topStart + rnd() * (topEnd - topStart);
      sy = s.base - 2 - rnd() * 6;
    }
    sparks += `<circle class="ny-snowspark" style="--d:${(-rnd() * s.sparkleSeconds).toFixed(2)}s;--dur:${s.sparkleSeconds}s" cx="${f1(X(sx))}" cy="${f1(Y(sy))}" r="${f2(1 + rnd() * 0.9)}" fill="#ffffff"/>`;
  }

  return `
<svg class="ny-snow" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" width="${VW}" height="${VH}" aria-hidden="true" focusable="false">
<path d="${d}" transform="translate(0 3)" fill="${s.shade}" opacity="0.5"/>
<path d="${d}" fill="${s.color}"/>
${sparks}
</svg>`;
}

/* ------------------------------------------------------------- расширение */
export default {
  id: 'newyear.frame',
  widgets: ['frame'],
  mount() {
    let built = false;
    let active = false;

    const ensureCss = () => {
      if (document.getElementById(CSS_ID)) return;
      const link = document.createElement('link');
      link.id = CSS_ID;
      link.rel = 'stylesheet';
      link.href = new URL('./frame.css', import.meta.url).href;
      link.onerror = () => console.warn(`${LOG} frame.css не загрузился — декор останется без анимации`);
      document.head.appendChild(link);
    };

    const host = () => document.getElementById(HOST_ID);

    const build = () => {
      if (built) return true;
      const parent = host();
      if (!parent) {
        console.warn(`${LOG} #${HOST_ID} не найден — декор не смонтирован (повторю на следующем апдейте конфига)`);
        return false;
      }
      ensureCss();
      const p = NEWYEAR_FRAME_DECOR;
      const wrap = document.createElement('div');
      wrap.id = ROOT_ID;
      wrap.className = 'ny-decor';
      wrap.setAttribute('aria-hidden', 'true');
      wrap.innerHTML = snowSvg(p.snow) + tinselSvg(p.tinsel, 'l') + tinselSvg(p.tinsel, 'r') + garlandSvg(p.garland, p.tinsel);
      parent.appendChild(wrap);
      built = true;
      const bulbs = p.garland.spans * p.garland.bulbsPerSpan;
      const strands = p.tinsel.clusters * p.tinsel.strandsPerCluster * 2;
      const fir = p.garland.corner.firCount * 2 * 2;
      console.log(`${LOG} декор включён: ${bulbs} колб, ${strands + fir} хвоинок, 2 угловые композиции с бантами, снежная шапка`);
      return true;
    };

    const teardown = () => {
      const el = document.getElementById(ROOT_ID);
      if (el) el.remove();
      if (built) console.log(`${LOG} декор выключен, DOM очищен`);
      built = false;
    };

    return {
      update(config) {
        try {
          const on = Boolean(config && config.theme && config.theme.id === NEWYEAR_ID);
          if (on === active && (!on || built)) return;
          active = on;
          if (on) build();
          else teardown();
        } catch (e) {
          console.warn(`${LOG} update упал:`, e);
        }
      },
      destroy() {
        try { teardown(); } catch (e) { /* страница уходит */ }
      }
    };
  }
};