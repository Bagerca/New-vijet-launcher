// ФАЙЛ: tools/doctor/net.js
/* ФАЙЛ: tools/doctor/net.js — v1
* СЕТЕВЫЕ ПРОБНИКИ: TCP-порт, GET JSON, GET текст.
* Вынесено из tools/doctor.js v2.3 без изменения таймаутов и поведения.
*
* pingPort никогда не бросает — возвращает boolean.
* getJson/getText реджектятся при не-200 и таймауте: вызывающий чек
* сам решает, ошибка это или предупреждение.
*/
const net = require('net');
const http = require('http');
function pingPort(port, timeout = 800) {
return new Promise((resolve) => {
const sock = net.connect({ host: '127.0.0.1', port });
const done = (v) => { try { sock.destroy(); } catch (e) { /* ignore */ } resolve(v); };
sock.setTimeout(timeout);
sock.once('connect', () => done(true));
sock.once('timeout', () => done(false));
sock.once('error', () => done(false));
});
}
function getJson(url, timeout = 2500) {
return new Promise((resolve, reject) => {
const req = http.get(url, (res) => {
if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return; }
const chunks = [];
res.on('data', c => chunks.push(c));
res.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(e); } });
res.on('error', reject);
});
req.setTimeout(timeout, () => req.destroy(new Error('таймаут')));
req.on('error', reject);
});
}
function getText(url, timeout = 2500) {
return new Promise((resolve, reject) => {
const req = http.get(url, (res) => {
const chunks = [];
res.on('data', c => chunks.push(c));
res.on('end', () => resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks).toString('utf8') }));
res.on('error', reject);
});
req.setTimeout(timeout, () => req.destroy(new Error('таймаут')));
req.on('error', reject);
});
}
module.exports = { pingPort, getJson, getText };