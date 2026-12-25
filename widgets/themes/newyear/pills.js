// ФАЙЛ: widgets/themes/newyear/pills.js
/* ФАЙЛ: widgets/themes/newyear/pills.js — v1
 * СНЕЖНАЯ ШАПКА НА КАПСУЛАХ: таймер эфира (uptime) и шкала цели (goal).
 *
 * ЖИВЁТ ТОЛЬКО ЗДЕСЬ. В widgets/uptime и widgets/goal нет ни строчки про
 * Новый год — рантайм монтирует расширение через generic decor-механизм
 * (widgets/shared/core/decor.js), как и декор рамки/сцен.
 *
 * КОМПОЗИЦИЯ: белая шапка с бугорками садится на верхнюю кромку капсулы,
 * чуть заходит внутрь (нет шва), обнимает скруглённые углы и стекает двумя
 * языками по краям. Под ней — холодная голубая тень со сдвигом 2.5px.
 * Сверху мерцают три искры-инея, мимо краёв падают две снежинки.
 *
 * СЛОИ: шапка z-index 1 — выше стекла капсулы, но НИЖЕ её контента
 * (.up-content / .goal-content, z2) и флага «ТЕСТ» шкалы (z3). Текст,
 * время и цифры никогда не перекрываются снегом.
 *
 * ВИДИМОСТЬ: шапка — потомок контейнера капсулы, поэтому наследует его
 * скрытие (мастер-тумблер) и входную анимацию. Отдельной логики не нужно.
 *
 * ПРОИЗВОДИТЕЛЬНОСТЬ: геометрия строится один раз детерминированным PRNG,
 * дальше работает только CSS (opacity/transform) — ни одного JS-таймера.
 * Сон неактивной сцены (html.sp-asleep) ставит анимации на паузу сам.
 * prefers-reduced-motion → статичный иней без падения.
 */
import { NEWYEAR_ID, NEWYEAR_PILL_SNOW } from '../../../data/themes/newyear.js';
import { mulberry32, f1, f2, spark } from './svg.js';

const ROOT_CLASS = 'ny-pill-snow';
const CSS_ID = 'ny-pill-snow-css';
const LOG = '[NewYear:pills]';

/** Контейнер капсулы на странице виджета. */
const HOSTS = {
  uptime: 'uptime-container',
  goal: 'goal-container'
};

/**
 * Контур шапки: бугорчатый верх → скруглённые углы → языки по краям →
 * волнистая нижняя линия, заходящая внутрь капсулы.
 * @returns {{d:string, topY:number, cLo:number, cHi:number, x0:number, x1:number}}
 */
function capPath(s, pw, rnd) {
  const L = s.pad;
  const R = s.pad + pw;
  const x0 = L - s.overhang;
  const x1 = R + s.overhang;
  const topY = s.base - s.cornerRise - s.cornerRadius;
  const innerY = s.base + s.overlap;
  const tailY = s.base + s.tail;
  const tipY = tailY + 4;
  const cLo = L + s.cornerRadius * 0.5;
  const cHi = R - s.cornerRadius * 0.5;
  const bumps = Math.max(6, Math.round((pw / 100) * s.bumpsPer100));
  const bw = (cHi - cLo) / bumps;

  let d = `M ${f1(x0)} ${f1(tailY)}`;
  d += ` L ${f1(x0)} ${f1(s.base - s.cornerRise)}`;
  d += ` Q ${f1(x0)} ${f1(topY)} ${f1(cLo)} ${f1(topY)}`;
  for (let i = 0; i < bumps; i++) {
    const bx = cLo + i * bw;
    const h = s.minH + rnd() * (s.maxH - s.minH);
    d += ` Q ${f1(bx + bw / 2)} ${f1(topY - h)} ${f1(bx + bw)} ${f1(topY)}`;
  }
  d += ` Q ${f1(x1)} ${f1(topY)} ${f1(x1)} ${f1(s.base - s.cornerRise)}`;
  d += ` L ${f1(x1)} ${f1(tailY)}`;
  d += ` Q ${f1(x1)} ${f1(tipY)} ${f1(x1 - 6)} ${f1(tipY)}`;
  d += ` Q ${f1(R - 1)} ${f1(tipY)} ${f1(R - 1)} ${f1(tailY)}`;
  d += ` L ${f1(R - 1)} ${f1(innerY)}`;
  d += ` L ${f1(cHi)} ${f1(innerY)}`;
  for (let i = bumps; i > 0; i--) {
    const bx = cLo + (i - 1) * bw;
    const h = 1 + rnd() * 1.6;
    d += ` Q ${f1(bx + bw / 2)} ${f1(innerY + h)} ${f1(bx)} ${f1(innerY)}`;
  }
  d += ` L ${f1(L + 1)} ${f1(innerY)}`;
  d += ` L ${f1(L + 1)} ${f1(tailY)}`;
  d += ` Q ${f1(L + 1)} ${f1(tipY)} ${f1(x0 + 6)} ${f1(tipY)}`;
  d += ` Q ${f1(x0)} ${f1(tipY)} ${f1(x0)} ${f1(tailY)}`;
  d += ' Z';

  return { d, topY, cLo, cHi, x0, x1 };
}

