// ФАЙЛ: widgets/shared/core/decor.js
/* ФАЙЛ: widgets/shared/core/decor.js — v1
* ДЕКOR-РАНТАЙМ (generic). Ядро НЕ знает ни об одной конкретной теме.
*
* Контракт расширения (descriptor):
*   { id: string, widgets: string[], mount(api) → { update(config), destroy() } }
*
*   api = { widgetId, source, root }   — root = document.body страницы виджета;
*   mount вызывается один раз, когда виджет подходит под widgets;
*   update(config) вызывается на КАЖДОМ применении конфига — расширение само
*   решает, показывать ли себя (тема включена / выключена);
*   destroy() вызывается при уходе страницы — расширение обязано убрать DOM.
*
* Регистрация — через registerDecor() из реестра тем (widgets/themes/registry.js).
* Реестр подключается баррелем widgets/shared/extensions.js, который импортирует
* фасад WidgetCore. Так в основных файлах виджетов нет ни строчки про темы.
*/

const registry = [];
const LOG = '[Decor]';

/** Регистрирует расширение. Невалидные записи отбрасываются с предупреждением. */
export function registerDecor(descriptor) {
try {
if (!descriptor || typeof descriptor !== 'object') throw new Error('descriptor не объект');
const id = String(descriptor.id || '').trim();
if (!id) throw new Error('не задан id');
if (!Array.isArray(descriptor.widgets) || descriptor.widgets.length === 0) throw new Error('не задан список widgets');
if (typeof descriptor.mount !== 'function') throw new Error('mount не функция');
if (registry.some(d => d.id === id)) {
console.warn(`${LOG} "${id}" уже зарегистрирован — пропускаю`);
return false;
}
registry.push({
id,
widgets: descriptor.widgets.map(w => String(w).toLowerCase()),
mount: descriptor.mount
});
console.log(`${LOG} зарегистрировано расширение "${id}" → ${descriptor.widgets.join(', ')}`);
return true;
} catch (e) {
console.error(`${LOG} регистрация расширения провалена:`, e.message);
return false;
}
}

export function createDecor(ctx) {
const mounted = new Map();

function matches(descriptor) {
return descriptor.widgets.includes(String(ctx.widgetId || '').toLowerCase());
}

/** Вызывается на каждом применении конфига. Монтирует подходящие расширения и обновляет их. */
function sync(config) {
for (const descriptor of registry) {
if (!matches(descriptor)) continue;
let entry = mounted.get(descriptor.id);
if (!entry) {
try {
const instance = descriptor.mount({
widgetId: ctx.widgetId,
source: ctx.source,
root: document.body
});
entry = { instance: instance || null };
mounted.set(descriptor.id, entry);
console.log(`${LOG} "${descriptor.id}" смонтирован на виджете ${ctx.widgetId}`);
} catch (e) {
console.error(`${LOG} mount "${descriptor.id}" упал:`, e);
continue;
}
}
try {
if (entry.instance && typeof entry.instance.update === 'function') entry.instance.update(config);
} catch (e) {
console.warn(`${LOG} update "${descriptor.id}" упал:`, e);
}
}
}

function shutdown() {
for (const [id, entry] of mounted) {
try {
if (entry.instance && typeof entry.instance.destroy === 'function') entry.instance.destroy();
} catch (e) {
console.warn(`${LOG} destroy "${id}" упал:`, e);
}
}
mounted.clear();
}

return { sync, shutdown };
}