// ФАЙЛ: widgets/chat/custom/tty.js
/* ФАЙЛ: widgets/chat/custom/tty.js — v1
* ПЕРСОНАЛЬНЫЙ БАБЛ «CRT-ТЕРМИНАЛ» для Tetlabot.
*
* Окно TTY целиком: строка заголовка с путём user@twitch:~/chat, приглашение
* оболочки, квадратный фосфорный аватар, ответ > NICK [MOD], TUI-разделитель,
* текст с мигающим блочным курсором и статус-строка в духе tmux.
*
* id = 'tty', а НЕ 'terminal': в skins.js уже есть встроенный скин 'terminal',
* реестр защищает builtin-id от перезаписи. Это отдельный персональный бабл.
*
* Контракт скина соблюдён: hook-классы .chat-user / .chat-time /
* .chat-text-inner / .chat-avatar / .chat-avatar-slot на месте;
* parts.flag / parts.reply / parts.badges / parts.media подключены —
* фото, ответы и бейджи не теряются. meta.html уже экранирован ядром.
*
* Путь в заголовке берётся из meta.user, поэтому бабл корректно выглядит
* и в детальном осмотре дашборда с чужим نمونه́ сообщения.
*
* ЭФФЕКТЫ: три фоновых бита 0/1 со своей фазой + сдвиг общей фазы, чтобы
* несколько терминалов не мигали курсором в такт. Ни одного таймера;
* onUnmount чистит DOM.
*/
import { registerSkin } from '../skins.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const BITS = ['0', '1', '0', '1', '▚', '▞', '::'];

registerSkin({
id: 'tty',
title: 'CRT-терминал',
hint: 'Окно TTY: чёрное стекло со сканлайнами, кислотный фосфор, приглашение оболочки, блочный курсор и статус-строка tmux. Аватар переводится в зелёный монохром.',
tone: 'dark',
usesBg: false,
css: `${new URL('./tty.css', import.meta.url).href}?v1`,
template(meta, parts) {
const login = String(meta.user || 'user').trim().toLowerCase().replace(/\s+/g, '_') || 'user';
return `
<div class="tty-shell">
<div class="tty-screen" aria-hidden="true"></div>
<span class="tty-sweep" aria-hidden="true"></span>
<span class="tty-bracket tty-tl" aria-hidden="true"></span>
<span class="tty-bracket tty-tr" aria-hidden="true"></span>
<span class="tty-bracket tty-bl" aria-hidden="true"></span>
<span class="tty-bracket tty-br" aria-hidden="true"></span>
<div class="tty-bar">
<span class="tty-dots" aria-hidden="true"><i></i><i></i><i></i></span>
<span class="tty-path">${esc(login)}@twitch</span>
<span class="tty-sep" aria-hidden="true">:</span>
<span class="tty-cwd">~/chat</span>
<span class="tty-bar-rule" aria-hidden="true"></span>
<span class="tty-ok">[ OK ]</span>
</div>
<div class="tty-body">
<header class="tty-head">
<span class="chat-avatar-slot tty-avatar-slot"><span class="chat-avatar"></span><span class="chat-avatar-ring"></span></span>
<span class="tty-id">
<span class="tty-prompt">viewer@stream:~$ whoami</span>
<span class="tty-name-line">
<span class="tty-caret" aria-hidden="true">&gt;</span>
<span class="chat-user"></span>
<span class="chat-badges">${parts.badges}</span>
</span>
</span>
</header>
<div class="tty-rule" aria-hidden="true"><i></i><em>┤ msg ├</em><i></i></div>
${parts.flag}
${parts.reply}
<div class="chat-text tty-text"><span class="chat-text-inner">${meta.html}</span><span class="tty-cursor" aria-hidden="true">█</span></div>
${parts.media}
</div>
<footer class="tty-status">
<time class="chat-time">${esc(meta.time)}</time>
<span class="tty-tag">UTF-8</span>
<span class="tty-tag">LF</span>
<span class="tty-spacer" aria-hidden="true"></span>
<span class="tty-meter" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
<span class="tty-geo">80×24</span>
</footer>
</div>`;
},
effects: {
onMount(el) {
const shell = el.querySelector('.tty-shell');
if (!shell) return;
// Разводим фазы: курсоры нескольких терминалов не должны мигать синхронно.
shell.style.setProperty('--tty-phase', `-${(Math.random() * 1.06).toFixed(2)}s`);
for (let i = 0; i < 3; i++) {
const bit = document.createElement('span');
bit.className = 'tty-bit';
bit.setAttribute('aria-hidden', 'true');
bit.textContent = BITS[Math.floor(Math.random() * BITS.length)];
bit.style.setProperty('--x', `${8 + Math.random() * 84}%`);
bit.style.setProperty('--dx', `${(Math.random() * 18 - 9).toFixed(1)}px`);
bit.style.setProperty('--fs', `${(9 + Math.random() * 4).toFixed(1)}px`);
bit.style.setProperty('--dur', `${(5.2 + Math.random() * 3.4).toFixed(2)}s`);
bit.style.setProperty('--d', `-${(Math.random() * 8).toFixed(2)}s`);
shell.appendChild(bit);
}
},
onUnmount(el) {
el.querySelectorAll('.tty-bit').forEach(n => n.remove());
}
}
});