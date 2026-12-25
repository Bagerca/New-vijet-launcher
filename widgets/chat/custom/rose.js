// ФАЙЛ: widgets/chat/custom/rose.js
/* ФАЙЛ: widgets/chat/custom/rose.js — v1
 * ПЕРСОНАЛЬНЫЙ БАБЛ «РОЗОВЫЙ КВАРЦ» для ksusha__sher.
 *
 * Мягкая перламутровая карточка без тематической привязки: розовый кварц,
 * жемчужный медальон аватара с розовым кольцом, имя малиновым, моно-время,
 * градиентная линейка с искрой-ромбом, текст по левому краю. Классическая
 * шапка бабла (не табличка), но полная ширина — единый ритм ленты.
 *
 * КОНТРАКТ СКИНА СОБЛЮДЁН: hook-классы .chat-user / .chat-time /
 * .chat-text-inner / .chat-avatar / .chat-avatar-slot / .chat-avatar-ring
 * на месте; parts.flag / parts.reply / parts.badges / parts.media подключены —
 * фото, ответы, бейджи и флаги не теряются. meta.html уже экранирован ядром;
 * время проходит через esc(). Текстовый блок рендерится только при непустом
 * meta.html — фото-сообщения без пустого зазора.
 *
 * ИСКРА И ВСПЛЫВАЮЩИЕ ИСКРЫ — чистый CSS (ромбы), ни одного SVG-defs:
 * коллизий идентификаторов между баблами в ленте нет.
 *
 * ЭФФЕКТЫ: три искры с индивидуальной фазой, сносом и дальностью подъёма +
 * сдвиг общей фазы (--rs-phase) для блика и кольца — несколько баблов не
 * дышат синхронно. Ни одного JS-таймера; onUnmount чистит DOM.
 */
import { registerSkin } from '../skins.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

registerSkin({
  id: 'rose',
  title: 'Розовый кварц',
  hint: 'Мягкий перламутровый бабл: розовый кварц и пудра, жемчужный медальон аватара, искра-ромб на разделителе, всплывающие искры и медленный перламутровый блик. Своя палитра — розовый и малиновый.',
  tone: 'light',
  usesBg: false,
  css: `${new URL('./rose.css', import.meta.url).href}?v1`,
  template(meta, parts) {
    const textBlock = meta.html
      ? `<div class="chat-text rs-text"><span class="chat-text-inner">${meta.html}</span></div>`
      : '';
    return `
<div class="rs-shell">
<div class="rs-plate" aria-hidden="true"><span class="rs-sheen"></span></div>
<div class="rs-body">
<header class="rs-head">
<span class="chat-avatar-slot rs-medal"><span class="chat-avatar"></span><span class="chat-avatar-ring"></span></span>
<span class="rs-id">
<span class="rs-name-line">
<span class="chat-user"></span>
<span class="chat-badges">${parts.badges}</span>
</span>
<time class="chat-time">${esc(meta.time)}</time>
</span>
</header>
<div class="rs-rule" aria-hidden="true"><i></i><b class="rs-gem"></b><i></i></div>
${parts.flag}
${parts.reply}
${textBlock}
${parts.media}
</div>
</div>`;
  },
  effects: {
    onMount(el) {
      const shell = el.querySelector('.rs-shell');
      if (!shell) return;
      // Разводим фазы: блик и кольцо нескольких баблов не должны дышать в такт.
      shell.style.setProperty('--rs-phase', `-${(Math.random() * 8).toFixed(2)}s`);
      for (let i = 0; i < 3; i++) {
        const sp = document.createElement('span');
        sp.className = 'rs-spark';
        sp.setAttribute('aria-hidden', 'true');
        sp.style.setProperty('--x', `${(8 + Math.random() * 84).toFixed(1)}%`);
        sp.style.setProperty('--dx', `${(Math.random() * 28 - 14).toFixed(1)}px`);
        sp.style.setProperty('--s', `${(4.5 + Math.random() * 2.5).toFixed(1)}px`);
        sp.style.setProperty('--rise', `-${(120 + Math.random() * 90).toFixed(0)}px`);
        sp.style.setProperty('--dur', `${(5.6 + Math.random() * 3.0).toFixed(2)}s`);
        sp.style.setProperty('--d', `-${(Math.random() * 8).toFixed(2)}s`);
        shell.appendChild(sp);
      }
    },
    onUnmount(el) {
      el.querySelectorAll('.rs-spark').forEach(n => n.remove());
    }
  }
});