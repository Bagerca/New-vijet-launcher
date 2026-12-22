// ФАЙЛ: widgets/bg/script.js
/* ФАЙЛ: widgets/bg/script.js — v3
* Фон сцены «Общение»: акценты берёт у экрана начала, видимость колодца чата —
* у мастер-тумблера чата (chat.isActive).
*
* ЧТО ИСПРАВЛЕНО ПРОТИВ v2 (пункт G оптимизации):
*   Убраны СОБСТВЕННЫЙ WebSocket и СОБСТВЕННЫЙ fetch('/api/config').
*   Страница уже грузит widgets/shared/pageDecor.js, который держит соединение,
*   здоровается с сервером, шлёт телеметрию и получает конфиг. Раньше жили ОБА
*   транспорта: два сокета, два запроса конфига, два обработчика. Второй сокет
*   не здоровался и висел в реестре как неопознанный клиент — именно он давал
*   «clients 20» при «OBS 18 + превью 1» в отчёте метрик, и получал копию
*   каждой телеметрии впустую.
*
*   Теперь конфиг приходит из рантайма DOM-событием 'sp:config'. Это слабая
*   связь: прикладной код не знает про сокет, рантайм не знает про акценты.
*
* Порядок загрузки в index.html гарантирует корректность: этот классический
* скрипт исполняется раньше модуля pageDecor.js, поэтому слушатель уже стоит,
* когда рантайм раздаст первый снимок.
*/
(function () {
  'use strict';

  const CONFIG_EVENT = 'sp:config';

  function applyConfig(config) {
    try {
      if (!config || !config.widgets) return;
      const sConf = config.widgets.startscreen;
      if (sConf) {
        if (sConf.accentPink) document.documentElement.style.setProperty('--accent-pink', sConf.accentPink);
        if (sConf.accentGreen) document.documentElement.style.setProperty('--accent-green', sConf.accentGreen);
      }
      const chat = config.widgets.chat;
      const chatOn = !(chat && (chat.isActive === false || String(chat.isActive) === 'false'));
      const well = document.getElementById('chat-well');
      if (well) well.classList.toggle('is-hidden', !chatOn);
    } catch (e) {
      console.warn('[BG] applyConfig:', e && e.message);
    }
  }

  window.addEventListener(CONFIG_EVENT, (e) => {
    const detail = e && e.detail;
    if (detail && detail.config) applyConfig(detail.config);
  });

  console.log('[BG] v3 запущен: транспорт отдан pageDecor, конфиг приходит событием sp:config');
})();