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
