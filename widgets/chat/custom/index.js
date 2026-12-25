// ФАЙЛ: widgets/chat/custom/index.js
/* ФАЙЛ: widgets/chat/custom/index.js — v6
 * Единая точка подключения персональных баблов.
 *
 * Добавил новый бабл? Создай custom/<id>.js + <id>.css, добавь import ниже
 * и строку в registry.js — реестр, выпадающий список дашборда, детальный
 * осмотр и команда !chatskin подхватят его автоматически.
 *
 * v6: подключён rose — «Розовый кварц» для ksusha__sher.
 * Реестр системных назначений ре-экспортируется отсюда, чтобы прикладной
 * код импортировал одну точку.
 */
import './hollow.js';
import './angel.js';
import './tty.js';
import './rose.js';
// import './myNextBubble.js';
export { PERSONAL_BUBBLES, systemBubbleFor, systemNicks } from './registry.js';