/* ФАЙЛ: backend/obs/sceneItems.js — v2
 * ОПЕРАЦИИ НАД ЭЛЕМЕНТАМИ СЦЕНЫ. Все изменения — точечные и идемпотентные.
 *
 * Ключевое addition: порядок слоёв через СЛОТЫ.
 * Наши виджеты выстраиваются в нужном относительном порядке ВНУТРИ тех позиций,
 * которые они уже занимают. Сторонние источники (камера, захват, картинки)
 * не сдвигаются ни на один слой — раскладка стримера остаётся нетронутой.
 */

const { obs } = require('./connection');

const EPS = 0.01;

async function listItems(sceneName) {
  const { sceneItems } = await obs.call('GetSceneItemList', { sceneName });
  return sceneItems || [];
}

async function findItem(sceneName, sourceName) {
  const items = await listItems(sceneName);
  return items.find(i => i.sourceName === sourceName) || null;
}

/**
 * Гарантирует ровно один элемент источника. НЕ трогает трансформ и порядок.
 * @returns {Promise<{itemId:number, created:boolean, removed:number}>}
 */
async function ensureItem(sceneName, sourceName) {
  const items = await listItems(sceneName);
  const mine = items.filter(i => i.sourceName === sourceName);

  if (mine.length === 0) {
    const res = await obs.call('CreateSceneItem', { sceneName, sourceName, sceneItemEnabled: true });
    return { itemId: res.sceneItemId, created: true, removed: 0 };
  }

  let removed = 0;
  for (let i = 1; i < mine.length; i++) {
    try {
      await obs.call('RemoveSceneItem', { sceneName, sceneItemId: mine[i].sceneItemId });
      removed++;
      console.log(`[SceneItems] ${sceneName}: убран дубль «${sourceName}»`);
    } catch (e) {
      console.warn('[SceneItems] Дубль не удалён:', sourceName, e.message);
    }
  }
  return { itemId: mine[0].sceneItemId, created: false, removed };
}

/** Совместимость со старым API. */
async function enforceSingleItem(sceneName, sourceName) {
  const res = await ensureItem(sceneName, sourceName);
  return res.itemId;
}

async function removeIfPresent(sceneName, sourceName) {
  const items = await listItems(sceneName);
  for (const item of items.filter(i => i.sourceName === sourceName)) {
    await obs.call('RemoveSceneItem', { sceneName, sceneItemId: item.sceneItemId });
  }
}

async function raiseToTop(sceneName, sceneItemId) {
  const items = await listItems(sceneName);
  await obs.call('SetSceneItemIndex', {
    sceneName, sceneItemId, sceneItemIndex: Math.max(0, items.length - 1)
  });
}

async function setSourceVisible(sceneName, sourceName, enabled) {
  const items = await listItems(sceneName);
  for (const item of items.filter(i => i.sourceName === sourceName)) {
    await obs.call('SetSceneItemEnabled', {
      sceneName, sceneItemId: item.sceneItemId, sceneItemEnabled: enabled
    });
  }
}

/* ------------------------------------------------------ точечные апдейты */

function close(a, b) { return Math.abs(Number(a || 0) - Number(b || 0)) <= EPS; }

