/* Run with: npm test
   21 Dec 2026 (user request): the weekly report's "Where the flow comes from" bars open the screened profiles from that
   investor country, grouped Matched, Under review, Low fit, Rejected, with the categories the console already gives them
   (oppsModeOf for the Opportunities cards, rejectedKind for the rejected rows). United Kingdom has "London only".
   Read only. Invented names only; the browser part stubs the snapshot and the rows in sample mode. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { launchBrowser, browserAvailable, PAGE_OPTIONS } from './helpers/browser.mjs';

const src = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const grab = (a, b) => {
  const i = src.indexOf(a);
  assert.ok(i > -1, 'not found: ' + a);
  const j = src.indexOf(b, i);
  assert.ok(j > i, 'end not found: ' + b);
  return src.slice(i, j);
};
const ctx = { String, Number, Set, Map, Array, Object, Date, Promise,
  NET_VERDICT_LABEL: { matched: 'Matched', review: 'Under review', low: 'Low fit', nodata: 'No data available on the platform' },
  rowsOf: (m) => [m].concat(Array.isArray(m && m._intentions) ? m._intentions : []).filter(Boolean),
  investorKey: (m) => String(m.investor_name || '').toLowerCase(),
  oppsModeOf: (m) => m._mode,
  rejectedKind: (m) => m._kind || null,
  dedupeInvestors: (rows) => { const seen = new Set(); return rows.filter(m => { const k = String(m.investor_name).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }); },
  countryName: (c) => ({ US: 'United States', CH: 'Switzerland', GB: 'United Kingdom' })[c] || c };
vm.createContext(ctx);
vm.runInContext(grab('const WR_GEO = ', 'function loadGeoFlow(')
  + '\nthis.geoFlowKey = geoFlowKey; this.geoFlowProfiles = geoFlowProfiles; this.geoFlowPick = geoFlowPick; this.geoFlowGroups = geoFlowGroups; this.geoFlowName = geoFlowName;', ctx);
const plain = (x) => JSON.parse(JSON.stringify(x));

const CARDS = [
  { id: 11, investor_name: 'Alder Grove Trust', investor_country: 'US', investor_city: 'Boston', _mode: 'matched', alert_date: '2026-12-01' },
  { id: 12, investor_name: 'Birch Lane Office', investor_country: ' us ', _mode: 'review', alert_date: '2026-12-10', _intentions: [{ id: 13 }] },
  { id: 14, investor_name: 'Cedar Point Fund', investor_country: 'CH', investor_city: 'Zurich', _mode: 'low' },
  { id: 15, investor_name: 'Dune Ridge Partners', investor_country: 'UK', investor_city: 'London', _mode: 'review' },
  { id: 16, investor_name: 'Elm Harbour Trust', investor_country: 'GB', investor_city: 'Edinburgh', _mode: 'nodata' },
  { id: 17, investor_name: 'Fjord Summit', investor_country: '', _mode: 'matched' },
  { id: 'alloc-3', investor_name: 'Glen Row Family Office', investor_country: 'CH', investor_city: 'Geneva', _mode: 'review', _alloc: {} },
  { id: 18, investor_name: 'Hollow Creek Pension', investor_country: 'US', _mode: 'rejected' }
];
const REJ = [
  { id: 13, investor_name: 'Birch Lane Office', investor_country: 'US', _kind: 'mandate' },           // folded into a card: left out
  { id: 21, investor_name: 'Birch Lane Office', investor_country: 'US', _kind: 'mandate' },           // investor has a card: left out
  { id: 22, investor_name: 'Ivy Stone Capital', investor_country: 'CH', _kind: 'mandate', verdict_source: 'manual' },
  { id: 23, investor_name: 'Ivy Stone Capital', investor_country: 'CH', _kind: 'mandate' },           // same investor: one profile
  { id: 24, investor_name: 'Juniper Launch item', investor_country: 'GB', investor_city: 'London', _kind: 'news' },
  { id: 25, investor_name: 'Kestrel Open Row', investor_country: 'US', _kind: null }                 // not rejected: left out
];

test('the country key is the snapshot\'s: trimmed, upper-cased, UK read as GB, blank = unknown', () => {
  assert.equal(ctx.geoFlowKey({ investor_country: ' us ' }), 'US');
  assert.equal(ctx.geoFlowKey({ investor_country: 'UK' }), 'GB');
  assert.equal(ctx.geoFlowKey({ investor_country: '' }), 'unknown');
  assert.equal(ctx.geoFlowKey({ investor_country: null }), 'unknown');
  assert.equal(ctx.geoFlowName('unknown'), 'Country not stated');
  assert.equal(ctx.geoFlowName('CH'), 'Switzerland');
});

test('profiles: the cards keep their Opportunities verdict; rejected rows once per investor and never beside a card', () => {
  const all = ctx.geoFlowProfiles(CARDS, REJ);
  const by = Object.fromEntries(all.map(p => [p.row.id, p.key + '|' + p.label]));
  assert.equal(by[11], 'matched|Matched');
  assert.equal(by[12], 'review|Under review');
  assert.equal(by[14], 'low|Low fit');
  assert.equal(by[16], 'nodata|No data available on the platform');
  assert.equal(by[18], 'rejected|Rejected', 'a card the rule rejects is listed under Rejected, as Opportunities leaves it out');
  assert.equal(by['alloc-3'], 'review|Under review', 'allocator-file cards are profiles too');
  assert.ok(!by[13] && !by[21], 'a rejected row of an investor with a card is not listed twice');
  assert.equal(by[22], 'rejected|Rejected by a person');
  assert.ok(!by[23], 'one profile per investor');
  assert.equal(by[24], 'news|News alert, not a mandate', 'a news-only investor is not listed as Rejected (21 Dec 2026)');
  assert.ok(!by[25], 'a row that is not rejected is not read from the rejected list');
  assert.equal(all.length, 10);
});

test('a country picks its profiles; London only; Country not stated; groups in order with No data only when used', () => {
  const all = ctx.geoFlowProfiles(CARDS, REJ);
  const ids = (l) => plain(l.map(p => p.row.id)).sort();
  assert.deepEqual(ids(ctx.geoFlowPick(all, 'US')), [11, 12, 18]);
  assert.deepEqual(ids(ctx.geoFlowPick(all, 'CH')), [14, 22, 'alloc-3'].sort());
  assert.deepEqual(ids(ctx.geoFlowPick(all, 'GB')), [15, 16, 24]);
  assert.deepEqual(ids(ctx.geoFlowPick(all, 'GB', true)), [15, 24], 'London only reads the city');
  assert.deepEqual(ids(ctx.geoFlowPick(all, 'unknown')), [17]);
  assert.deepEqual(plain(ctx.geoFlowPick(all, 'JP')), []);

  const us = ctx.geoFlowGroups(ctx.geoFlowPick(all, 'US'));
  assert.deepEqual(plain(us.map(g => g.label)), ['Matched', 'Under review', 'Low fit', 'Rejected'], 'the four sections, empty ones kept');
  assert.deepEqual(plain(us.map(g => g.rows.length)), [1, 1, 0, 1]);
  const gb = ctx.geoFlowGroups(ctx.geoFlowPick(all, 'GB'));
  assert.deepEqual(plain(gb.map(g => g.key)), ['matched', 'review', 'low', 'nodata', 'rejected', 'news'], 'No data and News shown when a profile has them');
  assert.deepEqual(plain(gb.map(g => g.rows.length)), [0, 1, 0, 1, 0, 1], 'the news-only investor sits under Not a mandate (news), Rejected is empty');
  assert.ok(!us.some(g => g.key === 'news'), 'the news group is left out when nobody is in it');
  const two = ctx.geoFlowGroups([{ key: 'review', row: { alert_date: '2026-11-01' } }, { key: 'review', row: { alert_date: '2026-12-01' } }]);
  assert.equal(two[1].rows[0].row.alert_date, '2026-12-01', 'newest alert first');
});

test('read only: the panel code writes nothing', () => {
  const code = grab('const WR_GEO = ', 'const WR_GEO_CSS = ');
  assert.doesNotMatch(code, /supaUpdate|supaInsert|supaPatch|supaUpsert|callGateway|markSeen|method:\s*'(POST|PATCH|DELETE)'/);
});

/* ------------------------------------------------------------------------------------------ browser */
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

