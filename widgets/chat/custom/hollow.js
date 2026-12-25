// ФАЙЛ: widgets/chat/custom/hollow.js
/* ФАЙЛ: widgets/chat/custom/hollow.js — v4
* ПЕРСОНАЛЬНЫЙ БАБЛ «HALLOWNEST».
*
* ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v3:
*   Версия stylesheet поднята до ?v4 — исправление пустой полосы над плитой
*   (hollow.css v4) доезжает до превью и OBS без ручного сброса кэша.
*   Разметка не менялась: герб, строка «время · имя · бейджи», разделитель,
*   текст, фото. Плита теперь занимает весь бабл, поэтому шаг между
*   сообщениями снова равен ленточному --chat-gap.
*
* КОНТРАКТ СКИНА СОБЛЮДЁН: hook-классы .chat-user / .chat-time /
* .chat-text-inner / .chat-avatar / .chat-avatar-slot и ответные хуки на месте,
* parts.media и parts.reply подключены — фото и ответы не теряются.
* meta.html уже экранирован ядром; сырой текст не используется.
*
* ЭФФЕКТЫ: три споры с индивидуальной фазой + сдвиг фазы пульсаций, чтобы
* несколько баблов не дышали синхронно. Ни одного таймера; onUnmount чистит DOM.
*/
import { registerSkin } from '../skins.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* Угловая резьба: две дуги по кромке, парный завиток и ромб на диагонали. */
const CORNER = `
<svg viewBox="0 0 36 36" aria-hidden="true" focusable="false">
<g fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round">
<path d="M1 15 C1 7 7 1 15 1"/>
<path d="M6.5 19 C6.5 12 12 6.5 19 6.5"/>
<path d="M15 1 C19.4 1 21.6 4.2 20.4 7.2 C19.3 10 15.2 10.2 14.2 7.4 C13.6 5.6 15 4.1 16.7 4.7"/>
<path d="M1 15 C1 19.4 4.2 21.6 7.2 20.4 C10 19.3 10.2 15.2 7.4 14.2 C5.6 13.6 4.1 15 4.7 16.7"/>
</g>
<circle cx="16.9" cy="6.6" r="1.05" fill="currentColor"/>
<circle cx="6.6" cy="16.9" r="1.05" fill="currentColor"/>
<path d="M11 7.9 L14.1 11 L11 14.1 L7.9 11 Z" fill="currentColor" opacity="0.9"/>
</svg>`;

/* Крыло герба: прямая к медальону, крупный завиток и две листовые дуги. */
const WING = `
<svg viewBox="0 0 72 24" aria-hidden="true" focusable="false">
<g fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round">
<path d="M71 12 H36"/>
<path d="M36 12 C27 12 22 5.5 14.5 5.5 C7.5 5.5 4.5 10 6.6 14.2 C8.6 18 14.2 18 15 13.8 C15.5 11 12.6 9.2 10.4 10.8"/>
<path d="M45 12 C41 6.6 34.5 4.6 29.5 6.6"/>
<path d="M45 12 C41 17.4 34.5 19.4 29.5 17.4"/>
</g>
<circle cx="10.2" cy="12.6" r="1.15" fill="currentColor"/>
<circle cx="52" cy="12" r="1.5" fill="currentColor"/>
<circle cx="62" cy="12" r="0.9" fill="currentColor" opacity="0.7"/>
</svg>`;

/* Рога Рыцаря: два заполненных клина — читаются даже на мелком аватаре. */
const HORNS = `
<svg viewBox="0 0 64 26" aria-hidden="true" focusable="false">
<path d="M23 25.5 C21 16.5 16 9 8.5 2.5 C10.5 12 12.5 18.5 16.5 25.5 Z" fill="currentColor"/>
<path d="M41 25.5 C43 16.5 48 9 55.5 2.5 C53.5 12 51.5 18.5 47.5 25.5 Z" fill="currentColor"/>
<path d="M26 25.5 C27.5 21 30 19 32 19 C34 19 36.5 21 38 25.5 Z" fill="currentColor" opacity="0.55"/>
</svg>`;

