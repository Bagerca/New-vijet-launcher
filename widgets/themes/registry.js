// ФАЙЛ: widgets/themes/registry.js
/* ФАЙЛ: widgets/themes/registry.js — v3
 * РЕЕСТР ДЕКОРАЦИЙ ТЕМ (статический, file:// safe).
 *
 * Добавил тему? Создай widgets/themes/<id>/<name>.js с default-экспортом
 * { id, widgets, mount } и добавь пару строк ниже. Основные файлы виджетов
 * (index.html / script.js / style.css) при этом НЕ меняются.
 *
 * НОВОЕ В v3: newyear.pills — снежные шапки на капсулах таймера эфира
 * и шкалы цели. Регистрация только объявляет расширение; показывает себя
 * оно или нет — решает сама тема по конфигу (theme.id).
 */
import { registerDecor } from '../shared/core/decor.js';
import newyearFrame from './newyear/frame.js';
import newyearScene from './newyear/scene.js';
import newyearPills from './newyear/pills.js';

registerDecor(newyearFrame);
registerDecor(newyearScene);
registerDecor(newyearPills);

console.log('[Themes] реестр декораций загружен: newyear.frame, newyear.scene, newyear.pills');