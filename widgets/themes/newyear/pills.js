// ФАЙЛ: widgets/themes/newyear/pills.js
/* ФАЙЛ: widgets/themes/newyear/pills.js — v2
 * СНЕЖНАЯ ШАПКА НА КАПСУЛАХ: таймер эфира (uptime) и шкала цели (goal).
 *
 * ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v1 — «СНЕГ НА УГЛАХ ИМЕЕТ ПРОСВЕТЫ»:
 *   Собственный capPath удалён. Шапку строит общий snowCap.js — тот же,
 *   что у ротатора соцсетей. Нижняя граница обводит скруглённый угол
 *   капсулы и заводит язык на 2px внутрь стекла, поэтому тёмного клина
 *   между снегом и стеклом больше нет, а язык не отрывается от шапки.
 *   Бугорки равной ширины — «игл» на гребне не бывает.
 *
 * СЛОИ (сохранено): шапка z-index 1 — выше стекла капсулы, но НИЖЕ её
 * контента (.up-content / .goal-content, z2) и флага «ТЕСТ» шкалы (z3).
 * Текст, время и цифры никогда не перекрываются снегом.
 *
 * ВИДИМОСТЬ: шапка — потомок контейнера капсулы, поэтому наследует его
 * скрытие мастер-тумблером и входную анимацию. Отдельной логики не нужно.
 *
 * ПРОИЗВОДИТЕЛЬНОСТЬ: геометрия строится один раз детерминированным PRNG,
 * дальше работает только CSS (opacity/transform) — ни одного JS-таймера.
 * Сон неактивной сцены ставит анимации на паузу сам.
 */
import { NEWYEAR_ID, NEWYEAR_PILL_SNOW } from '../../../data/themes/newyear.js';
import { f1, f2, spark } from './svg.js';
import { capSvg } from './snowCap.js';

const ROOT_CLASS = 'ny-pill-snow';
const CSS_ID = 'ny-pill-snow-css';
const LOG = '[NewYear:pills]';

/** Контейнер капсулы на странице виджета. */
const HOSTS = {
  uptime: 'uptime-container',
  goal: 'goal-container'
};

export default {
  id: 'newyear.pills',
  widgets: ['uptime', 'goal'],
  mount(api) {
    const widgetId = String(api.widgetId || '').toLowerCase();
    const hostId = HOSTS[widgetId];
    const S = NEWYEAR_PILL_SNOW;
    const spec = S.pills[widgetId];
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

      const cap = capSvg({ ...S, ...spec });
      const { xL, xR, base, peakMin, peakMax } = cap.crown;

      /* Иней-искры на гребне: фазы разводятся индексом, без Math.random. */
      let sparkles = '';
      for (let i = 0; i < S.sparkles; i++) {
        const t = (i + 0.5) / Math.max(1, S.sparkles);
        const sx = xL + 6 + t * Math.max(1, xR - xL - 12);
        const sy = base - peakMin - (i % 2) * (peakMax - peakMin) * 0.4;
        sparkles += spark(
          sx, sy,
          (-(i * S.sparkleSeconds) / Math.max(1, S.sparkles)).toFixed(2),
          S.sparkleSeconds,
          0.45 + (i % 3) * 0.12,
          'ny-pspark'
        );
      }

      /* Снежинки живут только в вылетах холста — над текстом не пролетают. */
      let flakes = '';
      for (let i = 0; i < S.flakes; i++) {
        const left = i % 2 === 0;
        const fx = left ? 2 + (i % 3) : cap.width - 3 - (i % 3);
        const dx = left ? 3 : -3;
        const fall = cap.height + 12;
        flakes += `<circle class="ny-pflake" cx="${f1(fx)}" cy="-6" r="${f2(1.1 + (i % 2) * 0.6)}" fill="${S.color}" style="--dx:${f1(dx)}px;--fall:${f1(fall)}px;--dur:${(S.flakeSeconds + i * 1.4).toFixed(2)}s;--d:${(-i * 2.3).toFixed(2)}s"/>`;
      }

      const wrap = document.createElement('div');
      wrap.className = ROOT_CLASS;
      wrap.setAttribute('aria-hidden', 'true');
      wrap.style.top = `${cap.top}px`;
      wrap.style.left = `${cap.left}px`;
      wrap.style.width = `${cap.width}px`;
      wrap.style.height = `${cap.height}px`;
      wrap.innerHTML = cap.svg.replace(
        /<\/svg>\s*$/,
        `${sparkles}${flakes}</svg>`
      );
      host.appendChild(wrap);
      built = true;
      console.log(`${LOG} снежная шапка включена на «${widgetId}»: углы обведены без просветов (${cap.width}×${cap.height})`);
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