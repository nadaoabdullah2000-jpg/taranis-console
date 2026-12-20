/* Run with: npm test
   An allocator from the enriched file opened from Search (10 Dec 2026), in a real browser on demo data:
   - the Search "Allocator file" card has the same shape as a Mandates card (16 Dec 2026: name, then where it sits with
     its tone), each link once, and the file's text labelled as its AI-written summary (never "Said"), after the With
     Intelligence intention with its date;
   - Open shows the very page Opportunities' "View the allocator" shows: same sections, same classes, same width, the
     same header (Grok Bot launcher);
   - the page shows the latest With Intelligence intention (dated) before the file's AI-written summary.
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

// What the allocator page is made of: its sections, every class used in it, the headings, its width, the header.
const shape = () => {
  const host = document.getElementById('pg-body').firstElementChild;
  const classes = new Set();
  host.querySelectorAll('*').forEach(n => n.classList.forEach(c => classes.add(c)));
  const gl = document.getElementById('grok-launch');
  return {
    sections: [...host.children].map(c => c.tagName + '.' + c.className),
    headings: [...host.querySelectorAll('.md-sec > h5')].map(h => h.textContent),
    classes: [...classes].sort(),
    width: Math.round(host.getBoundingClientRect().width),
    title: document.getElementById('pg-title').textContent,
    sub: document.getElementById('pg-sub').textContent,
    grok: !!(gl && !gl.hidden)
  };
};

for (const [w, h] of [[1280, 900], [390, 844]]) {
  test('Search > Allocator file > Open shows the same allocator page as Opportunities (' + w + 'px)', { skip: !browserAvailable && 'No browser available (Playwright, Chrome or Edge)' }, async () => {
    const server = await serve();
    const browser = await launchBrowser();
    try {
      const p = await browser.newPage({ ...PAGE_OPTIONS, viewport: { width: w, height: h } });
      const errs = []; p.on('pageerror', e => errs.push(e.message));
      const url = 'http://127.0.0.1:' + server.address().port + '/index.html';
      const start = async () => {
        await p.goto(url);
        await p.click('#gate-demo');
        await p.waitForFunction(() => typeof go === 'function' && document.querySelector('.navbtn[data-tab="opps"]'));
      };

      // From Opportunities: the allocator's own card, "View the allocator".
      await start();
      await p.evaluate(() => go('opps'));
      await p.waitForFunction(() => current === 'opps' && [...document.querySelectorAll('#pg-body .mcard')].some(c => /Sample Family Office/.test(c.textContent)));
      await p.locator('#pg-body .mcard', { hasText: 'Sample Family Office' }).first().getByRole('button', { name: 'View the allocator' }).click();
      await p.waitForFunction(() => current === 'mandate' && document.querySelector('#pg-body .md-head'));
      const fromOpps = await p.evaluate(shape);

      // From Search, in a fresh console (Opportunities never drawn, so nothing it loads is there).
      await start();
      await p.evaluate(() => go('search'));
      await p.waitForFunction(() => current === 'search' && document.querySelector('#pg-body .srch input'));
      await p.fill('#pg-body .srch input', 'Rive');
      await p.waitForSelector('#srch-list .srch-opt');
      await p.locator('#srch-list .srch-opt').first().dispatchEvent('mousedown');
      await p.waitForFunction(() => [...document.querySelectorAll('#pg-body .srch-grid .mcard')].some(e => /Sample Family Office/.test(e.textContent)));

      // 17 Dec 2026: Search results are Opportunities cards (matchCard), the same shape for a mandate and an allocator: the
      // name, where the record sits (a pill with its tone), the card's own sections, the source with each link once, Open.
      const entries = await p.evaluate(() => {
        const secOf = (title) => {
          const s = [...document.querySelectorAll('#pg-body .srch-sec')].find(x => x.textContent.startsWith(title));
          let n = s && s.nextElementSibling;
          if (n && n.classList.contains('srch-sum')) n = n.nextElementSibling;
          return n ? [...n.children] : [];
        };
        const info = (e) => ({ cls: e.className, pill: (e.querySelector('.srch-card-status .srch-pill') || {}).className || '',
          head: [...e.children].slice(0, 3).map(c => c.tagName + '.' + c.className),
          text: e.textContent,
          links: [...e.querySelectorAll('.srch-card-src a, .alst-links a')].map(a => a.href),
          buttons: [...e.querySelectorAll(':scope > .acts .btn')].map(b => b.textContent) });
        return { mand: secOf('Mandates').map(info), alloc: secOf('Allocator file').map(info) };
      });
      assert.equal(entries.alloc.length, 1, 'one allocator from the file');
      const a = entries.alloc[0], m = entries.mand[0];
      assert.match(m.cls, /^mcard (good|signal|bad|quiet) alc-look$/, 'a mandate card: ' + m.cls);
      assert.match(a.cls, /^mcard (good|signal|bad) alc-look$/, 'the allocator card carries its tone like a mandate card: ' + a.cls);
      assert.deepEqual(a.head, ['H4.mcard-h', 'DIV.srch-card-status', 'DIV.mcard-sub'], 'the name, where it sits, the type and place line');
      assert.deepEqual(m.head, a.head, 'the same head on both');
      assert.match(a.pill, /^srch-pill (good|signal|bad)$/, 'where it sits, with its tone: ' + a.pill);
      const wiPos = a.text.indexOf('With Intelligence intention, Nov 2026'), filePos = a.text.indexOf('Summary from the enriched file (AI-written)');
      assert.ok(wiPos >= 0 && filePos > wiPos, 'the With Intelligence intention with its date, then the file summary labelled as AI-written (never "Said")');
      assert.equal(new Set(a.links).size, a.links.length, 'each link once: ' + a.links.join(', '));
      assert.deepEqual(a.buttons, ['Open'], 'Open is offered once');

      await p.locator('#pg-body .srch-grid .mcard', { hasText: 'Sample Family Office' }).getByRole('button', { name: 'Open' }).click();
      await p.waitForFunction(() => current === 'mandate' && document.querySelector('#pg-body .md-head'));
      const fromSearch = await p.evaluate(shape);

      assert.deepEqual(fromSearch, fromOpps, 'the allocator page is the same whether opened from Search or Opportunities');
      const hs = fromSearch.headings;
      const wiAt = hs.findIndex(x => /^With Intelligence intention, Nov 2026$/.test(x));
      const fileAt = hs.indexOf('Summary from the enriched file (AI-written)');
      assert.ok(wiAt >= 0 && fileAt > wiAt, 'the dated With Intelligence intention comes before the file’s AI summary: ' + hs.join(' | '));
      assert.ok(!hs.includes('Intention (from the file)'), 'the file text is no longer called the intention');
      // The evidence quote names its source: the With Intelligence intention (dated), not "the intention".
      const ev = await p.evaluate(() => document.querySelector('#pg-body .md-head .mi-ev').textContent);
      assert.match(ev, /From the With Intelligence intention \(Nov 2026\): “Planning/);

      // Back returns to Search with the result.
      await p.getByRole('button', { name: '← Back' }).click();
      await p.waitForFunction(() => current === 'search' && [...document.querySelectorAll('#pg-body .srch-grid .mcard')].some(e => /Sample Family Office/.test(e.textContent)));
      assert.deepEqual(errs, [], 'no page errors');
    } finally {
      await browser.close();
      server.close();
    }
  });
}

test('An allocator without a With Intelligence intention: the file text is labelled as its AI-written summary', { skip: !browserAvailable && 'No browser available (Playwright, Chrome or Edge)' }, async () => {
  const server = await serve();
  const browser = await launchBrowser();
  try {
    const p = await browser.newPage({ ...PAGE_OPTIONS, viewport: { width: 1280, height: 900 } });
    await p.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    await p.click('#gate-demo');
    await p.waitForFunction(() => typeof go === 'function' && typeof allocWiIntent === 'function');
    const r = await p.evaluate(async () => {
      const rows = await ensureAllocators();
      const plain = rows.find(x => x.id === 4);
      const row = allocToRow(plain);
      openAllocator(row);
      await new Promise(ok => { const t = setInterval(() => { if (current === 'mandate' && document.querySelector('#pg-body .md-head')) { clearInterval(t); ok(); } }, 30); });
      const stored = allocWiIntent({ field_sources: { wi_latest_intention: { text: 'A', date: 'Nov 2026' } }, mandate_id: null });
      return { wi: allocWiIntent(plain), src: row._intentSrc,
        headings: [...document.querySelectorAll('#pg-body .md-sec > h5')].map(h => h.textContent), stored };
    });
    assert.equal(r.wi, null, 'no With Intelligence intention known');
    assert.equal(r.src, 'the enriched file’s AI-written summary');
    assert.ok(r.headings.includes('With Intelligence intention') && r.headings.includes('Summary from the enriched file (AI-written)'), r.headings.join(' | '));
    assert.equal(r.stored.text, 'A');
    assert.equal(r.stored.date, 'Nov 2026');
  } finally {
    await browser.close();
    server.close();
  }
});
