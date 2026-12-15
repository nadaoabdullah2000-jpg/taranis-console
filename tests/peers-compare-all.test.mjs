/* Run with: npm test
   Taranis's Peers: Compare with Taranis, All peers view (peers-compare.js, 17 Dec 2026). Synthetic funds only, no data files. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { browserAvailable, launchBrowser, PAGE_OPTIONS } from './helpers/browser.mjs';
const req = createRequire(import.meta.url);
const PC = req('../peers-compare.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, a + ' vs ' + b);

const TAR = { values: { nov: -0.147, sep_nov: -0.25, ytd: -0.0917, r2025: 0.30, ann3y: 0.12, max_dd: -0.35, aum: 16.6 } };
const OPTS = { taranisMonth: '2026-11' };
const fund = (id, o) => Object.assign({ id, name: 'Fund ' + id, manager: 'Mgr ' + id, bucket: 'High', style: 'Tech L/S', nov: 0.01, sep_nov: 0.02,
  ytd: 0.05, ytd_as_of: '2026-11-30', r2025: 0.1, ann3y: 0.08, max_dd: -0.2, aum_tms: 100 }, o || {});

test('every fund gets a row and Taranis is pinned first; a record named Taranis is not a peer', () => {
  const peers = Array.from({ length: 376 }, (_, i) => fund('f' + i, { ytd: i % 7 ? (i - 180) / 1000 : null }));
  peers.push(fund('x', { name: 'Taranis' }));
  const rows = PC.allPeersRows(peers, TAR, OPTS);
  assert.equal(rows.length, 377);
  assert.equal(rows[0].taranis, true); assert.equal(rows[0].name, 'Taranis');
  assert.ok(!rows.slice(1).some(r => r.id === 'x'));
  for (const k of PC.COLUMNS.map(c => c[0])) {
    for (const dir of ['asc', 'desc']) assert.equal(PC.sortRows(rows, k, dir)[0].taranis, true, k + ' ' + dir + ': Taranis on top');
  }
});

test('pp difference = the fund minus Taranis; colour from Taranis\'s side; drawdown: a smaller loss is ahead; AUM no colour', () => {
  const [, a, b] = PC.allPeersRows([fund('a', { nov: -0.115, max_dd: -0.20, aum_tms: 50 }), fund('b', { nov: -0.20, max_dd: 0.40, aum_tms: null, aum_wi: 1000 })], TAR, OPTS);
  near(a.diff.nov, 3.2, 1e-9); assert.equal(a.side.nov, 'behind');          // the fund 3.2 pp above Taranis: Taranis behind
  near(b.diff.nov, -5.3, 1e-9); assert.equal(b.side.nov, 'ahead');
  assert.equal(PC.fmtDiff('nov', a.diff.nov), '(+3.2 pp)'); assert.equal(PC.fmtDiff('nov', b.diff.nov), '(−5.3 pp)');
  // drawdown: Taranis −35%; a −20% (smaller loss) -> Taranis behind; b stored as +0.40 reads −40% (bigger loss) -> Taranis ahead
  near(a.diff.max_dd, 15); assert.equal(a.side.max_dd, 'behind');
  assert.equal(b.max_dd, -0.4); near(b.diff.max_dd, -5); assert.equal(b.side.max_dd, 'ahead');
  near(a.diff.aum, 50 - 16.6); assert.equal(a.side.aum, null); assert.equal(b.aum, 1000);
  // equal figures: no side
  const [, c] = PC.allPeersRows([fund('c', { r2025: 0.30 })], TAR, OPTS);
  near(c.diff.r2025, 0); assert.equal(c.side.r2025, null);
});

test('YTD to another month: no difference, with the reason; a missing figure is never 0 and never compared', () => {
  const [, a, b, c, d] = PC.allPeersRows([fund('a'), fund('b', { ytd_as_of: '2026-10-31' }), fund('c', { ytd_as_of: null, as_of: null }), fund('d', { ytd: null, nov: '' })], TAR, OPTS);
  near(a.diff.ytd, (0.05 + 0.0917) * 100); assert.equal(a.side.ytd, 'behind'); assert.equal(a.ytdMonth, '2026-11');
  assert.equal(b.diff.ytd, null); assert.equal(b.side.ytd, null); assert.match(b.why.ytd, /Oct 2026.*Nov 2026/);
  assert.equal(c.diff.ytd, null); assert.match(c.why.ytd, /month unknown/);
  assert.equal(d.ytd, null); assert.equal(d.nov, null); assert.equal(d.diff.nov, null); assert.match(d.why.nov, /No November/);
  // Taranis's month unknown: no YTD comparison at all
  const [, e] = PC.allPeersRows([fund('e')], TAR, {});
  assert.equal(e.diff.ytd, null); assert.match(e.why.ytd, /Taranis's YTD month is unknown/);
  // Taranis without a figure
  const [, g] = PC.allPeersRows([fund('g')], { values: { ytd: null } }, OPTS);
  assert.match(g.why.nov, /Taranis has no/);
});

test('sorting each column: blanks last in both directions, ties by name, Taranis pinned', () => {
  const peers = [fund('a', { name: 'Alpha', nov: 0.02, bucket: 'Low', aum_tms: 10, max_dd: -0.1 }), fund('b', { name: 'Beta', nov: null, bucket: null, aum_tms: null, max_dd: null, ytd: null }),
    fund('c', { name: 'Gamma', nov: -0.05, bucket: 'High', aum_tms: 900, max_dd: -0.5 }), fund('d', { name: 'Delta', nov: 0.02, bucket: 'Medium', aum_tms: 50, max_dd: -0.3 })];
  const rows = PC.allPeersRows(peers, TAR, OPTS);
  const ids = (k, d) => PC.sortRows(rows, k, d).slice(1).map(r => r.id);
  assert.deepEqual(ids('nov', 'desc'), ['a', 'd', 'c', 'b']);           // Alpha before Delta on the tie
  assert.deepEqual(ids('nov', 'asc'), ['c', 'a', 'd', 'b']);
  assert.deepEqual(ids('bucket', 'asc'), ['c', 'd', 'a', 'b']);
  assert.deepEqual(ids('bucket', 'desc'), ['a', 'd', 'c', 'b']);
  assert.deepEqual(ids('aum', 'desc'), ['c', 'd', 'a', 'b']);
  assert.deepEqual(ids('aum', 'asc'), ['a', 'd', 'c', 'b']);
  assert.deepEqual(ids('max_dd', 'desc'), ['a', 'd', 'c', 'b']);         // smallest loss first
  assert.deepEqual(ids('ytd', 'asc').pop(), 'b');
  assert.deepEqual(ids('name', 'asc'), ['a', 'b', 'd', 'c']);
  assert.deepEqual(ids('name', 'desc'), ['c', 'd', 'b', 'a']);
  for (const k of ['sep_nov', 'r2025', 'ann3y', 'diff.nov']) for (const d of ['asc', 'desc']) assert.equal(PC.sortRows(rows, k, d)[0].taranis, true);
  assert.equal(ids('diff.nov', -1).pop(), 'b');
});

test('summary: ahead of x of n peers with the measure (same period only)', () => {
  const peers = [fund('a', { nov: -0.2 }), fund('b', { nov: -0.1 }), fund('c', { nov: null }), fund('d', { nov: -0.3, ytd_as_of: '2026-10-31' })];
  const rows = PC.allPeersRows(peers, TAR, OPTS);
  const s = PC.summary(rows, 'nov');
  assert.deepEqual([s.ahead, s.behind, s.n], [2, 1, 3]);
  assert.equal(s.text, 'Taranis is ahead of 2 of 3 peers with a November return.');
  const y = PC.summary(rows, 'ytd');                                    // d's YTD runs to October: not counted
  assert.equal(y.n, 3); assert.equal(y.ahead, 0);
  assert.equal(y.text, 'Taranis is ahead of 0 of 3 peers with a YTD to the same month (Nov 2026).');
  const dd = PC.summary(rows, 'max_dd'); assert.equal(dd.n, 4); assert.equal(dd.ahead, 0); assert.match(dd.text, /smaller loss/);
  assert.equal(PC.summary(rows, 'aum').text, 'Taranis is larger than 0 of 4 peers with an AUM.');
  assert.equal(PC.summary(rows, 'name'), null);
  assert.match(PC.summary(PC.allPeersRows([fund('a', { ann3y: null })], TAR, OPTS), 'ann3y').text, /^No peer in this view/);
  assert.match(PC.summary(PC.allPeersRows([fund('a')], { values: {} }, OPTS), 'nov').text, /^Taranis has no November/);
});

test('filters: bucket (n/a = not classified), strategy, AUM band, excluded ids, same month, search, the page filter', () => {
  const peers = [fund('h', { bucket: 'High', aum_tms: 50 }), fund('m', { bucket: 'Medium', style: 'Quant Tech', aum_tms: 700, manager: 'Northwind Capital' }),
    fund('n', { bucket: null, aum_tms: null, aum_wi: 2000, ytd_as_of: '2026-10-31' }), fund('l', { bucket: 'Low', aum_tms: null })];
  const ids = (o) => PC.allPeersRows(peers, TAR, Object.assign({}, OPTS, o)).slice(1).map(r => r.id);
  assert.deepEqual(ids({}), ['h', 'm', 'n', 'l']);
  assert.deepEqual(ids({ buckets: ['n/a'] }), ['n']);
  assert.deepEqual(ids({ bucket: ['High', 'Low'] }), ['h', 'l']);
  assert.deepEqual(ids({ style: ['Quant Tech'] }), ['m']);
  assert.deepEqual(ids({ style: 'Tech L/S' }), ['h', 'n', 'l']);
  assert.deepEqual(ids({ aum: { min: 0, max: 100 } }), ['h']);            // a fund without AUM is not in a band
  assert.deepEqual(ids({ aum: '500..1000' }), ['m']);
  assert.deepEqual(ids({ aum: '1000..' }), ['n']);
  assert.deepEqual(ids({ aum: { min: null, max: null } }), ['h', 'm', 'n', 'l']);
  assert.deepEqual(ids({ ax: ['h', 'm'] }), ['n', 'l']);
  assert.deepEqual(ids({ sameMonth: true }), ['h', 'm', 'l']);
  assert.deepEqual(ids({ q: 'northwind' }), ['m']);
  assert.deepEqual(ids({ q: 'FUND L' }), ['l']);
  assert.deepEqual(ids({ passes: (p) => p.id !== 'l' }), ['h', 'm', 'n']);
  // the Analytics AUM bands are the same
  assert.deepEqual(PC.AUM_BANDS.map(b => b[0]), ['', '0..100', '100..500', '500..1000', '1000..5000', '5000..']);
});

test('CSV: Taranis and the funds, percent figures, months, pp differences; blanks stay blank; no formula injection', () => {
  const rows = PC.sortRows(PC.allPeersRows([fund('a', { name: '=HYPERLINK("x")', nov: -0.115 }), fund('b', { ytd: null, ytd_as_of: '2026-10-31' })], TAR, OPTS), 'nov', 'desc');
  const csv = PC.toCsv(rows);
  const lines = csv.trim().split('\r\n');
  assert.equal(lines.length, 4);
  const head = lines[0].split(',');
  assert.deepEqual(head.slice(0, 7), ['Fund', 'Manager', 'TMS bucket', 'Nov (%)', 'Nov vs Taranis (pp)', 'Sep–Nov (%)', 'Sep–Nov vs Taranis (pp)']);
  assert.ok(head.includes('YTD month') && head.includes('AUM (USD m)') && head.includes('AUM vs Taranis (USD m)'));
  const at = (line, col) => line.split(',')[head.indexOf(col)];
  assert.ok(lines[1].startsWith('Taranis,,Taranis,-14.7,,'));
  assert.equal(at(lines[1], 'YTD month'), '2026-11');
  assert.ok(lines.some(l => l.startsWith('"\'=HYPERLINK(""x"")"')), 'a formula-looking name is quoted and prefixed');
  const b = lines.find(l => l.startsWith('Fund b'));
  assert.equal(at(b, 'YTD (%)'), ''); assert.equal(at(b, 'YTD vs Taranis (pp)'), '');
  assert.equal(at(b, 'Nov vs Taranis (pp)'), '15.7');
});

test('virtualisation: only a window of rows is rendered, with spacers for the rest', () => {
  const r = PC.visibleRange({ scrollTop: 0, height: 440, rowHeight: 44, total: 376, overscan: 8 });
  assert.deepEqual(r, { start: 0, end: 18, padTop: 0, padBottom: (376 - 18) * 44 });
  const m = PC.visibleRange({ scrollTop: 4400, height: 440, rowHeight: 44, total: 376, overscan: 8 });
  assert.equal(m.start, 92); assert.equal(m.end, 118); assert.ok(m.end - m.start < 40);
  assert.equal(m.padTop + (m.end - m.start) * 44 + m.padBottom, 376 * 44, 'the scroll height stays the full list');
  const e = PC.visibleRange({ scrollTop: 999999, height: 440, rowHeight: 44, total: 376 });
  assert.equal(e.end, 376); assert.ok(e.start <= e.end); assert.equal(e.padBottom, 0);
  assert.deepEqual(PC.visibleRange({ scrollTop: 0, height: 440, rowHeight: 44, total: 0 }), { start: 0, end: 0, padTop: 0, padBottom: 0 });
  assert.equal(PC.scrollFor(50, 0, 440, 44), 51 * 44 - 440);               // row 50 brought to the bottom edge
  assert.equal(PC.scrollFor(2, 400, 440, 44), 88);                          // above the window: to the top edge
  assert.equal(PC.scrollFor(12, 400, 440, 44), 400);                        // already visible
});

test('many-lines chart: grey peers, a bold median, Taranis orange, ticked funds in colour; no NaN', () => {
  const periods = ['2026-01', '2026-02', '2026-03'];
  const line = (id, a) => ({ id, label: 'Fund ' + id, points: periods.map((p, i) => ({ period: p, value: a * (i + 1) })) });
  const res = PC.manyLinesChart({ periods, peers: Array.from({ length: 300 }, (_, i) => line('p' + i, (i - 150) / 3000)), median: { label: 'Peer median (300 funds)', points: line('m', 0.01).points },
    taranis: { label: 'Taranis', points: line('t', -0.03).points }, highlight: [line('h1', 0.05), line('h2', -0.02)], title: 'Test', asOf: 'Mar 2026' });
  assert.equal(res.peers, 300); assert.equal(res.plotted, 304);
  assert.ok(!/NaN|undefined|Infinity/.test(res.svg));
  assert.equal((res.svg.match(/data-peer="p\d+"/g) || []).length, 300);
  assert.ok(res.svg.includes('var(--pc-taranis, #D97706)'));
  assert.ok(/stroke-opacity="0.38"/.test(res.svg));
  const empty = PC.manyLinesChart({ periods: [], peers: [] });
  assert.equal(empty.plotted, 0); assert.ok(/Nothing to draw/.test(empty.svg));
});

test('many-lines data: lines need every month, the median needs 3 funds a month, ticked funds come out in colour', () => {
  const S = { taranis: { '2026-01': 0.01, '2026-02': 0.02, '2026-03': -0.01 }, a: { '2026-01': 0.02, '2026-02': 0.01, '2026-03': 0.0 },
    b: { '2026-01': -0.01, '2026-02': 0.0, '2026-03': 0.03 }, c: { '2026-01': 0.0, '2026-02': 0.01, '2026-03': 0.01 }, gap: { '2026-01': 0.1, '2026-03': 0.1 } };
  const d = PC.manyLinesData({ from: '2026-01', to: '2026-03', ids: ['a'], universeIds: ['a', 'b', 'c', 'gap'], getSeries: (id) => S[id] || {}, nameOf: (id) => 'N ' + id });
  assert.deepEqual(d.periods, ['2026-01', '2026-02', '2026-03']);
  assert.ok(d.taranis && d.taranis.points.length === 3);
  assert.deepEqual(d.highlight.map(x => x.id), ['a']);
  assert.deepEqual(d.peers.map(x => x.id), ['b', 'c']);
  assert.ok(d.median && /3 funds|4 funds/.test(d.median.label));
  assert.ok(d.left.some(([n]) => n === 'N a') === false);
});

test('the view switch state: cview filter first, else the module state, else All peers', () => {
  const f = {}; const A = { filters: () => f, setFilter: (k, v) => { f[k] = v; } };
  PC.state.view = null;
  assert.equal(PC.currentView(A), 'all');
  PC.setView(A, 'detail'); assert.deepEqual(f.cview, ['detail']); assert.equal(PC.currentView(A), 'detail');
  f.cview = ['all']; assert.equal(PC.currentView(A), 'all');
  f.cview = []; PC.state.view = 'detail'; assert.equal(PC.currentView(A), 'detail');
  PC.state.view = null;
});

// ---- the browser view (Playwright; skipped when no browser is available) -------------------------------------------------
test('browser: ~376 rows render as a window, Taranis pinned, sort with aria-sort, ticks capped at the maximum', { skip: !browserAvailable && 'no browser' }, async () => {
  const browser = await launchBrowser();
  try {
    const page = await (await browser.newContext(Object.assign({ viewport: { width: 390, height: 844 } }, PAGE_OPTIONS))).newPage();
    await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body style="margin:8px"><div id="host"></div></body></html>');
    for (const f of ['peers-stats.js', 'peers-ytd.js', 'peers-perf.js', 'peers-compare.js']) await page.addScriptTag({ path: path.join(ROOT, f) });
    const out = await page.evaluate(() => {
      window.toasts = []; window.toast = (m) => window.toasts.push(m);
      const peers = Array.from({ length: 376 }, (_, i) => ({ id: 'f' + i, name: 'Fund ' + i, manager: 'M' + i, bucket: ['High', 'Medium', 'Low', null][i % 4], style: 'Tech L/S',
        nov: i % 9 ? (i - 188) / 2000 : null, ytd: (i - 100) / 1000, ytd_as_of: i % 5 ? '2026-11-30' : '2026-10-31', aum_tms: i * 10 + 1, max_dd: -(i % 50) / 100 }));
      const F = { bucket: [], style: [], aum: { min: null, max: null }, ax: [], cmp: [] };
      const A = { data: () => ({ peers, byId: new Map(peers.map(p => [p.id, p])), bench: { period: '2026-11' }, months: new Map() }), filters: () => F,
        setFilter: (k, v) => { F[k] = v; }, passes: () => true, taranis: () => ({ values: { nov: -0.147, ytd: -0.0917, max_dd: -0.35, aum: 16.6 }, months: [], bases: {} }),
        CMP_MAX: () => 6, openDrawer: () => {}, openTab: () => {} };
      window.A = A; window.F = F;
      const host = document.getElementById('host');
      window.PeersCompare.viewSwitch(host, A, 'all', () => {});
      const inner = document.createElement('div'); host.appendChild(inner);
      window.PeersCompare.renderAllPeers(inner, A, {});
      const rows = () => [...document.querySelectorAll('.pcm-table tbody tr:not(.pcm-pad)')];
      return { n: rows().length, first: rows()[0].textContent, rowcount: document.querySelector('.pcm-table').getAttribute('aria-rowcount'),
        sum: document.getElementById('pcm-sum').textContent, css: !!document.getElementById('pcm-css'), sw: document.querySelectorAll('.pcm-switch button').length };
    });
    assert.ok(out.n > 5 && out.n < 60, 'rendered rows: ' + out.n);
    assert.match(out.first, /^Taranis/);
    assert.equal(out.rowcount, '378');
    assert.match(out.sum, /^Taranis is ahead of \d+ of \d+ peers with a YTD to the same month/);
    assert.ok(out.css); assert.equal(out.sw, 2);
    // scroll: another window, Taranis still first
    const scrolled = await page.evaluate(async () => {
      const s = document.getElementById('pcm-scroll'); s.scrollTop = 44 * 200; s.dispatchEvent(new Event('scroll'));
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const rows = [...document.querySelectorAll('.pcm-table tbody tr[data-i]')].map(r => Number(r.getAttribute('data-i')));
      return { min: Math.min(...rows), max: Math.max(...rows), n: rows.length, first: document.querySelector('.pcm-table tbody tr').textContent };
    });
    assert.ok(scrolled.min > 150 && scrolled.max < 260 && scrolled.n < 60, JSON.stringify(scrolled));
    assert.match(scrolled.first, /^Taranis/);
    // sort by Nov: aria-sort, summary follows the measure, blanks at the end
    const sorted = await page.evaluate(() => {
      document.getElementById('pcm-s-nov').click();
      const th = document.getElementById('pcm-s-nov').closest('th');
      const s = document.getElementById('pcm-scroll'); s.scrollTop = 1e6; s.dispatchEvent(new Event('scroll'));
      return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => {
        const last = [...document.querySelectorAll('.pcm-table tbody tr[data-i]')].pop();
        r({ sort: th.getAttribute('aria-sort'), sum: document.getElementById('pcm-sum').textContent, lastNa: /n\/a/.test(last.children[2].textContent), lastI: last.getAttribute('data-i') });
      })));
    });
    assert.equal(sorted.sort, 'descending');
    assert.match(sorted.sum, /November return/);
    assert.ok(sorted.lastNa, 'a blank November sorts last'); assert.equal(sorted.lastI, '375');
    // ticks: 6 at most, a toast on the 7th
    const ticks = await page.evaluate(() => {
      const s = document.getElementById('pcm-scroll'); s.scrollTop = 0; s.dispatchEvent(new Event('scroll'));
      return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => {
        const boxes = [...document.querySelectorAll('.pcm-table tbody input[type=checkbox]')].slice(0, 7);
        boxes.forEach(b => b.click());
        r({ cmp: window.F.cmp.length, toasts: window.toasts.length, seventh: boxes[6].checked, bar: document.querySelector('.pcm-tick').textContent });
      })));
    });
    assert.equal(ticks.cmp, 6); assert.equal(ticks.toasts, 1); assert.equal(ticks.seventh, false); assert.match(ticks.bar, /6 of 6/);
    // search narrows without a full redraw (the input keeps focus)
    const searched = await page.evaluate(() => {
      const q = document.getElementById('pcm-q'); q.focus(); q.value = 'Fund 37'; q.dispatchEvent(new Event('input'));
      return { n: document.querySelectorAll('.pcm-table tbody tr[data-i]').length, focus: document.activeElement === q };
    });
    assert.equal(searched.n, 7);                                  // Fund 37 and Fund 370 to 375 assert.ok(searched.focus);
    // 390 px: the page itself does not scroll sideways (the table scrolls inside its own box)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= 390);
    assert.ok(overflow, 'no page-wide horizontal scroll at 390 px');
  } finally { await browser.close(); }
});
