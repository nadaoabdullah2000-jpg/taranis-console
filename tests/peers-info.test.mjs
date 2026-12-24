/* Run with: npm test
   Taranis's Peers: "Peer's information" (peers-info.js, 24 Dec 2026). Allocators' notes on their own hedge fund portfolio
   performance. Every investor, figure and link here is invented. The browser tests open the whole Peers page on a stub (no
   network, no database) and are skipped when no browser is available. */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { launchBrowser, browserAvailable } from './helpers/browser.mjs';
import { openPeers, stop } from './helpers/peers-stub.mjs';
const req = createRequire(import.meta.url);
const I = req('../peers-info.js');
const PC = req('../peers-core.js');

const labels = (...l) => l.map(label => ({ label }));
const row = (id, o) => Object.assign({ id, investor_tag: 'Investor information', investor_type: 'Public D.B.', investor_country: 'Testland', alert_date: '2026-11-04',
  view_investor_url: 'https://app.withintelligence.com/investors/' + id, validation_status: null }, o);

test('reads return, benchmark, points and period from a clear note', () => {
  const n = I.parseNote("Example County's hedge funds portfolio returned 16.6% for the 1-year period ending Q3, outperforming its 4.8% benchmark.", '2026-11-20');
  assert.equal(n.ret, 16.6); assert.equal(n.bench, 4.8); assert.equal(n.diff, 11.8); assert.equal(n.result, 'beat');
  assert.equal(n.period.label, '1-year to Q3 2026'); assert.equal(n.period.inferred, true, 'the year comes from the note date');
  assert.equal(n.portfolio, "Example County's hedge funds portfolio"); assert.equal(n.scope, 'Hedge funds');
});

test('losses, "was down", underperformance and a matched benchmark', () => {
  const a = I.parseNote('Sample Fund long volatility portfolio was down -6.3% for the 1-year period ending Q2, underperforming its 6.3% benchmark.', '2026-10-20');
  assert.equal(a.ret, -6.3); assert.equal(a.diff, -12.6); assert.equal(a.result, 'missed'); assert.equal(a.scope, 'Hedge fund strategy');
  assert.equal(I.parseNote('Its absolute return portfolio was down 2.5% over the 1-year period ending Q2.', '2026-08-01').ret, -2.5, 'down without a minus sign is a loss');
  const m = I.parseNote('Sample trend following portfolio returned 15.1% for the 1 year ending Q2, matching its benchmark.', '2026-10-20');
  assert.equal(m.bench, 15.1); assert.equal(m.diff, 0); assert.equal(m.result, 'matched');
  const w = I.parseNote('Sample absolute return hedge fund portfolio returned 10% over the 1-year period ending Q2, outperforming its benchmark.', '2026-09-16');
  assert.equal(w.bench, null); assert.equal(w.diff, null); assert.equal(w.result, 'beat', 'stated out-performance without a figure');
  const nb = I.parseNote('Sample hedge fund portfolio returned 3.2% for the fiscal year ended June 30, 2026.', '2026-09-01');
  assert.equal(nb.result, 'none'); assert.equal(nb.period.label, 'Fiscal year to Jun 2026');
});

test('figures and words that disagree are flagged, the figures win', () => {
  const n = I.parseNote('Sample hedge fund portfolio returned 9% for the 1-year period ending Q2, underperforming its 7% benchmark.', '2026-08-01');
  assert.equal(n.result, 'beat'); assert.equal(n.conflict, true);
});

test('period: explicit year, Q4 noted the next year, unclear period left blank', () => {
  assert.equal(I.periodOf('returned 4% for the 1-year period ending Q2 2025', '2026-01-10').label, '1-year to Q2 2025');
  assert.equal(I.periodOf('returned 4% for the 1-year period ending Q4', '2027-02-10').label, '1-year to Q4 2026');
  assert.equal(I.periodOf('returned 4% for the 3-year period ending September 30, 2026', '2026-11-01').label, '3-year to Sep 2026');
  assert.equal(I.periodOf('returned 4% year-to-date', '2026-11-01').label, 'Year to date');
  assert.equal(I.periodOf('returned 4% recently', '2026-11-01').label, '');
});

