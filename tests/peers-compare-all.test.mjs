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

// Taranis's figures here are invented (release 2026-12: no real return or AUM in this public repository)
const TAR = { values: { nov: -0.118, sep_nov: -0.25, ytd: -0.0618, r2025: 0.30, ann3y: 0.12, max_dd: -0.27, aum: 21.4 } };
const OPTS = { taranisMonth: '2026-11' };
const fund = (id, o) => Object.assign({ id, name: 'Fund ' + id, manager: 'Mgr ' + id, bucket: 'High', style: 'Tech L/S', nov: 0.01, sep_nov: 0.02,
  ytd: 0.05, ytd_as_of: '2026-11-30', r2025: 0.1, ann3y: 0.08, max_dd: -0.2, aum_tms: 100, aum_tms_level: 'Fund' }, o || {});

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
  const [, a, b] = PC.allPeersRows([fund('a', { nov: -0.086, max_dd: -0.12, aum_tms: 50 }), fund('b', { nov: -0.171, max_dd: 0.32, aum_tms: null, aum_wi: 1000 })], TAR, OPTS);
  near(a.diff.nov, 3.2, 1e-9); assert.equal(a.side.nov, 'behind');          // the fund 3.2 pp above Taranis: Taranis behind
  near(b.diff.nov, -5.3, 1e-9); assert.equal(b.side.nov, 'ahead');
  assert.equal(PC.fmtDiff('nov', a.diff.nov), '(+3.2 pp)'); assert.equal(PC.fmtDiff('nov', b.diff.nov), '(−5.3 pp)');
  // drawdown: Taranis −27%; a −12% (smaller loss) -> Taranis behind; b stored as +0.32 reads −32% (bigger loss) -> Taranis ahead
  near(a.diff.max_dd, 15); assert.equal(a.side.max_dd, 'behind');
  assert.equal(b.max_dd, -0.32); near(b.diff.max_dd, -5); assert.equal(b.side.max_dd, 'ahead');
  near(a.diff.aum, 50 - 21.4); assert.equal(a.side.aum, null); assert.equal(b.aum, 1000);
  // equal figures: no side
  const [, c] = PC.allPeersRows([fund('c', { r2025: 0.30 })], TAR, OPTS);
  near(c.diff.r2025, 0); assert.equal(c.side.r2025, null);
});

test('YTD to another month: no difference, with the reason; a missing figure is never 0 and never compared', () => {
  const [, a, b, c, d] = PC.allPeersRows([fund('a'), fund('b', { ytd_as_of: '2026-10-31' }), fund('c', { ytd_as_of: null, as_of: null }), fund('d', { ytd: null, nov: '' })], TAR, OPTS);
  near(a.diff.ytd, (0.05 + 0.0618) * 100); assert.equal(a.side.ytd, 'behind'); assert.equal(a.ytdMonth, '2026-11');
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
  // 17 Dec 2026 (AUM -> YTD): the filter select offers YTD ranges (percent, as FIL.ytd), the same as Analytics; AUM_BANDS is an alias kept for old callers
  assert.deepEqual(PC.YTD_RANGES.map(b => b[0]), ['', '..-10', '-10..0', '0..10', '10..25', '25..']);
  assert.equal(PC.AUM_BANDS, PC.YTD_RANGES);
});

