/* Run with: npm test
   Taranis's Peers statistics (peers-stats.js, 15 Dec 2026). Expected figures were computed separately (Python, by hand), not
   with the module itself. Taranis's 2026 months here are invented figures (release 2026-12: no real return in this public
   repository); a stated official YTD (-6.18% in these tests) is never derived from them (the months compound to -5.42%). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const S = createRequire(import.meta.url)('../peers-stats.js');
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);

const TARANIS = { '2026-01': 0.008, '2026-02': -0.024, '2026-03': -0.087, '2026-04': 0.261, '2026-05': 0.152, '2026-06': -0.049,
  '2026-07': -0.098, '2026-08': 0.043, '2026-09': 0.057, '2026-10': -0.131, '2026-11': -0.118 };

test('Taranis 2026: compounded, never added; drawdown, duration, recovery and volatility', () => {
  const s = S.series(TARANIS);
  assert.equal(s.length, 11);
  const st = S.stats(s);
  near(st.total, -0.05423463685);                                 // compounded; the simple sum would be +0.014
  assert.notEqual(Number(st.total.toFixed(4)), -0.0618);          // the official YTD is a separate, stated figure
  near(st.maxDD, -0.27517241713);
  assert.equal(st.ddPeak, '2026-05'); assert.equal(st.ddTrough, '2026-11');
  assert.equal(st.ddDuration, 6); assert.equal(st.ddRecovered, null); assert.equal(st.ddRecovery, null);
  near(st.currentDD, -0.27517241713);
  near(st.vol, 0.42086223183105675);
  assert.equal(st.shortHistory, true);                            // 11 months: volatility flagged as a short history
  assert.equal(st.annReturn, null); assert.match(st.why.annReturn, /12 months/);
  assert.equal(st.sharpe, null); assert.match(st.why.sharpe, /12 months/);
  near(st.best, 0.261); near(st.worst, -0.131);
  const dd = S.drawdowns(s).path.map(p => Number(p.value.toFixed(6)));
  assert.deepEqual(dd, [0, -0.024, -0.108912, 0, 0, -0.049, -0.142198, -0.105313, -0.054315, -0.1782, -0.275172]);
});

test('a drawdown that recovers: duration, recovery time and time under water', () => {
  const s = S.series({ '2025-01': 0.10, '2025-02': -0.10, '2025-03': -0.05, '2025-04': 0.08, '2025-05': 0.10, '2025-06': 0.01 });
  const d = S.drawdowns(s);
  // value: 1.1, 0.99, 0.9405, 1.01574, 1.117314 (back above 1.1), 1.12849
  near(d.max, 0.9405 / 1.1 - 1);
  assert.equal(d.peak, '2025-01'); assert.equal(d.trough, '2025-03'); assert.equal(d.recoveredAt, '2025-05');
  assert.equal(d.durationMonths, 2); assert.equal(d.recoveryMonths, 2); assert.equal(d.underwaterMonths, 4);
  assert.equal(d.current, 0);
  // a fall in the very first month: the peak is the start, labelled the month before
  const e = S.drawdowns(S.series({ '2025-01': -0.1, '2025-02': 0.05 }));
  assert.equal(e.peak, '2024-12'); assert.equal(e.durationMonths, 1); assert.equal(e.recoveredAt, null);
});

test('annualised return, volatility and Sharpe need enough months; the risk-free rate is an input', () => {
  const months = {}; for (let i = 1; i <= 12; i++) months['2025-' + String(i).padStart(2, '0')] = i % 2 ? 0.02 : 0.01;
  const st = S.stats(S.series(months));
  near(st.total, Math.pow(1.02, 6) * Math.pow(1.01, 6) - 1);
  near(st.annReturn, st.total);                                   // exactly 12 months: annualised = total
  const sd = Math.sqrt(12 * Math.pow(0.005, 2) / 11);             // sample st. dev. of six 0.02 and six 0.01
  near(st.vol, sd * Math.sqrt(12));
  near(st.sharpe, (0.015 * 12) / st.vol);
  near(S.stats(S.series(months), { rf: 0.04 }).sharpe, (0.015 * 12 - 0.04) / st.vol);
  assert.equal(st.shortHistory, false);
  // 5 months: no volatility at all; a gap inside the period: nothing is computed
  assert.equal(S.stats(S.series({ '2025-01': 0.01, '2025-02': 0.01, '2025-03': 0.01, '2025-04': 0.01, '2025-05': 0.01 })).vol, null);
  const gap = S.stats(S.series({ '2025-01': 0.01, '2025-03': 0.01 }));
  assert.equal(gap.total, null); assert.match(gap.why.all, /missing/);
  assert.equal(S.stats([]).total, null);
});

test('windows and the common period: a missing month is never read as 0', () => {
  const a = S.series({ '2026-01': 0.01, '2026-02': 0.02, '2026-03': 0.03, '2026-04': 0.04 });
  const b = S.series({ '2025-12': 0.01, '2026-01': 0.01, '2026-02': 0.01, '2026-03': 0.01 });
  assert.deepEqual(S.commonWindow([a, b]), { from: '2026-01', to: '2026-03', months: 3 });
  const w = S.window(a, '2025-12', '2026-02');
  assert.equal(w.complete, false); assert.deepEqual(w.missing, ['2025-12']);
  // only the latest run of consecutive months counts towards the common window
  const c = S.series({ '2025-06': 0.01, '2026-02': 0.01, '2026-03': 0.01 });
  assert.deepEqual(S.commonWindow([a, c]), { from: '2026-02', to: '2026-03', months: 2 });
  assert.equal(S.commonWindow([a, []]), null);
  assert.deepEqual(S.presets('2026-11').map(p => [p.key, p.from, p.to]), [['1m', '2026-11', '2026-11'], ['3m', '2026-09', '2026-11'],
    ['6m', '2026-06', '2026-11'], ['ytd', '2026-01', '2026-11'], ['1y', '2025-12', '2026-11'], ['2y', '2024-12', '2026-11'],
    ['3y', '2023-12', '2026-11'], ['5y', '2021-12', '2026-11']]);
  assert.deepEqual(S.series({ '2026-13': 0.1, 'x': 0.1, '2026-01': null, '2026-02': '' }), []);
});

test('percentiles, the five-point summary and where Taranis stands', () => {
  const v = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const s = S.summary(v.concat([null, undefined, '']));
  assert.equal(s.n, 10);
  near(s.p5, 1.45); near(s.p25, 3.25); near(s.p50, 5.5); near(s.p75, 7.75); near(s.p95, 9.55);
  assert.equal(S.summary([]), null);
  assert.deepEqual(S.standing(9.5, v), { percentile: 90, rank: 2, of: 11, quartile: 1 });
  assert.deepEqual(S.standing(0, v), { percentile: 0, rank: 11, of: 11, quartile: 4 });
  // lower is better (volatility): the lowest value is at the top
  assert.equal(S.standing(0.5, v, false).percentile, 100);
  // a tie counts half
  assert.equal(S.standing(5, v).percentile, 45);
  assert.equal(S.standing(null, v), null);
});

test('calendar years: compounded when complete, flagged partial otherwise; reported periods are read, not guessed', () => {
  const y = S.calendarYears(S.series(TARANIS));
  assert.deepEqual(y.map(x => [x.year, x.months, x.complete]), [['2026', 11, false]]);
  near(y[0].value, -0.05423463685);
  assert.equal(S.toMonth('Nov 2026'), '2026-11'); assert.equal(S.toMonth('September 2026'), '2026-09');
  assert.equal(S.toMonth('2026-11-30'), '2026-11'); assert.equal(S.toMonth('end of year'), null); assert.equal(S.toMonth(null), null);
  assert.equal(S.figurePeriod({ ytd_as_of: 'September 2026', as_of: '2026-11-30' }, 'ytd'), '2026-09');
  assert.equal(S.figurePeriod({ as_of: '2026-10-31' }, 'ytd'), '2026-10');
  assert.equal(S.figurePeriod({}, 'ytd'), null);
});

test('medianPath: median of the funds that have each month; thin months left out (16 Dec 2026)', () => {

  const a = [{ period: '2026-01', value: 0.01 }, { period: '2026-02', value: 0.03 }];
  const b = [{ period: '2026-01', value: 0.02 }, { period: '2026-02', value: 0.05 }];
  const c = [{ period: '2026-01', value: 0.06 }];
  const m = S.medianPath([a, b, c], ['2026-01', '2026-02'], 3);
  assert.deepStrictEqual(m.map(x => x.period), ['2026-01']);
  assert.ok(Math.abs(m[0].value - 0.02) < 1e-12); assert.strictEqual(m[0].n, 3);
  const m2 = S.medianPath([a, b, c], ['2026-01', '2026-02'], 2);
  assert.ok(Math.abs(m2[1].value - 0.04) < 1e-12); assert.strictEqual(m2[1].n, 2);
});

test('periods (17 Dec 2026): presets, old keys, custom periods', () => {
  const ps = S.presets('2026-11', '2019-04');
  assert.deepEqual(ps.map(p => p.key), ['1m', '3m', '6m', 'ytd', '1y', '2y', '3y', '5y', 'si']);
  const by = Object.fromEntries(ps.map(p => [p.key, p]));
  assert.deepEqual(by['1m'], { key: '1m', label: '1 month', from: '2026-11', to: '2026-11', months: 1 });
  assert.deepEqual([by['3m'].from, by['3m'].months], ['2026-09', 3]);
  assert.deepEqual([by.ytd.label, by.ytd.from, by.ytd.months], ['YTD 2026', '2026-01', 11]);
  assert.deepEqual([by['1y'].from, by['1y'].months], ['2025-12', 12]);
  assert.deepEqual([by['3y'].from, by['3y'].months], ['2023-12', 36]);
  assert.deepEqual([by['5y'].from, by['5y'].months], ['2021-12', 60]);
  assert.deepEqual([by.si.label, by.si.from, by.si.to], ['Since inception', '2019-04', '2026-11']);
  assert.equal(S.presets('2026-11').some(p => p.key === 'si'), false);
  assert.equal(S.presets('2026-11', '2027-01').some(p => p.key === 'si'), false);
  assert.equal(S.presets('2026-11', '2026-11').find(p => p.key === 'si').months, 1);
  assert.deepEqual(S.presets('nope'), []);
  // old keys still resolve
  assert.equal(S.resolvePeriod('12m', '2026-11').key, '1y');
  assert.equal(S.resolvePeriod('36m', '2026-11').from, '2023-12');
  assert.equal(S.resolvePeriod('all', '2026-11', '2020-01').key, 'si');
  assert.equal(S.resolvePeriod('all', '2026-11'), null);
  assert.equal(S.resolvePeriod('ytd', '2026-11').from, '2026-01');
  assert.equal(S.resolvePeriod('9y', '2026-11'), null);
  // custom periods: validated, to clamped to latest
  const c = S.resolvePeriod('custom', '2026-11', null, { from: '2026-03', to: '2026-06' });
  assert.deepEqual([c.key, c.from, c.to, c.months, c.clamped, c.label], ['custom', '2026-03', '2026-06', 4, false, 'Mar 2026 to Jun 2026']);
  const cl = S.resolvePeriod('custom', '2026-11', null, { from: '2026-03', to: '2027-02' });
  assert.deepEqual([cl.to, cl.months, cl.clamped], ['2026-11', 9, true]);
  assert.equal(S.resolvePeriod('custom', '2026-11', null, { from: '2026-3', to: '2026-06' }), null);
  assert.equal(S.resolvePeriod('custom', '2026-11', null, { from: '2026-06', to: '2026-03' }), null);
  assert.equal(S.resolvePeriod('custom', '2026-11', null, { from: '2027-01', to: '2027-03' }), null);
  assert.equal(S.resolvePeriod('custom', '2026-11'), null);
  assert.match(S.customPeriod({ from: 'x', to: '2026-01' }, '2026-11').why, /YYYY-MM/);
  assert.match(S.customPeriod({ from: '2026-06', to: '2026-03' }, '2026-11').why, /after the end/);
});

test('period coverage and statistics: gaps are reported, never filled (17 Dec 2026)', () => {
  const y1 = S.resolvePeriod('1y', '2026-11');
  const gap = [{ period: '2026-08', value: 0.01 }, { period: '2026-09', value: 0.01 }, { period: '2026-10', value: 0.01 }, { period: '2026-11', value: 0.01 }];
  const cov = S.periodCoverage(gap, y1);
  assert.equal(cov.complete, false); assert.equal(cov.have, 4); assert.equal(cov.need, 12);
  assert.deepEqual(cov.missing, ['2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07']);
  assert.deepEqual([cov.first, cov.last], ['2026-08', '2026-11']);
  assert.equal(cov.why, 'Has 4 of 12 months (missing Dec 2025, Jan 2026, Feb 2026\u2026)');
  assert.equal(S.periodCoverage([], y1).why, 'No monthly returns stored.');
  // a gap in the middle of a short window
  const m3 = S.resolvePeriod('3m', '2026-11');
  const hole = S.periodCoverage([{ period: '2026-09', value: 0.1 }, { period: '2026-11', value: 0.1 }], m3);
  assert.deepEqual(hole.missing, ['2026-10']); assert.equal(hole.why, 'Has 2 of 3 months (missing Oct 2026)');
  // incomplete: every figure null, with the reason
  const st = S.periodStats(gap, y1);
  assert.equal(st.total, null); assert.equal(st.annReturn, null); assert.equal(st.vol, null); assert.equal(st.sharpe, null); assert.equal(st.maxDD, null);
  assert.match(st.why.all, /Has 4 of 12 months/);
  assert.deepEqual([st.period, st.from, st.to], ['1y', '2025-12', '2026-11']);
  // complete: compounded, not added (+10% then -10% = -1%)
  const p2 = S.resolvePeriod('custom', '2026-11', null, { from: '2026-10', to: '2026-11' });
  const ok = S.periodStats([{ period: '2026-09', value: 0.5 }, { period: '2026-10', value: 0.1 }, { period: '2026-11', value: -0.1 }], p2);
  near(ok.total, -0.01); assert.equal(ok.annReturn, null); assert.equal(ok.vol, null); assert.equal(ok.why.all, undefined);
  assert.deepEqual([ok.period, ok.from, ok.to, ok.months], ['custom', '2026-10', '2026-11', 2]);
  // a full year: annualised and volatility available
  const full = S.monthsBetween('2025-12', '2026-11').map(p => ({ period: p, value: 0.01 }));
  const fy = S.periodStats(full, y1);
  near(fy.total, Math.pow(1.01, 12) - 1); near(fy.annReturn, Math.pow(1.01, 12) - 1); near(fy.vol, 0);
  // availability across funds
  assert.deepEqual(S.periodAvailability([full, gap, [], [{ period: '2020-01', value: 0.1 }]], y1), { complete: 1, partial: 1, none: 2 });
});

test('reported figures stand in only where they cover the same period (17 Dec 2026)', () => {
  assert.deepEqual(S.reportedFor('1m', '2026-11'), { field: 'nov', label: 'November 2026 (reported)', annualised: false, sameMonthRequired: false });
  assert.equal(S.reportedFor('1m', '2026-10'), null);
  assert.equal(S.reportedFor('3m', '2026-11').field, 'sep_nov');
  assert.equal(S.reportedFor('3m', '2026-12'), null);
  assert.deepEqual(S.reportedFor('ytd', '2026-11'), { field: 'ytd', label: 'YTD (reported)', annualised: false, sameMonthRequired: true });
  assert.equal(S.reportedFor('1y', '2026-11').field, 'return_1y');
  assert.equal(S.reportedFor('12m', '2026-11').field, 'return_1y');
  assert.deepEqual([S.reportedFor('3y', '2026-11').field, S.reportedFor('3y', '2026-11').annualised], ['ann3y', true]);
  assert.equal(S.reportedFor('si', '2026-11').field, 'since_inception');
  for (const k of ['6m', '2y', '5y', 'custom']) assert.equal(S.reportedFor(k, '2026-11'), null);
  // YTD counts only when the fund's own YTD month is the latest month
  const fund = { ytd: 0.12, ytd_as_of: 'Nov 2026', nov: 0.02, sep_nov: 0.05, return_1y: 0.2, as_of: '2026-11-30' };
  const r = S.reportedValue(fund, 'ytd', '2026-11');
  assert.deepEqual([r.value, r.period, r.kind], [0.12, '2026-11', 'r']); assert.ok(r.note);
  assert.deepEqual(S.reportedValue({ ytd: 0.1, ytd_as_of: 'September 2026' }, 'ytd', '2026-11'), { value: null, why: 'YTD to Sep 2026, not Nov 2026' });
  assert.deepEqual(S.reportedValue({ ytd: 0.1 }, 'ytd', '2026-11'), { value: null, why: 'YTD month unknown' });
  assert.deepEqual([S.reportedValue(fund, '1m', '2026-11').value, S.reportedValue(fund, '1m', '2026-11').period], [0.02, '2026-11']);
  assert.equal(S.reportedValue(fund, '1m', '2026-12').value, null);
  assert.equal(S.reportedValue(fund, '3m', '2026-11').value, 0.05);
  assert.deepEqual([S.reportedValue(fund, '1y', '2026-11').value, S.reportedValue(fund, '1y', '2026-11').period], [0.2, '2026-11']);
  assert.deepEqual(S.reportedValue(fund, 'si', '2026-11'), { value: null, why: 'Not reported.' });
  assert.equal(S.reportedValue(fund, '6m', '2026-11').value, null);
});
