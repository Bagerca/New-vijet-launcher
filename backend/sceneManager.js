/* ФАЙЛ: backend/sceneManager.js — v5
 * РЕФРЕШ И ПОЧИНКА ИСТОЧНИКОВ. Неразрушающие, на едином сокете OBS.
 *
 * ЧТО ИСПРАВЛЕНО ПРОТИВ v4:
 *  • ensure() больше НЕ сеет виджет на все сцены пака. Источник создаётся и
 *    размещается ТОЛЬКО там, где он есть в раскладке data/pack-manifest.json.
 *    Раньше «Починить источник» добавлял виджет и на чужую сцену: строки
 *    раскладки там нет → элемент оставался сверху с масштабом 1 → полноэкранный
 *    фон накрывал сцену целиком («на Начале виден только фон»).
 *  • Новый источник создаётся на первой сцене СВОЕЙ раскладки, а не всегда
 *    на первой сцене пака.
 *  • Элементы вне раскладки НЕ удаляются и НЕ скрываются: они попадают в отчёт
 *    (offLayout), решение принимает стример.
 *
 * СОХРАНЕНО ИЗ v4: singleton + мьютекс connectObs, лечение shutdown:true перед
 * рефрешем, сохранение трансформа существующих источников, распознавание
 * /<id>/ и /widgets/<id>/, манифест как единственный реестр виджетов.
 */
const { obs, connectObs, safeDisconnect, delay } = require('./obs/connection');
const layout = require('./obs/layout');
const composite = require('./obs/composite');
const { listItems, ensureItem, applyTransform, setEnabledIfNeeded, placeItem } = require('./obs/sceneItems');

const COOLDOWN_MS = 5000;
const PRESS_GAP_MS = 160;

class SceneManager {
  constructor({ port, onCompositeRefresh }) {
    this.port = String(port);
    this._onCompositeRefresh = typeof onCompositeRefresh === 'function' ? onCompositeRefresh : null;
    this._busy = false;
    this._lastAt = 0;
    console.log(`[Scenes] Менеджер v5: манифест ${layout.isReady() ? 'готов' : 'НЕ ЗАГРУЖЕН'}`);
  }

  _isLayerSource(inputName, id) {
    return id === 'composite' || layout.isLayerName(inputName);
  }

  async _collect() {
    const { inputs } = await obs.call('GetInputList');
    const browsers = (inputs || []).filter(i => (i.unversionedInputKind || i.inputKind) === 'browser_source');
    const found = [];
    for (const b of browsers) {
      try {
        const s = await obs.call('GetInputSettings', { inputName: b.inputName });
        const settings = s.inputSettings || {};
        const id = layout.parseWidgetUrl(settings.url, this.port);
        if (!id) continue;
        if (this._isLayerSource(b.inputName, id)) continue;
        found.push({ name: b.inputName, id, shutdown: settings.shutdown === true });
      } catch (e) {
        console.warn('[Scenes] Настройки не прочитаны:', b.inputName, e.message);
      }
    }
    return found;
  }

  _parseTargets(raw) {
    if (Array.isArray(raw)) return raw.map(x => String(x).toLowerCase().trim()).filter(Boolean);
    if (typeof raw === 'string' && raw.trim()) return raw.toLowerCase().split(/[\s,]+/).filter(Boolean);
    return [];
  }

  _layerWidgetIds() {
    const ids = new Set();
    try {
      const state = composite.readState();
      for (const sc of Object.values(state.scenes || {})) {
        for (const layer of ((sc && sc.layers) || [])) {
          for (const item of (layer.items || [])) {
            if (item && item.id) ids.add(String(item.id).toLowerCase());
          }
        }
      }
    } catch (e) {
      console.warn('[Scenes] Состав слоёв не прочитан:', e.message);
    }
    return ids;
  }

