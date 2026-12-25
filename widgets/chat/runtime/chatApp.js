// ФАЙЛ: widgets/chat/runtime/chatApp.js
/* ФАЙЛ: widgets/chat/runtime/chatApp.js — v5 (предпоказ ссылок + пересборка вложений)
*
* НОВОЕ В v5:
*   • вложения навешивает ОДНА функция decorateMessage (фото + ссылки),
*     вызывается и на приёме, и при пересборке;
*   • при смене настроек вложений живые баблы ПЕРЕСОБИРАЮТСЯ: выключил
*     «Предпоказ ссылок» — адреса вернулись в текст, включил — снова карточки.
*     Раньше такое переключение оставило бы сообщение без ссылки вообще;
*   • телеметрия считает ссылки: CHAT_STATE.links, CHAT_MESSAGE.links.
*
* СОХРАНЕНО ИЗ v4: прогрев CSS системных баблов, фильтры, пауза/очистка,
*   ограничение ленты, дедуп по id, единый транспорт send().
*/
import { WidgetCore } from '../../shared/WidgetCore.js';
import { normalizeChatConfig, chatTokens, chatFlags, splitList, CHAT_DEFAULTS } from '../config.js';
import { getSkin, ensureSkinCss } from '../skins.js';
import { PERSONAL_BUBBLES } from '../custom/registry.js';
import { createBubble, repaintBubble, rebuildBubble, unmountEffects } from './bubbleRenderer.js';
import { esc, nowTime, fromTest, decorateMessage } from './messageSource.js';

const OUT_MS = 420;
const HEARTBEAT_MS = 4000;

/** Ключи, которые меняют СОСТАВ вложений — только они требуют пересборки. */
function attachSignature(c) {
  return JSON.stringify([
    c.showImages, c.imageAllHosts, c.imageHosts,
    c.showLinkPreviews, c.linkPreviewMax
  ]);
}

