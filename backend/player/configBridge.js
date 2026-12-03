/* ФАЙЛ: backend/player/configBridge.js — v7
 * ТОНКИЙ АДАПТЕР над configManager. Сам ничего не пишет на диск и не хранит копию.
 *
 * ГЛАВНОЕ ИСПРАВЛЕНИЕ v7 — ПОТЕРЯ ЗАПИСЕЙ КОНФИГА.
 *   v6 отбрасывала любую не-патч запись, у которой baseRev равна текущей ревизии:
 *       if (!patch && baseRev !== null && Number(baseRev) === current) return this.get();
 *   Шина (wsHub._flushConfigWrites) передаёт собранный объект БЕЗ флага patch,
 *   а baseRev у актуального клиента ВСЕГДА равен серверной ревизии. Итог: обычная
 *   правка из лаунчера или виджета классифицировалась как «эхо» и терялась.
 *   UI показывал новое значение, сервер не коммитил, после ресинка значение откатывалось.
 *
 *   Эвристика удалена целиком. No-op определяет сам configManager.commit() через diff:
 *   пустой diff ⇒ changed:false ⇒ событие 'change' не эмитится. Настоящее эхо
 *   отсекается там же, без побочных потерь.
 *
 * Сохранено: проксирование чтения, предупреждение о записи из отставшей ревизии,
 * meta события 'change' = { rev, ops, source, exclude } для адресной рассылки.
 *
 * Диагностика: на каждую запись печатается ОДНА строка результата —
 *   [ConfigBridge] ws: rev 3, ключей 1 → рассылка   (запись применена)
 *   [ConfigBridge] ws: изменений нет (no-op)        (значение не изменилось)
 */
const EventEmitter = require('events');
const configManager = require('../configManager');

class ConfigBridge extends EventEmitter {
  constructor() {
    super();
    console.log('[ConfigBridge] v7: единый писатель — configManager, эхо-эвристика удалена');
  }

  /** Полный конфиг копией (для HTTP/IPC). */
  get() { return configManager.getConfig(); }

  /** Ссылка только для чтения — горячие пути плеера. НЕ мутировать. */
  peek() { return configManager.peek(); }

  getRev() { return configManager.getRev(); }

  player() {
    const conf = this.peek();
    return (conf && conf.widgets && conf.widgets.player) ? conf.widgets.player : {};
  }

  isEnabled() {
    const v = this.player().enabled;
    return !(v === false || String(v) === 'false');
  }

  isBgEnabled() {
    const v = this.player().playlistEnabled;
    return v === true || String(v) === 'true';
  }

  isShuffle() {
    const v = this.player().playlistShuffle;
    return v === true || String(v) === 'true';
  }

  /**
   * Единая точка записи для всех клиентов.
   * @param {object} input — объект-патч либо ops (при patch:true)
   * @param {object} opts — { patch, source, exclude, baseRev }
   * @returns {object} полный конфиг после записи
   */
  update(input, { patch = false, source = 'unknown', exclude = [], baseRev = null } = {}) {
    if (!input) {
      console.warn(`[ConfigBridge] ${source}: пустой вход — запись пропущена`);
      return this.get();
    }

    const current = configManager.getRev();
    const base = Number(baseRev);
    if (baseRev !== null && Number.isFinite(base)) {
      if (base < current) {
        console.warn(`[ConfigBridge] ${source} пишет из rev ${base} при текущей ${current} — сливаю по ключам`);
      } else if (base > current) {
        console.warn(`[ConfigBridge] ${source} прислал rev ${base} выше серверной ${current} — сервер авторитетен`);
      }
    }

    let res;
    try {
      res = patch
        ? configManager.applyPatch(input, { source })
        : configManager.mergeConfig(input, { source });
    } catch (e) {
      console.error(`[ConfigBridge] ${source}: запись упала — ${e.message}`);
      return this.get();
    }

    if (res.error) {
      console.error(`[ConfigBridge] ${source}: отказ записи — ${res.error}`);
      return res.config;
    }

    if (res.changed) {
      const keys = Object.keys(res.ops || {}).length;
      console.log(`[ConfigBridge] ${source}: rev ${res.rev}, ключей ${keys} → рассылка`);
      this.emit('change', res.config, { rev: res.rev, ops: res.ops, source, exclude });
    } else {
      console.log(`[ConfigBridge] ${source}: изменений нет (no-op), rev ${res.rev}`);
    }

    return res.config;
  }

  reload() {
    const config = configManager.reload();
    const rev = configManager.getRev();
    console.log(`[ConfigBridge] reload: rev ${rev} → полная рассылка`);
    // ops пуст: шина обязана разослать ПОЛНЫЙ конфиг, иначе proto-2 клиенты
    // проигнорируют пустой CONFIG_PATCH и останутся со старым снимком.
    this.emit('change', config, { rev, ops: {}, source: 'reload', exclude: [] });
    return config;
  }
}

module.exports = ConfigBridge;