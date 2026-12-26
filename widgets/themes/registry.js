// ФАЙЛ: widgets/themes/registry.js
/* ФАЙЛ: widgets/themes/registry.js — v5
 * РЕЕСТР ДЕКОРАЦИЙ ТЕМ (статический, file:// safe).
 *
 * Добавил тему? Создай widgets/themes/<id>/<name>.js с default-экспортом
 * { id, widgets, mount } и добавь пару строк ниже. Основные файлы виджетов
 * (index.html / script.js / style.css) при этом НЕ меняются.
 *
 * НОВОЕ В v5: newyear.ticker — праздничная лента новостей (снежный нанос
 * с колпаком Санты, хвойный уголок с шарами под бейджем, красный тег
 * новости с золотой кромкой и искрой, снежинки мимо краёв).
 * Сигнальный цвет новости сохраняется: точка бейджа красится виджетом.
 *
 * Регистрация только объявляет расширение. Показывает себя оно или нет —
 * решает сама тема по конфигу (theme.id), поэтому по умолчанию декораций нет.
 */
import { registerDecor } from '../shared/core/decor.js';
import newyearFrame from './newyear/frame.js';
import newyearScene from './newyear/scene.js';
import newyearPills from './newyear/pills.js';
import newyearSocials from './newyear/socials.js';
import newyearTicker from './newyear/ticker.js';

registerDecor(newyearFrame);
registerDecor(newyearScene);
registerDecor(newyearPills);
registerDecor(newyearSocials);
registerDecor(newyearTicker);

console.log('[Themes] реестр декораций загружен: newyear.frame, newyear.scene, newyear.pills, newyear.socials, newyear.ticker');