  _refreshComposite(payload, ids, safe) {
    const present = this._layerWidgetIds();
    const skipped = [];
    let notFound = [];
    let targets = [];

    if (present.size === 0) {
      return {
        ok: false, composite: true,
        message: 'Режим «Слои» включён, но состав слоёв пуст. Нажмите «Собрать в слои» заново на Дашборде.',
        refreshed: [], skipped: [], notFound: [], failed: []
      };
    }

    if (safe) {
      targets = Array.from(present).filter(id => id !== 'player');
      if (present.has('player')) skipped.push('player');
    } else {
      const set = new Set(ids.filter(x => x !== 'all'));
      targets = Array.from(set).filter(id => present.has(id));
      notFound = Array.from(set).filter(id => !present.has(id));
    }

    if (targets.length === 0) {
      return {
        ok: false, composite: true,
        message: notFound.length
          ? `Виджет «${notFound.join(', ')}» не найден внутри слоёв — пересоберите слои на Дашборде.`
          : 'Внутри слоёв нечего перезагружать',
        refreshed: [], skipped, notFound, failed: []
      };
    }

    let delivered = false;
    try {
      delivered = this._onCompositeRefresh
        ? this._onCompositeRefresh({ widgets: targets, origin: payload.origin || 'scenes' }) !== false
        : false;
    } catch (e) {
      console.error('[Scenes] COMPOSITE_REFRESH не отправлен:', e.message);
    }

    const parts = [`Слои: перезагружено виджетов ${targets.length}`];
    if (skipped.length) parts.push('плеер не тронут');
    if (notFound.length) parts.push(`не найдены: ${notFound.join(', ')}`);
    if (!delivered) parts.push('шина недоступна');
    console.log(`[Scenes] composite-refresh → ${targets.join(', ')}`);

    return {
      ok: delivered && targets.length > 0, composite: true,
      message: parts.join(' · '),
      refreshed: delivered ? targets : [], skipped, notFound,
      failed: delivered ? [] : targets
    };
  }

  async refresh(payload = {}, { force = false } = {}) {
    const empty = { refreshed: [], skipped: [], notFound: [], failed: [], repaired: [] };
    if (this._busy) return { ok: false, message: 'Перезагрузка уже выполняется', ...empty };

    const since = Date.now() - this._lastAt;
    if (!force && since < COOLDOWN_MS) {
      return { ok: false, message: `Подождите ${Math.ceil((COOLDOWN_MS - since) / 1000)} с`, ...empty };
    }

    const ids = this._parseTargets(payload.widgets);
    const safe = ids.length === 0 || ids.includes('all');

    let layersMode = false;
    try { layersMode = composite.isLayersMode(); }
    catch (e) { console.warn('[Scenes] Режим сцен не определён, работаю как «Раздельно»:', e.message); }

    if (layersMode) {
      this._busy = true;
      try {
        const result = this._refreshComposite(payload, ids, safe);
        this._lastAt = Date.now();
        return result;
      } finally { this._busy = false; }
    }

    if (!layout.isReady()) {
      return { ok: false, message: 'Манифест раскладки недоступен — перезагрузка отменена', ...empty };
    }

    this._busy = true;
    const repaired = [];
    try {
      const connected = await connectObs(null, (m, t) => console.log(`[Scenes:${t || 'info'}] ${m}`), { label: 'scenes-refresh' });
      if (!connected) {
        return { ok: false, message: 'OBS не отвечает. Порт 4455, аутентификация снята.', ...empty };
      }

      const found = await this._collect();
      console.log(`[Scenes] Источники лаунчера в OBS: ${found.map(f => f.id).join(', ') || 'нет'}`);

      let targets;
      let skipped = [];
      let notFound = [];
      if (safe) {
        targets = found.filter(f => f.id !== 'player');
        if (found.some(f => f.id === 'player')) skipped.push('player');
      } else {
        const set = new Set(ids.filter(x => x !== 'all'));
        targets = found.filter(f => set.has(f.id));
        notFound = [...set].filter(id => !found.some(f => f.id === id));
      }

      if (targets.length === 0) {
        this._lastAt = Date.now();
        return {
          ok: false,
          message: notFound.length
            ? `Источник «${notFound.join(', ')}» не найден в OBS — нажмите «Починить источник» в дашборде виджета.`
            : 'Браузер-источники лаунчера не найдены в OBS',
          refreshed: [], skipped, notFound, failed: [], repaired
        };
      }

      const refreshed = [];
      const failed = [];
      for (const t of targets) {
        try {
          // Лечение мерцания: выгружаемый источник перезагружать бессмысленно.
          if (t.shutdown) {
            await obs.call('SetInputSettings', {
              inputName: t.name, inputSettings: { shutdown: false }, overlay: true
            });
            repaired.push(t.id);
            console.log(`[Scenes] ${t.id}: shutdown:false восстановлен`);
          }
          await obs.call('PressInputPropertiesButton', { inputName: t.name, propertyName: 'refreshnocache' });
          refreshed.push(t.id);
          console.log(`[Scenes] ↻ ${t.id}`);
        } catch (e) {
          failed.push(t.id);
          console.warn(`[Scenes] Ошибка рефреша ${t.name}:`, e.message);
        }
        await delay(PRESS_GAP_MS + Math.floor(Math.random() * 60));
      }

      this._lastAt = Date.now();
      const parts = [`Перезагружено источников: ${refreshed.length}`];
      if (repaired.length) parts.push(`выгрузка отключена: ${repaired.join(', ')}`);
      if (skipped.length) parts.push('плеер не тронут');
      if (notFound.length) parts.push(`не найдены: ${notFound.join(', ')}`);
      if (failed.length) parts.push(`ошибки: ${failed.join(', ')}`);
      return { ok: refreshed.length > 0, message: parts.join(' · '), refreshed, skipped, notFound, failed, repaired };
    } catch (e) {
      console.warn('[Scenes] Рефреш не удался:', e.message);
      return { ok: false, message: `OBS не отвечает (${e.message})`, ...empty };
    } finally {
      this._busy = false;
      await safeDisconnect();
    }
  }

