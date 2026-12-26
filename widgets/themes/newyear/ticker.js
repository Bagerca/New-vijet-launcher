// ФАЙЛ: widgets/themes/newyear/ticker.js
/* ФАЙЛ: widgets/themes/newyear/ticker.js — v1
 * НОВОГОДНЯЯ «ПРАЗДНИЧНАЯ ЛЕНТА» БЕГУЩЕЙ СТРОКИ.
 *
 * ЖИВЁТ ТОЛЬКО ЗДЕСЬ. В widgets/ticker/index.html, script.js и style.css
 * нет ни строчки про Новый год — рантайм монтирует расширение через
 * generic decor-механизм (widgets/shared/core/decor.js).
 *
 * ПОЧЕМУ КЛАСС + ПЕРЕМЕННЫЕ, А НЕ ВСТАВЛЕННЫЕ УЗЛЫ:
 *   script.js переписывает #ticker-text.innerHTML на каждой новости и
 *   дёргает classList контейнера (hidden / visible / is-leaving).
 *   Псевдоэлементы и инлайновые переменные САМОГО контейнера переживают
 *   любую перерисовку: каскад рисует декор заново сам. Ноль наблюдателей
 *   за DOM, ноль таймеров — и декор наследует 3D-вход/выход строки
 *   (tickerFlyIn / tickerFlyOut) один в один, без рассинхрона.
 *
 * СНЕГ — общий snowCap.js: та же форма, что у таймера, шкалы цели и
 * ротатора. Колпак дописывается в холст наноса, поэтому он гарантированно
 * лежит ПОВЕРХ снега и не спорит со стекингом бейджа.
 *
 * ЦВЕТ НОВОСТИ СОХРАНЁН: .t-dot красится инлайном из message.color.
 * Тема добавляет вокруг него золотое кольцо, но не перекрашивает сигнал.
 *
 * Все числа и цвета — из data/themes/newyear/ticker.js.
 */
import { NEWYEAR_ID } from '../../../data/themes/newyear.js';
import { NEWYEAR_TICKER } from '../../../data/themes/newyear/ticker.js';
import { mulberry32, f1, f2 } from './svg.js';
import { capSvg } from './snowCap.js';

const CSS_ID = 'ny-ticker-css';
const CLASS_NAME = 'ny-ticker';
const HOST_ID = 'ticker-container';
const LOG = '[NewYear:ticker]';
const MIN_WIDTH = 120;

function svgUrl(svg) {
  const flat = svg.replace(/\s{2,}/g, ' ').replace(/>\s+</g, '><').trim();
  return `url("data:image/svg+xml,${encodeURIComponent(flat)}")`;
}

/* ------------------------------------------------------- колпак Санты */
/** Локальные координаты 38×30; масштаб и посадка приходят из данных. */
function hatMarkup(h, p) {
  return `
<g>
<path d="M7 22 C7 12 13 4 23 3 C28 2.5 32 5 31 9 C30 12 26 12 23 14 C19 17 20 20 20 22 Z" fill="${p.hatRed}"/>
<path d="M9 21 C9 12.5 14 5.5 23 4.2 C27 3.8 30.4 5.6 30 8.4 C29.6 10.8 26 11 23.4 12.8 C19.6 15.4 20.4 19 20.4 21 Z" fill="${p.hatRedHi}" opacity="0.45"/>
<path d="M11 19 C12 12 16 6.5 23 5.5" fill="none" stroke="${p.hatRedHi}" stroke-width="1.6" stroke-linecap="round" opacity="0.6"/>
<circle cx="31" cy="7.5" r="5" fill="#ffffff"/>
<circle cx="31" cy="9" r="4.2" fill="${p.snowBottom}" opacity="0.55"/>
<circle cx="29.6" cy="6" r="1.7" fill="#ffffff"/>
<path d="M3 22 Q3 17.5 8.5 17.5 L21.5 17.5 Q27 17.5 27 22 Q27 27 21.5 27 L8.5 27 Q3 27 3 22 Z" fill="#ffffff"/>
<path d="M4 24 Q10 26.4 15 26.4 Q21 26.4 26 24 Q26 27 21.5 27 L8.5 27 Q4 27 4 24 Z" fill="${p.snowBottom}" opacity="0.6"/>
<path d="M6 20.5 Q10 19 14 20.5 Q18 22 22 20.5" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round"/>
</g>`;
}