// The stubs: one stored snapshot, open rows and rejected rows (invented), no allocator file.
export const STUB = {
  snapshot: { taken_at: '2026-12-18T17:00:00Z', metrics: { wi_new: 40, wi_matched: 6, wi_rejected: 20, wi_awaiting: 12,
    wi_by_country: [{ k: 'US', n: 30 }, { k: 'GB', n: 14 }, { k: 'CH', n: 9 }, { k: 'DE', n: 4 }, { k: 'unknown', n: 3 }],
    wi_reject_reasons: [{ k: 'Strategy', n: 8 }, { k: 'Asset class', n: 5 }] } },
  open: [
    { id: 9101, investor_name: 'Alder Grove Trust', investor_country: 'US', investor_city: 'Boston', investor_type: 'endowment', strategies: '["equity_long_short"]', asset_classes: '["hedge funds"]', hf_evidence: 'yes', open_to_emerging_managers: true, is_tech_investor: true, intention_summary: 'Seeks long/short equity managers investing in technology companies, open to emerging managers.', new_qualification: 'matched', new_fit_score: 0.9, alert_date: '2026-12-15' },
    { id: 9102, investor_name: 'Birch Lane Office', investor_country: 'US', investor_city: 'New York', investor_type: 'family office', strategies: '["equity_long_short"]', asset_classes: '["hedge funds"]', hf_evidence: 'yes', intention_summary: 'Looking at long/short equity hedge funds.', new_qualification: 'uncertain', new_fit_score: 0.5, alert_date: '2026-12-11' },
    { id: 9103, investor_name: 'Cedar Point Pension', investor_country: 'US', investor_city: 'Chicago', investor_type: 'public pension fund', strategies: '["global_macro"]', asset_classes: '["hedge funds"]', hf_evidence: 'yes', intention_summary: 'Seeks global macro hedge funds.', new_qualification: 'low', new_fit_score: 0.2, alert_date: '2026-11-30' },
    { id: 9104, investor_name: 'Dune Ridge Partners', investor_country: 'CH', investor_city: 'Zurich', investor_type: 'family office', strategies: '["equity_long_short"]', asset_classes: '["hedge funds"]', hf_evidence: 'yes', open_to_emerging_managers: true, is_tech_investor: true, intention_summary: 'Seeks long/short equity managers investing in technology companies, open to emerging managers.', new_qualification: 'matched', new_fit_score: 0.85, alert_date: '2026-12-16' },
    { id: 9105, investor_name: 'Elm Harbour Stiftung', investor_country: 'CH', investor_city: 'Geneva', investor_type: 'foundation', strategies: '["equity_long_short"]', asset_classes: '["hedge funds"]', hf_evidence: 'yes', intention_summary: 'Looking at long/short equity hedge funds.', new_qualification: 'uncertain', new_fit_score: 0.45, alert_date: '2026-12-02' },
    { id: 9106, investor_name: 'Fjord Summit Advisers', investor_country: 'GB', investor_city: 'London', investor_type: 'fund of hedge funds', strategies: '["equity_long_short"]', asset_classes: '["hedge funds"]', hf_evidence: 'yes', intention_summary: 'Looking at long/short equity hedge funds.', new_qualification: 'uncertain', new_fit_score: 0.5, alert_date: '2026-12-09' },
    { id: 9107, investor_name: 'Glen Row Trust', investor_country: 'GB', investor_city: 'Edinburgh', investor_type: 'endowment', strategies: '["global_macro"]', asset_classes: '["hedge funds"]', hf_evidence: 'yes', intention_summary: 'Seeks global macro hedge funds.', new_qualification: 'low', new_fit_score: 0.2, alert_date: '2026-11-21' }
  ],
  rejected: [
    { id: 9201, investor_name: 'Hollow Creek Capital', investor_country: 'US', investor_city: 'Dallas', investor_type: 'family office', new_qualification: 'rejected', new_fit_score: 0, alert_date: '2026-12-04', fit_reason: 'Strategy' },
    { id: 9202, investor_name: 'Ivy Stone Holding', investor_country: 'CH', investor_city: 'Zug', investor_type: 'family office', new_qualification: 'rejected', new_fit_score: 0, alert_date: '2026-12-07', fit_reason: 'Asset class' },
    { id: 9203, investor_name: 'Juniper Wharf Partners', investor_country: 'GB', investor_city: 'London', investor_type: 'family office', new_qualification: 'rejected', new_fit_score: 0, alert_date: '2026-12-12', fit_reason: 'Strategy' }
  ]
};
export async function stubReport(p, stub) {
  // Let the sample mode's own first load of Opportunities finish, so the panel reads the stubbed rows only.
  await p.evaluate(async () => { for (let i = 0; i < 50 && (OPPS_LOADING || ALLOC_PROMISE); i++) { try { await (OPPS_LOADING || ALLOC_PROMISE); } catch (_) {} } });
  await p.evaluate((S) => {
    supaSelect = async (t) => { if (t === 'weekly_snapshots') return [S.snapshot]; return []; };
    supaCount = async () => 12;
    renderOpenOpps = () => {};
    ALLOC.rows = [];
    WR_GEO.sel = null; WR_GEO.london = false; WR_GEO_DATA = null; OPPS_ROWS = null;
    window.__geoFail = false;
    readAllRows = async (table, q) => {
      if (window.__geoFail) throw new Error('The database did not answer.');
      if (table !== 'wi_mandates') return [];
      return JSON.parse(JSON.stringify(q.indexOf('new_qualification.eq.rejected') > -1 ? S.rejected : S.open));
    };
  }, stub);
}
export { serve };

