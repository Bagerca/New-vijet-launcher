// ФАЙЛ: widgets/chat/custom/registry.js
/* ФАЙЛ: widgets/chat/custom/registry.js — v4
 * СИСТЕМНЫЙ РЕЕСТР ПЕРСОНАЛЬНЫХ БАБЛОВ (чистые данные, без зависимостей).
 *
 * «Баблы включены по умолчанию для людей, чьи баблы есть в системе»:
 * ник → id кастомного скина. Назначение из конфига не требуется — оно
 * применяется само. Конфиг хранит только ПЕРЕКРЫТИЯ:
 *   userSkins[nick] = "skinId" | { skin, accent?, params?, enabled? } | false
 * где enabled:false / false — точечное отключение системного бабла.
 *
 * НОВОЕ В v4: ksusha__sher → rose («Розовый кварц»: перламутровая розовая
 * карточка, жемчужный медальон, искры и блик). Без тематической привязки —
 * просто красивая розовая эстетика для стримерши.
 *
 * Добавил новый персональный бабл? Создай custom/<id>.js + <id>.css,
 * подключи его в custom/index.js и допиши сюда строку «ник: id».
 * Реестр читают skins.js (резолв), config.js (нормализация),
 * runtime/commands.js (чат-команды) и дашборд (список назначений).
 */
export const PERSONAL_BUBBLES = Object.freeze({
  bagercaa: 'hollow',
  to_be_ang: 'angel',
  tetlabot: 'tty',
  ksusha__sher: 'rose'
});

/** Системный бабл ника либо null. */
export function systemBubbleFor(nick) {
  const key = String(nick || '').trim().toLowerCase();
  return PERSONAL_BUBBLES[key] || null;
}

/** Все ники с системными баблами. */
export function systemNicks() {
  return Object.keys(PERSONAL_BUBBLES);
}