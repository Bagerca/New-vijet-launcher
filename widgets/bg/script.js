// ФАЙЛ: widgets/bg/script.js
/* ФАЙЛ: widgets/bg/script.js — v4 (единый колодец чата)
* Фон сцены «Общение».
*
* ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v3:
*   Колодец получил ЗАГОЛОВОК — тот же компонент, что на «Начале» и «Конце»
*   (widgets/shared/sceneChatWell.js). Раньше на «Общении» было голое стекло,
*   а на других сценах стекло с заголовком и заглушкой; теперь вид один.
*   Заголовок берётся из startscreen.chatTitle — у виджета фона нет своего
*   блока конфига, он и акценты уже давно наследует от «Начала».
*
*   Скрипт стал ES-модулем ради импорта общего компонента. Порядок в
*   index.html сохранён: он исполняется раньше pageDecor.js, поэтому
*   слушатель 'sp:config' уже стоит к первому снимку конфига.
*
* СОХРАНЕНО ИЗ v3: собственного WebSocket и fetch нет — транспорт страницы
* один (shared/pageDecor.js), конфиг приходит DOM-событием 'sp:config'.
* Видимость колодца по-прежнему следует за мастер-тумблером чата.
*/
import { createChatWell, CHAT_WELL_TITLE } from '../shared/sceneChatWell.js';

const CONFIG_EVENT = 'sp:config';
const root = document.documentElement;

const well = createChatWell(document.getElementById('chat-well'), {
title: CHAT_WELL_TITLE,
visible: true
});

function normalizeHex(value, fallback) {
let h = String(value ?? '').trim();
if (!h) return fallback;
if (!h.startsWith('#')) h = '#' + h;
if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
return /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : fallback;
}

function applyConfig(config) {
try {
if (!config || !config.widgets) return;
const sConf = config.widgets.startscreen || {};
root.style.setProperty('--accent-pink', normalizeHex(sConf.accentPink, '#ff007f'));
root.style.setProperty('--accent-green', normalizeHex(sConf.accentGreen, '#00ff66'));
const chat = config.widgets.chat || {};
const chatOn = !(chat.isActive === false || String(chat.isActive) === 'false');
well.update({ title: sConf.chatTitle, visible: chatOn });
} catch (e) {
console.warn('[BG] applyConfig:', e && e.message);
}
}

window.addEventListener(CONFIG_EVENT, (e) => {
const detail = e && e.detail;
if (detail && detail.config) applyConfig(detail.config);
});

window.addEventListener('pagehide', () => well.destroy());

console.log('[BG] v4 запущен: общий колодец чата с заголовком, транспорт отдан pageDecor');