test('the bars open the profiles of their country by verdict; London only; Close; empty and error states', { skip: !browserAvailable && 'No browser available (Playwright, Chrome or Edge)' }, async () => {
  const server = await serve();
  const browser = await launchBrowser();
  try {
    const p = await browser.newPage({ ...PAGE_OPTIONS, viewport: { width: 1280, height: 900 } });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    await p.click('#gate-demo');
    await p.waitForFunction(() => typeof go === 'function' && typeof RENDER === 'object');
    await stubReport(p, STUB);
    await p.evaluate(() => go('reports'));
    await p.waitForFunction(() => document.querySelectorAll('#pg-body .wr-geo-btn').length === 5);

    const exp = (k) => p.evaluate((k) => document.querySelector('#pg-body .wr-geo-btn[data-geo="' + k + '"]').getAttribute('aria-expanded'), k);
    assert.equal(await exp('US'), 'false');
    assert.equal(await p.evaluate(() => document.getElementById('wr-geo-panel').hidden), true, 'closed at first');

    // United States: keyboard (Tab focus + Enter) opens it.
    await p.focus('#pg-body .wr-geo-btn[data-geo="US"]');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.querySelector('#wr-geo-panel .wg-row'));
    assert.equal(await exp('US'), 'true');
    const read = () => p.evaluate(() => ({
      title: document.getElementById('wr-geo-title').textContent,
      secs: [...document.querySelectorAll('#wr-geo-panel .wg-sec')].map(s => s.querySelector('.wg-h').textContent + ':' + [...s.querySelectorAll('.wg-row')].map(r => r.dataset.id).join(',')),
      note: (document.querySelector('#wr-geo-panel .wg-note') || {}).textContent || '',
      same: [...document.querySelectorAll('#wr-geo-panel .wg-row')].every(r => {
        const m = WR_GEO_DATA.rows.find(x => String(x.row.id) === r.dataset.id); return m && (m.key === 'rejected' || m.key === oppsModeOf(m.row)); }) }));
    let s = await read();
    assert.match(s.title, /United States \(US\)/);
    assert.deepEqual(s.secs, ['Matched1:9101', 'Under review1:9102', 'Low fit1:9103', 'Rejected1:9201']);
    assert.ok(s.same, 'each profile sits where oppsModeOf puts it');
    assert.match(s.note, /Live list: 4 profiles.*The bar \(30\) is the stored count of alerts from the snapshot/);

    // Switzerland switches the panel.
    await p.click('#pg-body .wr-geo-btn[data-geo="CH"]');
    await p.waitForFunction(() => /Switzerland/.test(document.getElementById('wr-geo-title').textContent));
    assert.equal(await exp('US'), 'false'); assert.equal(await exp('CH'), 'true');
    s = await read();
    assert.deepEqual(s.secs, ['Matched1:9104', 'Under review1:9105', 'Low fit0:', 'Rejected1:9202']);
    assert.equal(await p.evaluate(() => !!document.querySelector('#wr-geo-panel .wg-london')), false, 'London only is for the United Kingdom');

    // United Kingdom with London only.
    await p.click('#pg-body .wr-geo-btn[data-geo="GB"]');
    await p.waitForFunction(() => document.querySelector('#wr-geo-panel .wg-london input'));
    assert.equal((await read()).secs.join(' '), 'Matched0: Under review1:9106 Low fit1:9107 Rejected1:9203');
    await p.click('#wr-geo-panel .wg-london input');
    await p.waitForFunction(() => /London/.test(document.getElementById('wr-geo-title').textContent));
    assert.equal((await read()).secs.join(' '), 'Matched0: Under review1:9106 Low fit0: Rejected1:9203');

    // A row opens its record page; Back reopens the report with the same panel.
    await p.click('#wr-geo-panel .wg-row[data-id="9106"]');
    await p.waitForFunction(() => current === 'mandate' && String(MANDATE_OPEN_ID) === '9106');
    assert.equal(await p.evaluate(() => PROFILE_BACK), 'reports');
    await p.evaluate(() => goBack('reports'));
    await p.waitForFunction(() => current === 'reports' && document.querySelector('#wr-geo-panel .wg-row[data-id="9106"]'));
    assert.equal(await p.evaluate(() => document.querySelector('#wr-geo-panel .wg-london input').checked), true);

    // Clicking the open bar again closes it, and focus stays on that bar.
    await p.click('#pg-body .wr-geo-btn[data-geo="GB"]');
    assert.equal(await p.evaluate(() => document.getElementById('wr-geo-panel').hidden), true);

    // Empty: Germany has no profiles in the stub. Close returns focus to the bar.
    await p.click('#pg-body .wr-geo-btn[data-geo="DE"]');
    await p.waitForFunction(() => document.querySelector('#wr-geo-panel .empty'));
    assert.match(await p.evaluate(() => document.querySelector('#wr-geo-panel .empty').textContent), /No screened profiles from Germany/);
    await p.click('#wr-geo-panel .wg-head button');
    assert.equal(await p.evaluate(() => document.activeElement && document.activeElement.dataset.geo), 'DE');

    // Error with Try again.
    await p.evaluate(() => { WR_GEO_DATA = null; OPPS_ROWS = null; window.__geoFail = true; });
    await p.click('#pg-body .wr-geo-btn[data-geo="unknown"]');
    await p.waitForFunction(() => document.querySelector('#wr-geo-panel .banner button'));
    await p.evaluate(() => { window.__geoFail = false; });
    await p.click('#wr-geo-panel .banner button');
    await p.waitForFunction(() => document.querySelector('#wr-geo-panel .empty'));
    assert.match(await p.evaluate(() => document.querySelector('#wr-geo-panel .empty').textContent), /No screened profiles without a stated country/);

    // 375 px: no horizontal scroll.
    await p.setViewportSize({ width: 375, height: 800 });
    await p.click('#pg-body .wr-geo-btn[data-geo="US"]');
    await p.waitForFunction(() => document.querySelector('#wr-geo-panel .wg-row'));
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal scroll at 375 px');

    assert.deepEqual(errs, [], 'no page errors');
  } finally {
    await browser.close();
    server.close();
  }
});