  /**
   * Починка источника. Существующий трансформ и порядок НЕ трогаются.
   * Размещение — только на сценах, где виджет есть в раскладке пака.
   * Чужие для виджета сцены не изменяются: лишние элементы попадают в offLayout.
   */
  async ensure(payload = {}) {
    const id = String(payload.id || '').toLowerCase();
    const report = {
      id, created: false, scenes: [], enabled: false, refreshed: false,
      repaired: [], preserved: true, offLayout: [], noLayout: false
    };

    if (!layout.isReady()) {
      return { ok: false, message: 'Манифест раскладки недоступен — починка отменена', ...report };
    }
    const widget = layout.widgetById(id);
    if (!widget) return { ok: false, message: `Неизвестный виджет: ${id}`, ...report };

    let layersMode = false;
    try { layersMode = composite.isLayersMode(); } catch (e) { /* считаем split */ }
    if (layersMode) {
      const message = 'Включён режим «Слои». Сначала нажмите «Разобрать обратно» на Дашборде, затем «Починить источник».';
      console.log(`[Scenes] ensure(${id}) отклонён: режим слоёв`);
      return { ok: false, composite: true, message, ...report };
    }

    if (this._busy) return { ok: false, message: 'Другая операция с OBS уже выполняется', ...report };
    this._busy = true;

    try {
      const connected = await connectObs(null, (m, t) => console.log(`[Scenes:${t || 'info'}] ${m}`), { label: `ensure-${id}` });
      if (!connected) {
        return { ok: false, message: 'OBS не отвечает. Проверьте WebSocket 4455 без аутентификации.', ...report };
      }

      const { inputs } = await obs.call('GetInputList');
      const exists = (inputs || []).some(i => i.inputName === widget.name);
      const desiredUrl = layout.browserUrl(id, this.port);

      const { scenes } = await obs.call('GetSceneList');
      const names = (scenes || []).map(s => s.sceneName);
      const ctx = { webcam: null, screen: null, sysAudio: layout.SYS_AUDIO_SCENE, micAudio: layout.MIC_AUDIO_SCENE };
      try {
        for (const input of inputs || []) {
          const kind = input.unversionedInputKind || input.inputKind;
          if (!ctx.webcam && layout.INPUT_KINDS.webcam.includes(kind)) ctx.webcam = input.inputName;
          if (!ctx.screen && layout.INPUT_KINDS.screen.includes(kind)) ctx.screen = input.inputName;
        }
      } catch (e) { /* порядок будет частичным */ }

      const presentScenes = layout.PACK_SCENES.filter(s => names.includes(s));
      const targetScenes = presentScenes.filter(s => Boolean(layout.entryFor(s, widget.name, ctx)));
      report.noLayout = targetScenes.length === 0;
      if (report.noLayout) {
        console.warn(`[Scenes] «${widget.name}» не размещён ни на одной сцене раскладки — источник будет создан без размещения`);
      } else {
        console.log(`[Scenes] ensure(${id}): сцены по раскладке → ${targetScenes.join(', ')}`);
      }

      let createdOn = null;
      if (!exists) {
        const hostScene = targetScenes[0] || presentScenes[0] || layout.PACK_SCENES[0];
        await obs.call('CreateInput', {
          sceneName: hostScene,
          inputName: widget.name,
          inputKind: 'browser_source',
          inputSettings: {
            url: desiredUrl, width: widget.w, height: widget.h,
            css: layout.BROWSER_CSS, shutdown: false, reroute_audio: widget.audio
          }
        });
        report.created = true;
        createdOn = hostScene;
        console.log(`[Scenes] Создан источник «${widget.name}» на сцене «${hostScene}»`);
      } else {
        let current = {};
        try {
          current = (await obs.call('GetInputSettings', { inputName: widget.name })).inputSettings || {};
        } catch (e) {
          console.warn('[Scenes] Настройки не прочитаны:', e.message);
        }
        const patch = {};
        if (!layout.sameWidgetUrl(current.url, this.port, id)) patch.url = desiredUrl;
        if (Number(current.width) !== widget.w) patch.width = widget.w;
        if (Number(current.height) !== widget.h) patch.height = widget.h;
        if (current.shutdown !== false) { patch.shutdown = false; report.repaired.push('shutdown'); }
        if (Boolean(current.reroute_audio) !== widget.audio) patch.reroute_audio = widget.audio;
        if (Object.keys(patch).length) {
          await obs.call('SetInputSettings', { inputName: widget.name, inputSettings: patch, overlay: true });
          console.log(`[Scenes] «${widget.name}» починен: ${Object.keys(patch).join(', ')}`);
        }
      }

      for (const sceneName of presentScenes) {
        const row = layout.entryFor(sceneName, widget.name, ctx);

        if (!row) {
          // Чужая для виджета сцена: НИЧЕГО не создаём и не двигаем, только фиксируем.
          if (report.noLayout && createdOn && sceneName === createdOn) continue;
          try {
            const items = await listItems(sceneName);
            const stray = items.filter(i => i.sourceName === widget.name);
            if (stray.length) {
              report.offLayout.push({ scene: sceneName, count: stray.length });
              console.warn(`[Scenes] «${widget.name}» лежит на «${sceneName}» вне раскладки (${stray.length} элем.) — не трогаю`);
            }
          } catch (e) {
            console.warn(`[Scenes] Сцена ${sceneName} не прочитана:`, e.message);
          }
          continue;
        }

        try {
          const res = await ensureItem(sceneName, widget.name);
          const items = await listItems(sceneName);
          const item = items.find(i => i.sourceName === widget.name);
          if (!item) continue;
          if (res.created) {
            await applyTransform(sceneName, item.sceneItemId, {
              positionX: row.x, positionY: row.y, scaleX: row.sx, scaleY: row.sy,
              cropTop: row.crop.top, cropBottom: row.crop.bottom,
              cropLeft: row.crop.left, cropRight: row.crop.right
            });
            const desired = layout.sceneSourceNames(sceneName, ctx);
            await placeItem(sceneName, widget.name, desired);
          }
          if (await setEnabledIfNeeded(sceneName, item.sceneItemId, true, item.sceneItemEnabled)) {
            report.enabled = true;
          }
          report.scenes.push(sceneName);
        } catch (e) {
          console.warn(`[Scenes] Сцена ${sceneName}:`, e.message);
        }
      }

      try {
        await obs.call('PressInputPropertiesButton', { inputName: widget.name, propertyName: 'refreshnocache' });
        report.refreshed = true;
      } catch (e) {
        console.warn('[Scenes] Кэш не сброшен:', e.message);
      }

      this._lastAt = Date.now();
      const parts = [
        report.created ? 'Источник создан' : 'Источник проверен',
        `сцен по раскладке: ${report.scenes.length}`,
        report.created ? 'геометрия из пака' : 'раскладка сохранена'
      ];
      if (report.repaired.length) parts.push(`исправлено: ${report.repaired.join(', ')}`);
      if (report.noLayout) parts.push('в раскладке пака нет ни одной сцены для виджета');
      if (report.offLayout.length) {
        parts.push(`вне раскладки: ${report.offLayout.map(o => o.scene).join(', ')} — убери элемент вручную`);
      }
      console.log(`[Scenes] ensure(${id}) → ${parts.join(' · ')}`);
      return { ok: true, message: parts.join(' · '), ...report };
    } catch (e) {
      console.warn('[Scenes] ensure не удался:', e.message);
      return { ok: false, message: `OBS не отвечает (${e.message})`, ...report };
    } finally {
      this._busy = false;
      await safeDisconnect();
    }
  }
}

module.exports = SceneManager;