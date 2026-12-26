// ФАЙЛ: data/themes/newyear/ticker.js
/* ФАЙЛ: data/themes/newyear/ticker.js — v1
 * НОВОГОДНИЙ ДЕКОР БЕГУЩЕЙ СТРОКИ. Чистый data-модуль: без DOM и Node API.
 *
 * АРТ-НАПРАВЛЕНИЕ: «праздничная лента новостей». Белое стекло строки
 * становится тёплой слоновой костью с хвойным подсветом слева и красным
 * справа, сверху садится снежный нанос — тот же генератор snowCap.js,
 * что у таймера, шкалы цели и ротатора соцсетей, поэтому семья капсул
 * читается как один набор. На наносе слева — колпак Санты, под бейджем
 * на шнурах качаются два шара с хвойной веточкой, мимо краёв падают
 * снежинки, а тег новости (.t-highlight) превращается в красный подарок
 * с золотой кромкой и мерцающей искрой.
 *
 * ЦВЕТ НОВОСТИ НЕ ТРОГАЕМ: точку бейджа виджет красит инлайном из
 * message.color — она продолжает кодировать смысл новости. Праздник
 * живёт в оправе и в теге, а не в сигнальном цвете.
 *
 * Импортируется напрямую модулем widgets/themes/newyear/ticker.js.
 * NEWYEAR_COLORS берётся из барреля темы.
 */
import { NEWYEAR_COLORS } from '../newyear.js';

export const NEWYEAR_TICKER = {
  palette: {
    /* стекло строки */
    ivory: '#fffaf3',
    pearl: '#fdf2e6',
    champagne: '#f7e6cd',
    ink: '#2a1a12',
    badgeInk: 'rgba(42, 26, 18, 0.72)',
    badgeTint: 'rgba(21, 154, 78, 0.07)',
    pineGlow: 'rgba(21, 154, 78, 0.13)',
    redGlow: 'rgba(224, 36, 60, 0.13)',
    /* золото оправы */
    gold: '#d4a017',
    goldHi: '#ffdf8a',
    goldLine: 'rgba(196, 146, 26, 0.50)',
    goldSoft: 'rgba(255, 215, 110, 0.32)',
    /* снег: объём сверху вниз + холодная тень */
    snow: '#ffffff',
    snowMid: '#fbfdff',
    snowBottom: '#e8f0f9',
    snowShade: '#b9cee4',
    /* тег новости: белый текст на красном ≥ 4.8:1 */
    tagA: '#d21f36',
    tagB: '#a8172c',
    tagInk: '#ffffff',
    tagLine: 'rgba(255, 215, 110, 0.55)',
    /* колпак, хвоя, шары */
    hatRed: NEWYEAR_COLORS.red,
    hatRedHi: '#ff6b7d',
    hatRedDeep: '#a8172c',
    fir: '#1f7a42',
    firHi: '#3fd06e',
    ballRed: NEWYEAR_COLORS.red,
    ballRedHi: '#ff8a97',
    ballRedDeep: '#8f1526',
    ballGold: '#d4a017',
    ballGoldHi: '#fff0c2'
  },

  /**
   * СНЕЖНЫЙ НАНОС. radius ОБЯЗАН совпадать с border-radius строки
   * (widgets/ticker/style.css → 14px): по нему нижняя граница обходит
   * скруглённый угол и не оставляет просвета между снегом и стеклом.
   * Бугорки крупнее, чем у коротких капсул: лента длинная (800px).
   */
  snow: {
    radius: 14,
    rise: 18, over: 10, dip: 5, tail: 9,
    seed: 31122026,
    bumpMin: 22, bumpMax: 34,
    peakMin: 9, peakMax: 15,
    valleyMin: 3, valleyMax: 6,
    frost: 10
  },

  /** Колпак Санты рисуется ВНУТРИ холста наноса, над точкой бейджа. */
  hat: { scale: 0.7, x: 8, y: -3, tilt: -8 },

  /** Хвойный уголок с шарами: свисает под бейджем, текст не задевает. */
  sprig: { width: 40, height: 44, left: 6, drop: 26, swaySeconds: 6.4 },

  /** Золотое кольцо точки, искра тега, снежинки мимо краёв. */
  ring: { seconds: 2.6 },
  star: { size: 7, seconds: 2.9 },
  flakes: { seconds: 9, fall: 78 }
};