/* Run with: npm test
   Search shows the same status as the other tabs (16 Dec 2026). Synthetic data only, in a real browser on the sample
   console:
   - the search RPC returns a short row (no strategies, asset classes, evidence...); recalculating the category from it
     showed Matched cards as "Uncertain" or "Needs data". searchFullRows reads the list columns for those ids and keeps
     the search's own match / source_count; the category is then the one Opportunities shows;
   - searchPlacement: a record on its own Opportunities card has that card's category; a record folded into another
     card has that card's category and says so; a record on no card while the list is loaded is Rejected; a record
     waiting in To validate says so; an allocator from the file is placed by its own card or the card it is shown on;
   - the result card (searchCard): name and where it sits first, organisation / type / place, the facts that exist
     (never a zero for a missing one), the quote, the source with each link once, Open; no page errors at 1280 and 390.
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
const skip = !browserAvailable && 'No browser available (Playwright, Chrome or Edge)';

async function withConsole(w, fn) {
  const server = await serve();
  const browser = await launchBrowser();
  try {
    const p = await browser.newPage({ ...PAGE_OPTIONS, viewport: { width: w, height: 900 } });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    await p.click('#gate-demo');
    await p.waitForFunction(() => typeof go === 'function' && typeof searchPlacement === 'function');
    await fn(p);
    assert.deepEqual(errs, [], 'no page errors');
  } finally {
    await browser.close();
    server.close();
  }
}

test('Search reads the full list row: the category is the one Opportunities shows, not one from the short row', { skip }, async () => {
  await withConsole(1280, async (p) => {
    const r = await p.evaluate(async () => {
      // A synthetic investor: long/short in its With Intelligence strategies and a technology focus. The search RPC
      // row carries neither the strategies nor the asset classes.
      const short = { id: 990001, investor_name: 'Synthetic Pension Plan', organization_name: 'Synthetic Pension Plan',
        investor_country: 'US', new_qualification: 'uncertain', new_fit_score: 0.45, is_tech_investor: true,
        intention_summary: 'Reviewing new managers.', match: 'exact', source_count: 2 };
      const full = Object.assign({}, short, { match: undefined, source_count: undefined,
        strategies: ['Equity Long Short'], asset_classes: ['Hedge Funds'], hf_evidence: 'yes', qualification: 'uncertain',
        tech_signal: 'Technology focus stated by With Intelligence', validation_status: null });
      const was = { demo: DEMO, sel: supaSelect };
      let asked = '';
      try {
        DEMO = false;
        supaSelect = async (table, q) => { asked = table + '?' + q; return [full]; };
        const merged = await searchFullRows([short]);
        return { asked, shortMode: oppsModeOf(Object.assign({}, short)), mergedMode: oppsModeOf(merged[0]),
          match: merged[0].match, copies: merged[0].source_count, strategies: merged[0].strategies,
          place: searchPlacement(merged[0], null).key, sample: await searchFullRows([{ id: 0, investor_name: 'x' }]) };
      } finally { DEMO = was.demo; supaSelect = was.sel; }
    });
    assert.match(r.asked, /^wi_mandates\?select=id,investor_name,/, 'the same list columns as Opportunities');
    assert.match(r.asked, /&id=in\.\(990001\)/, 'only the ids the search returned');
    assert.equal(r.mergedMode, 'matched', 'long/short + technology from the full row: Matched, as on Opportunities');
    assert.notEqual(r.shortMode, r.mergedMode, 'the short row alone gave another category (the reported error)');
    assert.equal(r.place, 'matched');
    assert.equal(r.match, 'exact', 'the search’s own match is kept');
    assert.equal(r.copies, 2, 'the search’s own source count is kept');
    assert.deepEqual(r.strategies, ['Equity Long Short']);
    assert.deepEqual(r.sample, [{ id: 0, investor_name: 'x' }], 'rows without a database id are left as they are');
  });
});

test('searchPlacement: own card, folded card, no card (rejected), To validate, allocator cards', { skip }, async () => {
  await withConsole(1280, async (p) => {
    const r = await p.evaluate(() => {
      const a = { id: 990010, investor_name: 'Synthetic A', new_qualification: 'matched', qualification: 'matched' };
      const b = { id: 990011, investor_name: 'Synthetic A', new_qualification: 'uncertain', qualification: 'uncertain' };
      const card = Object.assign({}, a, { _intentions: [a, b] });
      const alloc = { id: 'alloc-77', _alloc: { id: 77, name: 'Synthetic Allocator' }, investor_name: 'Synthetic Allocator',
        new_qualification: 'uncertain', new_fit_score: 0.45, _allocScore: { q: 'uncertain', s: 0.45 } };
      const hostOf88 = Object.assign({}, b, { id: 990012, _allocs: [{ id: 88 }] });
      const cards = [card, alloc, hostOf88];
      const P = (rec, cs) => { const x = searchPlacement(rec, cs); return [x.key, !!x.folded, x.card ? String(x.card.id) : null]; };
      return {
        own: P(a, cards),
        folded: P(b, cards),
        none: P({ id: 990099, investor_name: 'Gone', new_qualification: 'uncertain' }, cards),
        pending: P({ id: 990100, validation_status: 'pending', new_qualification: 'matched' }, cards),
        allocOwn: P({ id: 'alloc-77', _allocId: 77 }, cards),
        allocOnCard: P({ id: 'alloc-88', _allocId: 88 }, cards),
        allocNone: P({ id: 'alloc-99', _allocId: 99 }, cards),
        storedRejectNoList: P({ id: 990101, new_qualification: 'rejected', qualification: 'rejected' }, null),
        modes: { card: oppsModeOf(card), alloc: oppsModeOf(alloc), host: oppsModeOf(hostOf88) }
      };
    });
    assert.deepEqual(r.own, [r.modes.card, false, '990010'], 'its own card');
    assert.deepEqual(r.folded, [r.modes.card, true, '990010'], 'folded into the investor’s card: that card’s category');
    assert.deepEqual(r.none, ['rejected', false, null], 'on no Opportunities card: Rejected');
    assert.deepEqual(r.pending, ['validate', false, null], 'waiting in To validate');
    assert.deepEqual(r.allocOwn, [r.modes.alloc, false, 'alloc-77']);
    assert.deepEqual(r.allocOnCard, [r.modes.host, true, '990012'], 'an allocator shown on a pipeline card');
    assert.deepEqual(r.allocNone, ['rejected', false, null], 'an allocator on no card: its pipeline row is rejected');
    assert.deepEqual(r.storedRejectNoList, ['rejected', false, null]);
  });
});

for (const w of [1280, 390]) {
  test('The Search result card (' + w + 'px): name and place first, facts that exist, source and links once, Open', { skip }, async () => {
    await withConsole(w, async (p) => {
      const r = await p.evaluate(() => {
        const host = document.getElementById('pg-body');
        const card = searchCard({
          name: 'Synthetic Endowment', place: { key: 'matched' }, org: 'Synthetic Endowment Trust', type: 'endowment',
          country: 'CH', city: 'Geneva', tags: [['Tech investor', 'good']],
          // (_alloc: an allocator-file row keeps its own stored score; a pipeline row would be recalculated.)
          facts: searchFacts({ _alloc: { id: 1 }, new_qualification: 'matched', new_fit_score: 0.85, alert_date: '2026-12-01',
            aum_usd: 2500000000, ticket_min_usd: null, ticket_max_usd: null, strategies: ['equity_long_short'] }),
          quotes: [['What the alert said', 'Looking for long/short equity managers with a technology focus.'], ['Empty', '']],
          source: 'With Intelligence alert #990020',
          links: [extLink('https://platform.withintelligence.com/investors/1', 'With Intelligence profile'),
                  extLink('https://platform.withintelligence.com/investors/1', 'With Intelligence profile'), null],
          actions: [{ label: 'Open', primary: true, run: () => {} }]
        });
        host.prepend(card);
        const box = card.getBoundingClientRect();
        const name = card.querySelector('.srch-card-name');
        return {
          cls: card.className, labelled: card.getAttribute('aria-labelledby') === name.id,
          top: [...card.querySelector('.srch-card-top').children].map(c => c.className),
          pill: card.querySelector('.srch-pill').textContent,
          meta: card.querySelector('.srch-card-meta').textContent,
          facts: [...card.querySelectorAll('.srch-card-facts dt')].map(x => x.textContent),
          vals: [...card.querySelectorAll('.srch-card-facts dd')].map(x => x.textContent),
          quotes: [...card.querySelectorAll('.srch-card-quote .k')].map(x => x.textContent),
          links: card.querySelectorAll('.srch-card-src a').length,
          buttons: [...card.querySelectorAll('.srch-card-foot button')].map(b => b.textContent),
          overflow: card.scrollWidth > card.clientWidth + 1, fits: box.width <= innerWidth,
          rejected: (() => { const c = searchCard({ name: 'X', place: { key: 'rejected' } }); return [c.className, c.querySelector('.srch-pill').textContent, c.querySelector('.srch-card-meta').textContent]; })()
        };
      });
      assert.equal(r.cls, 'alc-card srch-card good', 'the Opportunities card base, the Matched tone');
      assert.ok(r.labelled, 'the card is labelled by its name');
      assert.deepEqual(r.top, ['srch-card-name', 'srch-pill good'], 'the name, then where it sits');
      assert.equal(r.pill, 'Opportunities · Matched');
      assert.equal(r.meta, 'Synthetic Endowment Trust  ·  Endowment  ·  Geneva, Switzerland');
      assert.deepEqual(r.facts, ['Taranis score', 'Alert', 'AUM', 'Strategy'], 'no Ticket row when there is no ticket');
      assert.equal(r.vals[0], '85%');
      assert.equal(r.vals[2], '$2.5bn');
      assert.deepEqual(r.quotes, ['What the alert said'], 'an empty quote is left out');
      assert.equal(r.links, 1, 'each link once');
      assert.deepEqual(r.buttons, ['Open']);
      assert.ok(!r.overflow && r.fits, 'nothing runs out of the card at ' + w + 'px');
      assert.deepEqual(r.rejected, ['alc-card srch-card bad', 'Rejected', 'Type and place not stated']);
    });
  });
}
