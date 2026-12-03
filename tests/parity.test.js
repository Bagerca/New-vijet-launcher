/* ФАЙЛ: tests/parity.test.js — v2 (Фаза C: расхождений больше нет)
 * ПАРИТЕТ АЛГЕБРЫ: backend/config/schema.js ↔ js/utils/configOps.js
 *
 * Блок «ИЗВЕСТНЫЕ РАСХОЖДЕНИЯ» удалён: №1 (удаление атомарного пути)
 * и №2 (opsToObject с null) исправлены и переехали в обычный паритет.
 * Если зеркало снова разъедется — упадёт этот файл.
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const schema = require('../backend/config/schema');

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

let client = null;

async function load() {
  await schema.init();
  if (!client) {
    const file = path.join(__dirname, '..', 'js', 'utils', 'configOps.js');
    client = await import(pathToFileURL(file).href);
  }
  return client;
}

const CASES = [
  ['пустые объекты', {}, {}],
  ['точечная правка', { widgets: { chat: { fontSize: 26 } } }, { widgets: { chat: { fontSize: 30 } } }],
  ['удаление листа', { widgets: { chat: { a: 1, b: 2 } } }, { widgets: { chat: { a: null } } }],
  ['атомарный map', { widgets: { chat: { userSkins: { a: 'neon', b: 'glass' } } } }, { widgets: { chat: { userSkins: { a: 'holo' } } } }],
  ['атомарный map удалён', { widgets: { chat: { userSkins: { a: 'neon' } } } }, { widgets: { chat: {} } }],
  ['атомарный list', { widgets: { socials: { networks: [{ id: 'tg' }, { id: 'vk' }] } } }, { widgets: { socials: { networks: [{ id: 'tg' }] } } }],
  ['атомарный list в пустоту', { widgets: { media: { custom: [{ id: 'x' }] } } }, { widgets: { media: { custom: [] } } }],
  ['атомарный list удалён', { widgets: { socials: { networks: [{ id: 'tg' }] } } }, { widgets: { socials: {} } }],
  ['глубокое слияние', { a: { b: { c: 1 } } }, { a: { b: { d: 2 } } }],
  ['обычный массив', { list: [1, 2, 3] }, { list: [9] }],
  ['undefined игнорируется', { x: 1 }, { x: undefined }],
  ['null удаляет', { x: 1 }, { x: null }],
  ['новый вложенный объект', { widgets: { chat: {} } }, { widgets: { chat: { nested: { deep: { v: 1 } } } } }],
  ['rev игнорируется', { rev: 3, widgets: { chat: { fontSize: 20 } } }, { rev: 9, widgets: { chat: { fontSize: 20 } } }]
];

describe('паритет: набор атомарных путей', () => {
  test('клиентский ATOMIC_PATHS совпадает с серверным поведением', async () => {
    const c = await load();
    const expected = ['widgets.chat.userSkins', 'widgets.socials.networks', 'widgets.media.custom'];
    assert.equal(c.ATOMIC_PATHS.size, expected.length);
    for (const p of expected) {
      assert.ok(c.isAtomicPath(p), 'клиент не считает атомарным: ' + p);
      const [w, key] = p.split('.').slice(1);
      const base = { widgets: { [w]: { [key]: { old: 1 } } } };
      const patch = { widgets: { [w]: { [key]: { fresh: 2 } } } };
      assert.deepEqual(schema.merge(base, patch), c.mergeConfigs(base, patch), 'поведение разошлось на ' + p);
    }
  });
});

describe('паритет: merge', () => {
  for (const [name, base, patch] of CASES) {
    test(name, async () => {
      const c = await load();
      assert.deepEqual(schema.merge(base, patch), c.mergeConfigs(base, patch));
    });
  }
});

describe('паритет: diff', () => {
  for (const [name, prev, next] of CASES) {
    test(name, async () => {
      const c = await load();
      assert.deepEqual(schema.diff(prev, next), c.diffOps(prev, next));
    });
  }
});

describe('паритет: applyOps (round-trip)', () => {
  for (const [name, prev, next] of CASES) {
    test(name, async () => {
      const c = await load();
      const serverOps = schema.diff(prev, next);
      const clientOps = c.diffOps(prev, next);
      assert.deepEqual(schema.applyOps(prev, serverOps), c.applyOps(prev, clientOps));
    });
  }
});

describe('паритет: opsToObject', () => {
  const OPS_CASES = [
    ['точечные значения', { 'widgets.chat.fontSize': 30, 'widgets.player.volume': 50 }],
    ['null сохраняется', { 'widgets.chat.a': null }],
    ['смешанный патч', { 'widgets.chat.a': null, 'widgets.chat.b': 2 }],
    ['атомарный map', { 'widgets.chat.userSkins': { a: 'holo' } }],
    ['unsafe-путь отброшен', { '__proto__.polluted': true, 'widgets.chat.fontSize': 30 }],
    ['пустой патч', {}]
  ];

  for (const [name, ops] of OPS_CASES) {
    test(name, async () => {
      const c = await load();
      assert.deepEqual(schema.opsToObject(ops), c.opsToObject(ops));
    });
  }

  test('связка opsToObject → merge удаляет ключ одинаково', async () => {
    const c = await load();
    const ops = { 'widgets.chat.a': null };
    const base = { widgets: { chat: { a: 1, b: 2 } } };
    const serverOut = schema.merge(base, schema.opsToObject(ops));
    const clientOut = c.mergeConfigs(base, c.opsToObject(ops));
    assert.deepEqual(serverOut, clientOut);
    assert.equal(hasOwn(serverOut.widgets.chat, 'a'), false);
  });
});

describe('паритет: clone и isPlainObject', () => {
  test('clone даёт одинаковый результат', async () => {
    const c = await load();
    const src = { a: [1, { b: 2 }], c: { d: null } };
    assert.deepEqual(schema.clone(src), c.cloneValue(src));
  });

  test('isPlainObject одинаково отсеивает массивы и null', async () => {
    const c = await load();
    for (const v of [{}, { a: 1 }, [], null, undefined, 1, 'x', new Date()]) {
      assert.equal(schema.isPlainObject(v), c.isPlainObject(v), 'разошлось на ' + JSON.stringify(v));
    }
  });
});