/* Гроздь Заражения: пустулы с бликами. Ни gradient, ни id — только fill. */
function infection(seedShift) {
const bubbles = [
[24, 38, 12], [39.5, 30, 8.4], [27.5, 21.5, 6],
[13.5, 26, 4.6], [44, 44, 5], [35, 46.5, 3.4]
];
const body = bubbles.map(([cx, cy, r], i) => {
const k = (i + seedShift) % 3;
const base = k === 0 ? 'var(--hk-inf)' : (k === 1 ? 'var(--hk-inf-deep)' : 'var(--hk-inf)');
return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${base}"/>`
+ `<circle cx="${cx - r * 0.3}" cy="${cy - r * 0.34}" r="${r * 0.52}" fill="var(--hk-inf-hot)" opacity="0.6"/>`
+ `<circle cx="${cx - r * 0.42}" cy="${cy - r * 0.46}" r="${r * 0.17}" fill="#fff6e6" opacity="0.75"/>`;
}).join('');
return `
<svg viewBox="0 0 60 60" aria-hidden="true" focusable="false">
<circle cx="28" cy="34" r="27" fill="var(--hk-inf)" opacity="0.1"/>
${body}
</svg>`;
}

registerSkin({
id: 'hollow',
title: 'Hollow Knight',
hint: 'Резная табличка Hallownest на всю ширину чата: рога и медальон по центру, время и бейджи на равном отдалении от имени, Заражение сквозь кромку.',
tone: 'dark',
usesBg: false,
css: `${new URL('./hollow.css', import.meta.url).href}?v4`,
template(meta, parts) {
return `
<div class="hk-shell">
<div class="hk-plate" aria-hidden="true"></div>
<span class="hk-corner hk-tl" aria-hidden="true">${CORNER}</span>
<span class="hk-corner hk-tr" aria-hidden="true">${CORNER}</span>
<span class="hk-corner hk-bl" aria-hidden="true">${CORNER}</span>
<span class="hk-corner hk-br" aria-hidden="true">${CORNER}</span>
<span class="hk-inf hk-inf-bl" aria-hidden="true">${infection(0)}</span>
<span class="hk-inf hk-inf-tr" aria-hidden="true">${infection(1)}</span>
<div class="hk-body">
<header class="hk-crest">
<span class="hk-wing hk-wing-l" aria-hidden="true">${WING}</span>
<span class="hk-head">
<span class="hk-horns" aria-hidden="true">${HORNS}</span>
<span class="chat-avatar-slot hk-medal"><span class="chat-avatar"></span><span class="chat-avatar-ring"></span></span>
</span>
<span class="hk-wing hk-wing-r" aria-hidden="true">${WING}</span>
</header>
<div class="hk-name-row">
<time class="chat-time">${esc(meta.time)}</time>
<span class="chat-user"></span>
<span class="chat-badges">${parts.badges}</span>
</div>
<div class="hk-rule" aria-hidden="true"><i></i><b></b><i></i></div>
${parts.flag}
${parts.reply}
<div class="chat-text hk-text"><span class="chat-text-inner">${meta.html}</span></div>
${parts.media}
</div>
</div>`;
},
effects: {
onMount(el) {
const shell = el.querySelector('.hk-shell');
if (!shell) return;
// Разводим фазы пульсаций: несколько баблов не должны дышать в такт.
shell.style.setProperty('--hk-phase', `-${(Math.random() * 4).toFixed(2)}s`);
for (let i = 0; i < 3; i++) {
const sp = document.createElement('span');
sp.className = 'hk-spore';
sp.setAttribute('aria-hidden', 'true');
sp.style.setProperty('--x', `${12 + Math.random() * 76}%`);
sp.style.setProperty('--dx', `${(Math.random() * 26 - 13).toFixed(1)}px`);
sp.style.setProperty('--s', `${(3 + Math.random() * 2.4).toFixed(1)}px`);
sp.style.setProperty('--dur', `${(4.4 + Math.random() * 2.6).toFixed(2)}s`);
sp.style.setProperty('--d', `-${(Math.random() * 5).toFixed(2)}s`);
shell.appendChild(sp);
}
},
onUnmount(el) {
el.querySelectorAll('.hk-spore').forEach(s => s.remove());
}
}
});