test('the filter keeps investor portfolio returns and leaves manager performance and other investor news out', () => {
  const pub = { investor_type: 'Public D.B.', source_links: labels("Example County's", 'View investor') };
  assert.ok(I.qualifies("Example County's opportunistic portfolio representing hedge funds and distressed debt returned 20.3% for the 1-year period ending Q2, outperforming its 17.9% benchmark.", pub, '2026-10-01'));
  assert.ok(I.qualifies("Example Plan's total fund returned 8.1% for the fiscal year ended June 30, 2026, beating its 7.4% policy benchmark.", pub, '2026-09-01'), 'total fund');
  // a manager's fund: investor type hedge fund, or a "View manager" link
  assert.ok(!I.qualifies('Sample Capital has gained nearly 50% year-to-date through July', { investor_type: 'hedge fund', source_links: labels('Headline', 'View article', 'View manager') }, '2026-08-05'));
  assert.ok(!I.qualifies('Sample flagship portfolio returned 12% in October', { investor_type: null, source_links: labels('Headline', 'View article', 'View manager') }, '2026-11-05'));
  assert.ok(!I.qualifies('Sample Startup HF leaps 11.4% in October amid consumer picks', { investor_type: null, source_links: labels('Headline', 'View article') }, '2026-11-17'), 'no portfolio: a manager headline');
  // investor news without a return
  assert.ok(!I.qualifies('approved changing its systematic trend following benchmark to an index at its August investment meeting.', pub, '2026-09-02'));
  assert.ok(!I.qualifies('Sample foundation hires first OCIO', pub, '2026-10-27'));
  // a return of a portfolio that is not hedge funds
  assert.ok(!I.qualifies("Example County's private equity portfolio returned 11% for the 1-year period ending Q2, outperforming its 9% benchmark.", pub, '2026-10-01'));
  assert.equal(I.whyOut(I.parseNote('Sample real estate portfolio returned 3% for the 1-year period ending Q2.', '2026-10-01'), pub), 'not-hedge-fund');
});

test('buildItems: subject label in front, bullet notes split, merged copies shown once, pending rows left out, newest first', () => {
  const rows = [
    row(10, { investor_name: 'Example County Retirement Association', alert_date: '2026-11-04', source_links: labels("Example County's", 'View investor'),
      intention_summary: 'liquid absolute return hedge fund portfolio returned 7.1% over the 1-year period ending Q3, underperforming its 8% benchmark.' }),
    row(11, { investor_name: 'Sample Staff Retirement System', alert_date: '2026-10-20', source_links: labels("Sample SRS'", 'View investor'),
      intention_summary: 'long volatility portfolio was down -6.3% for the 1-year period ending Q2, underperforming its 6.3% benchmark. The investor committed $225m to the portfolio. • alternative risk premia portfolio returned 6.5% for the 1-year period ending Q2, outperforming its 6% benchmark. • private credit portfolio returned 9% for the 1-year period ending Q2.' }),
    row(12, { investor_name: 'Sample Staff Retirement System', alert_date: '2026-10-20', validation_status: 'merged', source_links: labels("Sample SRS'", 'View investor'),
      intention_summary: 'alternative risk premia portfolio returned 6.5% for the 1-year period ending Q2, outperforming its 6% benchmark.' }),
    row(13, { investor_name: 'Example County Retirement Association', alert_date: '2026-08-11', source_links: labels("Example County's", 'View investor'),
      intention_summary: 'liquid absolute return hedge fund portfolio returned 4.7% over the 1-year period ending Q2, underperforming its 8% benchmark' }),
    row(14, { investor_name: 'Example County Retirement Association', alert_date: '2026-08-19', validation_status: 'merged', source_links: labels("Example County's", 'View investor'),
      intention_summary: 'liquid absolute return hedge fund portfolio returned 4.7% over the 1-year period ending Q2, underperforming its 8% benchmark.' }),
    row(15, { investor_name: 'Pending Plan', validation_status: 'pending', source_links: labels("Pending Plan's", 'View investor'),
      intention_summary: 'hedge fund portfolio returned 5% for the 1-year period ending Q3, outperforming its 4% benchmark.' }),
    row(16, { investor_tag: 'Performance', investor_name: 'Sample Capital', investor_type: 'hedge fund', source_links: labels('Sample Capital gains in October', 'View article', 'View manager'),
      intention_summary: 'Sample Capital flagship returned 4% in October' }),
    row(17, { investor_name: 'Quiet Foundation', investor_type: 'Foundation', source_links: labels('Quiet Foundation', 'View investor'), intention_summary: null })];
  const items = I.buildItems(rows);
  assert.equal(items.length, 4, 'Q3 + Q2 of Example County, two hedge fund notes of Sample SRS (the private credit note is out)');
  assert.deepEqual(items.map(i => i.date), ['2026-11-04', '2026-10-20', '2026-10-20', '2026-08-11'], 'newest first');
  assert.equal(items[0].text, "Example County's liquid absolute return hedge fund portfolio returned 7.1% over the 1-year period ending Q3, underperforming its 8% benchmark.");
  assert.equal(items[0].url, 'https://app.withintelligence.com/investors/10'); assert.equal(items[0].country, 'Testland');
  const q2 = items.find(i => i.ret === 4.7);
  assert.equal(q2.date, '2026-08-11', 'shown on the date it was first noted'); assert.deepEqual(q2.seen, ['2026-08-11', '2026-08-19']);
  assert.ok(items.every(i => i.investor !== 'Pending Plan' && i.investor !== 'Sample Capital'));
  assert.ok(items.every(i => /^-?\d/.test(String(i.ret))), 'returns parsed into numbers');
});

