/* ФАЙЛ: widgets/shoutout/dashboard/labPanel.js — v2 (адресат по умолчанию «Везде»: «Показать» идёт и в превью, и в OBS) */
import { PRESETS, TARGETS, cleanLogin, val, setText } from './constants.js';

const DEFAULT_TARGET = 'all';

export class LabPanel {
  constructor({ root, store, toast }) {
    this.root = root;
    this.store = store;
    this.toast = toast;
    this.target = DEFAULT_TARGET;
    this._mounted = false;
  }

  mount() {
    this._mounted = true;
    this._syncTarget();
    console.log('[ShoutoutDash:lab] смонтирован, адресат по умолчанию:', this.target);
  }

  unmount() { this._mounted = false; }

  _syncTarget() {
    this.root.querySelectorAll('[data-so-act="target"]').forEach(b => {
      const on = b.getAttribute('data-arg') === this.target;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  setTarget(id) {
    if (!TARGETS.some(t => t.id === id)) return;
    this.target = id;
    this._syncTarget();
    this.toast.info({
      preview: '«Показать» шлёт только в превью лаунчера.',
      obs: '«Показать» шлёт в OBS — на живой стрим.',
      all: '«Показать» шлёт и в превью, и в OBS.'
    }[id]);
  }

  applyPreset(id) {
    const p = PRESETS.find(x => x.id === id);
    if (!p) return;
    const input = document.getElementById('so-lab-user');
    if (input) input.value = p.user;
    this.send();
  }

  _guard(target, user) {
    if (!user) { this.toast.error('Ник выглядит некорректно. Пример: buster или ksusha__sher.'); return false; }
    if (target !== 'preview' && !this.store.getState().serverOnline) {
      this.toast.error('Нет связи с сервером — рекомендация в OBS не доставлена.');
      return false;
    }
    return true;
  }

  send(forceTarget) {
    const target = forceTarget || this.target;
    const user = cleanLogin(val('so-lab-user', ''));
    if (!this._guard(target, user)) return;
    const emitId = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    this.store.broadcastAction('TEST_SHOUTOUT', { user, target, emitId });
    const where = { preview: 'в превью', obs: 'в OBS — на стрим', all: 'в превью и OBS' }[target];
    this.toast.success(`Рекомендация ${user} отправлена ${where}.`);
  }

  sendObs() { this.send('obs'); }

  onKey(e) {
    if (!e.target || e.target.id !== 'so-lab-user') return false;
    if (e.key === 'Enter') { e.preventDefault(); this.send(); return true; }
    return false;
  }

  render(state, live) {
    if (!this._mounted) return;
    const mute = live && live.soundEnabled === false ? ' Звук выключен в настройках.' : '';
    const text = `Звук: data/sounds/shoutout.mp3. Enter — отправка.${mute}`;
    setText('so-lab-note', text);
  }
}