/* Run with: npm test
   Network tab (10 Dec 2026, user request): one card per person whose LinkedIn profile we hold and who is tied to an
   opportunity, the person's name first, and "Open opportunity" opens that person's opportunity:
   - an alert record (wi_mandates) opens its record page (openMandate);
   - an allocator from the enriched file that is its own Opportunities card opens the allocator page (openAllocator).
   A contact-book profile whose firm is not an opportunity is not listed. Sample (demo) data only.
   Skipped when Playwright's browser is not available. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser, browserAvailable, PAGE_OPTIONS } from './helpers/browser.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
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

test('Network lists people (name first) tied to opportunities, and Open opportunity opens the right record', { skip: !browserAvailable && 'No browser available (Playwright, Chrome or Edge)' }, async () => {
  const server = await serve();
  const browser = await launchBrowser();
  try {
    const p = await browser.newPage({ ...PAGE_OPTIONS, viewport: { width: 1280, height: 900 } });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    await p.click('#gate-demo');
    await p.waitForFunction(() => typeof go === 'function' && document.querySelector('.navbtn[data-tab="network"]'));

    await p.click('.navbtn[data-tab="network"]');
    await p.waitForFunction(() => current === 'network' && document.querySelector('#pg-body .cbox[data-handle]'));
    // Every verdict, so the sample cards are all in view whatever their band.
    await p.evaluate(() => { const s = document.querySelector('#pg-body .net-toolbar select[aria-label="Opportunity verdict"]');
      s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    await p.waitForFunction(() => document.querySelectorAll('#pg-body .cbox[data-handle]').length >= 3);

    const cards = await p.evaluate(() => [...document.querySelectorAll('#pg-body .cbox[data-handle]')].map(c => ({
      handle: c.getAttribute('data-handle'), opp: c.getAttribute('data-opp'),
      first: c.firstElementChild.firstElementChild.className + '|' + c.firstElementChild.textContent.trim(),
      text: c.textContent })));
    const byName = Object.fromEntries(cards.map(c => [c.first.split('|')[1], c]));

    // Names first: the card's first element is its title, and the title is the person's name, not the firm's.
    for (const c of cards) assert.match(c.first, /^cbox-title\|/, 'the title comes first on every card');
    assert.ok(byName['Sample Advisor'], 'a contact-book person whose firm is an opportunity: ' + Object.keys(byName).join(', '));
    assert.ok(byName['Sample Analyst'], 'a person from the allocator file (an allocator card of its own)');
    assert.ok(byName['Sample Person'], 'a person from an allocator merged onto an alert record');
    assert.ok(!byName['Unlinked Contact'], 'a contact whose firm is not an opportunity is not listed');
    assert.ok(!byName['Brightline Wealth Advisors'] && !byName['Kingsgate Asset Management'], 'no card is titled with a firm name');
    assert.equal(new Set(cards.map(c => c.handle)).size, cards.length, 'one card per LinkedIn profile');

    const adv = byName['Sample Advisor'];
    assert.equal(adv.opp, '482', 'Sample Advisor belongs to the Brightline Wealth Advisors opportunity');
    assert.match(adv.text, /Head of Manager Research/, 'title under the name');
    assert.match(adv.text, /Mutual connection with Sample Colleague, Second Colleague/, 'how we are connected');
    assert.match(adv.text, /Contact book/, 'where the person comes from');
    assert.equal(await p.evaluate(() => document.querySelector('#pg-body .cbox[data-handle="sample-advisor-1a2b"] a.net-li').href),
      'https://www.linkedin.com/in/sample-advisor-1a2b', 'the LinkedIn profile link');
    assert.equal(byName['Sample Analyst'].opp, 'alloc-2', 'Sample Analyst belongs to the Sample Family Office allocator card');

    // Open opportunity on an alert-record person: the record page of #482.
    await p.click('#pg-body .cbox[data-handle="sample-advisor-1a2b"] .cbox-btn.primary');
    await p.waitForFunction(() => current === 'mandate' && String(MANDATE_OPEN_ID) === '482');
    assert.match(await p.evaluate(() => document.getElementById('pg-title').textContent), /Brightline/);
    assert.equal(await p.evaluate(() => PROFILE_BACK), 'network', 'Back returns to Network');

    // Back, then Open opportunity on an allocator-file person: the allocator page.
    await p.evaluate(() => goBack('network'));
    await p.waitForFunction(() => current === 'network' && document.querySelector('#pg-body .cbox[data-handle="sample-analyst"]'));
    await p.click('#pg-body .cbox[data-handle="sample-analyst"] .cbox-btn.primary');
    await p.waitForFunction(() => current === 'mandate' && String(MANDATE_OPEN_ID) === 'alloc-2' && document.querySelector('#pg-body .md-head'));
    assert.equal(await p.evaluate(() => document.getElementById('pg-title').textContent), 'Sample Family Office');

    // The search box filters the people, by name or a pasted profile URL.
    await p.evaluate(() => goBack('network'));
    await p.waitForFunction(() => current === 'network' && document.querySelector('#pg-body .cbox[data-handle]'));
    await p.fill('#pg-body .net-toolbar input[type="search"]', 'https://www.linkedin.com/in/sample-analyst');
    await p.waitForFunction(() => document.querySelectorAll('#pg-body .cbox[data-handle]').length === 1);
    assert.equal(await p.evaluate(() => document.querySelector('#pg-body .cbox[data-handle]').getAttribute('data-handle')), 'sample-analyst');

    assert.deepEqual(errs, [], 'no page errors');
  } finally {
    await browser.close();
    server.close();
  }
});