/** Применяет трансформ ТОЛЬКО если он реально отличается. Возвращает true, если меняли. */
async function applyTransform(sceneName, sceneItemId, desired) {
  let current = {};
  try {
    current = (await obs.call('GetSceneItemTransform', { sceneName, sceneItemId })).sceneItemTransform || {};
  } catch (e) {
    console.warn('[SceneItems] Трансформ не прочитан:', e.message);
    return false;
  }

  const want = {
    positionX: Number(desired.positionX || 0),
    positionY: Number(desired.positionY || 0),
    scaleX: Number(desired.scaleX ?? 1),
    scaleY: Number(desired.scaleY ?? 1),
    cropTop: Math.max(0, Math.round(desired.cropTop || 0)),
    cropBottom: Math.max(0, Math.round(desired.cropBottom || 0)),
    cropLeft: Math.max(0, Math.round(desired.cropLeft || 0)),
    cropRight: Math.max(0, Math.round(desired.cropRight || 0))
  };

  const same = close(current.positionX, want.positionX)
    && close(current.positionY, want.positionY)
    && close(current.scaleX, want.scaleX)
    && close(current.scaleY, want.scaleY)
    && Math.round(current.cropTop || 0) === want.cropTop
    && Math.round(current.cropBottom || 0) === want.cropBottom
    && Math.round(current.cropLeft || 0) === want.cropLeft
    && Math.round(current.cropRight || 0) === want.cropRight;

  if (same) return false;

  await obs.call('SetSceneItemTransform', { sceneName, sceneItemId, sceneItemTransform: want });
  return true;
}

/** Включает видимость только если она выключена. Возвращает true, если меняли. */
async function setEnabledIfNeeded(sceneName, sceneItemId, enabled, currentValue) {
  const want = Boolean(enabled);
  if (Boolean(currentValue) === want) return false;
  await obs.call('SetSceneItemEnabled', { sceneName, sceneItemId, sceneItemEnabled: want });
  return true;
}

/* --------------------------------------------------------- порядок слоёв */

/**
 * Слоты — позиции, которые НАШИ источники уже занимают на сцене.
 * Раскладываем желаемый порядок по этим слотам: чужие элементы не двигаются.
 */
function slotsFor(items, names) {
  const set = new Set(names);
  return items
    .filter(i => set.has(i.sourceName))
    .map(i => i.sceneItemIndex)
    .sort((a, b) => a - b);
}

async function moveIfNeeded(sceneName, sourceName, targetIndex) {
  const items = await listItems(sceneName);
  const item = items.find(i => i.sourceName === sourceName);
  if (!item) return false;
  if (item.sceneItemIndex === targetIndex) return false;
  await obs.call('SetSceneItemIndex', {
    sceneName, sceneItemId: item.sceneItemId, sceneItemIndex: targetIndex
  });
  return true;
}

/**
 * Выстраивает наши источники в порядке orderedNames, не трогая чужие позиции.
 * @returns {Promise<number>} количество перемещений
 */
async function orderItems(sceneName, orderedNames) {
  const items = (await listItems(sceneName)).slice().sort((a, b) => a.sceneItemIndex - b.sceneItemIndex);
  const present = orderedNames.filter(n => items.some(i => i.sourceName === n));
  const slots = slotsFor(items, present);
  let moved = 0;

  for (let k = 0; k < present.length; k++) {
    const target = slots[k];
    if (target === undefined) continue;
    try {
      if (await moveIfNeeded(sceneName, present[k], target)) moved++;
    } catch (e) {
      console.warn(`[SceneItems] Порядок ${sceneName} / ${present[k]}:`, e.message);
    }
  }
  return moved;
}

/**
 * Ставит ОДИН источник на его место по манифесту, не переставляя остальные.
 * Используется «починкой источника»: создан новый — надо аккуратно встроить.
 */
async function placeItem(sceneName, sourceName, orderedNames) {
  const items = (await listItems(sceneName)).slice().sort((a, b) => a.sceneItemIndex - b.sceneItemIndex);
  const present = orderedNames.filter(n => items.some(i => i.sourceName === n));
  const k = present.indexOf(sourceName);
  if (k < 0) return false;
  const slots = slotsFor(items, present);
  const target = slots[k];
  if (target === undefined) return false;
  try {
    return await moveIfNeeded(sceneName, sourceName, target);
  } catch (e) {
    console.warn(`[SceneItems].Place ${sceneName} / ${sourceName}:`, e.message);
    return false;
  }
}

module.exports = {
  listItems,
  findItem,
  ensureItem,
  enforceSingleItem,
  removeIfPresent,
  raiseToTop,
  setSourceVisible,
  applyTransform,
  setEnabledIfNeeded,
  orderItems,
  placeItem
};