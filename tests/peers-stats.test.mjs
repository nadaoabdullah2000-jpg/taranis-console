/* Run with: npm test
   Taranis's Peers statistics (peers-stats.js, 15 Dec 2026). Expected figures were computed separately (Python, by hand), not
   with the module itself. Taranis's 2026 months are the figures the team gave on 14 Dec 2026; the official YTD stays -9.17%
   and is never derived from them (the months compound to -9.07%). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const S = createRequire(import.meta.url)('../peers-stats.js');
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);

const TARANIS = { '2026-01': 0.003, '2026-02': -0.019, '2026-03': -0.112, '2026-04': 0.342, '2026-05': 0.193, '2026-06': -0.064,
  '2026-07': -0.127, '2026-08': 0.051, '2026-09': 0.064, '2026-10': -0.166, '2026-11': -0.147 };

test('Taranis 2026: compounded, never added; drawdown, duration, recovery and volatility', () => {
  const s = S.series(TARANIS);
  assert.equal(s.length, 11);
  const st = S.stats(s);
  near(st.total, -0.09066190813);                                 // compounded; the simple sum would be -0.082
  assert.notEqual(Number(st.total.toFixed(4)), -0.0917);          // the official YTD is a separate, stated figure
  near(st.maxDD, -0.34994587540);
  assert.equal(st.ddPeak, '2026-05'); assert.equal(st.ddTrough, '2026-11');
  assert.equal(st.ddDuration, 6); assert.equal(st.ddRecovered, null); assert.equal(st.ddRecovery, null);
  near(st.currentDD, -0.34994587540);
  near(st.vol, 0.540205011588614);
  assert.equal(st.shortHistory, true);                            // 11 months: volatility flagged as a short history
  assert.equal(st.annReturn, null); assert.match(st.why.annReturn, /12 months/);
  assert.equal(st.sharpe, null); assert.match(st.why.sharpe, /12 months/);
  near(st.best, 0.342); near(st.worst, -0.166);
  const dd = S.drawdowns(s).path.map(p => Number(p.value.toFixed(6)));
  assert.deepEqual(dd, [0, -0.019, -0.128872, 0, 0, -0.064, -0.182872, -0.141198, -0.086235, -0.23792, -0.349946]);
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
  assert.deepEqual(S.presets('2026-11').map(p => [p.key, p.from, p.to]), [['ytd', '2026-01', '2026-11'], ['3m', '2026-09', '2026-11'],
    ['6m', '2026-06', '2026-11'], ['12m', '2025-12', '2026-11'], ['36m', '2023-12', '2026-11']]);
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
  near(y[0].value, -0.09066190813);
  assert.equal(S.toMonth('Nov 2026'), '2026-11'); assert.equal(S.toMonth('September 2026'), '2026-09');
  assert.equal(S.toMonth('2026-11-30'), '2026-11'); assert.equal(S.toMonth('end of year'), null); assert.equal(S.toMonth(null), null);
  assert.equal(S.figurePeriod({ ytd_as_of: 'September 2026', as_of: '2026-11-30' }, 'ytd'), '2026-09');
  assert.equal(S.figurePeriod({ as_of: '2026-10-31' }, 'ytd'), '2026-10');
  assert.equal(S.figurePeriod({}, 'ytd'), null);
});
