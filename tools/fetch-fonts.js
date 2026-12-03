/* ФАЙЛ: tools/fetch-fonts.js — v1
 * УСТАНОВЩИК ЛОКАЛЬНЫХ ШРИФТОВ. Запуск: npm run fonts  (перекачать: npm run fonts -- --force)
 *
 * Зачем: каждый виджет тянул @import с fonts.googleapis.com. Это блокирующий
 * сетевой запрос при загрузке КАЖДОГО из 18 браузер-источников: при плохой сети
 * виджет появляется через секунды или не появляется вовсе.
 *
 * Что делает:
 *   1. Запрашивает CSS у Google Fonts с современным User-Agent (получаем woff2).
 *   2. Скачивает каждый woff2 в data/fonts/ (один раз, повторно не качает).
 *   3. Генерирует widgets/shared/fonts.css с локальными @font-face и font-display: swap.
 *
 * Без зависимостей: только https и fs. Ничего не удаляет.
 * Шрифты коммитятся в репозиторий — пак работает офлайн из коробки.
 */

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const https = require('https');

const ROOT = path.join(__dirname, '..');
const FONTS_DIR = path.join(ROOT, 'data', 'fonts');
const CSS_FILE = path.join(ROOT, 'widgets', 'shared', 'fonts.css');
const FORCE = process.argv.includes('--force');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

const FAMILIES = [
  { name: 'Montserrat', weights: [500, 600, 700, 800, 900] },
  { name: 'Inter', weights: [400, 500, 600, 700, 900] },
  { name: 'JetBrains Mono', weights: [400, 700] }
];

const CSS_API = 'https://fonts.googleapis.com/css2?'
  + FAMILIES.map(f => `family=${f.name.replace(/ /g, '+')}:wght@${f.weights.join(';')}`).join('&')
  + '&display=swap';

/* Системные фолбэки: OBS на Windows рендерит Segoe UI мгновенно, без сети. */
const STACKS = {
  display: "'Montserrat', 'Segoe UI Variable Display', 'Segoe UI', system-ui, -apple-system, Roboto, Arial, sans-serif",
  ui: "'Inter', 'Segoe UI', system-ui, -apple-system, Roboto, Arial, sans-serif",
  mono: "'JetBrains Mono', 'Cascadia Mono', Consolas, ui-monospace, monospace"
};

function fetchBuffer(url, redirectsLeft = 4) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch (e) { reject(new Error('bad url: ' + url)); return; }
    const req = https.get(u, { headers: { 'User-Agent': UA, 'Accept': '*/*' } }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        if (redirectsLeft <= 0) { reject(new Error('слишком много редиректов')); return; }
        fetchBuffer(new URL(res.headers.location, u).href, redirectsLeft - 1).then(resolve, reject);
        return;
      }
      if (status !== 200) { res.resume(); reject(new Error('HTTP ' + status)); return; }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    req.setTimeout(20000, () => req.destroy(new Error('таймаут 20 с')));
    req.on('error', reject);
  });
}

function parseFaces(css) {
  const faces = [];
  const blocks = css.match(/@font-face\s*{[^}]+}/g) || [];
  for (const block of blocks) {
    const family = (block.match(/font-family:\s*'([^']+)'/) || [])[1];
    const style = (block.match(/font-style:\s*([a-z]+)/) || [])[1] || 'normal';
    const weight = (block.match(/font-weight:\s*(\d+)/) || [])[1] || '400';
    const url = (block.match(/src:\s*url\(([^)]+)\)\s*format\('woff2'\)/) || [])[1];
    const range = (block.match(/unicode-range:\s*([^;]+);/) || [])[1];
    if (!family || !url) continue;
    faces.push({ family, style, weight, url, range: range ? range.trim() : null });
  }
  return faces;
}

function fileNameFor(face, index) {
  return `${face.family.replace(/\s+/g, '')}-${face.weight}-${face.style}-${index}.woff2`;
}

