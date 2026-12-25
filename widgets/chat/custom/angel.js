// ФАЙЛ: widgets/chat/custom/angel.js
/* ФАЙЛ: widgets/chat/custom/angel.js — v1
* ПЕРСОНАЛЬНЫЙ БАБЛ «АНГЕЛ» для to_be_ang.
*
* Композиция: парящий нимб над кромкой плиты, пернатые крылья по бокам от
* жемчужного медальона с аватаром, имя-гравировка между временем и бейджами,
* золотой разделитель со звездой. Сверху вниз опадают перья.
*
* Контракт скина соблюдён: hook-классы .chat-user / .chat-time /
* .chat-text-inner / .chat-avatar / .chat-avatar-slot и ответные хуки на месте;
* parts.flag / parts.reply / parts.badges / parts.media подключены —
* фото, ответы и бейджи не теряются. meta.html уже экранирован ядром.
*
* Крыло строится из шести настоящих перьев (лист + жилка), а не из одного
* овала: на крупном осмотре в дашборде видна фактура оперения.
* Ни градиентов, ни id внутри SVG — значит нет коллизий идентификаторов
* между несколькими баблами в ленте.
*
* ЭФФЕКТЫ: три пера с индивидуальной фазой, сносом, поворотом и дальностью
* падения + сдвиг фазы пульсаций, чтобы баблы не дышали синхронно.
* Ни одного таймера; onUnmount чистит DOM.
*/
import { registerSkin } from '../skins.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* Угловая резьба оклада: дуга по кромке, парный завиток, ромб на диагонали. */
const CORNER = `
<svg viewBox="0 0 34 34" aria-hidden="true" focusable="false">
<g fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round">
<path d="M2 16 C2 8 8 2 16 2"/>
<path d="M16 2 C21 2 23.2 5.6 21.6 8.2 C20.1 10.6 16.1 9.9 15.7 7.3"/>
<path d="M2 16 C2 21 5.6 23.2 8.2 21.6 C10.6 20.1 9.9 16.1 7.3 15.7"/>
<path d="M8.6 8.6 C11.8 11 13.8 14 14.8 18"/>
</g>
<circle cx="21.9" cy="7.1" r="1.05" fill="currentColor"/>
<circle cx="7.1" cy="21.9" r="1.05" fill="currentColor"/>
<path d="M11 7.9 L14.1 11 L11 14.1 L7.9 11 Z" fill="currentColor" opacity="0.85"/>
</svg>`;

/* Четырёхлучевая звезда разделителя. */
const STAR = `
<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
<path d="M8 0 L9.7 6.3 L16 8 L9.7 9.7 L8 16 L6.3 9.7 L0 8 L6.3 6.3 Z" fill="currentColor"/>
</svg>`;

/* Перья крыла: [длина, подъём, плотность]. База у медальона, веер наружу. */
const WING_FEATHERS = [
[70, 13, 0.95], [61, 8, 0.90], [51, 3, 0.85],
[41, -2, 0.80], [31, -7, 0.72], [21, -12, 0.62]
];

function wing() {
const bx = 74;
const by = 20;
const body = WING_FEATHERS.map(([len, rise, op]) => {
const tx = bx - len;
const ty = by - rise;
const c1x = (bx - len * 0.45).toFixed(1);
const c1y = (ty - 7).toFixed(1);
const c2x = (bx - len * 0.5).toFixed(1);
const c2y = (ty + 6).toFixed(1);
const ribX = (bx - len * 0.88).toFixed(1);
const ribY = (by - rise * 0.88).toFixed(1);
return `<path d="M${bx} ${by} Q ${c1x} ${c1y} ${tx} ${ty} Q ${c2x} ${c2y} ${bx} ${by} Z" fill="var(--ag-feather)" opacity="${op}"/>`
+ `<path d="M${bx} ${by} L ${ribX} ${ribY}" stroke="var(--ag-gold)" stroke-width="0.7" opacity="0.4"/>`;
}).join('');
return `
<svg viewBox="0 0 76 40" aria-hidden="true" focusable="false">
<g stroke="var(--ag-gold-deep)" stroke-width="0.5" stroke-opacity="0.35">${body}</g>
</svg>`;
}

const WING_SVG = wing();

registerSkin({
id: 'angel',
title: 'Ангел',
hint: 'Небесная табличка: парящий золотой нимб, пернатые крылья у медальона, лучи света и опадающие перья. Тёплая слоновая кость с литургическим золотом.',
tone: 'light',
usesBg: false,
css: `${new URL('./angel.css', import.meta.url).href}?v1`,
template(meta, parts) {
return `
<div class="ag-shell">
<div class="ag-plate" aria-hidden="true"></div>
<span class="ag-rays" aria-hidden="true"></span>
<span class="ag-halo" aria-hidden="true"></span>
<span class="ag-corner ag-tl" aria-hidden="true">${CORNER}</span>
<span class="ag-corner ag-tr" aria-hidden="true">${CORNER}</span>
<span class="ag-corner ag-bl" aria-hidden="true">${CORNER}</span>
<span class="ag-corner ag-br" aria-hidden="true">${CORNER}</span>
<div class="ag-body">
<header class="ag-crest">
<span class="ag-wing ag-wing-l" aria-hidden="true">${WING_SVG}</span>
<span class="chat-avatar-slot ag-medal"><span class="chat-avatar"></span><span class="chat-avatar-ring"></span></span>
<span class="ag-wing ag-wing-r" aria-hidden="true">${WING_SVG}</span>
</header>
<div class="ag-name-row">
<time class="chat-time">${esc(meta.time)}</time>
<span class="chat-user"></span>
<span class="chat-badges">${parts.badges}</span>
</div>
<div class="ag-rule" aria-hidden="true"><i></i><span class="ag-star">${STAR}</span><i></i></div>
${parts.flag}
${parts.reply}
<div class="chat-text ag-text"><span class="chat-text-inner">${meta.html}</span></div>
${parts.media}
</div>
</div>`;
},
effects: {
onMount(el) {
const shell = el.querySelector('.ag-shell');
if (!shell) return;
// Разводим фазы: несколько ангельских баблов не должны дышать в такт.
shell.style.setProperty('--ag-phase', `-${(Math.random() * 4).toFixed(2)}s`);
for (let i = 0; i < 3; i++) {
const f = document.createElement('span');
f.className = 'ag-feather';
f.setAttribute('aria-hidden', 'true');
f.style.setProperty('--x', `${10 + Math.random() * 80}%`);
f.style.setProperty('--dx', `${(Math.random() * 44 - 22).toFixed(1)}px`);
f.style.setProperty('--w', `${(5.5 + Math.random() * 3).toFixed(1)}px`);
f.style.setProperty('--rot', `${(140 + Math.random() * 220).toFixed(0)}deg`);
f.style.setProperty('--fall', `${(190 + Math.random() * 120).toFixed(0)}px`);
f.style.setProperty('--dur', `${(6.2 + Math.random() * 3.4).toFixed(2)}s`);
f.style.setProperty('--d', `-${(Math.random() * 8).toFixed(2)}s`);
shell.appendChild(f);
}
},
onUnmount(el) {
el.querySelectorAll('.ag-feather').forEach(f => f.remove());
}
}
});