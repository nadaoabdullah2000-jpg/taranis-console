/* Run with: npm test
   The light / dark / system selector (theme.js, 16 Dec 2026): a chosen theme wins over the system setting, also for styles a
   module injects later; System restores the system behaviour; the choice is remembered. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launchBrowser, browserAvailable, PAGE_OPTIONS } from './helpers/browser.mjs';
const THEME = fileURLToPath(new URL('../theme.js', import.meta.url));

const HTML = '<!doctype html><html><head><style>body{background:rgb(255,255,255)}'
  + '@media (prefers-color-scheme: dark){body{background:rgb(0,0,0)}}</style></head>'
  + '<body><nav><div class="navfoot"></div></nav><p id="x">x</p></body></html>';

test('theme selector: Dark and Light win over the system; injected styles follow; System restores', { skip: !browserAvailable && 'No browser available' }, async () => {
  const b = await launchBrowser();
  try {
    const p = await b.newPage({ ...PAGE_OPTIONS, colorScheme: 'light' });
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.route('http://theme.test/**', r => r.request().url().endsWith('theme.js')
      ? r.fulfill({ path: THEME, contentType: 'text/javascript' })
      : r.fulfill({ body: HTML.replace('</style>', '</style><script src="/theme.js"></script>'), contentType: 'text/html' }));
    await p.goto('http://theme.test/');
    const bg = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.equal(await bg(), 'rgb(255, 255, 255)', 'system light');
    assert.ok(await p.$('#theme-select'), 'the selector is in the navigation');
    await p.selectOption('#theme-select', 'dark');
    assert.equal(await bg(), 'rgb(0, 0, 0)', 'Dark on a light system');
    assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'dark');
    // a module injects its own style later
    await p.evaluate(() => { const s = document.createElement('style'); s.textContent = '#x{color:rgb(1,1,1)}@media (prefers-color-scheme: dark){#x{color:rgb(9,9,9)}}'; document.head.appendChild(s); });
    await p.waitForFunction(() => getComputedStyle(document.getElementById('x')).color === 'rgb(9, 9, 9)');
    // remembered after a reload
    await p.reload();
    assert.equal(await bg(), 'rgb(0, 0, 0)');
    await p.selectOption('#theme-select', 'system');
    assert.equal(await bg(), 'rgb(255, 255, 255)');
    assert.equal(await p.evaluate(() => document.documentElement.hasAttribute('data-theme')), false);
    // Light on a dark system
    await p.emulateMedia({ colorScheme: 'dark' });
    assert.equal(await bg(), 'rgb(0, 0, 0)', 'system dark');
    await p.selectOption('#theme-select', 'light');
    assert.equal(await bg(), 'rgb(255, 255, 255)', 'Light on a dark system');
    assert.deepEqual(errors, []);
    await p.close();
  } finally { await b.close(); }
});

// 16 Dec 2026: the one-click light / dark switch in the page header, kept in step with the selector
const HTML_APP = '<!doctype html><html><head><script src="/theme.js"></script><style>body{background:rgb(255,255,255)}'
  + '@media (prefers-color-scheme: dark){body{background:rgb(0,0,0)}}</style></head>'
  + '<body><script>window.__early = getComputedStyle(document.body).backgroundColor;</script>'
  + '<nav><div class="navfoot"></div></nav><main><div class="head"><h2 id="pg-title">T</h2></div></main></body></html>';

test('theme switch: one click flips light and dark, the selector follows, the choice is kept, System still works', { skip: !browserAvailable && 'No browser available' }, async () => {
  const b = await launchBrowser();
  try {
    const p = await b.newPage({ ...PAGE_OPTIONS, colorScheme: 'light' });
    const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.route('http://theme.test/**', r => r.request().url().endsWith('theme.js')
      ? r.fulfill({ path: THEME, contentType: 'text/javascript' }) : r.fulfill({ body: HTML_APP, contentType: 'text/html' }));
    await p.goto('http://theme.test/');
    const state = () => p.evaluate(() => ({ theme: document.documentElement.getAttribute('data-theme'), sel: document.getElementById('theme-select').value,
      label: document.getElementById('theme-toggle').getAttribute('aria-label'), bg: getComputedStyle(document.body).backgroundColor }));
    assert.deepEqual(await state(), { theme: null, sel: 'system', label: 'Switch to dark mode', bg: 'rgb(255, 255, 255)' }, 'System on a light system');
    assert.equal(await p.evaluate(() => document.getElementById('theme-toggle').closest('.head') !== null), true, 'the switch is in the page header');
    await p.click('#theme-toggle');
    assert.deepEqual(await state(), { theme: 'dark', sel: 'dark', label: 'Switch to light mode', bg: 'rgb(0, 0, 0)' }, 'one click: dark');
    await p.click('#theme-toggle');
    assert.deepEqual(await state(), { theme: 'light', sel: 'light', label: 'Switch to dark mode', bg: 'rgb(255, 255, 255)' }, 'a second click: light');
    await p.click('#theme-toggle');
    // kept after a reload, and already applied when <body> starts (no flash of the light page)
    await p.reload();
    assert.deepEqual(await state(), { theme: 'dark', sel: 'dark', label: 'Switch to light mode', bg: 'rgb(0, 0, 0)' }, 'kept after a reload');
    assert.equal(await p.evaluate(() => window.__early), 'rgb(0, 0, 0)', 'dark before the body is drawn');
    assert.equal(await p.evaluate(() => localStorage.getItem('taranis-theme')), 'dark');
    // the selector drives the switch too; System follows the system, and the switch's label with it
    await p.selectOption('#theme-select', 'system');
    assert.deepEqual(await state(), { theme: null, sel: 'system', label: 'Switch to dark mode', bg: 'rgb(255, 255, 255)' });
    await p.emulateMedia({ colorScheme: 'dark' });
    await p.waitForFunction(() => document.getElementById('theme-toggle').getAttribute('aria-label') === 'Switch to light mode');
    assert.equal((await state()).bg, 'rgb(0, 0, 0)', 'System on a dark system');
    await p.click('#theme-toggle');
    assert.deepEqual(await state(), { theme: 'light', sel: 'light', label: 'Switch to dark mode', bg: 'rgb(255, 255, 255)' }, 'from System on a dark system: light');
    // keyboard: it is a button, reachable and usable with the keyboard
    await p.focus('#theme-toggle'); await p.keyboard.press('Enter');
    assert.equal((await state()).theme, 'dark');
    assert.deepEqual(errors, []);
    await p.close();
  } finally { await b.close(); }
});

test('theme switch: visible in the header of the sample console at 1400px and 390px, no sideways scroll', { skip: !browserAvailable && 'No browser available' }, async () => {
  const { serve, stop } = await import('./helpers/peers-stub.mjs');
  const s = await serve(), b = await launchBrowser();
  try {
    for (const width of [1400, 390]) for (const scheme of ['light', 'dark']) {
      const p = await b.newPage({ ...PAGE_OPTIONS, viewport: { width, height: 850 }, colorScheme: scheme });
      const errors = []; p.on('pageerror', e => errors.push(e.message));
      const origin = 'http://127.0.0.1:' + s.address().port;
      await p.route('**/*', r => r.request().url().startsWith(origin) ? r.continue() : r.abort());
      await p.goto(origin + '/index.html');
      await p.click('#gate-demo');
      await p.waitForSelector('#theme-toggle', { state: 'visible' });
      const box = await p.evaluate(() => {
        const t = document.getElementById('theme-toggle'), r = t.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        const title = document.getElementById('pg-title').getBoundingClientRect();
        const over = [...document.querySelectorAll('main .head > *')].filter(n => n !== t && n.offsetParent).some(n => { const q = n.getBoundingClientRect(); return q.right > r.left && q.left < r.right && q.bottom > r.top && q.top < r.bottom; });
        return { x: r.x, y: r.y, w: r.width, h: r.height, onTop: t.contains(hit), over, titleRight: title.right, scroll: document.documentElement.scrollWidth, vw: innerWidth };
      });
      const tag = width + 'px ' + scheme;
      assert.ok(box.w >= 36 && box.h >= 36, tag + ': a comfortable target');
      assert.ok(box.x >= 0 && box.x + box.w <= box.vw && box.y >= 0 && box.y < 200, tag + ': in view, at the top');
      assert.ok(box.onTop, tag + ': nothing covers it');
      assert.equal(box.over, false, tag + ': it overlaps nothing else in the header');
      assert.ok(box.titleRight <= box.x, tag + ': the title stays clear of it');
      assert.ok(box.scroll <= box.vw, tag + ': no sideways scroll');
      const before = await p.evaluate(() => getComputedStyle(document.querySelector('main')).backgroundColor);
      await p.click('#theme-toggle');
      assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), scheme === 'dark' ? 'light' : 'dark', tag + ': one click flips it');
      assert.notEqual(await p.evaluate(() => getComputedStyle(document.querySelector('main')).backgroundColor), before, tag + ': the page changes colour');
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, tag + ': still no sideways scroll');
      assert.deepEqual(errors, []);
      await p.close();
    }
  } finally { await b.close(); stop(); }
});