function renderCss(faces) {
  const head = `/* ФАЙЛ: widgets/shared/fonts.css — v1
 * ЛОКАЛЬНЫЕ ШРИФТЫ ВИДЖЕТОВ. Единая точка для всех оверлеев.
 *
 * ${faces.length ? 'СГЕНЕРИРОВАНО: npm run fonts. Файлы лежат в data/fonts/.' : 'ЛОКАЛЬНЫХ ФАЙЛОВ ПОКА НЕТ — работают системные фолбэки.'}
 *
 * Подключение в виджете: заменить в style.css строку
 *   @import url('https://fonts.googleapis.com/css2?...');
 * на
 *   @import url('../shared/fonts.css');
 *
 * Локальный @import резолвится с диска за миллисекунды и НЕ блокирует рендер,
 * в отличие от удалённого. font-display: swap показывает текст сразу.
 * Правки вручную будут перезаписаны генератором — меняй шаблон в tools/fetch-fonts.js.
 */

:root {
  --font-display: ${STACKS.display};
  --font-ui: ${STACKS.ui};
  --font-mono: ${STACKS.mono};
}
`;

  if (!faces.length) {
    return head + `
/* Запусти «npm run fonts» — сюда будут добавлены @font-face с локальными woff2.
   До этого виджеты используют системный стек: OBS на Windows берёт Segoe UI,
   текст появляется мгновенно и не зависит от доступности Google Fonts. */
`;
  }

  const body = faces.map(f => `@font-face {
  font-family: '${f.family}';
  font-style: ${f.style};
  font-weight: ${f.weight};
  font-display: swap;
  src: url('../../data/fonts/${f.file}') format('woff2');${f.range ? `\n  unicode-range: ${f.range};` : ''}
}`).join('\n\n');

  return head + '\n' + body + '\n';
}

async function main() {
  console.log('\nSTREAM PACK — установка локальных шрифтов');
  console.log('Каталог: ' + FONTS_DIR + '\n');

  await fsp.mkdir(FONTS_DIR, { recursive: true });
  await fsp.mkdir(path.dirname(CSS_FILE), { recursive: true });

  let css;
  try {
    console.log('Запрашиваю CSS у Google Fonts...');
    css = (await fetchBuffer(CSS_API)).toString('utf8');
  } catch (e) {
    console.error('[!] Google Fonts недоступен: ' + e.message);
    console.log('    Пишу fonts.css только с системными фолбэками — виджеты работают и без сети.');
    await fsp.writeFile(CSS_FILE, renderCss([]), 'utf-8');
    console.log('[OK] widgets/shared/fonts.css (фолбэки)');
    process.exitCode = 0;
    return;
  }

  const faces = parseFaces(css);
  if (!faces.length) {
    console.error('[!] В ответе нет ни одного @font-face с woff2. Пишу фолбэки.');
    await fsp.writeFile(CSS_FILE, renderCss([]), 'utf-8');
    return;
  }
  console.log(`Найдено начертаний: ${faces.length}\n`);

  const counters = new Map();
  let downloaded = 0;
  let skipped = 0;
  let failed = 0;

  for (const face of faces) {
    const key = `${face.family}|${face.weight}|${face.style}`;
    const idx = (counters.get(key) || 0) + 1;
    counters.set(key, idx);
    face.file = fileNameFor(face, idx);

    const target = path.join(FONTS_DIR, face.file);
    if (!FORCE && fs.existsSync(target)) { skipped++; continue; }

    try {
      const buf = await fetchBuffer(face.url);
      await fsp.writeFile(target, buf);
      downloaded++;
      console.log(`  [+] ${face.file} (${Math.round(buf.length / 1024)} КБ)`);
    } catch (e) {
      failed++;
      console.warn(`  [!] ${face.file}: ${e.message}`);
      face.file = null;
    }
  }

  const usable = faces.filter(f => f.file && fs.existsSync(path.join(FONTS_DIR, f.file)));
  await fsp.writeFile(CSS_FILE, renderCss(usable), 'utf-8');

  console.log('\n----------------------------------------');
  console.log(`Скачано: ${downloaded}, уже было: ${skipped}, ошибок: ${failed}`);
  console.log(`Начертаний в CSS: ${usable.length}`);
  console.log('[OK] widgets/shared/fonts.css обновлён');
  console.log('\nДальше: в каждом widgets/*/style.css заменить удалённый @import на');
  console.log("      @import url('../shared/fonts.css');");
  console.log('Файлы data/fonts/*.woff2 закоммить — пак станет офлайн-готовым.\n');
}

main().catch((e) => {
  console.error('\n[FONTS] Сбой:', e);
  process.exitCode = 1;
});