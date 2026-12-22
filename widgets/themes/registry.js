// ФАЙЛ: widgets/themes/registry.js
/* ФАЙЛ: widgets/themes/registry.js — v2
* РЕЕСТР ДЕКОРАЦИЙ ТЕМ (статический, file:// safe).
*
* Добавил тему? Создай widgets/themes/<id>/<name>.js с default-экспортом
* { id, widgets, mount } и добавь пару строк ниже. Основные файлы виджетов
* (index.html / script.js / style.css) при этом НЕ меняются.
*
* Регистрация только объявляет расширение. Показывает себя оно или нет —
* решает сама тема по конфигу (theme.id), поэтому по умолчанию декораций нет.
*/
import { registerDecor } from '../shared/core/decor.js';
import newyearFrame from './newyear/frame.js';
import newyearScene from './newyear/scene.js';

registerDecor(newyearFrame);
registerDecor(newyearScene);

console.log('[Themes] реестр декораций загружен: newyear.frame, newyear.scene');