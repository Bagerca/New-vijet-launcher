/* ФАЙЛ: widgets/bg/script.js — v2
Фон сцены «Общение». Слушает конфиг: акценты берёт у экрана начала,
видимость колодца чата — у мастер-тумблера чата (chat.isActive).
Колодец — часть фона, поэтому он живёт ниже камеры, рамки и ленты чата. */
function applyConfig(config) {
try {
if (!config || !config.widgets) return;
const sConf = config.widgets.startscreen;
if (sConf) {
if (sConf.accentPink) document.documentElement.style.setProperty('--accent-pink', sConf.accentPink);
if (sConf.accentGreen) document.documentElement.style.setProperty('--accent-green', sConf.accentGreen);
}
const chat = config.widgets.chat;
const chatOn = !(chat && (chat.isActive === false || String(chat.isActive) === 'false'));
const well = document.getElementById('chat-well');
if (well) well.classList.toggle('is-hidden', !chatOn);
} catch (e) {
console.warn('[BG] applyConfig:', e && e.message);
}
}
function connectWS() {
const ws = new WebSocket('ws://localhost:42069');
ws.onmessage = (event) => {
try {
const message = JSON.parse(event.data);
if (message.event === 'CONFIG_UPDATED') applyConfig(message.data);
} catch (e) { }
};
ws.onclose = () => setTimeout(connectWS, 3000);
}
fetch('http://localhost:42069/api/config')
.then(res => res.json())
.then(config => {
applyConfig(config);
connectWS();
})
.catch(() => connectWS());