test('filterItems and facets: search, investor type and against-benchmark result', () => {
  const items = [
    { investor: 'Alpha Plan', type: 'Public D.B.', country: 'Testland', portfolio: 'hedge fund portfolio', text: 'a', result: 'beat', period: { label: '1-year to Q3 2026' } },
    { investor: 'Beta Endowment', type: 'Endowment', country: 'Otherland', portfolio: 'absolute return portfolio', text: 'b', result: 'missed', period: { label: '' } },
    { investor: 'Gamma Office', type: '', country: '', portfolio: 'total fund', text: 'c', result: 'none', period: { label: '' } }];
  assert.equal(I.filterItems(items, { q: 'absolute' }).length, 1);
  assert.equal(I.filterItems(items, { q: 'otherland' })[0].investor, 'Beta Endowment');
  assert.equal(I.filterItems(items, { types: ['n/a'] })[0].investor, 'Gamma Office', 'a missing type is "n/a"');
  assert.deepEqual(I.filterItems(items, { results: ['beat', 'none'] }).map(i => i.investor), ['Alpha Plan', 'Gamma Office']);
  const f = I.facets(items);
  assert.equal(f.types[f.types.length - 1].key, 'n/a', 'type not stated listed last');
  assert.deepEqual(f.results.map(r => r.n), [1, 1, 0, 1]);
  assert.equal(I.fmtPts(-12.6), '−12.6 pts'); assert.equal(I.fmtPts(2), '+2.0 pts'); assert.equal(I.fmtPctTxt(-6.3), '−6.3%');
});

test('the query reads both tags through the console path, without pending rows, in a stable order', () => {
  assert.match(I.QUERY, /investor_tag\.ilike\.investor\*information/); assert.match(I.QUERY, /investor_tag\.ilike\.performance/);
  assert.match(I.QUERY, /validation_status\.neq\.pending/); assert.match(I.QUERY, /order=id\.desc/);
  assert.match(I.QUERY, /source_links:link_labels/, 'link labels only, never the tracking URLs');
});

