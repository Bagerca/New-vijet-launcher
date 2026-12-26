// ФАЙЛ: widgets/themes/newyear/socials.js
/* ФАЙЛ: widgets/themes/newyear/socials.js — v3
 * НОВОГОДНЯЯ «ПОДАРОЧНАЯ КАПСУЛА» РОТАТОРА СОЦСЕТЕЙ.
 *
 * ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v2 — «СНЕГ НА УГЛАХ ИМЕЕТ ПРОСВЕТЫ»:
 *   Собственный генератор снега удалён. Шапку строит общий snowCap.js,
 *   который обводит нижнюю границу по радиусу капсулы и заводит языки
 *   на 2px внутрь стекла — тёмный клин у скруглённого угла и отрыв
 *   бокового языка устранены геометрически. Заодно исчезли «иглы»:
 *   бугорки теперь равной ширины, органика идёт от высоты и сдвига.
 *
 * ПОЧЕМУ ФОРМЫ — SVG В CSS-ПЕРЕМЕННЫХ (сохранено):
 *   виджет перезаписывает container.innerHTML при каждой смене платформы.
 *   Псевдоэлементы и инлайновые переменные САМОГО контейнера переживают
 *   любую перерисовку — каскад рисует декор заново сам. Ноль наблюдателей
 *   за DOM, ноль таймеров, декор наследует 3D-переход и скрытие капсулы.
 *
 * Единственное измерение — ширина капсулы: ResizeObserver перегенерирует
 * только снег. Колпак и хвойный уголок фиксированы.
 */
import { NEWYEAR_ID } from '../../../data/themes/newyear.js';
import { NEWYEAR_SOCIALS } from '../../../data/themes/newyear/socials.js';
import { mulberry32, f1, f2 } from './svg.js';
import { capSvg } from './snowCap.js';

const CSS_ID = 'ny-socials-css';
const CLASS_NAME = 'ny-socials';
const HOST_ID = 'social-rotator';
const LOG = '[NewYear:socials]';
const MIN_WIDTH = 80;

function svgUrl(svg) {
  const flat = svg.replace(/\s{2,}/g, ' ').replace(/>\s+</g, '><').trim();
  return `url("data:image/svg+xml,${encodeURIComponent(flat)}")`;
}

/* ------------------------------------------------------- колпак Санты */
function hatSvg(h, p) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${h.width}" height="${h.height}" viewBox="0 0 38 30">
<defs>
<linearGradient id="hr" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="${p.hatRedHi}"/><stop offset="0.52" stop-color="${p.hatRed}"/><stop offset="1" stop-color="${p.hatRedDeep}"/>
</linearGradient>
<linearGradient id="hw" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dfe8f2"/>
</linearGradient>
</defs>
<path d="M7 22 C7 12 13 4 23 3 C28 2.5 32 5 31 9 C30 12 26 12 23 14 C19 17 20 20 20 22 Z" fill="url(#hr)"/>
<path d="M11 19 C12 12 16 6.5 23 5.5" fill="none" stroke="${p.hatRedHi}" stroke-width="1.6" stroke-linecap="round" opacity="0.5"/>
<circle cx="31" cy="7.5" r="5" fill="url(#hw)"/>
<circle cx="29.6" cy="6" r="1.7" fill="#ffffff" opacity="0.95"/>
<path d="M3 22 Q3 17.5 8.5 17.5 L21.5 17.5 Q27 17.5 27 22 Q27 27 21.5 27 L8.5 27 Q3 27 3 22 Z" fill="url(#hw)"/>
<path d="M6 20.5 Q10 19 14 20.5 Q18 22 22 20.5" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" opacity="0.9"/>
</svg>`;
}

/* --------------------------------------------- хвойный уголок с шарами */
function sprigSvg(sp, p) {
  const rnd = mulberry32(73312026);
  const x0 = 3, y0 = 6, x1 = 30, y1 = 15;
  const branchAngle = Math.atan2(y1 - y0, x1 - x0);
  let needles = '';
  for (let i = 0; i < 10; i++) {
    const t = 0.08 + i * 0.095;
    const bx = x0 + (x1 - x0) * t;
    const by = y0 + (y1 - y0) * t;
    const side = i % 2 ? 1 : -1;
    const a = branchAngle + side * (0.85 + rnd() * 0.4);
    const len = 5 + rnd() * 4.5;
    const col = i % 3 === 0 ? p.firHi : p.fir;
    needles += `<path d="M${f1(bx)} ${f1(by)} L${f1(bx + Math.cos(a) * len)} ${f1(by + Math.sin(a) * len)}" stroke="${col}" stroke-width="${f2(1.3 + rnd() * 0.9)}" stroke-linecap="round" opacity="${f2(0.72 + rnd() * 0.28)}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sp.width}" height="${sp.height}" viewBox="0 0 44 50">
