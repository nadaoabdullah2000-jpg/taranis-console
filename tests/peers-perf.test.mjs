/* Run with: npm test
   Taranis's Peers: performance over time (peers-perf.js, 15 Dec 2026). All months below are invented test data. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const PF = createRequire(import.meta.url)('../peers-perf.js');
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);

test('returns compound: +10% then -10% = -1.00%, never 0', () => {
  const p = PF.compoundPath([{ period: '2026-01', value: 0.10 }, { period: '2026-02', value: -0.10 }]);
  near(p[1].value, -0.01);
  const g = PF.growthSeries({ ids: ['x'], getSeries: () => ({ '2026-01': 0.10, '2026-02': -0.10 }), from: '2026-01', to: '2026-02' });
  near(g.x.path[1].value, -0.01);
  near(PF.yearTable({ '2026-01': 0.10, '2026-02': -0.10 }).cumulative.value, -0.01);
});

test('-100% and -120% months are invalid, excluded and listed', () => {
  const c = PF.cleanSeries({ '2026-01': 0.02, '2026-02': -1, '2026-03': -1.2, '2026-04': 'abc', '2026-05': null });
  assert.deepEqual(c.months.map(m => m.period), ['2026-01']);
  assert.deepEqual(c.invalid.map(x => x.period), ['2026-02', '2026-03', '2026-04']);
  const inv = PF.invalidMonths(new Map([['f1', { '2026-02': -1 }], ['f2', new Map([['2026-03', -1.2], ['2026-04', 0.01]])], ['f3', [{ period: '2026-01', value: 0.03 }]]]));
  assert.deepEqual(inv.map(x => x.id + ' ' + x.period + ' ' + x.value), ['f1 2026-02 -1', 'f2 2026-03 -1.2']);
  assert.match(inv[0].why, /impossible/);
  // not charted: the line is refused with the reason, the heatmap shows "invalid", totals exclude it
  const g = PF.growthSeries({ ids: ['f'], getSeries: () => ({ '2026-01': 0.01, '2026-02': -1.2, '2026-03': 0.01 }), from: '2026-01', to: '2026-03' });
  assert.equal(g.f.path, null); assert.match(g.f.why, /Invalid monthly return in Feb 2026/);
  const rows = PF.heatmapRows({ '2026-01': 0.01, '2026-02': -1.2 }, null, 'M');
  assert.equal(rows[0].cells[1].invalid, true); assert.equal(rows[0].total, null);
  const svg = PF.perfHeatmap({ rows, mode: 'M', title: 't' }).svg;
  assert.match(svg, />invalid</); assert.ok(!/NaN/.test(svg));
  // the compounded path never goes to -100% or below
  assert.equal(PF.compoundPath([{ period: '2026-01', value: -1.5 }]).length, 0);
});

test('year table: partial year has no total (with the reason); the latest year from January is "YTD to <Mon>"', () => {
  const s = {};
  for (let m = 3; m <= 12; m++) s['2025-' + String(m).padStart(2, '0')] = 0.01;   // 2025: Mar..Dec only
  for (let m = 1; m <= 11; m++) s['2026-' + String(m).padStart(2, '0')] = 0.02;   // 2026: Jan..Nov
  const yt = PF.yearTable(s);
  assert.deepEqual(yt.rows.map(r => r.year), ['2026', '2025']);
  const [y26, y25] = yt.rows;
  assert.equal(y26.totalLabel, 'YTD to Nov'); near(y26.total, Math.pow(1.02, 11) - 1); assert.equal(y26.months[12], null);
  assert.equal(y25.total, null); assert.equal(y25.partial, true); assert.match(y25.totalWhy, /10 of 12 months \(missing Jan 2025, Feb 2025\)/);
  near(yt.cumulative.value, Math.pow(1.01, 10) * Math.pow(1.02, 11) - 1);    // default: the stored span, Mar 2025 to Nov 2026
  assert.equal(PF.yearTable(s, { from: '2025-01', to: '2026-11' }).cumulative.value, null);
  const yt2 = PF.yearTable(s, { from: '2025-03', to: '2026-11' });
  near(yt2.cumulative.value, Math.pow(1.01, 10) * Math.pow(1.02, 11) - 1);
  const yt3 = PF.yearTable(Object.assign({}, s, { '2026-05': null }), { from: '2025-03', to: '2026-11' });
  delete s['2026-05'];
  const yt4 = PF.yearTable(s, { from: '2025-03', to: '2026-11' });
  assert.equal(yt4.cumulative.value, null); assert.match(yt4.cumulative.why, /Missing May 2026/);
  assert.equal(yt4.rows[0].total, null); assert.match(yt4.rows[0].totalWhy, /missing May 2026/);
  assert.equal(yt3.rows[0].total, null);
  // full year
  const full = {}; for (let m = 1; m <= 12; m++) full['2024-' + String(m).padStart(2, '0')] = 0;
  const yf = PF.yearTable(full).rows[0];
  assert.equal(yf.total, 0); assert.equal(yf.totalLabel, '2024'); assert.equal(yf.partial, false); assert.equal(yf.months[1], 0);
});

test('a gap inside the window: no growth line; the reason lists the missing month', () => {
  const g = PF.growthSeries({ ids: ['a'], getSeries: () => ({ '2026-01': 0.01, '2026-03': 0.02, '2026-04': 0.01 }), from: '2026-01', to: '2026-04' });
  assert.equal(g.a.path, null); assert.deepEqual(g.a.missing, ['2026-02']); assert.match(g.a.why, /Missing Feb 2026/);
  // compoundPath never bridges a gap
  assert.equal(PF.compoundPath([{ period: '2026-01', value: 0.01 }, { period: '2026-03', value: 0.01 }]).length, 1);
});

test('a fund with 1 month in the window gets no line (MIN_MONTHS = 2)', () => {
  assert.equal(PF.MIN_MONTHS, 2);
  const g = PF.growthSeries({ ids: ['one', 'none'], getSeries: (id) => (id === 'one' ? { '2026-11': 0.03 } : {}), from: '2026-11', to: '2026-11' });
  assert.equal(g.one.path, null); assert.match(g.one.why, /at least 2/);
  assert.equal(g.none.path, null); assert.match(g.none.why, /No monthly returns/);
});

test('Taranis only (no peers): no median', () => {
  assert.deepEqual(PF.medianMonthly([{ '2026-11': -0.147 }], ['2026-11'], 3), []);
  const m = PF.medianGrowth({ seriesList: [], from: '2026-10', to: '2026-11' });
  assert.equal(m.path, null); assert.match(m.why, /No peer/);
  const m2 = PF.medianGrowth({ seriesList: [{ '2026-10': 0.01, '2026-11': 0.01 }, { '2026-10': 0.02, '2026-11': 0.02 }], from: '2026-10', to: '2026-11' });
  assert.equal(m2.path, null); assert.match(m2.why, /Fewer than 3 funds/);
});

test('medianMonthly: median of each month among the funds that have it, with n; then compounded', () => {
  const list = [{ '2026-01': 0.01, '2026-02': 0.04 }, { '2026-01': 0.03, '2026-02': -0.02 }, { '2026-01': 0.05 }, { '2026-01': -0.01, '2026-02': 0.00, '2026-03': 0.1 }];
  const m = PF.medianMonthly(list, ['2026-01', '2026-02', '2026-03'], 3);
  assert.deepEqual(m.map(x => [x.period, x.n]), [['2026-01', 4], ['2026-02', 3]]);   // March: 1 fund, left out
  near(m[0].value, 0.02); near(m[1].value, 0.00);
  const p = PF.compoundPath(m);
  near(p[1].value, 1.02 * 1.0 - 1); assert.equal(p[1].n, 3);
  // the median line is the median of the complete funds' cumulative returns (16 Dec 2026), not the compounded median month:
  // Feb cumulative: 1.01*1.04-1 = 5.04%, 1.03*0.98-1 = 0.94%, 0.99*1.00-1 = -1% -> median 0.94% (the compounded median month gives 2%)
  const g = PF.medianGrowth({ seriesList: list, from: '2026-01', to: '2026-02' });
  assert.equal(g.funds, 4); assert.equal(g.complete, 3); near(g.path[0].value, 0.01); near(g.path[1].value, 0.0094); assert.equal(g.path[1].n, 3);
  const g3 = PF.medianGrowth({ seriesList: list, from: '2026-01', to: '2026-03' });
  assert.equal(g3.path, null); assert.match(g3.why, /Mar 2026/);
});

test('re-scale: value_t = (1 + c_t) / (1 + c_start) - 1, 0% at the start month', () => {
  const s = { '2026-01': 0.10, '2026-02': 0.05, '2026-03': -0.02, '2026-04': 0.03 };
  const plain = PF.growthSeries({ ids: ['a'], getSeries: () => s, from: '2026-01', to: '2026-04' }).a.path;
  const re = PF.growthSeries({ ids: ['a'], getSeries: () => s, from: '2026-01', to: '2026-04', rescaleFrom: '2026-02' }).a.path;
  assert.deepEqual(re.map(x => x.period), ['2026-02', '2026-03', '2026-04']);
  near(re[0].value, 0);
  for (let i = 0; i < re.length; i++) near(re[i].value, (1 + plain[i + 1].value) / (1 + plain[1].value) - 1);
  near(re[2].value, 0.98 * 1.03 - 1);
  // a gap before the re-scale month no longer matters; one inside still does
  const g = PF.growthSeries({ ids: ['b'], getSeries: () => ({ '2026-02': 0.01, '2026-03': 0.01, '2026-04': 0.01 }), from: '2026-01', to: '2026-04', rescaleFrom: '2026-02' });
  assert.ok(g.b.path);
});

test('quarterize: a quarter with a missing month is null with the reason', () => {
  const q = PF.quarterize({ '2026-01': 0.01, '2026-02': 0.02, '2026-03': 0.03, '2026-04': 0.01, '2026-06': 0.01 });
  assert.equal(q.length, 4);
  near(q[0].value, 1.01 * 1.02 * 1.03 - 1);
  assert.equal(q[1].value, null); assert.match(q[1].why, /Missing May 2026/);
  assert.equal(q[2].value, null); assert.match(q[2].why, /After the latest stored month/);
});

test('diffSeries: only months both have', () => {
  const d = PF.diffSeries({ '2026-01': 0.05, '2026-02': 0.01, '2026-03': 0.02 }, { '2026-02': 0.03, '2026-03': 0.02, '2026-04': 0.1 });
  assert.deepEqual(d.map(x => x.period), ['2026-02', '2026-03']);
  near(d[0].value, -0.02); near(d[1].value, 0);
  const rows = PF.heatmapRows({ '2026-01': 0.05, '2026-02': 0.01 }, { '2026-02': 0.03 }, 'M', { aLabel: 'Taranis', bLabel: 'Fund B' });
  assert.equal(rows[0].cells[0], null); assert.match(rows[0].why[0], /Fund B has no figure/);
  near(rows[0].cells[1], -0.02);
});

test('heatmap SVG prints every value (1 decimal, signed), Total first, no NaN; quarters too', () => {
  const s = { '2025-12': 0.034, '2026-01': 0.003, '2026-02': -0.019, '2026-03': -0.112, '2026-04': 0.342, '2026-05': 0 };
  const rows = PF.heatmapRows(s, null, 'M');
  const { svg, plotted } = PF.perfHeatmap({ rows, mode: 'M', title: 'Monthly returns' });
  assert.equal(plotted, 2);
  for (const t of ['+3.4', '+0.3', '−1.9', '−11.2', '+34.2', '>0.0<', 'Total', 'Jan', 'Dec']) assert.ok(svg.includes(t), 'missing ' + t);
  assert.ok(svg.indexOf('Total') < svg.indexOf('>Jan<'));
  assert.ok(!/NaN|undefined/.test(svg));
  assert.match(svg, /No return stored for Jun 2026/);         // blank, hatched, with the reason
  assert.match(svg, /YTD to May 2026/);
  const q = PF.perfHeatmap({ rows: PF.heatmapRows(s, null, 'Q'), mode: 'Q', title: 'Quarterly' }).svg;
  assert.ok(q.includes('>Q1<') && q.includes('>Q4<')); assert.ok(!/NaN|undefined/.test(q));
  const d = PF.perfHeatmap({ rows: PF.heatmapRows(s, { '2026-01': 0.001 }, 'M', { aLabel: 'Taranis', bLabel: 'B' }), mode: 'M', diff: true, title: 'Diff' }).svg;
  assert.match(d, /\+0\.2 pts/); assert.ok(!/NaN/.test(d));
  assert.match(PF.perfHeatmap({ rows: [], mode: 'M', title: 'x' }).svg, /No monthly returns/);
});

test('growth chart: each month has a hover band listing every line value; extremes are labelled', () => {
  const periods = ['2026-01', '2026-02', '2026-03'];
  const series = [
    { id: 'taranis', label: 'Taranis', taranis: true, points: [{ period: '2026-01', value: 0.01 }, { period: '2026-02', value: -0.05 }, { period: '2026-03', value: -0.129 }] },
    { id: 'peer-median', label: 'Peer median (12 funds)', dashed: true, points: [{ period: '2026-01', value: 0.002, n: 12 }, { period: '2026-02', value: 0.004, n: 11 }, { period: '2026-03', value: 0.004, n: 12 }] },
    { id: 'f1', label: 'Fund One', points: [{ period: '2026-01', value: 0.03 }, { period: '2026-02', value: 0.06 }, { period: '2026-03', value: 0.08 }] }];
  const { svg, plotted } = PF.growthChart({ periods, series, title: 'Growth', asOf: 'Mar 2026' });
  assert.equal(plotted, 3);
  const bands = [...svg.matchAll(/<rect class="pf-band"[^>]*><title>([^<]*)<\/title><\/rect>/g)].map(m => m[1]);
  assert.equal(bands.length, 3);
  assert.equal(bands[2], 'Mar 2026\nTaranis: −12.9%\nPeer median (12 funds): +0.4% (12 funds this month)\nFund One: +8.0%');
  for (const [i, p] of periods.entries()) for (const s of series) {
    const pt = s.points.find(x => x.period === p);
    assert.ok(bands[i].includes(s.label + ': ' + PF.fmtPct(pt.value)), 'band ' + p + ' lacks ' + s.label);
  }
  assert.match(svg, /Cumulative return \(%\)/);
  assert.match(svg, /Fund One \+8\.0%/); assert.match(svg, /Taranis −12\.9%/);   // highest and lowest point, named
  assert.match(svg, /data-peer="f1"/); assert.match(svg, /stroke-dasharray="6 4"/);
  assert.ok(!/NaN|undefined/.test(svg));
  const e = PF.growthChart({ periods, series: [], title: 'Growth' });
  assert.equal(e.plotted, 0); assert.match(e.svg, /Nothing to draw/);
});
