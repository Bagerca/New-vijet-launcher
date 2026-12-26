// ФАЙЛ: data/themes/newyear/socials.js
/* ФАЙЛ: data/themes/newyear/socials.js — v3
 * НОВОГОДНИЙ ДЕКОР РОТАТОРА СОЦСЕТЕЙ. Чистый data-модуль.
 *
 * ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v2 — «СНЕГ НА УГЛАХ ИМЕЕТ ПРОСВЕТЫ»:
 *   В спеку шапки добавлен radius — радиус скругления капсулы
 *   (#social-rotator → border-radius: 18px). Генератор snowCap.js обводит
 *   нижнюю границу по этому радиусу, поэтому между снегом и стеклом
 *   больше нет тёмного клина, а боковой язык сливается с шапкой.
 *   Вылет и язык подобраны под новую геометрию: шапка садится плотнее.
 *
 * Остальное без изменений: колпак Санты, хвойный уголок с шарами,
 * искра у бейджа, снежинки. Цвет платформы не трогаем — иконка, точка
 * и название красятся инлайном из networks.js.
 */
import { NEWYEAR_COLORS } from '../newyear.js';

export const NEWYEAR_SOCIALS = {
  palette: {
    ivory: '#fffaf3',
    pearl: '#fdf2e6',
    champagne: '#f7e6cd',
    ink: '#2a1a12',
    pineGlow: 'rgba(21, 154, 78, 0.14)',
    redGlow: 'rgba(224, 36, 60, 0.13)',
    gold: '#d4a017',
    goldHi: '#ffdf8a',
    goldLine: 'rgba(196, 146, 26, 0.50)',
    goldSoft: 'rgba(255, 215, 110, 0.32)',
    snow: '#ffffff',
    snowMid: '#fbfdff',
    snowBottom: '#e8f0f9',
    snowShade: '#b9cee4',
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
   * СНЕЖНАЯ ШАПКА. radius ОБЯЗАН совпадать с border-radius капсулы
   * в widgets/socials/style.css (18px) — по нему генератор обводит углы.
   * rise — сколько холста над кромкой, dip — заход на стекло по центру,
   * tail — длина языка ниже угла, over — вылет холста за края капсулы.
   */
  snow: {
    radius: 18,
    rise: 20, over: 9, dip: 5, tail: 9,
    seed: 20261226,
    bumpMin: 18, bumpMax: 26,
    peakMin: 10, peakMax: 17,
    valleyMin: 3, valleyMax: 6,
    frost: 7
  },

  hat: { width: 38, height: 30, top: -22, left: -5, tilt: -10, swaySeconds: 5.4 },
  sprig: { width: 44, height: 50, offset: 3, drop: 26, swaySeconds: 6.2 },
  ring: { shimmerSeconds: 3.6 },
  star: { size: 10, twinkleSeconds: 2.8 },
  flakes: { seconds: 8.5, fall: 72 }
};