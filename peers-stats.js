/* Taranis's Peers: performance statistics (15 Dec 2026). Pure functions, no DOM: the console and the tests use the same code.
   Conventions (shown to the user on the Analytics tab, "How figures are calculated"):
   - Returns are decimals (0.012 = +1.2%). A month is 'YYYY-MM'. A missing month is missing: never 0.
   - Cumulative return compounds the months: (1 + r1)(1 + r2)... - 1. Returns are never added up.
   - A statistic over a window needs every month of that window; a gap means "not available" for that fund.
   - Annualised return (geometric) needs at least 12 months: (1 + total)^(12 / months) - 1. Shorter windows are not annualised.
   - Annualised volatility = sample standard deviation of monthly returns x sqrt(12); it needs at least 6 months, and fewer
     than 12 are flagged as a short history.
   - Sharpe ratio = (annualised mean monthly return - risk-free rate) / annualised volatility, with at least 12 months;
     the risk-free rate is a stated input (0% unless the user sets one).
   - Drawdown is measured on the compounded value, starting at 1 before the first month.
   - Percentiles interpolate linearly between ranked values (the usual "type 7" method). A percentile rank of 100 is the
     best in the group: for returns and drawdowns higher is better, for volatility lower is better. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.PeersStats = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
  const isNum = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  const MIN_ANN = 12, MIN_VOL = 6;

  // ---- months ------------------------------------------------------------------------------------------------------------
  const monthIndex = (p) => Number(p.slice(0, 4)) * 12 + Number(p.slice(5, 7)) - 1;
  const monthOfIndex = (i) => Math.floor(i / 12) + '-' + String((i % 12) + 1).padStart(2, '0');
  const addMonths = (p, n) => monthOfIndex(monthIndex(p) + n);
  function monthsBetween(from, to) { const out = []; for (let i = monthIndex(from); i <= monthIndex(to); i++) out.push(monthOfIndex(i)); return out; }

  // a Map, an object or an array of { period, value } -> sorted [{ period, value }], numbers only, valid months only
  function series(input) {
    let pairs = [];
    if (!input) pairs = [];
    else if (input instanceof Map) pairs = [...input.entries()];
    else if (Array.isArray(input)) pairs = input.map(m => [m.period, m.value]);
    else pairs = Object.entries(input);
    return pairs.filter(([p, v]) => MONTH.test(String(p)) && isNum(v)).map(([period, value]) => ({ period: String(period), value: Number(value) }))
      .sort((a, b) => a.period.localeCompare(b.period));
  }
  // the months of s inside [from, to]; complete = every month of the window is there
  function window(s, from, to) {
    const want = monthsBetween(from, to), at = new Map(s.map(m => [m.period, m.value]));
    const got = want.filter(p => at.has(p)).map(p => ({ period: p, value: at.get(p) }));
    return { months: got, complete: got.length === want.length && want.length > 0, missing: want.filter(p => !at.has(p)), from, to };
  }
  // the longest stretch of consecutive months, ending at the latest month
  function latestRun(s) {
    if (!s.length) return [];
    const out = [s[s.length - 1]];
    for (let i = s.length - 2; i >= 0; i--) { if (monthIndex(out[0].period) - monthIndex(s[i].period) !== 1) break; out.unshift(s[i]); }
    return out;
  }
  // the window every series covers without a gap (null when they share no month): for comparisons over the same period
  function commonWindow(list) {
    const runs = list.map(latestRun);
    if (!runs.length || runs.some(r => !r.length)) return null;
    const from = runs.map(r => r[0].period).sort().pop(), to = runs.map(r => r[r.length - 1].period).sort()[0];
    return from <= to ? { from, to, months: monthsBetween(from, to).length } : null;
  }
  // the windows offered in the period selector, for a latest month 'YYYY-MM'
  function presets(latest, earliest) {
    if (!latest || !MONTH.test(latest)) return [];
    const y = latest.slice(0, 4), out = [['ytd', 'YTD ' + y, y + '-01', latest], ['3m', 'Last 3 months', addMonths(latest, -2), latest],
      ['6m', 'Last 6 months', addMonths(latest, -5), latest], ['12m', 'Last 12 months', addMonths(latest, -11), latest],
      ['36m', 'Last 3 years', addMonths(latest, -35), latest]];
    if (earliest && MONTH.test(earliest) && earliest < latest) out.push(['all', 'Since ' + earliest, earliest, latest]);
    return out.map(([key, label, from, to]) => ({ key, label, from, to }));
  }

  // ---- returns and risk ----------------------------------------------------------------------------------------------------
  function compound(values) { if (!values.length || values.some(v => !isNum(v))) return null; return values.reduce((w, v) => w * (1 + Number(v)), 1) - 1; }
  function cumulative(months) { let w = 1; return months.map(m => { w *= 1 + m.value; return { period: m.period, value: w - 1 }; }); }
  function mean(xs) { return xs.reduce((a, b) => a + b, 0) / xs.length; }
  function stdev(xs) { if (xs.length < 2) return null; const m = mean(xs); return Math.sqrt(xs.reduce((a, x) => a + (x - m) * (x - m), 0) / (xs.length - 1)); }

  function drawdowns(months) {
    // the compounded value starts at 1 before the first month (index -1); each point is the fall from the highest value so far
    const w = [1]; for (const m of months) w.push(w[w.length - 1] * (1 + m.value));
    const path = []; let peak = 1;
    for (let i = 1; i < w.length; i++) { peak = Math.max(peak, w[i]); path.push({ period: months[i - 1].period, value: w[i] / peak - 1 }); }
    const at = (i) => (i === 0 ? addMonths(months[0].period, -1) : months[i - 1].period);   // index 0 = the start
    let ti = -1, worst = 0;
    path.forEach((p, i) => { if (p.value < worst) { worst = p.value; ti = i + 1; } });
    if (ti < 0) return { path, max: 0, peak: null, trough: null, recoveredAt: null, durationMonths: null, recoveryMonths: null, underwaterMonths: null, current: path.length ? path[path.length - 1].value : null };
    let pi = 0; for (let i = 0; i < ti; i++) if (w[i] >= w[pi]) pi = i;       // the peak before the trough (latest of equal highs)
    let ri = -1; for (let i = ti + 1; i < w.length; i++) if (w[i] >= w[pi]) { ri = i; break; }
    const last = w.length - 1;
    return { path, max: worst, peak: at(pi), trough: at(ti), recoveredAt: ri > 0 ? at(ri) : null,
      durationMonths: ti - pi, recoveryMonths: ri > 0 ? ri - ti : null, underwaterMonths: (ri > 0 ? ri : last) - pi, current: path[path.length - 1].value };
  }

  // every statistic for one fund over a set of consecutive months; each value is null with a reason when it cannot be computed
  function stats(months, o) {
    o = o || {};
    const rf = isNum(o.rf) ? Number(o.rf) : 0, n = months.length, r = months.map(m => m.value);
    const why = {};
    const out = { months: n, from: n ? months[0].period : null, to: n ? months[n - 1].period : null, total: null, annReturn: null, vol: null, sharpe: null,
      maxDD: null, currentDD: null, ddPeak: null, ddTrough: null, ddRecovered: null, ddDuration: null, ddRecovery: null, best: null, worst: null, positive: null, shortHistory: false, why };
    if (!n) { why.all = 'No monthly returns stored for this period.'; return out; }
    for (let i = 1; i < n; i++) if (monthIndex(months[i].period) - monthIndex(months[i - 1].period) !== 1) { why.all = 'Months missing inside the period: statistics need every month.'; return out; }
    out.total = compound(r);
    if (n >= MIN_ANN) out.annReturn = Math.pow(1 + out.total, 12 / n) - 1; else why.annReturn = 'Needs ' + MIN_ANN + ' months (' + n + ' available); shorter periods are not annualised.';
    if (n >= MIN_VOL) { out.vol = stdev(r) * Math.sqrt(12); out.shortHistory = n < MIN_ANN; if (out.shortHistory) why.vol = 'From ' + n + ' months only: a short history.'; }
    else why.vol = 'Needs ' + MIN_VOL + ' months (' + n + ' available).';
    if (n >= MIN_ANN && out.vol > 0) out.sharpe = (mean(r) * 12 - rf) / out.vol;
    else why.sharpe = n < MIN_ANN ? 'Needs ' + MIN_ANN + ' months (' + n + ' available).' : 'Volatility is zero.';
    const dd = drawdowns(months);
    Object.assign(out, { maxDD: dd.max, currentDD: dd.current, ddPeak: dd.peak, ddTrough: dd.trough, ddRecovered: dd.recoveredAt, ddDuration: dd.durationMonths,
      ddRecovery: dd.recoveryMonths, ddUnderwater: dd.underwaterMonths, ddPath: dd.path });
    if (dd.trough && !dd.recoveredAt) why.ddRecovery = 'Not recovered by ' + out.to + '.';
    out.best = Math.max(...r); out.worst = Math.min(...r); out.positive = r.filter(v => v > 0).length / n;
    return out;
  }
  // calendar-year returns from months: compounded when all 12 months are there, otherwise partial (with the months counted)
  function calendarYears(s) {
    const by = new Map();
    for (const m of s) { const y = m.period.slice(0, 4); if (!by.has(y)) by.set(y, []); by.get(y).push(m); }
    return [...by.entries()].map(([year, ms]) => ({ year, months: ms.length, complete: ms.length === 12, value: compound(ms.map(m => m.value)) }));
  }

  // ---- distributions -------------------------------------------------------------------------------------------------------
  function percentile(sorted, p) { if (!sorted.length) return null; const k = (sorted.length - 1) * p, a = Math.floor(k), b = Math.ceil(k); return sorted[a] + (sorted[b] - sorted[a]) * (k - a); }
  function summary(values) {
    const s = values.filter(isNum).map(Number).sort((a, b) => a - b);
    if (!s.length) return null;
    return { n: s.length, min: s[0], p5: percentile(s, 0.05), p25: percentile(s, 0.25), p50: percentile(s, 0.5), p75: percentile(s, 0.75), p95: percentile(s, 0.95), max: s[s.length - 1] };
  }
  // where a value stands in a group: percentile (100 = best), rank (1 = best), quartile (1 = top)
  function standing(value, values, higherIsBetter) {
    const s = values.filter(isNum).map(Number);
    if (!isNum(value) || !s.length) return null;
    const v = Number(value), hib = higherIsBetter !== false;
    const better = s.filter(x => hib ? x > v : x < v).length, worse = s.filter(x => hib ? x < v : x > v).length, ties = s.length - better - worse;
    const pctile = Math.round(((worse + ties / 2) / s.length) * 100);
    return { percentile: pctile, rank: better + 1, of: s.length + 1, quartile: pctile >= 75 ? 1 : pctile >= 50 ? 2 : pctile >= 25 ? 3 : 4 };
  }

  // ---- the period a reported figure covers -------------------------------------------------------------------------------
  const MONTH_WORDS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  // 'Nov 2026', 'September 2026', '2026-11', '2026-11-30' -> '2026-11'; anything else -> null
  function toMonth(text) {
    const t = String(text || '').trim().toLowerCase();
    let m = t.match(/^(\d{4})-(\d{2})/); if (m) return m[1] + '-' + m[2];
    m = t.match(/^([a-z]{3})[a-z]*\.?\s+(\d{4})$/); if (m && MONTH_WORDS[m[1]]) return m[2] + '-' + String(MONTH_WORDS[m[1]]).padStart(2, '0');
    return null;
  }
  // the month a fund's figure runs to: YTD uses its own "YTD as of" when there is one, else the record's "as of"
  function figurePeriod(p, key, fallback) {
    if (key === 'ytd') return toMonth(p.ytd_as_of) || toMonth(p.as_of) || null;
    if (key === 'nov') return fallback ? fallback.slice(0, 4) + '-11' : null;
    if (key === 'sep_nov') return fallback ? fallback.slice(0, 4) + '-11' : null;
    if (key === 'r2025') return '2025-12';
    return toMonth(p.as_of) || null;
  }

  return { MIN_ANN, MIN_VOL, isNum, monthIndex, addMonths, monthsBetween, series, window, latestRun, commonWindow, presets, compound, cumulative, stdev,
    drawdowns, stats, calendarYears, percentile, summary, standing, toMonth, figurePeriod };
});
