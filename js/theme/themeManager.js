// ФАЙЛ: js/theme/themeManager.js
/* ФАЙЛ: js/theme/themeManager.js — v3
 * МЕНЕДЖЕР СЕЗОННОЙ ТЕМЫ (синглтон-компонент лаунчера).
 *
 * НОВОЕ В v3 — ВЕРСИЯ ПАЛИТРЫ (до-применение новых модификаторов):
 *   Реестр модификаторов (data/themes/newyear/modifiers.js) растёт, а тема
 *   у стримера уже включена. Раньше новый модификатор доезжал только после
 *   ручного выкл/вкл. Теперь buildApplyPatch пишет theme.paletteVersion,
 *   и менеджер при старте/ресинке ОДИН РАЗ до-применяет патч, если версия
 *   активной темы ниже текущей (темы без версии считаются v1).
 *   Снимок прежних цветов НЕ перезаписывается — откат вернёт именно
 *   до-темные значения. При равных версиях ничего не применяется:
 *   ручные правки цветов после миграции не затираются.
 *
 * СОХРАНЕНО ИЗ v2:
 *   • применить / вернуть тему ОДНИМ патчем через store.updateConfig;
 *   • скин лаунчера: <link> на css/themes/newyear.css + data-theme на <html>;
 *   • подписка на Store → кнопка и скин синхронны во всех окнах;
 *   • делегированный клик по [data-sb-theme] — переживает перерисовки футера;
 *   • снимок прежних цветов в localStorage ЛАУНЧЕРА, не в конфиге стримера.
 *
 * Бутится сам при импорте (сайдбар импортирует модуль) — app.js не меняется.
 */
import { store } from '../store.js';
import {
  NEWYEAR_ID,
  NEWYEAR_TITLE,
  NEWYEAR_PALETTE_VERSION,
  isNewYear,
  collectSnapshot,
  buildApplyPatch,
  buildRestorePatch
} from '../../data/themes/newyear.js';

const LOG = '[Theme]';
const BACKUP_KEY = 'sp_theme_backup_v1';
const CSS_LINK_ID = 'ny-theme-css';
const CSS_HREF = 'css/themes/newyear.css';
const THEME_ATTR = 'data-theme';

class ThemeManager {
  constructor() {
    this._inited = false;
    this._clickBound = false;
    this._lastActive = null;
    this._paletteBusy = false;
    this._unsub = null;
  }

  init() {
    if (this._inited) return;
    this._inited = true;
    try {
      this._ensureCss();
      this._bindClicks();
      this._unsub = store.subscribe((state) => this._syncSkin(state));
      this._syncSkin(store.getState());
      console.log(`${LOG} менеджер темы запущен (тема: ${NEWYEAR_ID}, палитра v${NEWYEAR_PALETTE_VERSION})`);
    } catch (e) {
      console.error(`${LOG} init упал:`, e);
    }
  }

  /** CSS инертен без атрибута data-theme, поэтому линк живёт в <head> постоянно. */
  _ensureCss() {
    if (document.getElementById(CSS_LINK_ID)) return;
    const link = document.createElement('link');
    link.id = CSS_LINK_ID;
    link.rel = 'stylesheet';
    link.href = CSS_HREF;
    link.onload = () => console.log(`${LOG} стили темы загружены`);
    link.onerror = () => {
      console.warn(`${LOG} CSS темы не загрузился (${CSS_HREF}) — кнопка рабочая, скин деградирует.`);
      link.remove();
    };
    document.head.appendChild(link);
  }

