// ФАЙЛ: backend/player/transportState.js
/* ФАЙЛ: backend/player/transportState.js — v6
* НОВОЕ В v6 (фаза D1): report() эмитит 'change' ТОЛЬКО при семантическом
* изменении (state / muted / duration / mode / instanceId). Секундные тики
* позиции обновляют серверный снимок, но НЕ будят получателей шины:
* дашборды экстраполируют время сами (controls._liveSeconds / liveSeconds).
* start/stop/togglePause/setMuted/seek по-прежнему эмитят всегда — это
* семантические события, их доставка обязательна.
*/
const EventEmitter = require('events');
class TransportState extends EventEmitter {
constructor() {
super();
this.state = 'IDLE';
this.currentTime = 0;
this.duration = 0;
this.muted = false;
this.ts = 0;
this.mode = null;
this.instanceId = null;
this._lastSig = this._sig();
}
_sig() {
return JSON.stringify([this.state, this.muted, this.duration, this.mode, this.instanceId]);
}
_emitIfChanged() {
const sig = this._sig();
if (sig === this._lastSig) return false;
this._lastSig = sig;
this.emit('change');
return true;
}
currentSeconds() {
let cur = this.currentTime;
if (this.state === 'PLAYING' && this.duration > 0) {
cur = Math.min(this.duration, cur + Math.max(0, (Date.now() - this.ts) / 1000));
}
return Math.max(0, cur);
}
payload() {
return {
state: this.state,
currentTime: this.currentSeconds(),
duration: this.duration,
muted: this.muted,
mode: this.mode,
instanceId: this.instanceId,
ts: Date.now()
};
}
report({ state, currentTime, duration, muted }, mode, instanceId) {
this.state = state === 'PAUSED' ? 'PAUSED' : (state === 'PLAYING' ? 'PLAYING' : 'IDLE');
this.currentTime = Number(currentTime) || 0;
this.duration = Number(duration) || 0;
this.muted = !!muted;
this.ts = Date.now();
this.mode = mode;
this.instanceId = instanceId;
this._emitIfChanged();
}
start(track, seconds = 0, state = 'PLAYING') {
this.state = state;
this.currentTime = Math.max(0, Number(seconds) || 0);
this.duration = 0;
this.ts = Date.now();
this._lastSig = this._sig();
this.emit('change');
}
stop() {
this.state = 'IDLE';
this.currentTime = 0;
this.duration = 0;
this.ts = Date.now();
this._lastSig = this._sig();
this.emit('change');
}
freeze() {
this.currentTime = this.currentSeconds();
this.ts = Date.now();
}
togglePause() {
const next = this.state === 'PLAYING' ? 'PAUSED' : 'PLAYING';
this.currentTime = this.currentSeconds();
this.state = next;
this.ts = Date.now();
this._lastSig = this._sig();
this.emit('change');
return next;
}
setMuted(muted) {
this.muted = !!muted;
this._lastSig = this._sig();
this.emit('change');
}
seek(seconds) {
const sec = Math.max(0, Number(seconds) || 0);
this.currentTime = this.duration > 0 ? Math.min(this.duration, sec) : sec;
this.ts = Date.now();
this.emit('change');
}
}
module.exports = TransportState;