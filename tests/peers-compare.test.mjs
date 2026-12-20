/* Run with: npm test
   Taranis's Peers, Taranis against its peers (14 Dec 2026): Taranis's monthly series, compounding, drawdown and rank
   (peers-core.js), and the monthly, comparison and standing charts (peers-charts.js). Fund names and the monthly
   figures are invented (release 2026-12: no real return in this public repository); the tests only check arithmetic. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const P = req('../peers-core.js'), C = req('../peers-charts.js');
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, a + ' vs ' + b);

const MONTHS = { '2026-01': 0.008, '2026-02': -0.024, '2026-03': -0.087, '2026-04': 0.261, '2026-05': 0.152, '2026-06': -0.049,
  '2026-07': -0.098, '2026-08': 0.043, '2026-09': 0.057, '2026-10': -0.131, '2026-11': -0.118 };

test('monthly series: data.monthly first, sep/oct/nov of the period otherwise; a missing month is left out, never 0', () => {
  const m = P.taranisMonthly({ period: '2026-11', monthly: MONTHS, nov: -0.15 });
  assert.equal(m.length, 11);
  assert.equal(m[10].value, -0.118, 'the monthly figure wins over the stated nov');
  assert.deepEqual(P.taranisMonthly({ period: '2026-11', sep: null, oct: null, nov: -0.118 }), [{ period: '2026-11', value: -0.118 }]);
  assert.deepEqual(P.taranisMonthly({ period: '2026-11', monthly: { '2026-01': null, 'x': 1 } }), []);
  assert.deepEqual(P.taranisMonthly(null), []);
});

test('compounding: (1+r1)(1+r2)... - 1, null over a gap; the running line restarts after a gap', () => {
  near(P.compound([0.1, -0.1]), -0.01);
  assert.equal(P.compound([0.1, null]), null);
  assert.equal(P.compound([]), null);
  const m = P.taranisMonthly({ monthly: MONTHS });
  near(P.compound(m.map(x => x.value)), -0.0542346369, 1e-8);
  near(P.cumulative(m).pop().value, P.compound(m.map(x => x.value)));
  const gap = P.cumulative([{ period: '2026-01', value: 0.1 }, { period: '2026-03', value: 0.1 }]);
  near(gap[1].value, 0.1);
});

test('drawdown: largest fall from a peak of the compounded value, with its months; none over a gap', () => {
  const dd = P.maxDrawdown(P.taranisMonthly({ monthly: MONTHS }));
  assert.equal(dd.from, '2026-05'); assert.equal(dd.to, '2026-11');
  const cum = P.cumulative(P.taranisMonthly({ monthly: MONTHS })), at = (p) => 1 + cum.find(c => c.period === p).value;
  near(dd.value, at('2026-11') / at('2026-05') - 1);
  assert.ok(dd.value < -0.27 && dd.value > -0.28, 'about -27.5%');
  assert.equal(P.maxDrawdown([{ period: '2026-01', value: 0.1 }, { period: '2026-03', value: -0.1 }]), null);
  assert.deepEqual(P.maxDrawdown([{ period: '2026-01', value: 0.1 }]), { value: 0, from: null, to: null });
});

test('rank among peers: 1 is best, nulls ignored; quartiles', () => {
  assert.deepEqual(P.rankAmong(-0.118, [0.1, -0.2, -0.05, null, '']), { rank: 3, of: 4, beats: 1, share: 1 / 3 });
  assert.equal(P.rankAmong(null, [1]), null);
  assert.equal(P.rankAmong(0.1, [null]), null);
  assert.deepEqual(P.quartiles([5, 1, 3, 2, 4, null]), { min: 1, q1: 2, median: 3, q3: 4, max: 5, n: 5 });
});

test('the compared peers live in the page address', () => {
  const f = P.queryToFilters('tab=compare&cmp=wi-1,tms-two');
  assert.deepEqual(f.cmp, ['wi-1', 'tms-two']);
  assert.equal(P.queryToFilters(P.filtersToQuery(f)).cmp.join(','), 'wi-1,tms-two');
});

test('axis ticks are round steps covering the values', () => {
  assert.deepEqual(C.niceTicks(-0.19, 0.43, 5).map(x => Math.round(x * 100)), [-20, -10, 0, 10, 20, 30, 40, 50]);
  const t = C.niceTicks(-0.3, 0.1, 5); assert.ok(t[0] <= -0.3 && t[t.length - 1] >= 0.1);
});

test('monthly chart: a bar per month with its value, the compounded line ending at the compounded figure', () => {
  const months = P.taranisMonthly({ monthly: MONTHS });
  const r = C.monthlyBars({ months, cumulative: P.cumulative(months), title: 'Taranis', asOf: '2026-11-30' });
  assert.equal(r.plotted, 11);
  assert.equal((r.svg.match(/class="pc-mark pc-month"/g) || []).length, 11);
  assert.ok(r.svg.includes('+26.1%') && r.svg.includes('-11.8%'));
  assert.ok(r.svg.includes('class="pc-cum"'));
  assert.ok(r.svg.includes('>-5.4%<'), 'the line ends at the compounded -5.42%');
  assert.ok(C.monthlyBars({ months: [], title: 'x' }).svg.includes('No monthly returns stored yet'));
});

test('comparison bars: Taranis first, a missing figure reads n/a and draws no bar', () => {
  const r = C.compareBars({ title: 'x', metrics: [{ key: 'nov', label: 'November' }, { key: 'ytd', label: 'YTD' }],
    series: [{ id: 'taranis', label: 'Taranis', values: { nov: -0.118, ytd: -0.0618 }, taranis: true },
      { id: 'a', label: 'Alpha Tech L/S', values: { nov: 0.02, ytd: null } }, { id: 'b', label: 'Beta Growth', values: { nov: null, ytd: 0.3 } }] });
  assert.equal((r.svg.match(/<rect [^>]*rx="2" fill/g) || []).length - 3, 4, 'four bars for four figures (three legend squares aside)');
  assert.equal((r.svg.match(/>n\/a</g) || []).length, 2);
  assert.ok(r.svg.indexOf('data-peer="taranis"') < r.svg.indexOf('data-peer="a"'));
  assert.ok(C.compareBars({ title: 'x', metrics: [{ key: 'nov', label: 'N' }], series: [{ id: 'a', label: 'A', values: {} }] }).svg.includes('No figures'));
});

test('standing: Taranis gets its rank on each measure, "no figure" where it has none; chosen peers are ringed', () => {
  const rows = [{ id: 'a', name: 'A', nov: 0.1, ytd: 0.2 }, { id: 'b', name: 'B', nov: -0.2, ytd: 0.1 }, { id: 'c', name: 'C', nov: 0.0, ytd: null }];
  const r = C.standing({ rows, metrics: [{ key: 'nov', label: 'November' }, { key: 'ytd', label: 'YTD' }, { key: 'r2025', label: '2025' }],
    taranis: { nov: -0.118, ytd: null }, highlight: ['a'], title: 'x' });
  assert.ok(r.svg.includes('rank 3 of 4'), 'two peers above Taranis in November');
  assert.ok(r.svg.includes('Taranis: no figure'), 'YTD');
  assert.ok(!r.svg.includes('>2025<'), 'a measure no peer has is left out');
  assert.equal((r.svg.match(/fill="none" stroke=/g) || []).length, 2 + 1, 'peer A ringed on both measures, plus the legend ring');
});

test('a long ranking keeps the best and the worst and Taranis, and says how many are between', () => {
  const rows = Array.from({ length: 60 }, (_, i) => ({ id: 'p' + i, name: 'Fund ' + i, nov: (i - 30) / 300 }));
  const r = C.rankedBars({ rows, valueKey: 'nov', labelKey: 'name', idKey: 'id', taranis: { value: 0.001 }, limit: 5, title: 'x' });
  assert.equal(r.plotted, 61); assert.equal(r.hidden, 50);
  assert.equal((r.svg.match(/more funds/g) || []).length, 2, 'one gap above Taranis, one below');
  assert.ok(r.svg.includes('data-peer="taranis"'));
});

test('the page draws every outside link through siteLink (with its icon) and compares max drawdown only by its basis', () => {
  const src = readFileSync(new URL('../peers.js', import.meta.url), 'utf8');
  assert.ok(/function ext\(href, label\) \{\s+if \(typeof siteLink === 'function'\)/.test(src));
  assert.ok(src.includes("k !== 'max_dd' && !c.taranis"), 'no points difference for drawdowns of different periods');
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  for (const k of ['linkedin', 'sec', 'web', 'doc']) assert.ok(new RegExp('\\n  ' + k + ':\\s+\\{ src: \'./assets/src-').test(app), k);
  const deploy = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');
  for (const a of ['src-linkedin.png', 'src-sec.png', 'src-web.svg', 'src-doc.svg']) assert.equal(deploy.split('assets/' + a).length - 1, 2, a + ' in both deploy lists');
});

// 15 Dec 2026: the TMS bucket against its written definitions. A flag only: the bucket itself never changes.
test('bucket check: High = dedicated tech, Medium = broader or systematic / market-neutral, Low = tech incidental; flags, never changes', () => {
  const ok = (p) => P.bucketCheck(p).status;
  assert.equal(ok({ bucket: 'High', style: 'Tech L/S' }), 'ok');
  assert.equal(ok({ bucket: 'Medium', style: 'Growth L/S', strategy_blurb: 'Multi-sector long/short with a tech sleeve' }), 'ok');
  assert.equal(ok({ bucket: 'Medium', style: 'Tech L/S', strategy_blurb: 'Market-neutral technology book' }), 'ok', 'market-neutral tech stays Medium');
  assert.equal(ok({ bucket: 'Low', style: 'Growth L/S' }), 'ok');
  assert.deepEqual(P.bucketCheck({ bucket: 'Medium', style: 'TMT L/S', name: 'Example TMT Long/Short' }).suggest, 'High');
  assert.deepEqual(P.bucketCheck({ bucket: 'Medium', peer_model: 'Core tech L/S' }).suggest, 'High');
  assert.equal(ok({ bucket: 'Medium', style: 'Tech L/S', strategy_blurb: 'Diversified generalist book' }), 'ok', 'a broad book stays Medium');
  assert.deepEqual(P.bucketCheck({ bucket: 'High', style: 'TMT L/S', name: 'Example TMT Market Neutral' }).suggest, 'Medium');
  assert.deepEqual(P.bucketCheck({ bucket: 'High', style: 'Quant tech' }).suggest, 'Medium');
  const noEvidence = P.bucketCheck({ bucket: 'High', style: 'Growth L/S', name: 'Example Partners' });
  assert.equal(noEvidence.status, 'check'); assert.equal(noEvidence.suggest, null, 'no guess: a person decides');
  assert.equal(P.bucketCheck({ bucket: 'Low', style: 'Tech L/S' }).status, 'check');
  assert.equal(ok({ style: 'Tech L/S' }), 'unclassified');
  const p = { bucket: 'Medium', style: 'Tech L/S' }; P.bucketCheck(p); assert.equal(p.bucket, 'Medium', 'the record is not changed');
  assert.ok(P.badges({ bucket: 'Medium', style: 'Tech L/S' }, null).includes('Bucket to check'));
  assert.ok(!P.badges({ bucket: 'High', style: 'Tech L/S' }, null).includes('Bucket to check'));
  assert.deepEqual(Object.keys(P.BUCKET_DEF), ['High', 'Medium', 'Low']);
});

test('Taranis is always in a ranking, whatever its position, and marked in amber', () => {
  const rows = Array.from({ length: 40 }, (_, i) => ({ id: 'p' + i, name: 'Fund ' + i, ytd: (i - 20) / 100 }));
  for (const tv of [0.5, 0.0, -0.5]) {
    const r = C.rankedBars({ rows, valueKey: 'ytd', labelKey: 'name', idKey: 'id', taranis: { value: tv }, limit: 5, title: 'x' });
    assert.ok(/class="pc-mark pc-taranis" data-peer="taranis"/.test(r.svg), 'Taranis at ' + tv);
    assert.ok(r.svg.includes('var(--pc-taranis, #C48500)'));   // 17 Dec 2026: Taranis gold (Secondary)
  }
});