  _bindClicks() {
    if (this._clickBound) return;
    this._clickBound = true;
    document.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-sb-theme]') : null;
      if (!btn || btn.disabled) return;
      e.preventDefault();
      this.toggle();
    });
  }

  _syncSkin(state) {
    try {
      const active = this.isActive(state);
      const root = document.documentElement;
      if (active) root.setAttribute(THEME_ATTR, NEWYEAR_ID);
      else root.removeAttribute(THEME_ATTR);
      if (this._lastActive !== active) {
        this._lastActive = active;
        console.log(`${LOG} скин лаунчера: ${active ? 'НОВЫЙ ГОД' : 'обычный'}`);
      }
      this._ensurePalette(state, active);
    } catch (e) {
      console.warn(`${LOG} синхронизация скина не удалась:`, e);
    }
  }

  /**
   * Новые модификаторы доезжают до УЖЕ активной темы один раз.
   * Снимок прежних цветов не трогаем: откат обязан вернуть до-темные значения.
   * Флаг _paletteBusy страхует от ре-ентранса (updateConfig нотифает синхронно).
   */
  _ensurePalette(state, active) {
    if (!active || this._paletteBusy) return;
    const theme = (state && state.config && state.config.theme) || {};
    const applied = Number(theme.paletteVersion) || 1;
    if (applied >= NEWYEAR_PALETTE_VERSION) return;
    this._paletteBusy = true;
    try {
      store.updateConfig(buildApplyPatch());
      store.addLog(
        `🎄 ${NEWYEAR_TITLE}: палитра обновлена до v${NEWYEAR_PALETTE_VERSION} — новые цвета применены без переключения темы.`,
        'info'
      );
      console.log(`${LOG} палитра до-применена: v${applied} → v${NEWYEAR_PALETTE_VERSION}`);
    } catch (e) {
      console.warn(`${LOG} до-применение палитры не удалось:`, e);
    } finally {
      this._paletteBusy = false;
    }
  }

  _readBackup() {
    try {
      const raw = localStorage.getItem(BACKUP_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (e) {
      console.warn(`${LOG} снимок прежних цветов не читается:`, e.message);
      return null;
    }
  }

  _writeBackup(values) {
    try {
      localStorage.setItem(BACKUP_KEY, JSON.stringify({ id: NEWYEAR_ID, ts: Date.now(), values }));
      return true;
    } catch (e) {
      console.warn(`${LOG} снимок не сохранён (откат вернёт дефолты):`, e.message);
      return false;
    }
  }

  _clearBackup() {
    try { localStorage.removeItem(BACKUP_KEY); } catch (e) { /* не критично */ }
  }

  isActive(state = store.getState()) {
    return isNewYear(state && state.config);
  }

  apply() {
    const state = store.getState();
    if (this.isActive(state)) {
      console.log(`${LOG} тема уже активна — повторное применение пропущено`);
      return true;
    }
    const saved = this._writeBackup(collectSnapshot(state.config));
    store.updateConfig(buildApplyPatch());
    store.addLog(
      `🎄 ${NEWYEAR_TITLE} применена: цвета виджетов обновятся на лету, на рамке вебки — гирлянда и мишура.${saved ? '' : ' Снимок цветов не сохранён: откат вернёт значения по умолчанию.'}`,
      saved ? 'success' : 'warn'
    );
    console.log(`${LOG} тема применена (палитра v${NEWYEAR_PALETTE_VERSION})`);
    return true;
  }

  restore() {
    const state = store.getState();
    if (!this.isActive(state)) {
      console.log(`${LOG} тема уже выключена — откат пропущен`);
      return true;
    }
    const backup = this._readBackup();
    const values = backup && backup.values ? backup.values : null;
    store.updateConfig(buildRestorePatch(values));
    this._clearBackup();
    store.addLog(
      values
        ? '🎄 Новогодняя тема снята — прежние цвета возвращены, декорации убраны.'
        : '🎄 Новогодняя тема снята — цвета возвращены к значениям по умолчанию.',
      'info'
    );
    console.log(`${LOG} откат выполнен (${values ? 'по снимку' : 'по дефолтам'})`);
    return true;
  }

  toggle() {
    try {
      return this.isActive() ? this.restore() : this.apply();
    } catch (e) {
      console.error(`${LOG} toggle упал:`, e);
      try { store.addLog(`Ошибка переключения темы: ${e.message}`, 'error'); } catch (e2) { /* журнал недоступен */ }
      return false;
    }
  }
}

export const themeManager = new ThemeManager();
themeManager.init();