<defs>
<radialGradient id="br" cx="35%" cy="30%" r="75%">
<stop offset="0" stop-color="${p.ballRedHi}"/><stop offset="0.55" stop-color="${p.ballRed}"/><stop offset="1" stop-color="${p.ballRedDeep}"/>
</radialGradient>
<radialGradient id="bg" cx="35%" cy="30%" r="75%">
<stop offset="0" stop-color="${p.ballGoldHi}"/><stop offset="0.55" stop-color="${p.goldHi}"/><stop offset="1" stop-color="${p.ballGold}"/>
</radialGradient>
</defs>
<path d="M${x0} ${y0} Q ${f1((x0 + x1) / 2)} ${f1(y0 + 2)} ${x1} ${y1}" fill="none" stroke="${p.fir}" stroke-width="2.2" stroke-linecap="round"/>
${needles}
<line x1="13" y1="11" x2="13" y2="25" stroke="${p.goldLine}" stroke-width="1"/>
<rect x="10.4" y="24.6" width="5.2" height="4.2" rx="1.3" fill="${p.gold}"/>
<rect x="10.4" y="24.6" width="5.2" height="1.5" rx="0.7" fill="${p.goldHi}"/>
<circle cx="13" cy="36" r="8" fill="url(#br)"/>
<ellipse cx="10.2" cy="32.8" rx="2.5" ry="1.7" fill="#ffffff" opacity="0.7"/>
<line x1="30" y1="14" x2="30" y2="24" stroke="${p.goldLine}" stroke-width="1"/>
<rect x="27.6" y="23.6" width="4.8" height="3.8" rx="1.2" fill="${p.gold}"/>
<rect x="27.6" y="23.6" width="4.8" height="1.4" rx="0.7" fill="${p.goldHi}"/>
<circle cx="30" cy="33" r="6" fill="url(#bg)"/>
<ellipse cx="27.9" cy="30.6" rx="1.9" ry="1.3" fill="#ffffff" opacity="0.75"/>
</svg>`;
}

/* ---------------------------------------------------- карта переменных */
function cssVars(s) {
  const p = s.palette;
  const px = (n) => `${Number(n) || 0}px`;
  const sec = (n) => `${Number(n) || 0}s`;
  const deg = (n) => `${Number(n) || 0}deg`;
  return {
    '--ny-soc-ivory': p.ivory,
    '--ny-soc-pearl': p.pearl,
    '--ny-soc-champagne': p.champagne,
    '--ny-soc-ink': p.ink,
    '--ny-soc-pine-glow': p.pineGlow,
    '--ny-soc-red-glow': p.redGlow,
    '--ny-soc-gold': p.gold,
    '--ny-soc-gold-hi': p.goldHi,
    '--ny-soc-gold-line': p.goldLine,
    '--ny-soc-gold-soft': p.goldSoft,
    '--ny-soc-snow-shade': p.snowShade,

    '--ny-soc-hat-img': svgUrl(hatSvg(s.hat, p)),
    '--ny-soc-hat-w': px(s.hat.width),
    '--ny-soc-hat-h': px(s.hat.height),
    '--ny-soc-hat-top': px(s.hat.top),
    '--ny-soc-hat-left': px(s.hat.left),
    '--ny-soc-hat-tilt': deg(s.hat.tilt),
    '--ny-soc-hat-dur': sec(s.hat.swaySeconds),

    '--ny-soc-sprig-img': svgUrl(sprigSvg(s.sprig, p)),
    '--ny-soc-sprig-w': px(s.sprig.width),
    '--ny-soc-sprig-h': px(s.sprig.height),
    '--ny-soc-sprig-off': px(s.sprig.offset),
    '--ny-soc-sprig-drop': px(s.sprig.drop),
    '--ny-soc-sprig-dur': sec(s.sprig.swaySeconds),

    '--ny-soc-ring-dur': sec(s.ring.shimmerSeconds),
    '--ny-soc-star': px(s.star.size),
    '--ny-soc-star-dur': sec(s.star.twinkleSeconds),
    '--ny-soc-flake-dur': sec(s.flakes.seconds),
    '--ny-soc-flake-fall': px(s.flakes.fall)
  };
}

/* ------------------------------------------------------------- расширение */
export default {
  id: 'newyear.socials',
  widgets: ['socials'],
  mount(api) {
    const S = NEWYEAR_SOCIALS;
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
      link.href = new URL('./socials.css', import.meta.url).href;
      link.onerror = () => console.warn(`${LOG} socials.css не загрузился — капсула останется штатной`);
      document.head.appendChild(link);
    };

    /** Снег зависит от ширины капсулы: пересобираем только при её смене. */
    const paintSnow = (el) => {
      if (!el) return;
      const w = Math.round(el.offsetWidth);
      if (w < MIN_WIDTH || w === lastWidth) return;
      lastWidth = w;
      const p = S.palette;
      const cap = capSvg({
        ...S.snow,
        width: w,
        color: p.snow,
        mid: p.snowMid,
        bottom: p.snowBottom,
        shade: p.snowShade
      });
      el.style.setProperty('--ny-soc-snow-img', svgUrl(cap.svg));
      el.style.setProperty('--ny-soc-snow-w', `${cap.width}px`);
      el.style.setProperty('--ny-soc-snow-h', `${cap.height}px`);
      el.style.setProperty('--ny-soc-snow-top', `${cap.top}px`);
      el.style.setProperty('--ny-soc-snow-left', `${cap.left}px`);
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
      const vars = cssVars(S);
      for (const [name, value] of Object.entries(vars)) {
        if (typeof value === 'string' && value) el.style.setProperty(name, value);
      }
      el.classList.add(CLASS_NAME);
      lastWidth = 0;
      paintSnow(el);
      observe(el);
      if (!painted) {
        painted = true;
        console.log(`${LOG} подарочная капсула включена: снег обводит углы без просветов (${api.source})`);
      }
      return true;
    };

    const disable = () => {
      unobserve();
      const el = host();
      if (el) {
        el.classList.remove(CLASS_NAME);
        for (const name of Object.keys(cssVars(S))) el.style.removeProperty(name);
        ['--ny-soc-snow-img', '--ny-soc-snow-w', '--ny-soc-snow-h', '--ny-soc-snow-top', '--ny-soc-snow-left']
          .forEach(name => el.style.removeProperty(name));
      }
      lastWidth = 0;
      if (painted) {
        painted = false;
        console.log(`${LOG} декор выключен, капсула вернулась к штатному виду`);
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