export function createChatApp({ container, list, source }) {
  const App = {
    config: normalizeChatConfig(CHAT_DEFAULTS),
    alive: new Map(),
    queue: [],
    seen: new Set(),
    unique: new Set(),
    counters: { total: 0, emotes: 0, dropped: 0, links: 0 },
    _attachSig: '',

    init() {
      if (!container || !list) { console.error('[Chat] Контейнер виджета не найден.'); return; }
      container.dataset.preview = source === 'preview' ? 'on' : 'off';
      this.applyConfig(CHAT_DEFAULTS);
      console.log(`[Chat] v5 старт (${source}): системные баблы + фото + карточки ссылок`);
    },

    /** Единая точка отправки: фасад сам добавит зонд в *_STATE и сделает fallback. */
    send(action, payload) {
      WidgetCore.sendAction(action, { ...payload, source });
    },

    report() {
      let links = 0;
      for (const entry of this.alive.values()) links += (entry.meta.links || []).length;
      this.send('CHAT_STATE', {
        visible: this.config.isActive,
        count: this.alive.size,
        unique: this.unique.size,
        emotes: this.counters.emotes,
        dropped: this.counters.dropped,
        links,
        skin: this.config.skin,
        paused: this.config.paused,
        queued: this.queue.length,
        ts: Date.now()
      });
    },

    warmSkinCss(c) {
      const ids = new Set([c.skin]);
      for (const v of Object.values(c.userSkins)) {
        const id = typeof v === 'string' ? v : (v && v.skin);
        if (id) ids.add(id);
      }
      if (c.customBubbles !== false) {
        for (const id of Object.values(PERSONAL_BUBBLES)) ids.add(id);
      }
      ids.forEach(id => ensureSkinCss(getSkin(id)).catch(() => {}));
    },

    applyConfig(raw) {
      if (!container || !list) return;
      try {
        const prevLife = this.config.messageLife;
        const prevMax = this.config.maxMessages;
        const wasPaused = this.config.paused;
        this.config = normalizeChatConfig(raw);
        const c = this.config;

        Object.entries(chatTokens(c)).forEach(([k, v]) => container.style.setProperty(k, v));
        container.dataset.dir = c.direction;
        container.dataset.mask = c.fadeMask ? 'on' : 'off';
        container.dataset.paused = c.paused ? 'on' : 'off';
        container.classList.toggle('is-hidden', !c.isActive);
        Object.entries(chatFlags(c)).forEach(([k, v]) => list.setAttribute(k, v));
        this.warmSkinCss(c);

        const sig = attachSignature(c);
        const rebuild = sig !== this._attachSig;
        this._attachSig = sig;
        for (const entry of this.alive.values()) {
          if (rebuild) {
            decorateMessage(entry.meta, c);
            rebuildBubble(entry.el, entry.meta, c);
          } else {
            repaintBubble(entry.el, entry.meta, c);
          }
        }

        if (c.maxMessages < prevMax) this.cap();
        if (c.messageLife !== prevLife) for (const e of this.alive.values()) this.schedule(e);
        if (wasPaused && !c.paused) this.flush();
        this.report();
      } catch (e) {
        console.error('[Chat] applyConfig провален:', e);
      }
    },

    reason(meta) {
      const c = this.config;
      if (!c.isActive) return 'чат скрыт';
      const nick = String(meta.user || '').toLowerCase();
      if (splitList(c.blockedUsers).includes(nick)) return 'игнор-лист';
      const low = String(meta.text || '').toLowerCase();
      if (splitList(c.blockedWords).some(w => w && low.includes(w))) return 'бан-слово';
      if (c.hideCommands && String(meta.text || '').trim().startsWith('!')) return 'команда';
      const b = meta.badges || {};
      const isMod = b.mod || b.broadcaster;
      if (c.allowMode === 'mods' && !isMod) return 'только модераторы';
      if (c.allowMode === 'subs' && !isMod && !b.subscriber && !b.founder) return 'только сабы';
      if (c.allowMode === 'vip' && !isMod && !b.subscriber && !b.founder && !b.vip) return 'только VIP/сабы';
      return null;
    },

    push(meta) {
      if (!meta || this.seen.has(meta.id)) return;
      this.seen.add(meta.id);
      if (this.seen.size > 600) this.seen.clear();

      const why = this.reason(meta);
      if (why) {
        this.counters.dropped++;
        this.send('CHAT_FILTERED', { user: meta.user, color: meta.color, text: meta.text, reason: why, ts: Date.now() });
        this.report();
        return;
      }

      try {
        decorateMessage(meta, this.config);
        if (meta.images.length) {
          console.log(`[Chat] Фото распознано: ${meta.images.length} (${meta.images.map(f => f.host).join(', ')})`);
        }
        if (meta.links.length) {
          console.log(`[Chat] Ссылки на карточки: ${meta.links.length} (${meta.links.map(l => l.host).join(', ')})`);
        }
      } catch (e) {
        console.warn('[Chat] Разбор вложений упал, показываю текстом:', e);
        meta.images = [];
        meta.links = [];
      }

      if (this.config.paused) {
        this.queue.push(meta);
        if (this.queue.length > 40) this.queue.shift();
        this.report();
        return;
      }
      this.render(meta);
    },

    render(meta) {
      try {
        const c = this.config;
        const el = createBubble(meta, c);
        if (c.direction === 'top') list.prepend(el);
        else list.appendChild(el);
        const entry = { el, meta, timer: null };
        this.alive.set(meta.id, entry);
        this.unique.add(String(meta.user || '').toLowerCase());
        if (this.unique.size > 400) this.unique.clear();
        this.counters.total++;
        this.counters.emotes += meta.emoteCount || 0;
        this.counters.links += (meta.links || []).length;
        this.schedule(entry);
        this.cap();
        this.send('CHAT_MESSAGE', {
          id: meta.id, user: meta.user, color: meta.color, text: meta.text,
          skin: el.dataset.skin, kind: meta.kind, emotes: meta.emoteCount || 0,
          images: (meta.images || []).length,
          links: (meta.links || []).length,
          reply: meta.reply ? meta.reply.user : null, ts: Date.now()
        });
        this.report();
      } catch (e) {
        console.error('[Chat] Рендер сообщения провален:', e, meta);
      }
    },

    schedule(entry) {
      if (entry.timer) { clearTimeout(entry.timer); entry.timer = null; }
      const life = this.config.messageLife;
      if (!life) return;
      entry.timer = setTimeout(() => this.remove(entry.meta.id, true), life * 1000);
    },

    remove(id, animate) {
      const entry = this.alive.get(id);
      if (!entry) return;
      this.alive.delete(id);
      if (entry.timer) clearTimeout(entry.timer);
      unmountEffects(entry.el);
      if (!animate) { entry.el.remove(); this.report(); return; }
      entry.el.classList.remove('is-in');
      entry.el.classList.add('is-out');
      setTimeout(() => { entry.el.remove(); this.report(); }, OUT_MS);
    },

    cap() {
      while (this.alive.size > this.config.maxMessages) {
        this.remove(this.alive.keys().next().value, true);
      }
    },

    clear(silent) {
      for (const id of Array.from(this.alive.keys())) this.remove(id, true);
      this.queue = [];
      if (!silent) this.system('Чат очищен модератором.');
      this.report();
    },

    flush() {
      const pending = this.queue.splice(0, this.queue.length);
      pending.forEach(m => this.render(m));
      if (pending.length) console.log(`[Chat] Пауза снята — выпущено ${pending.length}`);
    },

    system(text) {
      this.render({
        id: 'sys-' + Date.now() + Math.random().toString(36).slice(2, 6),
        user: 'Система', color: '#00e5ff', text, html: esc(text),
        time: nowTime(), kind: 'system', badges: {}, emoteCount: 0, reply: null, images: [], links: []
      });
    },

    handleAction(action, payload) {
      if (action === 'CHAT_TEST') { this.push(fromTest(payload)); return; }
      if (action === 'CHAT_CLEAR') { this.clear(false); return; }
      if (action === 'CHAT_REQUEST_STATE') { this.report(); return; }
      if (action === 'CHAT_FLUSH') { this.flush(); }
    }
  };

  App.heartbeat = setInterval(() => App.report(), HEARTBEAT_MS);
  setTimeout(() => App.report(), 600);
  return App;
}