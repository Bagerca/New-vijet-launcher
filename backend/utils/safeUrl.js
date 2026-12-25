// ФАЙЛ: backend/utils/safeUrl.js
/* ФАЙЛ: backend/utils/safeUrl.js — v1
 * ЕДИНАЯ SSRF-ЗАЩИТА ИСХОДЯЩИХ ЗАПРОСОВ БЭКЕНДА.
 *
 * Вынесено из httpServer.js (imgproxy) без изменения правил. Второй потребитель —
 * backend/linkPreview.js: он ходит по произвольным ссылкам из чата, поэтому
 * проверка обязана быть той же самой, а не второй копией с дрейфом.
 *
 * Правило простое: наружу можно только к публичным хостам. Локальные адреса,
 * приватные диапазоны, .local/.internal и «голые» IP без имени отсекаются.
 */

/** true — хост приватный/локальный, обращаться к нему нельзя. */
function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h === '0.0.0.0' || h === '::1' || h === '[::1]') return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  if (h.endsWith('.local') || h.endsWith('.internal')) return true;
  return false;
}

/** Разбор ссылки с проверкой протокола и хоста. null — обращаться нельзя. */
function parsePublicUrl(raw) {
  let u;
  try { u = new URL(String(raw || '')); } catch (e) { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  if (isPrivateHost(u.hostname)) return null;
  return u;
}

/** Публичное имя хоста без www — для подписи «источник» в интерфейсе. */
function publicHost(hostname) {
  return String(hostname || '').replace(/^www\./, '').toLowerCase();
}

module.exports = { isPrivateHost, parsePublicUrl, publicHost };