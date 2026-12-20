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
  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // '2026-11' -> 'Nov 2026'
  const monthLabel = (p) => (p && MONTH.test(p) ? MONTH_NAMES[Number(p.slice(5, 7)) - 1] + ' ' + p.slice(0, 4) : String(p));
  const mkPeriod = (key, label, from, to) => ({ key, label, from, to, months: monthsBetween(from, to).length });

  // the windows offered in the period selector (17 Dec 2026), for a latest month 'YYYY-MM'; every period ends at latest
  function presets(latest, earliest) {
    if (!latest || !MONTH.test(latest)) return [];
    const y = latest.slice(0, 4), back = (n) => addMonths(latest, -n);
    const out = [['1m', '1 month', latest], ['3m', '3 months', back(2)], ['6m', '6 months', back(5)], ['ytd', 'YTD ' + y, y + '-01'],
      ['1y', '1 year', back(11)], ['2y', '2 years', back(23)], ['3y', '3 years', back(35)], ['5y', '5 years', back(59)]];
    if (earliest && MONTH.test(earliest) && earliest <= latest) out.push(['si', 'Since inception', earliest]);
    return out.map(([key, label, from]) => mkPeriod(key, label, from, latest));
  }
  // old period keys kept so saved links still open
  const PERIOD_ALIASES = { '12m': '1y', '36m': '3y', all: 'si' };
  // a custom period { from, to }: { period } when valid (to clamped to latest), else { period: null, why }
  function customPeriod(custom, latest) {
    if (!custom || typeof custom !== 'object') return { period: null, why: 'No custom period given.' };
    const from = String(custom.from || ''), to0 = String(custom.to || '');
    if (!MONTH.test(from) || !MONTH.test(to0)) return { period: null, why: 'Months must be written YYYY-MM.' };
    if (from > to0) return { period: null, why: 'The start month is after the end month.' };
    const hasLatest = latest && MONTH.test(latest), clamped = !!(hasLatest && to0 > latest), to = clamped ? latest : to0;
    if (from > to) return { period: null, why: 'The period starts after the latest month with returns (' + monthLabel(latest) + ').' };
    const p = mkPeriod('custom', monthLabel(from) + ' to ' + monthLabel(to), from, to);
    p.clamped = clamped;
    return { period: p };
  }
  // a period key (old keys too) -> the period object, or null when it cannot be resolved
  function resolvePeriod(key, latest, earliest, custom) {
    if (key === 'custom') return customPeriod(custom, latest).period;
    const k = PERIOD_ALIASES[key] || key;
    return presets(latest, earliest).find(p => p.key === k) || null;
  }

  // ---- one fund over one period -------------------------------------------------------------------------------------------
  // which months of the period a fund has; gaps are reported, never filled
  function periodCoverage(input, period) {
    const s = series(input);
    if (!period || !MONTH.test(period.from || '') || !MONTH.test(period.to || '')) {
      return { have: 0, need: 0, complete: false, missing: [], first: null, last: null, why: 'No period selected.' };
    }
    const w = window(s, period.from, period.to), need = monthsBetween(period.from, period.to).length, have = w.months.length;
    const out = { have, need, complete: w.complete, missing: w.missing, first: have ? w.months[0].period : null, last: have ? w.months[have - 1].period : null, why: null };
    if (!w.complete) {
      if (!s.length) out.why = 'No monthly returns stored.';
      else {
        const shown = w.missing.slice(0, 3).map(monthLabel).join(', ') + (w.missing.length > 3 ? '\u2026' : '');
        out.why = 'Has ' + have + ' of ' + need + ' months (missing ' + shown + ')';
      }
    }
    return out;
  }
  // stats over the period, only when every month is there; otherwise every figure is null and why.all says what is missing
  function periodStats(input, period, opts) {
    const cov = periodCoverage(input, period);
    let out;
    if (cov.complete) out = stats(window(series(input), period.from, period.to).months, opts);
    else { out = stats([], opts); out.why.all = cov.why; }
    out.period = period ? period.key : null; out.from = period ? period.from : null; out.to = period ? period.to : null;
    out.coverage = cov;
    return out;
  }
  // how many funds have every month of the period, some of it, or none
  function periodAvailability(seriesList, period) {
    const out = { complete: 0, partial: 0, none: 0 };
    for (const s of seriesList || []) { const c = periodCoverage(s, period); if (c.complete) out.complete++; else if (c.have > 0) out.partial++; else out.none++; }
    return out;
  }
  /* coverageDetail(seriesList, period) (18 Dec 2026): why funds lack a complete history over the period, so the page can say
     "incomplete" instead of "no data". -> { complete, partial, none, stopsEarly: [{ month, n }] (partial funds whose months run
     without a gap from the start and stop before the end, by their last month, latest first), otherGaps (the other partial
     funds: a gap inside, or a later start), shorter: { to, complete } (the latest earlier end month, at least 3 months after the
     start, that gives more funds with every month than the period itself) }. Nothing is filled or estimated. */
  function coverageDetail(seriesList, period) {
    const out = Object.assign(periodAvailability(seriesList, period), { stopsEarly: [], otherGaps: 0, shorter: null });
    if (!period || !MONTH.test(period.from || '') || !MONTH.test(period.to || '')) return out;
    const want = monthsBetween(period.from, period.to), stops = new Map(), list = (seriesList || []).map(series);
    for (const s of list) {
      const at = new Set(s.map(m => m.period)), have = want.filter(p => at.has(p)).length;
      if (!have || have === want.length) continue;
      let run = 0; while (run < want.length && at.has(want[run])) run++;
      if (run === have) { const m = want[run - 1]; stops.set(m, (stops.get(m) || 0) + 1); } else out.otherGaps++;
    }
    out.stopsEarly = [...stops.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([month, n]) => ({ month, n }));
    let best = null;
    for (let i = want.length - 2; i >= 2; i--) {
      const to = want[i], n = list.filter(s => window(s, period.from, to).complete).length;
      if (n > out.complete) { best = { to, complete: n }; break; }   // the latest end month that adds funds
    }
    out.shorter = best;
    return out;
  }

  // ---- reported figures standing in for a period ---------------------------------------------------------------------------
  // the reported column on the peers table that genuinely covers this period ending at latest, or null
  function reportedFor(periodKey, latest) {
    const k = PERIOD_ALIASES[periodKey] || periodKey, nov = !!(latest && MONTH.test(latest) && latest.slice(5, 7) === '11');
    const y = latest && MONTH.test(latest) ? latest.slice(0, 4) : '';
    const f = (field, label, annualised, sameMonthRequired) => ({ field, label, annualised: !!annualised, sameMonthRequired: !!sameMonthRequired });
    if (k === '1m') return nov ? f('nov', 'November ' + y + ' (reported)') : null;
    if (k === '3m') return nov ? f('sep_nov', 'Sep to Nov ' + y + ' (reported)') : null;
    if (k === 'ytd') return f('ytd', 'YTD (reported)', false, true);
    if (k === '1y') return f('return_1y', '1-year return (reported)');
    if (k === '3y') return f('ann3y', '3 years, annualised (reported)', true);
    if (k === 'si') return f('since_inception', 'Since inception (reported)');
    return null;
  }
  // one fund's reported figure for the period: { value, period, kind: 'r', note } or { value: null, why }
  function reportedValue(p, periodKey, latest) {
    const rf = reportedFor(periodKey, latest);
    if (!rf) return { value: null, why: 'No reported figure covers this period.' };
    const v = p ? p[rf.field] : null;
    if (!isNum(v)) return { value: null, why: 'Not reported.' };
    let period;
    if (rf.sameMonthRequired) {
      period = figurePeriod(p, 'ytd');
      if (!period) return { value: null, why: 'YTD month unknown' };
      if (period !== latest) return { value: null, why: 'YTD to ' + monthLabel(period) + ', not ' + monthLabel(latest) };
    } else if (rf.field === 'nov' || rf.field === 'sep_nov') period = latest;
    else period = figurePeriod(p, rf.field);
    return { value: Number(v), period: period || null, kind: 'r', note: rf.label + (period ? ', to ' + monthLabel(period) : '') + (rf.annualised ? '; annualised' : '') };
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
  // the peer median path (16 Dec 2026): for each month, the median of the cumulative values of the funds that have that month.
  // A month with fewer than minN funds (default 3) is left out, never filled; n says how many funds each point uses.
  function medianPath(paths, periods, minN) {
    const need = isNum(minN) ? Number(minN) : 3, out = [];
    const maps = (paths || []).map(p => new Map((p || []).filter(x => x && isNum(x.value)).map(x => [x.period, Number(x.value)])));
    for (const per of periods || []) {
      const vals = maps.filter(m => m.has(per)).map(m => m.get(per)).sort((a, b) => a - b);
      if (vals.length >= need) out.push({ period: per, value: percentile(vals, 0.5), n: vals.length });
    }
    return out;
  }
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

  /* 17 Dec 2026 (Taranis palette): the shade of a heatmap cell. Gains are Accent 2, losses Accent 4, at opacity o over the card; the
     text is Dark on the light shades and Light on the strong ones. The shades on which neither text reaches 4.5:1 are skipped
     (teal 0.76 to 0.84, gold 0.87 to 0.95), so every printed value passes WCAG AA. In dark mode Light passes on every shade. */
  const HEAT = { up: { hex: '#00657B', ink: 0.76, light: 0.84 }, down: { hex: '#936400', ink: 0.87, light: 0.955 } };
  function heatShade(down, opacity) {
    const h = down ? HEAT.down : HEAT.up, a = Math.max(0, Math.min(1, Number(opacity) || 0)), dark = a > (h.ink + h.light) / 2;
    return { hex: h.hex, o: dark ? Math.max(a, h.light) : Math.min(a, h.ink), dark, text: dark ? '#F6FBFC' : 'var(--ink, #14131B)' };
  }

  return { heatShade, MIN_ANN, MIN_VOL, isNum, monthIndex, addMonths, monthsBetween, series, window, latestRun, commonWindow, presets, compound, cumulative, stdev,
    drawdowns, stats, calendarYears, percentile, medianPath, summary, standing, toMonth, figurePeriod,
    monthLabel, resolvePeriod, customPeriod, periodCoverage, periodStats, periodAvailability, coverageDetail, reportedFor, reportedValue };
});