test('CSV: Taranis and the funds, percent figures, months, pp differences; blanks stay blank; no formula injection', () => {
  const rows = PC.sortRows(PC.allPeersRows([fund('a', { name: '=HYPERLINK("x")', nov: -0.115 }), fund('b', { ytd: null, ytd_as_of: '2026-10-31' })], TAR, OPTS), 'nov', 'desc');
  const csv = PC.toCsv(rows);
  const lines = csv.trim().split('\r\n');
  assert.equal(lines.length, 4);
  const head = lines[0].split(',');
  assert.deepEqual(head.slice(0, 7), ['Fund', 'Manager', 'TMS bucket', 'Nov (%)', 'Nov vs Taranis (pp)', 'Sep–Nov (%)', 'Sep–Nov vs Taranis (pp)']);
  // 17 Dec 2026 (AUM -> YTD): the AUM columns are gone from the export; YTD and its month stay
  assert.ok(head.includes('YTD (%)') && head.includes('YTD month') && !head.some(c => /AUM/.test(c)), head.join(','));
  const at = (line, col) => line.split(',')[head.indexOf(col)];
  assert.ok(lines[1].startsWith('Taranis,,Taranis,-11.8,,'));
  assert.equal(at(lines[1], 'YTD month'), '2026-11');
  assert.ok(lines.some(l => l.startsWith('"\'=HYPERLINK(""x"")"')), 'a formula-looking name is quoted and prefixed');
  const b = lines.find(l => l.startsWith('Fund b'));
  assert.equal(at(b, 'YTD (%)'), ''); assert.equal(at(b, 'YTD vs Taranis (pp)'), '');
  assert.equal(at(b, 'Nov vs Taranis (pp)'), '12.8');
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
  assert.ok(res.svg.includes('var(--pc-taranis, #C48500)'));   // 17 Dec 2026: Taranis gold (Secondary)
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

// ---- the measurement period (synthetic months, Jan to Nov 2026) ------------------------------------------------------------
const MONTHS11 = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11'].map(m => '2026-' + m);
const mm = (vals, skip) => new Map(MONTHS11.map((p, i) => [p, vals[i]]).filter(([p]) => !(skip || []).includes(p)));
const TM = MONTHS11.map((p, i) => ({ period: p, value: [0.02, -0.01, 0.03, -0.02, 0.01, 0.0, -0.03, 0.02, -0.04, -0.05, -0.0147][i] }));
const TAR_M = { values: Object.assign({}, TAR.values), months: TM, bases: { ytd: 'Stated' } };
const compound = (xs) => xs.reduce((w, v) => w * (1 + v), 1) - 1;
const winOf = (per) => PC.periodFrom(per, '2026-11', '2026-01');
const MONTHS = new Map([
  ['a', mm([0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01])],
  ['b', mm([-0.02, 0.0, 0.01, 0.0, 0.0, 0.0, 0.0, 0.05, 0.05, 0.05, -0.08])],
  ['g', mm([0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01], ['2026-07'])],    // one month missing
]);
const PEERS = [fund('a', { nov: null, sep_nov: null, ytd: null }), fund('b', { nov: null, sep_nov: null, ytd: null }), fund('g', { nov: null, sep_nov: null, ytd: null })];
const rowsFor = (per, peers, extra) => PC.allPeersRows(peers || PEERS, TAR_M, Object.assign({ taranisMonth: '2026-11', months: MONTHS, win: winOf(per) }, extra || {}));

test('period: the shared per key resolves to the Analytics presets; custom period; an invalid custom falls back to YTD', () => {
  assert.deepEqual([winOf(['ytd']).from, winOf(['ytd']).to, winOf(['ytd']).months], ['2026-01', '2026-11', 11]);
  assert.deepEqual([winOf(['3m']).from, winOf(['1m']).from, winOf(['1y']).from], ['2026-09', '2026-11', '2025-12']);
  assert.equal(winOf([]).key, 'ytd');                                        // no choice: YTD (as Analytics)
  const c = winOf(['custom', '2026-03', '2026-05']); assert.deepEqual([c.key, c.from, c.to, c.months], ['custom', '2026-03', '2026-05', 3]);
  assert.equal(winOf(['custom', '2026-06', '2026-02']).key, 'ytd');
  assert.deepEqual(PC.periodKeys(winOf(['3m'])), ['ptot', 'pmdd']);
  assert.deepEqual(PC.periodKeys(winOf(['6m'])), ['ptot', 'pvol', 'pmdd']);
  assert.deepEqual(PC.periodKeys(winOf(['1y'])), ['ptot', 'pann', 'pvol', 'pmdd']);
  const b = PC.monthBounds({ taranisMonths: TM, months: MONTHS }); assert.deepEqual(b, { latest: '2026-11', earliest: '2026-01' });
  assert.deepEqual(PC.monthBounds({ taranisMonths: [], months: new Map(), benchPeriod: 'Nov 2026' }), { latest: '2026-11', earliest: null });
});

test('changing the period recomputes the period values, differences, summary and the default sort', () => {
  const y = rowsFor(['ytd']), q = rowsFor(['3m']);
  const ya = y.find(r => r.id === 'a'), qa = q.find(r => r.id === 'a');
  near(ya.ptot, compound(Array(11).fill(0.01))); assert.equal(ya.pkind.ptot, 'c');
  near(qa.ptot, compound([0.01, 0.01, 0.01])); assert.equal(qa.pkind.ptot, 'c');
  // Taranis: YTD = its official figure (R) with the compounded months in the title; 3 months = compounded (C)
  assert.equal(y[0].ptot, -0.0618); assert.equal(y[0].pkind.ptot, 'r'); assert.match(y[0].ptitle.ptot, /Official YTD to Nov 2026 \(R\).*\(C\)/);
  near(y[0].pcalc, compound(TM.map(m => m.value)));
  near(q[0].ptot, compound([-0.04, -0.05, -0.0147])); assert.equal(q[0].pkind.ptot, 'c');
  near(ya.diff.ptot, (ya.ptot + 0.0618) * 100); assert.equal(ya.side.ptot, 'behind');
  near(qa.diff.ptot, (qa.ptot - q[0].ptot) * 100);
  const qb = q.find(r => r.id === 'b'); near(qb.ptot, compound([0.05, 0.05, -0.08]));
  assert.notEqual(ya.diff.ptot, qa.diff.ptot);
  // summary: same counts rule, the window in the words
  const sy = PC.summary(y, 'ptot'), sq = PC.summary(q, 'ptot');
  assert.equal(sy.text, 'Taranis is ahead of 0 of 2 peers with a return over Jan 2026 to Nov 2026.');
  assert.equal(sq.text, 'Taranis is ahead of 0 of 3 peers with a return over Sep 2026 to Nov 2026.');
  const one = rowsFor(['1m']), s1 = PC.summary(one, 'ptot');                     // Nov: a and g +1%, b −8%, Taranis −1.47%
  assert.deepEqual([s1.ahead, s1.behind, s1.n, s1.rank, s1.of], [1, 2, 3, 3, 4]);
  // the default sort is the period return, highest first; N/A last
  assert.equal(PC.state.sort.key, 'ptot');
  assert.deepEqual(PC.sortRows(one, 'ptot', 'desc').slice(1).map(r => r.id), ['a', 'g', 'b']);   // tie by name
  // volatility (6 months or more): lower is better, so a fund more volatile than Taranis = Taranis ahead
  const six = rowsFor(['6m']), b6 = six.find(r => r.id === 'b'), a6 = six.find(r => r.id === 'a');
  assert.ok(b6.pvol > six[0].pvol === (b6.side.pvol === 'ahead'));
  assert.equal(a6.pvol, 0); assert.equal(a6.side.pvol, 'behind');
  assert.match(PC.summary(six, 'pvol').text, /volatility over Jun 2026 to Nov 2026 \(lower volatility is ahead\)/);
  assert.equal(PC.summary(rowsFor(['3m']), 'pvol'), null);                       // not shown for 3 months
  // max drawdown over the window: calculated only
  assert.equal(a6.pmdd, 0); assert.equal(a6.pkind.pmdd, 'c'); assert.ok(six[0].pmdd < 0);
  // annualised: 12 months or more; YTD (11 months) has no annualised column
  assert.ok(!('pann' in y[0]) || y[0].pann === undefined);
});

test('a fund missing one month of the window is N/A with the reason, never 0; outside the gap it has a figure', () => {
  const y = rowsFor(['ytd']), g = y.find(r => r.id === 'g');
  assert.equal(g.ptot, null); assert.equal(g.diff.ptot, null); assert.equal(g.side.ptot, null);
  assert.match(g.why.ptot, /Missing 1 month \(Jul 2026\)/);
  assert.equal(g.pmdd, null); assert.match(g.why.pmdd, /Missing 1 month/);
  assert.equal(PC.summary(y, 'ptot').n, 2, 'the gap fund is not counted');
  const q = rowsFor(['3m']).find(r => r.id === 'g'); near(q.ptot, compound([0.01, 0.01, 0.01]));
  assert.equal(PC.sortRows(y, 'ptot', 'asc').pop().id, 'g');                     // N/A last in both directions
});

test('reported figures stand in only for exactly the window: YTD to the same month, November for 1 month ending Nov', () => {
  const peers = [fund('ry', { ytd: 0.04, ytd_as_of: '2026-11-30' }), fund('ro', { ytd: 0.06, ytd_as_of: '2026-10-31' }), fund('rn', { nov: 0.02, sep_nov: 0.05 })];
  const none = new Map();
  const y = PC.allPeersRows(peers, TAR_M, { taranisMonth: '2026-11', months: none, win: winOf(['ytd']) });
  const ry = y.find(r => r.id === 'ry'), ro = y.find(r => r.id === 'ro');
  assert.equal(ry.ptot, 0.04); assert.equal(ry.pkind.ptot, 'r'); assert.match(ry.ptitle.ptot, /YTD \(reported\), to Nov 2026/);
  assert.equal(ro.ptot, null); assert.match(ro.why.ptot, /YTD to Oct 2026, not Nov 2026/);
  // 1 month ending November: the reported November (no months stored)
  const one = PC.allPeersRows(peers, TAR_M, { taranisMonth: '2026-11', months: none, win: winOf(['1m']) });
  const rn = one.find(r => r.id === 'rn'); assert.equal(rn.ptot, 0.02); assert.equal(rn.pkind.ptot, 'r');
  near(rn.diff.ptot, (0.02 + 0.0147) * 100);
  const three = PC.allPeersRows(peers, TAR_M, { taranisMonth: '2026-11', months: none, win: winOf(['3m']) });
  assert.equal(three.find(r => r.id === 'rn').ptot, 0.05);
  // Taranis without months: its reported November / Sep–Nov stand in for 1 and 3 months ending in its own month
  const T0 = { values: TAR.values, months: [] };
  const t1 = PC.allPeersRows(peers, T0, { taranisMonth: '2026-11', months: none, win: winOf(['1m']) })[0];
  assert.equal(t1.ptot, -0.118); assert.equal(t1.pkind.ptot, 'r');
  // a custom window has no reported stand-in: N/A without months; 6 months: no reported figure either
  const cu = PC.allPeersRows(peers, TAR_M, { taranisMonth: '2026-11', months: none, win: winOf(['custom', '2026-09', '2026-11']) });
  assert.equal(cu.find(r => r.id === 'rn').ptot, null); assert.ok(cu.find(r => r.id === 'rn').why.ptot);
  // the 3-year annualised figure is never used as a 3-year total
  const w3 = PC.periodFrom(['3y'], '2026-11', '2023-12');
  const r3 = PC.allPeersRows([fund('x', { ann3y: 0.1, as_of: '2026-11-30' })], TAR_M, { taranisMonth: '2026-11', months: none, win: w3 }).find(r => r.id === 'x');
  assert.equal(r3.ptot, null); assert.equal(r3.pann, 0.1); assert.equal(r3.pkind.pann, 'r');
});

test('ranks and the summary only compare figures for the same window', () => {
  // ro's YTD runs to October and rp's 1-year figure to October: neither counts for a window ending in November
  const peers = [fund('ry', { ytd: -0.2, ytd_as_of: '2026-11-30' }), fund('ro', { ytd: -0.5, ytd_as_of: '2026-10-31' }),
    fund('ry2', { ytd: 0.1, ytd_as_of: '2026-11-30' })];
  const y = PC.allPeersRows(peers, TAR_M, { taranisMonth: '2026-11', months: new Map(), win: winOf(['ytd']) });
  const s = PC.summary(y, 'ptot');
  assert.deepEqual([s.ahead, s.behind, s.n, s.rank, s.of, s.reported, s.calc], [1, 1, 2, 2, 3, 2, 0]);
  const yr = PC.allPeersRows([fund('rp', { return_1y: 0.3, as_of: '2026-10-31' }), fund('rq', { return_1y: 0.1, as_of: '2026-11-30' })], TAR_M,
    { taranisMonth: '2026-11', months: new Map(), win: winOf(['1y']) });
  const rp = yr.find(r => r.id === 'rp'); assert.equal(rp.ptot, null); assert.match(rp.why.ptot, /Reported to Oct 2026, not Nov 2026/);
  assert.equal(yr.find(r => r.id === 'rq').ptot, 0.1);
  // Taranis has 11 months: no 1-year figure, so nothing is compared
  assert.equal(yr[0].ptot, null); assert.match(PC.summary(yr, 'ptot').text, /^Taranis has no return over Dec 2025 to Nov 2026/);
  assert.equal(yr.find(r => r.id === 'rq').diff.ptot, null);
});

test('columns, CSV and the chart follow the period', () => {
  const c3 = PC.columnsFor(winOf(['3m'])).map(c => c.k), c12 = PC.columnsFor(winOf(['1y'])).map(c => c.k);
  assert.deepEqual(c3.slice(0, 4), ['name', 'bucket', 'ptot', 'pmdd']);
  assert.deepEqual(c12.slice(2, 6), ['ptot', 'pann', 'pvol', 'pmdd']);
  assert.ok(PC.columnsFor(winOf(['3m'])).find(c => c.k === 'ptot').l.includes("Sep '26"));
  assert.match(PC.columnsFor(winOf(['3m'])).find(c => c.k === 'nov').l, /\(R\)/);
  const csv = PC.toCsv(rowsFor(['3m'])).trim().split('\r\n'), head = csv[0].split(',');
  assert.ok(head.includes('Period') && head.includes('Period return (%)') && head.includes('Period return vs Taranis (pp)') && head.includes('Period return basis'));
  const at = (line, col) => line.split(',')[head.indexOf(col)];
  const la = csv.find(l => l.startsWith('Fund a')), lg = csv.find(l => l.startsWith('Fund g'));
  assert.equal(at(la, 'Period'), 'Sep 2026 to Nov 2026'); assert.equal(at(la, 'Period return basis'), 'C calculated');
  assert.equal(Number(at(la, 'Period return (%)')), Number((compound([0.01, 0.01, 0.01]) * 100).toFixed(2)));
  assert.equal(at(csv.find(l => l.startsWith('Fund b')), 'Period return basis'), 'C calculated');
  const yg = PC.toCsv(rowsFor(['ytd'])).trim().split('\r\n').find(l => l.startsWith('Fund g'));
  assert.equal(yg.split(',')[head.indexOf('Period return (%)')], ''); assert.ok(lg);
  // the chart: the window's months; a peer is drawn only with every month of the window
  const getSeries = (id) => (id === 'taranis' ? TM : MONTHS.get(id) || []);
  const dy = PC.manyLinesData({ from: winOf(['ytd']).from, to: winOf(['ytd']).to, ids: [], universeIds: ['a', 'b', 'g'], getSeries });
  const dq = PC.manyLinesData({ from: winOf(['3m']).from, to: winOf(['3m']).to, ids: [], universeIds: ['a', 'b', 'g'], getSeries });
  assert.equal(dy.periods.length, 11); assert.equal(dq.periods.length, 3);
  assert.deepEqual(dy.peers.map(p => p.id), ['a', 'b']); assert.deepEqual(dq.peers.map(p => p.id), ['a', 'b', 'g']);
  assert.equal(dy.median, null); assert.ok(dq.median && dq.median.points.length === 3);
  near(dq.taranis.points[2].value, compound([-0.04, -0.05, -0.0147]));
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
        setFilter: (k, v) => { F[k] = v; }, passes: () => true, taranis: () => ({ values: { nov: -0.118, ytd: -0.0618, max_dd: -0.27, aum: 21.4 }, months: [], bases: {} }),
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
    // default sort: the period return (YTD to Nov 2026 here); only the 300 funds whose reported YTD runs to Nov count
    assert.equal(out.sum, 'Taranis is ahead of 31 of 300 peers with a return over Jan 2026 to Nov 2026.');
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
        const ci = [...th.parentNode.children].indexOf(th);
        r({ sort: th.getAttribute('aria-sort'), sum: document.getElementById('pcm-sum').textContent, lastNa: /n\/a/.test(last.children[ci].textContent), lastI: last.getAttribute('data-i') });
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

test('browser: the period selector recomputes the table, summary and chart; keeps buckets and ticks; custom period', { skip: !browserAvailable && 'no browser' }, async () => {
  const browser = await launchBrowser();
  try {
    const page = await (await browser.newContext(Object.assign({ viewport: { width: 390, height: 844 } }, PAGE_OPTIONS))).newPage();
    await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body style="margin:8px"><div id="host"></div></body></html>');
    for (const f of ['peers-stats.js', 'peers-ytd.js', 'peers-perf.js', 'peers-compare.js']) await page.addScriptTag({ path: path.join(ROOT, f) });
    const out = await page.evaluate(() => {
      const MS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11'].map(m => '2026-' + m);
      const peers = Array.from({ length: 40 }, (_, i) => ({ id: 'f' + i, name: 'Fund ' + i, manager: 'M' + i, bucket: ['High', 'Medium', 'Low', null][i % 4], style: 'Tech L/S',
        nov: (i - 20) / 1000, ytd: (i - 10) / 100, ytd_as_of: '2026-11-30', aum_tms: i * 10 + 1, max_dd: -0.2 }));
      // every fund has Sep–Nov; only the even ones have every month of the year
      const months = new Map(peers.map((p, i) => [p.id, new Map(MS.filter((m, k) => i % 2 === 0 || k >= 8).map((m, k) => [m, ((i % 7) - 3) / 100]))]));
      const TM = MS.map((m, k) => ({ period: m, value: [0.02, -0.01, 0.03, -0.02, 0.01, 0.0, -0.03, 0.02, -0.04, -0.05, -0.0147][k] }));
      const F = { bucket: ['Medium'], style: [], aum: { min: null, max: null }, ax: [], cmp: ['f1'], per: [] };   // Medium: the odd funds (Sep–Nov only)
      const A = { data: () => ({ peers, byId: new Map(peers.map(p => [p.id, p])), bench: { period: '2026-11' }, months }), filters: () => F,
        setFilter: (k, v) => { F[k] = v; }, passes: () => true, taranis: () => ({ values: { nov: -0.0147, sep_nov: -0.10, ytd: -0.0618, max_dd: -0.27, aum: 21.4 }, months: TM, bases: { ytd: 'Stated' } }),
        CMP_MAX: () => 6, openDrawer: () => {}, openTab: () => {} };
      window.F = F;
      const host = document.getElementById('host'), inner = document.createElement('div'); host.appendChild(inner);
      window.PeersCompare.state.sort = { key: 'ptot', dir: 'desc' }; window.PeersCompare.state.scroll = 0;
      window.PeersCompare.renderAllPeers(inner, A, {});
      window.PeersCompare.renderManyLines(host, A, {});
      const snap = () => {
        const th = [...document.querySelectorAll('.pcm-table thead th')].map(t => t.textContent);
        const ci = th.findIndex(t => /^Return,/.test(t)), tr = document.querySelector('.pcm-table tbody tr.pcm-t');
        const f0 = [...document.querySelectorAll('.pcm-table tbody tr[data-i]')].find(r => r.querySelector('.pcm-open').textContent === 'Fund 1');
        return { th, sum: document.getElementById('pcm-sum').textContent, taranis: tr.children[ci].textContent, taranisTitle: tr.children[ci].getAttribute('title'),
          f0: f0 ? f0.children[ci].textContent : null, chart: document.querySelector('.pcm-lines svg title').textContent, peerLines: document.querySelectorAll('.pcm-lines [data-peer]').length,
          foot: document.querySelector('.pcm-root .pcm-foot') ? document.querySelector('.pcm-root .pcm-foot').textContent : '', cov: document.querySelector('.pcm-pcov').textContent,
          per: document.getElementById('pcm-per').value, ticked: document.querySelector('.pcm-tick').textContent, chips: document.getElementById('pcm-b-medium').getAttribute('aria-pressed') };
      };
      const before = snap();
      const s = document.getElementById('pcm-per'); s.value = '3m'; s.dispatchEvent(new Event('change'));
      const after = snap();
      const s2 = document.getElementById('pcm-per'); s2.value = 'custom'; s2.dispatchEvent(new Event('change'));
      const cf = document.getElementById('pcm-cf'); cf.value = '2026-10'; cf.dispatchEvent(new Event('change'));
      const custom = Object.assign(snap(), { perF: F.per.slice() });
      return { before, after, custom, wide: document.documentElement.scrollWidth };
    });
    const { before, after, custom } = out;
    assert.equal(before.per, 'ytd');
    assert.ok(before.th.some(t => t.startsWith("Return, Jan '26–Nov '26")), before.th.join('|'));
    assert.ok(before.th.includes('Nov (R)') && before.th.includes('YTD (R)'));
    assert.match(before.taranis, /^−6\.2%R/); assert.match(before.taranisTitle, /Official YTD to Nov 2026 \(R\).*\(C\)/);
    assert.match(before.sum, /peers with a return over Jan 2026 to Nov 2026\.$/);
    assert.match(before.chart, /Jan 2026 to Nov 2026/);
    assert.match(before.foot, /Measurement period: Jan 2026 to Nov 2026 \(11 months\)/);
    assert.match(before.foot, /\d+ calculated \(C\) from every stored month, \d+ reported for exactly this period \(R\), \d+ N\/A/);
    // after: 3 months
    assert.equal(after.per, '3m');
    assert.ok(after.th.some(t => t.startsWith("Return, Sep '26–Nov '26")), after.th.join('|'));
    assert.match(after.taranis, /C/); assert.notEqual(after.taranis, before.taranis);
    assert.notEqual(after.f0, before.f0);
    assert.match(after.sum, /Sep 2026 to Nov 2026\.$/); assert.notEqual(after.sum, before.sum);
    assert.match(after.chart, /Sep 2026 to Nov 2026/); assert.ok(after.peerLines > before.peerLines, after.peerLines + ' vs ' + before.peerLines);
    assert.match(before.f0, /R/); assert.match(after.f0, /C/);   // Fund 1 has Sep–Nov only: its reported YTD to Nov (R), then its months (C)
    assert.match(after.cov, /Sep 2026 to Nov 2026 \(3 months\)/);
    assert.equal(after.chips, 'true'); assert.match(after.ticked, /1 of 6/);   // buckets and ticks kept
    // custom period, stored in the shared key
    assert.deepEqual(custom.perF, ['custom', '2026-10', '2026-11']);
    assert.equal(custom.per, 'custom'); assert.match(custom.chart, /Oct 2026 to Nov 2026/); assert.match(custom.sum, /Oct 2026 to Nov 2026/);
    assert.ok(out.wide <= 390, 'no page-wide horizontal scroll at 390 px: ' + out.wide);
    if (process.env.PCM_SHOT_DIR) await page.screenshot({ path: path.join(process.env.PCM_SHOT_DIR, 'pcm-period-390.png'), fullPage: true });
  } finally { await browser.close(); }
});