export default {
  id: 'newyear.pills',
  widgets: ['uptime', 'goal'],
  mount(api) {
    const widgetId = String(api.widgetId || '').toLowerCase();
    const hostId = HOSTS[widgetId];
    const spec = NEWYEAR_PILL_SNOW.pills[widgetId];
    let built = false;
    let active = false;

    if (!hostId || !spec) {
      console.warn(`${LOG} для виджета «${widgetId}» нет описания капсулы — шапка не смонтирована`);
      return { update() {}, destroy() {} };
    }

    const ensureCss = () => {
      if (document.getElementById(CSS_ID)) return;
      const link = document.createElement('link');
      link.id = CSS_ID;
      link.rel = 'stylesheet';
      link.href = new URL('./pills.css', import.meta.url).href;
      link.onerror = () => console.warn(`${LOG} pills.css не загрузился — шапка останется без анимации`);
      document.head.appendChild(link);
    };

    const build = () => {
      if (built) return true;
      const host = document.getElementById(hostId);
      if (!host) {
        console.warn(`${LOG} #${hostId} не найден — шапка не смонтирована (повторю на следующем апдейте конфига)`);
        return false;
      }
      ensureCss();

      const s = NEWYEAR_PILL_SNOW;
      const pw = spec.width;
      const W = pw + s.pad * 2;
      const rnd = mulberry32(spec.seed);
      const { d, topY, cLo, cHi, x0, x1 } = capPath(s, pw, rnd);

      let sparkles = '';
      for (let i = 0; i < s.sparkles; i++) {
        const sx = cLo + rnd() * (cHi - cLo);
        const sy = topY - 1 + rnd() * 4;
        sparkles += spark(
          sx, sy,
          (-rnd() * s.sparkleSeconds).toFixed(2),
          s.sparkleSeconds,
          0.45 + rnd() * 0.25,
          'ny-pspark'
        );
      }

      let flakes = '';
      for (let i = 0; i < s.flakes; i++) {
        const left = i % 2 === 0;
        const fx = left ? (2 + rnd() * (x0 - 3)) : (x1 + 1 + rnd() * (W - x1 - 3));
        const dx = (rnd() * 8 - 4);
        const fall = 44 + rnd() * 16;
        flakes += `<circle class="ny-pflake" cx="${f1(fx)}" cy="-6" r="${f2(1.1 + rnd() * 0.9)}" fill="${s.color}" style="--dx:${f1(dx)}px;--fall:${f1(fall)}px;--dur:${(s.flakeSeconds + rnd() * 3).toFixed(2)}s;--d:${(-rnd() * s.flakeSeconds).toFixed(2)}s"/>`;
      }

      const wrap = document.createElement('div');
      wrap.className = ROOT_CLASS;
      wrap.setAttribute('aria-hidden', 'true');
      wrap.style.top = `-${s.base}px`;
      wrap.style.left = `-${s.pad}px`;
      wrap.style.width = `${W}px`;
      wrap.style.height = `${s.height}px`;
      wrap.innerHTML = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${s.height}" width="${W}" height="${s.height}" aria-hidden="true" focusable="false">
<path d="${d}" transform="translate(0 2.5)" fill="${s.shade}" opacity="0.5"/>
<path d="${d}" fill="${s.color}"/>
${sparkles}${flakes}
</svg>`;
      host.appendChild(wrap);
      built = true;
      console.log(`${LOG} снежная шапка включена на «${widgetId}» (${W}×${s.height}, ${s.sparkles} искры + ${s.flakes} снежинки)`);
      return true;
    };

    const teardown = () => {
      const host = document.getElementById(hostId);
      const el = host ? host.querySelector(`.${ROOT_CLASS}`) : document.querySelector(`.${ROOT_CLASS}`);
      if (el) el.remove();
      if (built) console.log(`${LOG} снежная шапка выключена с «${widgetId}», DOM очищен`);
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