test('the sub-tab and its filters live in the URL', () => {
  const f = PC.queryToFilters('tab=info&pitype=Endowment&pibeat=beat&piq=hedge');
  assert.equal(f.tab, 'info'); assert.deepEqual(f.pitype, ['Endowment']); assert.deepEqual(f.pibeat, ['beat']); assert.equal(f.piq, 'hedge');
  const back = PC.queryToFilters(PC.filtersToQuery(f));
  assert.deepEqual([back.tab, back.pitype, back.pibeat, back.piq], ['info', ['Endowment'], ['beat'], 'hedge']);
});

// ---- browser ----------------------------------------------------------------------------------------------------------
const WI_ROWS = [
  row(101, { investor_name: 'Example County Retirement Association', alert_date: '2026-11-04', source_links: labels("Example County's", 'View investor'),
    intention_summary: 'liquid absolute return hedge fund portfolio returned 7.1% over the 1-year period ending Q3, underperforming its 8% benchmark.' }),
  row(102, { investor_name: 'Sample Teachers Fund', investor_type: 'Endowment', alert_date: '2026-10-01', source_links: labels("Sample Teachers'", 'View investor'),
    intention_summary: 'absolute return portfolio, representing broad hedge funds, returned 10% in the 1-year period ending Q2, outperforming its 8.3% benchmark.' }),
  row(103, { investor_name: 'Sample Plan', alert_date: '2026-09-16', source_links: labels("Sample Plan's", 'View investor'),
    intention_summary: 'hedge fund portfolio returned 3.2% recently.' })];

const skip = !browserAvailable && 'no browser available';
let browser = null;
after(async () => { if (browser) await browser.close(); stop(); });

test('browser: the tab opens from the URL, lists the notes newest first, filters, and keeps its state in the URL', { skip }, async () => {
  browser = browser || await launchBrowser();
  const page = await openPeers(browser, { full: true, hash: 'tab=info', tables: { wi_mandates: WI_ROWS } });
  await page.waitForSelector('.pi-table');
  assert.equal(await page.getAttribute('.pz-navtab[data-tab="info"]', 'aria-selected'), 'true');
  const rows = await page.$$eval('.pi-table tbody tr', trs => trs.map(t => t.querySelector('th').textContent));
  assert.deepEqual(rows, ['Example County Retirement Association', 'Sample Teachers Fund', 'Sample Plan']);
  const first = await page.$$eval('.pi-table tbody tr:first-child td', tds => tds.map(t => t.textContent));
  assert.ok(first.includes('7.1%') && first.includes('8.0%') && first.some(t => /−0\.9 pts missed/.test(t)), first.join(' | '));
  assert.ok(first.includes('1-year to Q3 2026 *'));
  await page.selectOption('#pi-res', 'beat');
  assert.deepEqual(await page.$$eval('.pi-table tbody th', t => t.map(x => x.textContent)), ['Sample Teachers Fund']);
  assert.match(await page.evaluate(() => location.hash), /pibeat=beat/);
  await page.selectOption('#pi-res', '');
  await page.fill('#pi-q', 'zzz-nothing');
  await page.waitForSelector('.pi-out .empty');
  assert.match(await page.textContent('.pi-out'), /No note matches/);
  await page.click('.pi-bar button');
  await page.waitForSelector('.pi-table');
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test('browser: empty and error states', { skip }, async () => {
  browser = browser || await launchBrowser();
  const e = await openPeers(browser, { full: true, hash: 'tab=info', tables: { wi_mandates: [] } });
  await e.waitForSelector('.pi-state.empty');
  assert.match(await e.textContent('.pi-box'), /No portfolio notes yet/);
  await e.close();
  // the stub serves tables from memory: this read of wi_mandates fails
  const bad = await openPeers(browser, { full: true, hash: 'tab=info', width: 390,
    init: () => { Object.defineProperty(window.__FIXTURE, 'wi_mandates', { get() { throw new Error('Test failure'); } }); } });
  await bad.waitForSelector('.pi-err');
  assert.match(await bad.textContent('.pi-err'), /could not be read.*Test failure/);
  await bad.click('.pi-err button');
  await bad.waitForSelector('.pi-err');
  assert.deepEqual(bad.__errors, []);
  await bad.close();
});
