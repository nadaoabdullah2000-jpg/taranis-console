/* Run with: npm test
   Tabs under Opportunities (17 Nov 2026; Allocators and Preqin reworked 30 Nov 2026), in a real browser on demo data:
   - Opportunities > iConnections > Approved and Preqin are in the nav, in that order and at those depths;
   - each opens its own empty panel and marks itself as the current tab;
   - the hidden iConnections export matcher ('iconn') is still registered and still kept out of the nav.
   Skipped when Playwright's browser is not available. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
import { launchBrowser, browserAvailable, PAGE_OPTIONS } from './helpers/browser.mjs';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
function serve() {
  const server = createServer(async (req, res) => {
    try {
      const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
      const file = join(root, path || 'index.html');
      if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch (_) { res.writeHead(404); res.end(); }
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok(server)));
}

test('Allocators list with filters, white iConnections cards with purple ticks, green Preqin cards; Opportunities keeps its colours', { skip: !browserAvailable && 'No browser available (Playwright, Chrome or Edge)' }, async () => {
  const server = await serve();
  const browser = await launchBrowser();
  try {
    const p = await browser.newPage({ ...PAGE_OPTIONS, viewport: { width: 1280, height: 900 } });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    await p.click('#gate-demo');
    await p.waitForFunction(() => typeof go === 'function' && document.querySelector('.navbtn[data-tab="opps"]'));

    const order = await p.evaluate(() => [...document.querySelectorAll('.navbtn')].map(b => b.getAttribute('data-tab')));
    const at = id => order.indexOf(id);
    assert.ok(at('opps') >= 0 && at('approvals') === at('opps') + 1 && at('oppsiconn') === at('approvals') + 1
      && at('oppsiconnok') === -1 && at('preqin') === at('oppsiconn') + 1
      && at('allocators') === -1 && at('rejected') === at('preqin') + 1,
      'Opportunities > Approved, iConnections, Preqin; then Rejected. Allocators is in Opportunities, not its own tab (4 Dec 2026): ' + order.join(','));
    assert.equal(await p.evaluate(() => typeof RENDER.allocators), 'function', 'the allocator list is still registered (nothing lost)');
    assert.equal(at('iconn'), -1, 'the export matcher stays out of the nav');
    assert.equal(await p.evaluate(() => typeof RENDER.iconn), 'function', 'the export matcher is still registered');

    // 7 Dec 2026: the indents are classes (nav-l1 / nav-l2) instead of inline styles; on the desktop layout they compute
    // to the same padding as before.
    const pad = await p.evaluate(() => Object.fromEntries(['opps', 'oppsiconn', 'preqin', 'rejected', 'peers'].map(id =>
      [id, getComputedStyle(document.querySelector('.navbtn[data-tab="' + id + '"]')).paddingLeft])));
    assert.deepEqual(pad, { opps: '26px', oppsiconn: '42px', preqin: '42px', rejected: '26px', peers: '42px' },
      'iConnections and Preqin sit under Opportunities, Taranis’s Peers under Hedge funds');

    // Allocators: every allocator, read only; filters narrow it, Tech = Yes + long/short in two clicks.
    await p.evaluate(() => go('allocators'));
    await p.waitForFunction(() => current === 'allocators' && document.querySelector('#pg-body .alst-card'));
    assert.equal(await p.evaluate(() => document.querySelectorAll('#pg-body .alst-card').length), 5, 'all allocators by default');
    assert.equal(await p.evaluate(() => document.querySelectorAll('#pg-body .alst-card .btn').length), 0, 'no action buttons: read only');
    await p.click('#pg-body [data-f="tech:yes"]');
    await p.click('#pg-body [data-f="ls:yes"]');
    const picked = await p.evaluate(() => [...document.querySelectorAll('#pg-body .alst-card .alc-name')].map(h => h.textContent));
    assert.deepEqual(picked.slice().sort(), ['Eastbrook University', 'Sample Endowment Fund'], 'Tech = Yes and long/short in scope');
    assert.match(await p.evaluate(() => document.querySelector('#pg-body .alst-count').textContent), /Showing 2 of 5/);
    await p.evaluate(() => { for (const [k, , o] of ALIST_GROUPS) ALIST[k] = o[0][0]; });

    // iConnections: white cards, black text, purple edge and ticks (30 Nov 2026).
    await p.click('.navbtn[data-tab="oppsiconn"]');
    await p.waitForFunction(() => current === 'oppsiconn' && document.querySelector('#pg-body .icn-card'));
    const ic = await p.evaluate(() => {
      const cards = [...document.querySelectorAll('#pg-body .icn-card')];
      return { n: cards.length, color: getComputedStyle(cards[0]).color, bg: getComputedStyle(cards[0]).backgroundColor,
        ticksFirst: [...cards[0].querySelectorAll('.icn-check')].map(c => c.className),
        ticksSecond: [...cards[1].querySelectorAll('.icn-check')].map(c => c.className),
        tags: [...cards[0].querySelectorAll('.crit3 .alc-tier')].map(t => t.textContent.replace(/^[✓✗] /, '').replace(/ · not stated$/, '')) };
    });
    assert.equal(ic.n, 2, 'only allocators with an iConnections profile');
    assert.equal(ic.color, 'rgb(17, 17, 17)');
    assert.equal(ic.bg, 'rgb(255, 255, 255)');
    assert.deepEqual(ic.ticksFirst, ['icn-check on', 'icn-check on']);
    // 10 Dec 2026: a With Intelligence link that no check has confirmed is "linked, not checked yet" ('part'), not empty.
    assert.deepEqual(ic.ticksSecond, ['icn-check part', 'icn-check off']);
    // "Strong" was only a name for the long/short criterion (4 Dec 2026): it now reads Long/Short.
    assert.deepEqual(ic.tags, ['Long/Short', 'Tech', 'Emerging Managers']);

    // Preqin (30 Nov 2026): the enriched file's allocators with a Preqin profile, green cards, profile text shown.
    await p.click('.navbtn[data-tab="preqin"]');
    await p.waitForFunction(() => current === 'preqin' && document.querySelector('#pg-body .icn-card.pq'));
    const pq = await p.evaluate(() => [...document.querySelectorAll('#pg-body .icn-card.pq')].map(c => ({
      name: c.querySelector('h4').textContent, text: c.querySelector('.icn-notes').textContent })));
    assert.equal(pq.length, 1, 'only allocators with a Preqin profile link');
    assert.equal(pq[0].name, 'Sample Endowment Fund');
    assert.match(pq[0].text, /iConnections Preqin: Endowment Plan/);
    // The Opportunities card (no variant) keeps its own colours and has no source badge.
    const opp = await p.evaluate(() => {
      const c = matchCard({ id: 1, investor_name: 'Sample', qualification: 'uncertain', strategies: '["equity_long_short"]',
                            ticket_max_usd: 200000 }, { noComments: true });
      return { cls: c.className, badge: !!c.querySelector('.mcard-src'), intel: c.querySelector('.mcard-intel') ? c.querySelector('.mcard-intel').innerText : '' };
    });
    assert.equal(opp.cls, 'mcard signal', 'Opportunities cards keep their own colours');
    assert.equal(opp.badge, false);
    assert.match(opp.intel, /Next step/);
    assert.deepEqual(errs, []);
  } finally {
    await browser.close();
    server.close();
  }
});