/* --------------------------------------------- хвойный уголок с шарами */
function sprigSvg(sp, p) {
  const rnd = mulberry32(20261226);
  const x0 = 3, y0 = 5, x1 = 28, y1 = 13;
  const branchAngle = Math.atan2(y1 - y0, x1 - x0);
  let needles = '';
  for (let i = 0; i < 9; i++) {
    const t = 0.08 + i * 0.105;
    const bx = x0 + (x1 - x0) * t;
    const by = y0 + (y1 - y0) * t;
    const side = i % 2 ? 1 : -1;
    const a = branchAngle + side * (0.85 + rnd() * 0.4);
    const len = 4.5 + rnd() * 4;
    const col = i % 3 === 0 ? p.firHi : p.fir;
    needles += `<path d="M${f1(bx)} ${f1(by)} L${f1(bx + Math.cos(a) * len)} ${f1(by + Math.sin(a) * len)}" stroke="${col}" stroke-width="${f2(1.2 + rnd() * 0.8)}" stroke-linecap="round" opacity="${f2(0.72 + rnd() * 0.28)}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sp.width}" height="${sp.height}" viewBox="0 0 40 44">
<defs>
<radialGradient id="ntbr" cx="35%" cy="30%" r="75%">
<stop offset="0" stop-color="${p.ballRedHi}"/><stop offset="0.55" stop-color="${p.ballRed}"/><stop offset="1" stop-color="${p.ballRedDeep}"/>
</radialGradient>
<radialGradient id="ntbg" cx="35%" cy="30%" r="75%">
<stop offset="0" stop-color="${p.ballGoldHi}"/><stop offset="0.55" stop-color="${p.goldHi}"/><stop offset="1" stop-color="${p.ballGold}"/>
</radialGradient>
</defs>
<path d="M${x0} ${y0} Q ${f1((x0 + x1) / 2)} ${f1(y0 + 2)} ${x1} ${y1}" fill="none" stroke="${p.fir}" stroke-width="2.1" stroke-linecap="round"/>
${needles}
<line x1="12" y1="10" x2="12" y2="24" stroke="${p.goldLine}" stroke-width="1"/>
<rect x="9.6" y="23.6" width="4.8" height="3.8" rx="1.2" fill="${p.gold}"/>
<rect x="9.6" y="23.6" width="4.8" height="1.4" rx="0.7" fill="${p.goldHi}"/>
<circle cx="12" cy="32" r="7" fill="url(#ntbr)"/>
<ellipse cx="9.6" cy="29.4" rx="2.2" ry="1.5" fill="#ffffff" opacity="0.7"/>
<line x1="28" y1="13" x2="28" y2="22" stroke="${p.goldLine}" stroke-width="1"/>
<rect x="25.8" y="21.6" width="4.4" height="3.4" rx="1.1" fill="${p.gold}"/>
<rect x="25.8" y="21.6" width="4.4" height="1.3" rx="0.6" fill="${p.goldHi}"/>
<circle cx="28" cy="28" r="5" fill="url(#ntbg)"/>
<ellipse cx="26.2" cy="26" rx="1.6" ry="1.1" fill="#ffffff" opacity="0.75"/>
</svg>`;
}

/* ---------------------------------------------------- карта переменных */
function cssVars(t) {
  const p = t.palette;
  const px = (n) => `${Number(n) || 0}px`;
  const sec = (n) => `${Number(n) || 0}s`;
  return {
    '--ny-tk-ivory': p.ivory,
    '--ny-tk-pearl': p.pearl,
    '--ny-tk-champagne': p.champagne,
    '--ny-tk-ink': p.ink,
    '--ny-tk-badge-ink': p.badgeInk,
    '--ny-tk-badge-tint': p.badgeTint,
    '--ny-tk-pine-glow': p.pineGlow,
    '--ny-tk-red-glow': p.redGlow,
    '--ny-tk-gold': p.gold,
    '--ny-tk-gold-hi': p.goldHi,
    '--ny-tk-gold-line': p.goldLine,
    '--ny-tk-gold-soft': p.goldSoft,
    '--ny-tk-tag-a': p.tagA,
    '--ny-tk-tag-b': p.tagB,
    '--ny-tk-tag-ink': p.tagInk,
    '--ny-tk-tag-line': p.tagLine,

    '--ny-tk-sprig-img': svgUrl(sprigSvg(t.sprig, p)),
    '--ny-tk-sprig-w': px(t.sprig.width),
    '--ny-tk-sprig-h': px(t.sprig.height),
    '--ny-tk-sprig-left': px(t.sprig.left),
    '--ny-tk-sprig-drop': px(t.sprig.drop),
    '--ny-tk-sprig-dur': sec(t.sprig.swaySeconds),

    '--ny-tk-ring-dur': sec(t.ring.seconds),
    '--ny-tk-star': px(t.star.size),
    '--ny-tk-star-dur': sec(t.star.seconds),
    '--ny-tk-flake-dur': sec(t.flakes.seconds),
    '--ny-tk-flake-fall': px(t.flakes.fall)
  };
}

/* ------------------------------------------------------------- расширение */
export default {
  id: 'newyear.ticker',
  widgets: ['ticker'],
  mount(api) {
    const T = NEWYEAR_TICKER;
    let active = false;
    let painted = false;
    let observer = null;
    let onResize = null;
    let lastWidth = 0;

    const host = () => document.getElementById(HOST_ID);

    const ensureCss = () => {
      if (document.getElementById(CSS_ID)) return;
      const link = document.createElement('link');
      link.id = CSS_ID;
      link.rel = 'stylesheet';
      link.href = new URL('./ticker.css', import.meta.url).href;
      link.onerror = () => console.warn(`${LOG} ticker.css не загрузился — строка останется штатной`);
      document.head.appendChild(link);
    };

    /**
     * Нанос зависит от ширины строки. Строка стартует скрытой
     * (display:none → offsetWidth 0), поэтому первый за мер придёт
     * от ResizeObserver в момент появления первой новости.
     */
    const paintSnow = (el) => {
      if (!el) return;
      const w = Math.round(el.offsetWidth);
      if (w < MIN_WIDTH || w === lastWidth) return;
      lastWidth = w;
      const p = T.palette;
      const cap = capSvg({
        ...T.snow,
        width: w,
        color: p.snow,
        mid: p.snowMid,
        bottom: p.snowBottom,
        shade: p.snowShade
      });
      const h = T.hat;
      const tx = T.snow.over + h.x;
      const ty = T.snow.rise + h.y;
      const hat = `<g transform="translate(${f1(tx)} ${f1(ty)}) scale(${f2(h.scale)}) rotate(${f1(h.tilt)} 19 27)">${hatMarkup(h, p)}</g>`;
      const svg = cap.svg.replace(/<\/svg>\s*$/, `${hat}</svg>`);
      el.style.setProperty('--ny-tk-snow-img', svgUrl(svg));
      el.style.setProperty('--ny-tk-snow-w', `${cap.width}px`);
      el.style.setProperty('--ny-tk-snow-h', `${cap.height}px`);
      el.style.setProperty('--ny-tk-snow-top', `${cap.top}px`);
      el.style.setProperty('--ny-tk-snow-left', `${cap.left}px`);
    };

    const observe = (el) => {
      if (observer || onResize) return;
      if (typeof ResizeObserver === 'function') {
        observer = new ResizeObserver(() => {
          const node = host();
          if (node && node.classList.contains(CLASS_NAME)) paintSnow(node);
        });
        observer.observe(el);
      } else {
        onResize = () => paintSnow(host());
        window.addEventListener('resize', onResize);
      }
    };

    const unobserve = () => {
      if (observer) { observer.disconnect(); observer = null; }
      if (onResize) { window.removeEventListener('resize', onResize); onResize = null; }
    };

    const enable = () => {
      const el = host();
      if (!el) {
        console.warn(`${LOG} #${HOST_ID} не найден — декор не применён (повторю на следующем апдейте конфига)`);
        return false;
      }
      ensureCss();
      const vars = cssVars(T);
      for (const [name, value] of Object.entries(vars)) {
        if (typeof value === 'string' && value) el.style.setProperty(name, value);
      }
      el.classList.add(CLASS_NAME);
      lastWidth = 0;
      paintSnow(el);
      observe(el);
      if (!painted) {
        painted = true;
        console.log(`${LOG} праздничная лента включена: снежный нанос с колпаком, шары под бейджем, красный тег с искрой (${api.source})`);
      }
      return true;
    };

    const disable = () => {
      unobserve();
      const el = host();
      if (el) {
        el.classList.remove(CLASS_NAME);
        for (const name of Object.keys(cssVars(T))) el.style.removeProperty(name);
        ['--ny-tk-snow-img', '--ny-tk-snow-w', '--ny-tk-snow-h', '--ny-tk-snow-top', '--ny-tk-snow-left']
          .forEach(name => el.style.removeProperty(name));
      }
      lastWidth = 0;
      if (painted) {
        painted = false;
        console.log(`${LOG} декор выключен, строка вернулась к штатному виду`);
      }
    };

    return {
      update(config) {
        try {
          const on = Boolean(config && config.theme && config.theme.id === NEWYEAR_ID);
          const el = host();
          const applied = Boolean(el && el.classList.contains(CLASS_NAME));
          if (on === active && (!on || applied)) {
            if (on && el) paintSnow(el);
            return;
          }
          active = on;
          if (on) enable();
          else disable();
        } catch (e) {
          console.warn(`${LOG} update упал:`, e);
        }
      },
      destroy() {
        try { disable(); } catch (e) { /* страница уходит */ }
        active = false;
      }
    };
  }
};