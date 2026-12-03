/* ФАЙЛ: tests/configAlgebra.test.js — v2 (Фаза C)
 * СЕРВЕРНАЯ АЛГЕБРА КОНФИГА (backend/config/schema.js).
 *
 * Новое в v2:
 *  • удаление атомарного пути больше НЕ известное расхождение — round-trip корректен;
 *  • числовые границы из манифеста применяются в normalize().
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const schema = require('../backend/config/schema');

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

async function ready() {
  const st = await schema.init();
  assert.equal(st.passthrough, false, 'Схема ушла в PASSTHROUGH: ' + (st.errors || []).join('; '));
  return st;
}

describe('schema: загрузка контракта', () => {
  test('контракт и манифест загружены, атомарных путей ровно 3', async () => {
    const st = await ready();
    assert.equal(st.version, 2, 'версия схемы');
    assert.equal(st.protocol, 2, 'версия протокола');
    assert.ok(st.widgets >= 18, 'виджетов в манифесте: ' + st.widgets);
    assert.equal(st.atomicPaths, 3, 'chat.userSkins + socials.networks + media.custom');
  });

  test('числовые границы прочитаны из манифеста', async () => {
    const st = await ready();
    assert.ok(st.boundedControls >= 40, 'ожидались границы у числовых контролов, получено ' + st.boundedControls);
  });

  test('widgetIds содержит ключевые виджеты', async () => {
    await ready();
    const ids = schema.widgetIds();
    for (const id of ['chat', 'player', 'alerts', 'startscreen', 'endscreen', 'tts']) {
      assert.ok(ids.includes(id), 'нет виджета ' + id);
    }
  });
});

describe('schema.normalize', () => {
  test('пустой вход даёт полный набор виджетов', async () => {
    await ready();
    const { config } = schema.normalize({});
    for (const id of schema.widgetIds()) {
      assert.ok(schema.isPlainObject(config.widgets[id]), 'нет ключа виджета ' + id);
    }
  });

  test('частичный вход не стирает остальные виджеты', async () => {
    await ready();
    const { config } = schema.normalize({ widgets: { chat: { fontSize: 30 } } });
    assert.equal(config.widgets.chat.fontSize, 30);
    assert.ok(schema.isPlainObject(config.widgets.player));
    assert.ok(schema.isPlainObject(config.widgets.alerts));
  });

  test('неизвестные ключи и виджеты сохраняются', async () => {
    await ready();
    const { config } = schema.normalize({
      rootExtra: 'keep-me',
      widgets: { chat: { myCustom: 'x' }, futureWidget: { a: 1 } }
    });
    assert.equal(config.rootExtra, 'keep-me');
    assert.equal(config.widgets.chat.myCustom, 'x');
    assert.deepEqual(config.widgets.futureWidget, { a: 1 });
  });

  test('типы контролов приводятся: checkbox и range', async () => {
    await ready();
    const { config } = schema.normalize({ widgets: { alerts: { enabled: 'false', volume: '77' } } });
    assert.equal(config.widgets.alerts.enabled, false);
    assert.equal(config.widgets.alerts.volume, 77);
  });

  test('битый тип числа откатывается на дефолт манифеста', async () => {
    await ready();
    const { config } = schema.normalize({ widgets: { alerts: { volume: 'не число' } } });
    assert.equal(config.widgets.alerts.volume, 40, 'дефолт громкости алертов');
  });

  test('миграция avatarSize=34 → avatarScale=135, legacy-ключ удалён', async () => {
    await ready();
    const { config, warnings } = schema.normalize({ widgets: { chat: { avatarSize: 34 } } });
    assert.equal(config.widgets.chat.avatarScale, 135);
    assert.equal(config.widgets.chat.avatarSize, undefined);
    assert.ok(warnings.some(w => w.includes('chat-avatar-size-to-scale')), 'миграция не залогирована');
  });

  test('миграция avatarSize пересчитывается от ника', async () => {
    await ready();
    const { config } = schema.normalize({ widgets: { chat: { avatarSize: 40, nickSize: 20 } } });
    assert.equal(config.widgets.chat.avatarScale, 200);
  });

  test('структурированные поля получают дефолты нужного типа', async () => {
    await ready();
    const { config } = schema.normalize({});
    assert.deepEqual(config.widgets.chat.userSkins, {});
    assert.ok(Array.isArray(config.widgets.socials.networks));
    assert.ok(Array.isArray(config.widgets.media.custom));
  });
});

describe('schema.normalize: границы чисел из манифеста', () => {
  test('громкость выше 100 клампится сервером', async () => {
    await ready();
    const { config, warnings } = schema.normalize({ widgets: { player: { volume: 9999 } } });
    assert.equal(config.widgets.player.volume, 100);
    assert.ok(warnings.some(w => w.includes('player.volume')), 'кламп не залогирован');
  });

  test('отрицательное значение клампится к нижней границе', async () => {
    await ready();
    const { config } = schema.normalize({ widgets: { alerts: { duration: -5 } } });
    assert.equal(config.widgets.alerts.duration, 1);
  });

  test('дробные границы соблюдаются (tts.pitch)', async () => {
    await ready();
    const high = schema.normalize({ widgets: { tts: { pitch: 7 } } }).config;
    const low = schema.normalize({ widgets: { tts: { pitch: 0 } } }).config;
    assert.equal(high.widgets.tts.pitch, 2);
    assert.equal(low.widgets.tts.pitch, 0.1);
  });

  test('значение внутри границ не меняется', async () => {
    await ready();
    const { config, warnings } = schema.normalize({ widgets: { ticker: { speed: 300 } } });
    assert.equal(config.widgets.ticker.speed, 300);
    assert.equal(warnings.some(w => w.includes('ticker.speed')), false);
  });

  test('дефолты манифеста сами лежат внутри границ', async () => {
    await ready();
    const { warnings } = schema.normalize({});
    assert.deepEqual(warnings.filter(w => w.startsWith('Граница')), [], 'дефолт вне границ: ' + warnings.join('; '));
  });
});

describe('schema.merge', () => {
  test('чужие ключи не теряются', async () => {
    await ready();
    const base = { widgets: { chat: { fontSize: 26, nickSize: 21 }, player: { volume: 30 } } };
    const out = schema.merge(base, { widgets: { chat: { fontSize: 30 } } });
    assert.equal(out.widgets.chat.fontSize, 30);
    assert.equal(out.widgets.chat.nickSize, 21);
    assert.equal(out.widgets.player.volume, 30);
  });

  test('база не мутируется', async () => {
    await ready();
    const base = { widgets: { chat: { fontSize: 26 } } };
    schema.merge(base, { widgets: { chat: { fontSize: 99 } } });
    assert.equal(base.widgets.chat.fontSize, 26);
  });

  test('null удаляет лист, соседи остаются', async () => {
    await ready();
    const out = schema.merge({ widgets: { chat: { a: 1, b: 2 } } }, { widgets: { chat: { a: null } } });
    assert.equal(hasOwn(out.widgets.chat, 'a'), false);
    assert.equal(out.widgets.chat.b, 2);
  });

  test('undefined игнорируется (не удаляет ключ)', async () => {
    await ready();
    assert.equal(schema.merge({ x: 1 }, { x: undefined }).x, 1);
  });

  test('атомарный путь chat.userSkins заменяется целиком', async () => {
    await ready();
    const out = schema.merge(
      { widgets: { chat: { userSkins: { alice: 'neon', bob: 'glass' } } } },
      { widgets: { chat: { userSkins: { alice: 'holo' } } } }
    );
    assert.deepEqual(out.widgets.chat.userSkins, { alice: 'holo' });
  });

  test('атомарные списки заменяются целиком', async () => {
    await ready();
    const socials = schema.merge(
      { widgets: { socials: { networks: [{ id: 'telegram' }, { id: 'vk' }] } } },
      { widgets: { socials: { networks: [{ id: 'telegram' }] } } }
    );
    assert.equal(socials.widgets.socials.networks.length, 1);
    const media = schema.merge(
      { widgets: { media: { custom: [{ id: 'a' }] } } },
      { widgets: { media: { custom: [] } } }
    );
    assert.deepEqual(media.widgets.media.custom, []);
  });

  test('обычный массив заменяется, а не сливается по индексу', async () => {
    await ready();
    assert.deepEqual(schema.merge({ list: [1, 2, 3] }, { list: [9] }).list, [9]);
  });

  test('прототипное загрязнение невозможно', async () => {
    await ready();
    const payload = JSON.parse('{"__proto__":{"polluted":true},"widgets":{"chat":{"constructor":{"bad":1},"__proto__":{"bad":2}}}}');
    const out = schema.merge({}, payload);
    assert.equal({}.polluted, undefined);
    assert.equal(hasOwn(out, '__proto__'), false);
    assert.equal(hasOwn(out.widgets.chat, 'constructor'), false);
    assert.equal(hasOwn(out.widgets.chat, '__proto__'), false);
    assert.equal(out.widgets.chat.bad, undefined);
  });
});

describe('schema.diff / applyOps', () => {
  test('служебный rev не попадает в патч', async () => {
    await ready();
    assert.deepEqual(schema.diff({ rev: 1, widgets: {} }, { rev: 2, widgets: {} }), {});
  });

  test('изменение листа даёт точечный путь', async () => {
    await ready();
    const ops = schema.diff(
      { rev: 1, widgets: { chat: { fontSize: 26 } } },
      { rev: 2, widgets: { chat: { fontSize: 30 } } }
    );
    assert.deepEqual(ops, { 'widgets.chat.fontSize': 30 });
  });

  test('удаление ключа даёт null', async () => {
    await ready();
    assert.deepEqual(
      schema.diff({ widgets: { chat: { a: 1 } } }, { widgets: { chat: {} } }),
      { 'widgets.chat.a': null }
    );
  });

  test('атомарный путь диффится одним значением', async () => {
    await ready();
    const ops = schema.diff(
      { widgets: { chat: { userSkins: { a: 'neon' } } } },
      { widgets: { chat: { userSkins: { b: 'glass' } } } }
    );
    assert.deepEqual(Object.keys(ops), ['widgets.chat.userSkins']);
  });

  test('УДАЛЕНИЕ атомарного пути даёт null (расхождение №1 закрыто)', async () => {
    await ready();
    const prev = { widgets: { chat: { userSkins: { a: 'neon' } } } };
    const next = { widgets: { chat: {} } };
    const ops = schema.diff(prev, next);
    assert.equal(ops['widgets.chat.userSkins'], null);
    assert.deepEqual(schema.applyOps(prev, ops), next, 'round-trip обязан удалить ключ');
  });

  test('applyOps ∘ diff = identity на полном конфиге', async () => {
    await ready();
    const prev = schema.normalize({}).config;
    const next = schema.merge(prev, {
      widgets: { chat: { fontSize: 33 }, player: { volume: 55 }, alerts: { enabled: false } }
    });
    const ops = schema.diff(prev, next);
    assert.ok(Object.keys(ops).length > 0);
    assert.deepEqual(schema.applyOps(prev, ops), next);
  });

  test('applyOps ∘ diff = identity при смене структурированных полей', async () => {
    await ready();
    const prev = schema.normalize({ widgets: { chat: { userSkins: { a: 'neon' } } } }).config;
    const next = schema.merge(prev, { widgets: { chat: { userSkins: { z: 'holo' } } } });
    assert.deepEqual(schema.applyOps(prev, schema.diff(prev, next)), next);
  });

  test('opsToObject отбрасывает unsafe-пути', async () => {
    await ready();
    const obj = schema.opsToObject({ '__proto__.polluted': true, 'widgets.chat.fontSize': 30 });
    assert.equal({}.polluted, undefined);
    assert.equal(obj.widgets.chat.fontSize, 30);
  });

  test('opsToObject сохраняет null для последующего удаления', async () => {
    await ready();
    const obj = schema.opsToObject({ 'widgets.chat.a': null });
    assert.equal(obj.widgets.chat.a, null);
    const base = { widgets: { chat: { a: 1, b: 2 } } };
    assert.equal(hasOwn(schema.merge(base, obj).widgets.chat, 'a'), false);
  });

  test('пустой патч — no-op', async () => {
    await ready();
    const base = schema.normalize({}).config;
    assert.deepEqual(schema.applyOps(base, {}), base);
    assert.deepEqual(schema.diff(base, base), {});
  });
});

describe('schema.clone', () => {
  test('глубокая копия не связана с оригиналом', async () => {
    await ready();
    const src = { widgets: { chat: { userSkins: { a: 'neon' } } } };
    const copy = schema.clone(src);
    copy.widgets.chat.userSkins.a = 'holo';
    assert.equal(src.widgets.chat.userSkins.a, 'neon');
  });
});