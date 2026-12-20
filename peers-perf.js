/* Taranis's Peers: performance over time (15 Dec 2026). Growth lines, the monthly returns table and the performance heatmap.
   Pure functions (node tests and browser) plus two render functions that only run inside the Peers page (window.PeersPage).
   Rules:
   - Returns are decimals (0.012 = +1.2%). They compound: (1 + r1)(1 + r2)... - 1. They are never added up.
   - A missing month stays missing: never 0. A line, a year total or a quarter that needs it is not drawn / N/A, with the reason.
   - Every line in one chart covers the same months.
   - A monthly return of -100% or below (or a value that is not a number) is impossible: it is INVALID, never charted, and
     listed by invalidMonths() so the page can show it under Data quality.
   - Figures are tagged R (reported by the source), C (calculated here from stored monthly returns) or N/A with the reason.
   Needs peers-stats.js (window.PeersStats) loaded first in the browser. */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./peers-stats.js') : root.PeersStats, root);
  if (node) module.exports = api; else root.PeersPerf = api;
})(typeof self !== 'undefined' ? self : this, function (S, root) {
  'use strict';
  const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
  const MIN_MONTHS = 2, MIN_MEDIAN = 3, MAX_FUNDS = 6;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const blank = (v) => v === null || v === undefined || v === '';
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const mLabel = (p) => S.monthLabel(p);
  // signed, Unicode minus: +1.2% / −1.2% (d decimals); 0 has no sign
  function signed(v, d) { const t = (Math.abs(v) * 100).toFixed(d); return (Number(t) === 0 ? '' : v > 0 ? '+' : '−') + t; }
  const pct = (v, d) => signed(v, d === undefined ? 1 : d) + '%';
  const listMonths = (ps, max) => { max = max || 4; return ps.slice(0, max).map(mLabel).join(', ') + (ps.length > max ? ' and ' + (ps.length - max) + ' more' : ''); };

  // ---- series ----------------------------------------------------------------------------------------------------------
  function pairs(input) {
    if (!input) return [];
    if (input instanceof Map) return [...input.entries()];
    if (Array.isArray(input)) return input.filter(Boolean).map(m => [m.period, m.value]);
    if (typeof input === 'object') return Object.entries(input);
    return [];
  }
  // a Map, an object or an array of { period, value } -> { months: valid, sorted; invalid: [{ period, value, why }] }.
  // Blank values are missing (left out, never 0); a value that is not a number or is -100% or below is invalid.
  function cleanSeries(input) {
    const months = [], invalid = [];
    for (const [p0, v] of pairs(input)) {
      const period = String(p0);
      if (!MONTH.test(period) || blank(v)) continue;
      const n = typeof v === 'boolean' ? NaN : Number(v);
      if (!Number.isFinite(n)) invalid.push({ period, value: v, why: 'Not a number' });
      else if (n <= -1) invalid.push({ period, value: n, why: 'A monthly return of ' + pct(n) + ' is impossible: a fund cannot lose 100% or more in a month' });
      else months.push({ period, value: n });
    }
    const by = (a, b) => a.period.localeCompare(b.period);
    return { months: months.sort(by), invalid: invalid.sort(by) };
  }
  // every invalid monthly return: seriesMap is a Map (or object) id -> series. For the Data quality list.
  function invalidMonths(seriesMap) {
    const out = [];
    const entries = seriesMap instanceof Map ? [...seriesMap.entries()] : Object.entries(seriesMap || {});
    for (const [id, s] of entries) for (const x of cleanSeries(s).invalid) out.push({ id, period: x.period, value: x.value, why: x.why });
    return out;
  }
  // the same for the page: peers' months and Taranis's, with the fund name. -> [{ id, name, period, value, why }]
  function invalidFromApi(A) {
    const D = A.data() || {}, m = new Map(D.months || []);
    m.set('taranis', (A.taranis() || {}).months || []);
    return invalidMonths(m).map(x => Object.assign({ name: x.id === 'taranis' ? 'Taranis' : ((D.byId && D.byId.get(x.id)) || {}).name || x.id }, x));
  }

  // ---- medians and paths -----------------------------------------------------------------------------------------------
  const median = (vals) => { const s = vals.slice().sort((a, b) => a - b); return S.percentile(s, 0.5); };
  // for each month: the median of that month's returns among the series that have it; months with fewer than minN are left out
  function medianMonthly(seriesList, periods, minN) {
    const need = isNum(minN) ? minN : MIN_MEDIAN;
    const maps = (seriesList || []).map(s => new Map(cleanSeries(s).months.map(m => [m.period, m.value])));
    const per = periods || [...new Set(maps.flatMap(m => [...m.keys()]))].sort();
    const out = [];
    for (const p of per) {
      const vals = maps.filter(m => m.has(p)).map(m => m.get(p));
      if (vals.length >= need) out.push({ period: p, value: median(vals), n: vals.length });
    }
    return out;
  }
  // compounded path of consecutive monthly returns; stops at the first gap (a missing month is never bridged)
  function compoundPath(points) {
    const out = []; let w = 1, prev = null;
    for (const pt of points || []) {
      if (!pt || !isNum(pt.value) || pt.value <= -1) break;
      if (prev && S.monthIndex(pt.period) - S.monthIndex(prev) !== 1) break;
      w *= 1 + pt.value;
      if (!(w > 0)) break;                                   // a total of -100% or below cannot happen
      const o = { period: pt.period, value: w - 1 }; if (isNum(pt.n)) o.n = pt.n;
      out.push(o); prev = pt.period;
    }
    return out;
  }
  // one line over [from, to] (or [rescaleFrom, to], re-based to 0% at rescaleFrom): { path, why, missing, invalid, months }
  function lineFor(clean, from, to, rescaleFrom) {
    const start = rescaleFrom && MONTH.test(rescaleFrom) && rescaleFrom > from && rescaleFrom <= to ? rescaleFrom : from;
    const want = S.monthsBetween(start, to), at = new Map(clean.months.map(m => [m.period, m]));
    const inv = clean.invalid.filter(x => x.period >= start && x.period <= to);
    const missing = want.filter(p => !at.has(p) && !inv.some(x => x.period === p));
    const out = { path: null, why: null, missing, invalid: inv, months: want.length - missing.length - inv.length, from: start, to };
    if (inv.length) { out.why = 'Invalid monthly return in ' + listMonths(inv.map(x => x.period)) + ' (' + inv.map(x => isNum(x.value) ? pct(x.value) : String(x.value)).slice(0, 4).join(', ') + '): not charted.'; return out; }
    if (!out.months) { out.why = 'No monthly returns stored for ' + mLabel(start) + (start === to ? '' : ' to ' + mLabel(to)) + '.'; return out; }
    if (missing.length) { out.why = 'Missing ' + listMonths(missing) + ': a line needs every month of the window.'; return out; }
    if (want.length < MIN_MONTHS) { out.why = 'Only ' + want.length + ' month in the window: a growth line needs at least ' + MIN_MONTHS + '.'; return out; }
    let path = compoundPath(want.map(p => at.get(p)));
    if (path.length !== want.length) { out.why = 'The compounded return cannot be computed.'; return out; }
    if (start !== from || rescaleFrom === start) {
      const base = path[0].value;
      path = path.map(x => Object.assign({}, x, { value: (1 + x.value) / (1 + base) - 1 }));
    }
    out.path = path;
    return out;
  }
  // per id: { path: [{ period, value }] compounded from the start of the window, or null + why (missing months listed) }
  function growthSeries(o) {
    const out = {};
    for (const id of o.ids || []) out[id] = lineFor(cleanSeries(o.getSeries(id)), o.from, o.to, o.rescaleFrom);
    return out;
  }
  // the peer median line (16 Dec 2026): at each month, the median of the cumulative returns of the funds that have every
  // month of the window (a cross-sectional median of growth, as in Analytics). Compounding the median monthly returns would
  // describe a fund that does not exist and drifts from the median fund over time. Drawn only with at least minN such funds.
  function medianGrowth(o) {
    const list = o.seriesList || [], from = o.from, to = o.to;
    const start = o.rescaleFrom && o.rescaleFrom > from && o.rescaleFrom <= to ? o.rescaleFrom : from;
    const want = S.monthsBetween(start, to), need = isNum(o.minN) ? o.minN : MIN_MEDIAN;
    const funds = list.filter(s => cleanSeries(s).months.some(m => m.period >= start && m.period <= to)).length;
    const monthly = medianMonthly(list, want, need);
    const res = { path: null, why: null, monthly, funds };
    if (!funds) { res.why = 'No peer has monthly returns in this window.'; return res; }
    const lines = list.map(s => lineFor(cleanSeries(s), from, to, o.rescaleFrom)).filter(l => l.path);
    res.complete = lines.length;
    if (lines.length < need) {
      res.why = 'Fewer than ' + need + ' funds have every month of ' + mLabel(start) + (start === to ? '' : ' to ' + mLabel(to)) + ' (' + lines.length + '): no peer median line.'; return res;
    }
    res.path = S.medianPath(lines.map(l => l.path), want, need);
    return res;
  }

  // ---- tables ----------------------------------------------------------------------------------------------------------
  const ym = (y, m) => y + '-' + String(m).padStart(2, '0');
  // rows newest year first: { year, months: {1..12: value|null}, invalid: {m: {value, why}}, total, totalLabel, totalWhy, partial }
  // total: compounded only with all 12 months; for the latest year, Jan..latest consecutive -> 'YTD to <Mon>'.
  // cumulative: over opts.from..opts.to (default: the stored span), only without gaps.
  function yearTable(input, opts) {
    opts = opts || {};
    const c = cleanSeries(input), at = new Map(c.months.map(m => [m.period, m.value])), bad = new Map(c.invalid.map(x => [x.period, x]));
    const all = c.months.map(m => m.period).concat(c.invalid.map(x => x.period)).sort();
    const latest = opts.latest && MONTH.test(opts.latest) ? opts.latest : all[all.length - 1] || null;
    const out = { rows: [], cumulative: { value: null, why: 'No monthly returns stored.', from: null, to: null, label: null }, invalid: c.invalid, latest };
    if (!all.length) return out;
    const years = [...new Set(all.map(p => p.slice(0, 4)))].sort().reverse(), ly = latest.slice(0, 4);
    for (const year of years) {
      const months = {}, invalid = {};
      for (let m = 1; m <= 12; m++) { const p = ym(year, m); months[m] = at.has(p) ? at.get(p) : null; if (bad.has(p)) invalid[m] = { value: bad.get(p).value, why: bad.get(p).why }; }
      const have = Object.values(months).filter(v => v !== null).length;
      const row = { year, months, invalid, total: null, totalLabel: year, totalWhy: null, partial: have < 12 };
      const lastM = year === ly ? Number(latest.slice(5)) : 12;
      const run = []; for (let m = 1; m <= lastM; m++) run.push(months[m]);
      if (Object.keys(invalid).length) row.totalWhy = 'Invalid monthly return in ' + listMonths(Object.keys(invalid).map(m => ym(year, m))) + '.';
      else if (have === 12) row.total = S.compound(run);
      else if (year === ly && run.every(v => v !== null) && have === lastM) { row.total = S.compound(run); row.totalLabel = 'YTD to ' + MON[lastM - 1]; }
      else {
        const miss = []; for (let m = 1; m <= lastM; m++) if (months[m] === null) miss.push(ym(year, m));
        row.totalWhy = 'Has ' + have + ' of ' + (year === ly ? lastM : 12) + ' months (missing ' + listMonths(miss) + ').';
      }
      out.rows.push(row);
    }
    const from = opts.from && MONTH.test(opts.from) ? opts.from : all[0], to = opts.to && MONTH.test(opts.to) ? opts.to : latest;
    const cu = out.cumulative; cu.from = from; cu.to = to; cu.label = 'Cumulative, ' + mLabel(from) + ' to ' + mLabel(to); cu.why = null;
    const want = from <= to ? S.monthsBetween(from, to) : [];
    const inv = want.filter(p => bad.has(p)), miss = want.filter(p => !at.has(p) && !bad.has(p));
    if (!want.length) cu.why = 'No period.';
    else if (inv.length) cu.why = 'Invalid monthly return in ' + listMonths(inv) + '.';
    else if (miss.length === want.length) cu.why = 'No monthly returns stored for this period.';
    else if (miss.length) cu.why = 'Missing ' + listMonths(miss) + ': the cumulative return needs every month.';
    else cu.value = S.compound(want.map(p => at.get(p)));
    return out;
  }
  // quarters (oldest first), compounded from their 3 months; a quarter with a missing or invalid month is null with the reason
  function quarterize(input) {
    const c = cleanSeries(input), at = new Map(c.months.map(m => [m.period, m.value])), bad = new Map(c.invalid.map(x => [x.period, x]));
    const all = c.months.map(m => m.period).concat(c.invalid.map(x => x.period)).sort();
    if (!all.length) return [];
    const last = all[all.length - 1], years = [...new Set(all.map(p => p.slice(0, 4)))].sort(), out = [];
    for (const year of years) for (let q = 1; q <= 4; q++) {
      const ps = [1, 2, 3].map(k => ym(year, (q - 1) * 3 + k));
      const o = { year, q, key: year + '-Q' + q, value: null, why: null, months: ps };
      const inv = ps.filter(p => bad.has(p)), miss = ps.filter(p => !at.has(p) && !bad.has(p));
      if (inv.length) o.why = 'Invalid monthly return in ' + listMonths(inv) + '.';
      else if (miss.length === 3 && ps[0] > last) o.why = 'After the latest stored month (' + mLabel(last) + ').';
      else if (miss.length) o.why = 'Missing ' + listMonths(miss) + ': a quarter needs its 3 months.';
      else o.value = S.compound(ps.map(p => at.get(p)));
      out.push(o);
    }
    return out;
  }
  // month by month a − b (decimal; ×100 = percentage points), only for months both have
  function diffSeries(a, b) {
    const bm = new Map(cleanSeries(b).months.map(m => [m.period, m.value]));
    return cleanSeries(a).months.filter(m => bm.has(m.period)).map(m => ({ period: m.period, value: m.value - bm.get(m.period) }));
  }

  // rows for perfHeatmap. One series (b null) or the difference a − b. mode 'M' (12 months) or 'Q' (4 quarters).
  // -> [{ year, total, totalLabel, cells: [value | null | { invalid, value, why }], why: { total, 0.. } }]
  function heatmapRows(a, b, mode, o) {
    o = o || {};
    const aL = o.aLabel || 'Series', bL = o.bLabel || 'the other series', Q = mode === 'Q';
    const one = (input) => {
      const yt = yearTable(input), qs = Q ? quarterize(input) : [], byY = new Map();
      for (const r of yt.rows) {
        const cells = [], why = {};
        if (Q) qs.filter(x => x.year === r.year).forEach((x, i) => { cells[i] = x.value; if (x.why) why[i] = x.why; if (/^Invalid/.test(x.why || '')) cells[i] = { invalid: true, value: null, why: x.why }; });
        else for (let m = 1; m <= 12; m++) {
          if (r.invalid[m]) cells[m - 1] = { invalid: true, value: r.invalid[m].value, why: mLabel(ym(r.year, m)) + ': ' + (isNum(r.invalid[m].value) ? pct(r.invalid[m].value) + ' stored. ' : '') + r.invalid[m].why + '.' };
          else { cells[m - 1] = r.months[m]; if (r.months[m] === null) why[m - 1] = 'No return stored for ' + mLabel(ym(r.year, m)) + '.'; }
        }
        if (r.totalWhy) why.total = r.totalWhy;
        byY.set(r.year, { year: r.year, total: r.total, totalLabel: r.totalLabel, cells, why });
      }
      return byY;
    };
    const A1 = one(a);
    if (!b) return [...A1.values()];
    const B1 = one(b), years = [...new Set([...A1.keys(), ...B1.keys()])].sort().reverse(), n = Q ? 4 : 12;
    return years.map(year => {
      const ra = A1.get(year), rb = B1.get(year), cells = [], why = {};
      for (let i = 0; i < n; i++) {
        const va = ra ? ra.cells[i] : null, vb = rb ? rb.cells[i] : null;
        if ((va && va.invalid) || (vb && vb.invalid)) { cells[i] = { invalid: true, value: null, why: (va && va.invalid ? aL + ': ' + va.why : bL + ': ' + vb.why) }; continue; }
        if (isNum(va) && isNum(vb)) { cells[i] = va - vb; continue; }
        cells[i] = null;
        why[i] = !isNum(va) && !isNum(vb) ? 'Neither ' + aL + ' nor ' + bL + ' has a figure.' : (!isNum(va) ? aL : bL) + ' has no figure' + (Q ? ' for this quarter' : ' this month') + '.';
      }
      let total = null, totalLabel = (ra && ra.totalLabel) || (rb && rb.totalLabel) || year;
      if (ra && rb && isNum(ra.total) && isNum(rb.total) && ra.totalLabel === rb.totalLabel) total = ra.total - rb.total;
      else if (ra && rb && isNum(ra.total) && isNum(rb.total)) why.total = aL + ' covers ' + ra.totalLabel + ', ' + bL + ' ' + rb.totalLabel + ': not the same months.';
      else why.total = (!ra || !isNum(ra.total) ? aL + ': ' + ((ra && ra.why.total) || 'no months stored in ' + year + '.') : bL + ': ' + ((rb && rb.why.total) || 'no months stored in ' + year + '.'));
      return { year, total, totalLabel, cells, why };
    });
  }

  // ---- comparable peers, month by month (Stage 4, 17 Dec 2026) -----------------------------------------------------------
  // The months Taranis has in [from, to] are the required months. A peer is comparable only when it has every one of them
  // (a valid stored return for each); any other peer is left out with the reason (no monthly returns stored, missing months,
  // an invalid month). The peer median of a month is the median of the comparable peers' returns that month (all of them have
  // it, so n is the same every month); it needs minN funds. Totals compound the required months and are given only when
  // Taranis has every month of the window (otherwise the months are not one continuous period). The median total is the
  // median of the comparable funds' totals (the median fund), not the compounded monthly medians.
  // o: { taranis: series, peers: [{ id, label, series }], from, to, minN } -> { periods, required, tMissing, rows, left, median,
  //    medianTotal, medianWhy, taranisTotal, totalWhy }
  function comparableMonths(o) {
    const from = o.from, to = o.to, need = isNum(o.minN) ? o.minN : MIN_MEDIAN;
    const periods = from && to && MONTH.test(from) && MONTH.test(to) && from <= to ? S.monthsBetween(from, to) : [];
    const tc = cleanSeries(o.taranis), tAt = new Map(tc.months.map(m => [m.period, m.value]));
    const required = periods.filter(p => tAt.has(p)), tMissing = periods.filter(p => !tAt.has(p));
    const whole = required.length > 0 && !tMissing.length;
    const out = { periods, required, tMissing, rows: [], left: [], median: [], medianTotal: null, medianWhy: null, taranis: tAt, taranisTotal: null, totalWhy: null };
    if (!required.length) { out.totalWhy = 'Taranis has no monthly return stored in this window.'; out.medianWhy = out.totalWhy; return out; }
    if (whole) out.taranisTotal = S.compound(required.map(p => tAt.get(p)));
    else out.totalWhy = 'Taranis has no return stored for ' + listMonths(tMissing) + ': no total over the same months.';
    for (const f of o.peers || []) {
      const c = cleanSeries(f.series), at = new Map(c.months.map(m => [m.period, m.value]));
      const inv = c.invalid.filter(x => required.includes(x.period)).map(x => x.period), miss = required.filter(p => !at.has(p) && !inv.includes(p));
      if (!c.months.length && !c.invalid.length) { out.left.push({ id: f.id, label: f.label, kind: 'none', why: 'No monthly returns stored.' }); continue; }
      if (inv.length) { out.left.push({ id: f.id, label: f.label, kind: 'invalid', months: inv, why: 'Invalid monthly return in ' + listMonths(inv) + '.' }); continue; }
      if (miss.length) { out.left.push({ id: f.id, label: f.label, kind: 'missing', months: miss, why: (miss.length === required.length ? 'No return stored for ' : 'Missing ') + listMonths(miss) + '.' }); continue; }
      out.rows.push({ id: f.id, label: f.label, values: new Map(required.map(p => [p, at.get(p)])), total: whole ? S.compound(required.map(p => at.get(p))) : null });
    }
    const n = out.rows.length;
    if (n < need) out.medianWhy = 'Fewer than ' + need + ' comparable funds (' + n + '): no peer median.';
    else {
      out.median = required.map(p => ({ period: p, value: median(out.rows.map(r => r.values.get(p))), n }));
      if (whole) out.medianTotal = median(out.rows.map(r => r.total));
    }
    return out;
  }

  // ---- SVG -------------------------------------------------------------------------------------------------------------
  const W = 720, PAD = { l: 64, r: 16, t: 40, b: 48 };
  const TARANIS = 'var(--pc-taranis, #C48500)';
  // Stage 4: the same colour roles as peers-charts.js (Taranis orange; chosen funds violet, magenta, teal, plum, indigo-violet,
  // rose; the peer median a dashed neutral; never a bucket colour or the index blue for a single fund)
  const SERIES = ['var(--pc-s1, #00A1C4)', 'var(--pc-s2, #00657B)', 'var(--pc-s3, #DAB360)', 'var(--pc-s4, #9FDCE9)', 'var(--pc-s5, #936400)', 'var(--pc-s6, #14131B)'];
  const MEDIAN = 'var(--pc-median, #14131B)';
  const BUCKET = { High: 'var(--bk-high, #00657B)', Medium: 'var(--bk-medium, #00A1C4)', Low: 'var(--bk-low, #DAB360)' };
  const INK = 'var(--ink, #14131B)', INK2 = 'var(--ink-2, #14131B)', INK3 = 'var(--ink-3, #00657B)', RULE = 'var(--rule, #9FDCE9)';
  const GOOD = 'var(--good, #00657B)', BAD = 'var(--pc-neg, #936400)';
  function frame(h, title, asOf, body, yLabel) {
    return '<svg xmlns="http://www.w3.org/2000/svg" class="pc-svg pf-svg" viewBox="0 0 ' + W + ' ' + h + '" width="100%" preserveAspectRatio="xMinYMin meet" role="img" aria-label="' + esc(title) + '">'
      + '<title>' + esc(title) + '</title>'
      + '<text x="' + PAD.l + '" y="20" font-size="13" font-weight="600" fill="' + INK + '">' + esc(title) + '</text>'
      + (asOf ? '<text x="' + (W - PAD.r) + '" y="20" font-size="10" text-anchor="end" fill="' + INK3 + '">As of ' + esc(asOf) + '</text>' : '')
      + body
      + (yLabel ? '<text transform="rotate(-90)" x="' + (-(PAD.t + (h - PAD.t) / 2)) + '" y="14" font-size="10" text-anchor="middle" fill="' + INK3 + '">' + esc(yLabel) + '</text>' : '')
      + '</svg>';
  }
  function niceTicks(lo, hi, n) {
    const raw = (hi - lo) / (n || 4) || 0.01, p = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= raw * 0.8) || raw;
    const a = Math.floor(lo / step + 1e-9) * step, b = Math.ceil(hi / step - 1e-9) * step, out = [];
    for (let i = 0, k = Math.round((b - a) / step); i <= k; i++) { const v = Number((a + i * step).toFixed(10)); out.push(v === 0 ? 0 : v); }
    return out;
  }
  const shortMonth = (p) => MON[Number(p.slice(5, 7)) - 1] + " '" + p.slice(2, 4);

  // Growth of each fund over the same months. o: { periods, series: [{ id, label, taranis, dashed, colour, points }], title, asOf, emptyText }
  function growthChart(o) {
    const periods = o.periods || [], title = o.title || 'Cumulative return', all = o.series || [];
    const ser = all.filter(s => s && s.points && s.points.some(p => isNum(p.value)));
    const dropped = all.length - ser.length;
    if (!periods.length || !ser.length) {
      return { svg: frame(110, title, o.asOf, '<text x="' + PAD.l + '" y="' + (PAD.t + 30) + '" font-size="11" fill="' + INK2 + '">' + esc(o.emptyText || 'Nothing to draw: no fund has every month of this window.') + '</text>'), plotted: 0, dropped };
    }
    let fi = 0;
    const lines = ser.map(s => ({ s, colour: s.taranis ? TARANIS : s.median ? MEDIAN : (s.colour || SERIES[fi++ % SERIES.length]), at: new Map(s.points.filter(p => isNum(p.value)).map(p => [p.period, p])) }));
    // legend layout (wraps)
    const items = lines.map(l => ({ l, w: 34 + Math.min(40, String(l.s.label).length) * 6.2 }));
    const legRows = []; let row = [], used = 0;
    for (const it of items) { if (row.length && used + it.w > W - PAD.l - PAD.r) { legRows.push(row); row = []; used = 0; } row.push(it); used += it.w + 10; }
    if (row.length) legRows.push(row);
    const plotH = 250, top = PAD.t + 6, bottom = top + plotH, h = bottom + 30 + legRows.length * 18 + 10;
    const vals = lines.flatMap(l => [...l.at.values()].map(p => p.value)).concat(0);
    let lo = Math.min(...vals), hi = Math.max(...vals); if (lo === hi) { lo -= 0.01; hi += 0.01; }
    const tk = niceTicks(lo - (hi - lo) * 0.04, hi + (hi - lo) * 0.08, 5), y0 = tk[0], y1 = tk[tk.length - 1];
    const L = PAD.l, R = W - PAD.r, n = periods.length;
    const X = (i) => (n === 1 ? (L + R) / 2 : L + i * (R - L) / (n - 1)), Y = (v) => bottom - ((v - y0) / (y1 - y0 || 1)) * plotH;
    let body = '';
    for (const t of tk) body += '<line x1="' + L + '" x2="' + R + '" y1="' + Y(t).toFixed(1) + '" y2="' + Y(t).toFixed(1) + '" stroke="' + RULE + '" stroke-width="' + (t === 0 ? 1.4 : 0.6) + '"' + (t === 0 ? '' : ' stroke-dasharray="2 3"') + '/>'
      + '<text x="' + (L - 6) + '" y="' + (Y(t) + 3).toFixed(1) + '" font-size="9.5" text-anchor="end" fill="' + INK3 + '">' + (t === 0 ? '0%' : pct(t, Math.abs(t) < 0.1 && t !== Math.round(t * 100) / 100 ? 1 : 0)) + '</text>';
    const step = Math.max(1, Math.ceil(n / 8));
    periods.forEach((p, i) => { if (i % step === 0 || i === n - 1) body += '<text x="' + X(i).toFixed(1) + '" y="' + (bottom + 16) + '" font-size="9.5" text-anchor="middle" fill="' + INK3 + '">' + esc(shortMonth(p)) + '</text>'; });
    // lines
    for (const l of lines) {
      let d = '', pen = false;
      periods.forEach((p, i) => { const pt = l.at.get(p); if (pt) { d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(pt.value).toFixed(1) + ' '; pen = true; } else pen = false; });
      body += '<g class="pc-mark pf-line' + (l.s.taranis ? ' pc-taranis' : '') + '" data-peer="' + esc(l.s.id) + '"><path d="' + d.trim() + '" fill="none" stroke="' + l.colour + '" stroke-width="' + (l.s.taranis ? 3 : 1.9) + '" stroke-linejoin="round"' + (l.s.dashed || l.s.median ? ' stroke-dasharray="6 4"' : '') + '/><title>' + esc(l.s.label) + '</title></g>';
    }
    // hover bands: one per month, listing every line's value that month
    const bw = n === 1 ? R - L : (R - L) / (n - 1);
    periods.forEach((p, i) => {
      const x = Math.max(L - 4, X(i) - bw / 2), x2 = Math.min(R + 4, X(i) + bw / 2);
      const tip = [mLabel(p)].concat(lines.map(l => { const pt = l.at.get(p); return l.s.label + ': ' + (pt ? pct(pt.value) + (isNum(pt.n) ? ' (' + pt.n + ' funds this month)' : '') : 'n/a'); })).join('\n');
      body += '<rect class="pf-band" x="' + x.toFixed(1) + '" y="' + top + '" width="' + Math.max(1, x2 - x).toFixed(1) + '" height="' + plotH + '" fill="transparent" pointer-events="all"><title>' + esc(tip) + '</title></rect>';
    });
    // points
    for (const l of lines) periods.forEach((p, i) => {
      const pt = l.at.get(p); if (!pt) return;
      body += '<circle class="pc-mark' + (l.s.taranis ? ' pc-taranis' : '') + '" data-peer="' + esc(l.s.id) + '" cx="' + X(i).toFixed(1) + '" cy="' + Y(pt.value).toFixed(1) + '" r="' + (l.s.taranis ? 3.2 : 2.4) + '" fill="' + l.colour + '"><title>' + esc(l.s.label + ', ' + mLabel(p) + ': ' + pct(pt.value) + (isNum(pt.n) ? ' (' + pt.n + ' funds this month)' : '')) + '</title></circle>';
    });
    // the overall highest and lowest point, named
    let hiP = null, loP = null;
    for (const l of lines) periods.forEach((p, i) => { const pt = l.at.get(p); if (!pt) return; if (!hiP || pt.value > hiP.v) hiP = { v: pt.value, i, l }; if (!loP || pt.value < loP.v) loP = { v: pt.value, i, l }; });
    const mark = (m, above) => {
      const x = X(m.i), anchor = x > R - 120 ? 'end' : x < L + 120 ? 'start' : 'middle';
      return '<text class="pf-ext" x="' + x.toFixed(1) + '" y="' + (Y(m.v) + (above ? -8 : 15)).toFixed(1) + '" font-size="9.5" font-weight="600" text-anchor="' + anchor + '" fill="' + INK + '" pointer-events="none">' + esc(String(m.l.s.label).slice(0, 28) + ' ' + pct(m.v)) + '</text>';
    };
    if (hiP) body += mark(hiP, true);
    if (loP && (loP.v !== hiP.v || loP.l !== hiP.l)) body += mark(loP, false);
    // legend
    legRows.forEach((r, ri) => {
      let x = L; const y = bottom + 34 + ri * 18;
      for (const it of r) {
        body += '<g class="pc-mark' + (it.l.s.taranis ? ' pc-taranis' : '') + '" data-peer="' + esc(it.l.s.id) + '"><line x1="' + x + '" x2="' + (x + 22) + '" y1="' + (y - 4) + '" y2="' + (y - 4) + '" stroke="' + it.l.colour + '" stroke-width="' + (it.l.s.taranis ? 3 : 2) + '"' + (it.l.s.dashed || it.l.s.median ? ' stroke-dasharray="6 4"' : '') + '/>'
          + '<text x="' + (x + 28) + '" y="' + y + '" font-size="9.5" fill="' + INK2 + '"' + (it.l.s.taranis ? ' font-weight="700"' : '') + '>' + esc(String(it.l.s.label).slice(0, 40)) + '</text><title>' + esc(it.l.s.label) + '</title></g>';
        x += it.w + 10;
      }
    });
    return { svg: frame(h, title, o.asOf, body, 'Cumulative return (%)'), plotted: lines.length, dropped };
  }

  // Performance heatmap: rows = years (newest first), columns = Total, then Jan–Dec (or Q1–Q4).
  // o: { rows: [{ year, total, totalLabel, cells, why }], mode: 'M' | 'Q', title, asOf, diff }
  function perfHeatmap(o) {
    const rows = o.rows || [], Q = o.mode === 'Q', n = Q ? 4 : 12, title = o.title || 'Monthly returns', diff = !!o.diff;
    if (!rows.length) return { svg: frame(110, title, o.asOf, '<text x="' + PAD.l + '" y="' + (PAD.t + 30) + '" font-size="11" fill="' + INK2 + '">' + esc(o.emptyText || 'No monthly returns stored for this series.') + '</text>'), plotted: 0, dropped: 0 };
    const unit = diff ? ' pts' : '%';
    const yearX = 8, yearW = 44, totX = 56, totW = 66, x0 = 128, cw = (W - 8 - x0) / n, rowH = 24, top = PAD.t + 22;
    const legendH = 46, h = top + rows.length * rowH + legendH;
    const p90 = (xs) => { const s = xs.map(Math.abs).sort((a, b) => a - b); return s.length ? S.percentile(s, 0.9) : 0; };
    const cellVals = rows.flatMap(r => r.cells.filter(isNum)), totVals = rows.map(r => r.total).filter(isNum);
    const cap = Math.max(0.005, p90(cellVals)), capT = Math.max(0.005, p90(totVals));
    const fill = (v, c) => { const s = S.heatShade(v < 0, 0.1 + 0.88 * Math.min(1, Math.abs(v) / c)); return { c: s.hex, o: s.o.toFixed(3), dark: s.dark }; };
    const txt = (v) => signed(v, 1);
    let body = '<defs><pattern id="pf-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="' + RULE + '" stroke-width="1.2"/></pattern></defs>';
    body += '<text x="' + (yearX + yearW / 2) + '" y="' + (top - 7) + '" font-size="9.5" font-weight="600" text-anchor="middle" fill="' + INK2 + '">Year</text>'
      + '<text x="' + (totX + totW / 2) + '" y="' + (top - 7) + '" font-size="9.5" font-weight="700" text-anchor="middle" fill="' + INK + '">Total</text>';
    for (let i = 0; i < n; i++) body += '<text x="' + (x0 + i * cw + cw / 2).toFixed(1) + '" y="' + (top - 7) + '" font-size="9.5" text-anchor="middle" fill="' + INK3 + '">' + (Q ? 'Q' + (i + 1) : MON[i]) + '</text>';
    const cell = (x, y, w, v, c, tip, bold) => {
      if (v && v.invalid) return '<g class="pf-inv"><rect x="' + x.toFixed(1) + '" y="' + y + '" width="' + (w - 2).toFixed(1) + '" height="' + (rowH - 3) + '" rx="2" fill="none" stroke="' + BAD + '" stroke-width="1.6"/><text x="' + (x + (w - 2) / 2).toFixed(1) + '" y="' + (y + 15) + '" font-size="8.5" text-anchor="middle" fill="' + BAD + '">invalid</text><title>' + esc(tip + ': invalid. ' + (v.why || '')) + '</title></g>';
      if (!isNum(v)) return '<rect class="pf-miss" x="' + x.toFixed(1) + '" y="' + y + '" width="' + (w - 2).toFixed(1) + '" height="' + (rowH - 3) + '" rx="2" fill="url(#pf-hatch)" stroke="' + RULE + '" stroke-width="0.6"><title>' + esc(tip + ': N/A. ' + (c || 'No figure.')) + '</title></rect>';
      const f = fill(v, c);
      return '<g class="pf-cell"><rect x="' + x.toFixed(1) + '" y="' + y + '" width="' + (w - 2).toFixed(1) + '" height="' + (rowH - 3) + '" rx="2" fill="' + f.c + '" fill-opacity="' + f.o + '"/>'
        + '<text x="' + (x + (w - 2) / 2).toFixed(1) + '" y="' + (y + 15) + '" font-size="9.5"' + (bold ? ' font-weight="700"' : '') + ' text-anchor="middle" fill="' + (f.dark ? '#F6FBFC' : INK) + '">' + txt(v) + '</text>'
        + '<title>' + esc(tip + ': ' + txt(v) + unit) + '</title></g>';
    };
    rows.forEach((r, ri) => {
      const y = top + ri * rowH, why = r.why || {};
      body += '<text x="' + (yearX + yearW / 2) + '" y="' + (y + 15) + '" font-size="10" font-weight="600" text-anchor="middle" fill="' + INK + '">' + esc(r.year) + '</text>';
      const tl = r.totalLabel && r.totalLabel !== r.year ? r.totalLabel + ' ' + r.year : r.year + ' total';
      body += isNum(r.total) ? cell(totX, y, totW, r.total, capT, (diff ? 'Difference, ' : '') + tl + ' (compounded)', true) : cell(totX, y, totW, null, why.total || 'Not available.', tl);
      for (let i = 0; i < n; i++) {
        const v = r.cells[i], lab = Q ? 'Q' + (i + 1) + ' ' + r.year : MON[i] + ' ' + r.year;
        body += isNum(v) ? cell(x0 + i * cw, y, cw, v, cap, (diff ? 'Difference, ' : '') + lab) : v && v.invalid ? cell(x0 + i * cw, y, cw, v, null, lab) : cell(x0 + i * cw, y, cw, null, why[i] || 'No figure stored.', lab);
      }
      if (r.totalLabel && r.totalLabel !== r.year) body += '<text x="' + (totX + totW - 3) + '" y="' + (y + 7) + '" font-size="8" text-anchor="end" fill="' + INK3 + '" pointer-events="none">YTD</text>';
    });
    // legend
    const ly = top + rows.length * rowH + 22;
    let lx = 8;
    const sw = (c, op, label) => { const s = '<rect x="' + lx + '" y="' + (ly - 10) + '" width="14" height="12" rx="2" fill="' + c + '" fill-opacity="' + op + '"/><text x="' + (lx + 18) + '" y="' + ly + '" font-size="9.5" fill="' + INK2 + '">' + esc(label) + '</text>'; lx += 24 + label.length * 5.6; return s; };
    body += '<g class="pc-legend">' + sw('#936400', 0.98, '−' + (cap * 100).toFixed(1) + unit.trim() + ' or less') + sw('#936400', 0.3, 'down') + sw('#00657B', 0.3, 'up') + sw('#00657B', 0.98, '+' + (cap * 100).toFixed(1) + unit.trim() + ' or more')
      + '<rect x="' + lx + '" y="' + (ly - 10) + '" width="14" height="12" rx="2" fill="url(#pf-hatch)" stroke="' + RULE + '"/><text x="' + (lx + 18) + '" y="' + ly + '" font-size="9.5" fill="' + INK2 + '">Not stored</text>';
    lx += 84;
    body += '<rect x="' + lx + '" y="' + (ly - 10) + '" width="14" height="12" rx="2" fill="none" stroke="' + BAD + '" stroke-width="1.6"/><text x="' + (lx + 18) + '" y="' + ly + '" font-size="9.5" fill="' + INK2 + '">Invalid</text>'
      + '<text x="8" y="' + (ly + 18) + '" font-size="9.5" fill="' + INK3 + '">' + esc((diff ? 'Percentage points. ' : 'Returns in %. ') + 'Colour capped at the 90th percentile of the ' + (Q ? 'quarters' : 'months') + ' (' + (cap * 100).toFixed(1) + unit.trim() + '); totals compounded, scaled on their own.') + '</text></g>';
    return { svg: frame(h, title, o.asOf, body), plotted: rows.length, dropped: 0 };
  }

  // ---- browser: render functions -----------------------------------------------------------------------------------------
  const ST = { growth: {}, table: {}, heat: {} };
  const CSS = '.pf-ctl{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;margin:0 0 10px;font-size:11.5px;color:var(--ink)}'
    + '.pf-ctl label{display:inline-flex;gap:6px;align-items:center;cursor:pointer}.pf-ctl select{font:inherit;font-size:11.5px;max-width:100%;padding:4px 6px;border:1px solid var(--rule);border-radius:6px;background:var(--card);color:var(--ink)}'
    + '.pf-ctl select:disabled{opacity:.55}.pf-seg{display:inline-flex;border:1px solid var(--rule);border-radius:8px;overflow:hidden}.pf-seg button{border:0;background:var(--card);color:var(--ink-2);padding:5px 12px;font:inherit;font-size:11.5px;cursor:pointer}'
    + '.pf-seg button.on{background:color-mix(in srgb,var(--ink-2) 16%,var(--card));color:var(--ink);font-weight:650}.pf-seg button:focus-visible{outline:2px solid var(--accent,#00657B);outline-offset:-2px}'
    + '.pf-note{font-size:11px;line-height:1.5;color:var(--ink-2);margin:6px 0 10px}.pf-note ul{margin:4px 0 0;padding-left:18px}'
    + '.pf-warn{border:1px solid var(--rule);border-left:3px solid var(--ink-3);background:var(--card);color:var(--ink);border-radius:8px;padding:9px 12px;margin:0 0 12px;font-size:11.5px;display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center}'
    + '.pf-mt .pz-scroll{overflow-x:auto;max-width:100%;-webkit-overflow-scrolling:touch}.pf-svg{display:block;max-width:100%;height:auto}'
    + '.pf-sub{font-size:13px;font-weight:650;margin:16px 0 8px;color:var(--ink)}'
    + '.pf-table{border-collapse:collapse;width:100%;font-size:11px;font-variant-numeric:tabular-nums}.pf-table th,.pf-table td{padding:6px 7px;text-align:right;white-space:nowrap;border-bottom:1px solid color-mix(in srgb,var(--rule) 80%,var(--card))}'
    + '.pf-table th:first-child,.pf-table td:first-child{text-align:left;position:sticky;left:0;background:var(--card);z-index:1}.pf-table th{font-weight:650;font-size:10.5px;color:var(--ink);background:color-mix(in srgb,var(--ink-2) 10%,var(--card))}'
    + '.pf-table td.pos{color:var(--good,#00657B)}.pf-table td.neg{color:var(--bad,#936400)}.pf-table td.pf-tot{font-weight:650;border-left:1px solid var(--rule)}'
    + '.pf-table td.pf-miss{background:repeating-linear-gradient(45deg,transparent 0 4px,color-mix(in srgb,var(--rule) 85%,transparent) 4px 5px);cursor:help}'
    + '.pf-table td.pf-inv{outline:1.5px solid var(--bad,#936400);outline-offset:-2px;color:var(--bad,#936400);font-size:10px;cursor:help}'
    + '.pf-table tr.pf-cum td{border-top:2px solid var(--rule);font-weight:650}.pf-na{color:var(--ink-3);font-style:italic;cursor:help}'
    + '.pf-tag{display:inline-block;font-size:9px;font-weight:700;line-height:13px;padding:0 3px;margin-left:4px;border-radius:3px;border:1px solid currentColor;text-decoration:none;color:var(--ink-3);cursor:help;vertical-align:1px}'
    + '.pf-tag.pf-r{color:var(--ink-2)}.pf-two{display:flex;flex-direction:column;align-items:flex-end;gap:2px}'
    // Stage 4 (17 Dec 2026): the comparable-peers table, compact; the method behind an "i"; flat (no shadows)
    + '.pf-mt-head{display:flex;align-items:center;gap:8px;margin:16px 0 4px}.pf-mt-head .pf-sub{margin:0}.pf-mt-count{font-size:11px;color:var(--ink-2);margin:0 0 8px;line-height:1.45}'
    + '.pf-i{position:relative;display:inline-block}.pf-i>summary{list-style:none;cursor:help;width:18px;height:18px;border-radius:50%;border:1px solid var(--ink-3);color:var(--ink-2);font:italic 600 11px/16px Georgia,serif;text-align:center}.pf-i>summary::-webkit-details-marker{display:none}'
    + '.pf-i>summary:focus-visible{outline:2px solid var(--accent,#00657B);outline-offset:1px}.pf-i-pop{position:absolute;z-index:20;left:0;top:24px;width:min(420px,calc(100vw - 40px));background:var(--card);color:var(--ink);border:1px solid var(--ink-3);border-radius:8px;padding:8px 12px;font-size:10.5px;line-height:1.45;box-shadow:none}'
    + '.pf-i-pop ul{margin:4px 0 0;padding-left:16px}.pf-i-pop li{margin:2px 0}'
    + '.pf-cmp{width:auto;min-width:100%;font-size:10.5px}.pf-cmp th,.pf-cmp td{padding:4px 6px}.pf-cmp .pf-fund{max-width:240px;min-width:150px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:500;color:var(--ink)}.pf-cmp td.pf-basis,.pf-cmp th.pf-basis{text-align:center;padding:4px 2px;width:22px}'
    + '.pf-cmp .pf-fund .pz-open{font-weight:500;color:var(--ink);max-width:180px;overflow:hidden;text-overflow:ellipsis;vertical-align:bottom;display:inline-block}.pf-cmp .pf-fund .pz-badge,.pf-cmp .pf-fund .chip{margin-left:6px;font-size:9.5px}'
    + '.pf-cmp tr.pf-row-t th,.pf-cmp tr.pf-row-t td{font-weight:650;border-bottom:1px solid var(--rule)}.pf-cmp tr.pf-row-t th.pf-fund{color:var(--pc-taranis-text, #936400);box-shadow:inset 3px 0 0 var(--pc-taranis, #C48500)}'
    + '.pf-cmp tr.pf-row-med th,.pf-cmp tr.pf-row-med td{border-bottom:2px solid var(--rule)}.pf-medkey{display:inline-block;width:16px;height:0;border-top:2px dashed var(--pc-median, #14131B);vertical-align:middle;margin-right:6px}'
    + '.pf-cmp tr.pf-band th{text-align:left;font-size:10px;font-weight:600;color:var(--ink-3);background:var(--card);text-transform:uppercase;letter-spacing:.04em}.pf-off{font-size:10px;font-weight:500;color:var(--ink-2)}.pf-none{text-align:left!important;color:var(--ink-3);font-style:italic}'
    + '.pf-cmp td.pf-miss{color:var(--ink-3);text-align:center}.pf-mt-foot{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:flex-start;margin:6px 0 0;font-size:11px}.pf-left summary{cursor:pointer;color:var(--ink-2);font-weight:600}.pf-left ul{margin:4px 0;padding-left:18px;max-height:220px;overflow:auto}.pf-left li{overflow-wrap:anywhere}'
    + '.pf-bk{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;vertical-align:middle}.pf-bk-none{border:1px dashed var(--ink-3);width:6px;height:6px}.pf-cmp .pf-tag{font-size:8px;line-height:11px;margin-left:3px}.pf-mt-scroll{max-width:100%}'
    + '@media (max-width:640px){.pf-cmp .pf-fund{min-width:110px;max-width:130px}.pf-cmp .pf-fund .pz-open{max-width:96px}.pf-cmp .pf-fund .pz-badge{display:none}.pf-i-pop{position:fixed;left:16px;right:16px;top:auto;width:auto}.pf-ctl{gap:8px 12px}.pf-ctl label{flex-wrap:wrap}.pf-ctl select{max-width:calc(100vw - 60px)}.pf-table{font-size:10.5px}.pf-table th,.pf-table td{padding:5px 5px}}';
  function injectCss() {
    if (typeof document === 'undefined' || document.getElementById('pf-css')) return;
    const s = document.createElement('style'); s.id = 'pf-css'; s.textContent = CSS; document.head.appendChild(s);
  }
  const seriesOf = (A, id) => (id === 'taranis' ? (A.taranis() || {}).months || [] : (A.data().months && A.data().months.get(id)) || []);
  const nameOf = (A, id) => (id === 'taranis' ? 'Taranis' : id === 'median' ? 'Peer median' : ((A.data().byId && A.data().byId.get(id)) || {}).name || id);
  const hasMonths = (A, id) => cleanSeries(seriesOf(A, id)).months.length > 0;
  const peersWithData = (A, ids) => [...new Set(ids || [])].filter(id => id !== 'taranis' && hasMonths(A, id));
  const tagEl = (kind, title) => el('abbr', { class: 'pf-tag pf-' + kind, title: title || (kind === 'r' ? 'Reported by the source' : 'Calculated here from stored monthly returns (compounded)') }, kind.toUpperCase());
  const naEl = (why) => el('span', { class: 'pf-na', title: why || 'Not available' }, 'N/A');
  function noPeerNote(A) {
    return el('div', { class: 'pf-warn', role: 'note' }, el('span', null, el('b', null, 'Peers\' monthly returns are not stored yet.'), ' Only Taranis is shown; a peer line, the peer median and comparisons appear once monthly returns are imported.'),
      el('button', { type: 'button', class: 'btn btn-sm', onclick: () => A.openTab('import') }, 'Import monthly returns'));
  }
  function selectEl(label, opts, value, on, disabled) {
    const s = el('select', { 'aria-label': label });
    for (const [v, t] of opts) s.appendChild(el('option', { value: v }, t));
    s.value = value; if (disabled) s.disabled = true;
    s.addEventListener('change', () => on(s.value));
    return el('label', null, el('span', null, label), s);
  }
  function checkEl(label, on, change, disabled, title) {
    const c = el('input', { type: 'checkbox' }); c.checked = !!on; if (disabled) c.disabled = true;
    c.addEventListener('change', () => change(c.checked));
    return el('label', { title: title || null }, c, el('span', null, label));
  }

  // Growth chart + monthly returns table. ctx = { api, ids, win: { from, to, label }, showMedian, universeIds, rescale, onChange }
  function renderGrowth(host, ctx) {
    injectCss();
    const A = ctx.api, g = ST.growth, win = ctx.win || {};
    const redraw = () => { clear(host); renderGrowth(host, ctx); if (ctx.onChange) ctx.onChange(Object.assign({}, g, { table: Object.assign({}, ST.table) })); };
    if (g.showMedian === undefined) g.showMedian = ctx.showMedian !== false;
    if (g.rescale === undefined) g.rescale = !!ctx.rescale;
    if (!win.from || !win.to || !MONTH.test(win.from) || !MONTH.test(win.to) || win.from > win.to) { host.appendChild(empty('No period chosen', 'Choose a period to draw the growth of each fund.')); return; }
    const ids = [...new Set(ctx.ids || [])].filter(id => id !== 'taranis').slice(0, MAX_FUNDS);
    const universe = [...new Set(ctx.universeIds || [])].filter(id => id !== 'taranis');
    const winMonths = S.monthsBetween(win.from, win.to);
    if (!g.rescaleFrom || !winMonths.includes(g.rescaleFrom) || (g.rescaleFrom === win.to && winMonths.length > 1)) g.rescaleFrom = win.from;
    const noPeer = !peersWithData(A, universe.concat(ids)).length;
    const rescaleFrom = g.rescale ? g.rescaleFrom : null, start = rescaleFrom || win.from, periods = S.monthsBetween(start, win.to);

    host.appendChild(el('div', { class: 'pf-ctl' },
      checkEl('Peer median line', g.showMedian && !noPeer, (v) => { g.showMedian = v; redraw(); }, noPeer, noPeer ? 'Needs peers\' monthly returns' : 'Each month, the median of the cumulative returns of the selected funds with every month of the window (at least ' + MIN_MEDIAN + ' funds)'),
      !ids.length && ctx.bucketOf ? checkEl('Bucket medians', g.bucketMedians !== false && !noPeer, (v) => { g.bucketMedians = v; redraw(); }, noPeer, 'One median line per TMS bucket (High, Medium, Low), in the bucket\'s colour, when the selection spans several buckets') : null,
      checkEl('Re-scale to 0% at the start of the window', g.rescale, (v) => { g.rescale = v; redraw(); }),
      selectEl('Start at', winMonths.slice(0, -1).concat(winMonths.length === 1 ? winMonths : []).map(p => [p, mLabel(p)]), g.rescaleFrom, (v) => { g.rescaleFrom = v; redraw(); }, !g.rescale)));
    if (noPeer) host.appendChild(noPeerNote(A));

    const lines = growthSeries({ ids: ['taranis'].concat(ids), getSeries: (id) => seriesOf(A, id), from: win.from, to: win.to, rescaleFrom });
    const series = [], left = [];
    ['taranis'].concat(ids).forEach((id, i) => {
      const l = lines[id];
      if (l.path) series.push({ id, label: nameOf(A, id), taranis: id === 'taranis', colour: id === 'taranis' ? null : SERIES[(i - 1) % SERIES.length], points: l.path });
      else left.push([nameOf(A, id), l.why]);
    });
    if (g.showMedian && !noPeer) {
      const med = medianGrowth({ seriesList: universe.map(id => seriesOf(A, id)), from: win.from, to: win.to, rescaleFrom });
      if (med.path) series.push({ id: 'peer-median', label: 'Peer median (' + med.complete + ' funds with every month)', median: true, points: med.path });
      else left.push(['Peer median', med.why]);
    }
    // Stage 4: without chosen funds, a median line per bucket in the bucket's colour, when the selection spans several buckets
    if (g.bucketMedians !== false && !ids.length && !noPeer && ctx.bucketOf) {
      const groups = new Map();
      for (const id of universe) { const b = ctx.bucketOf(id); if (BUCKET[b]) { if (!groups.has(b)) groups.set(b, []); groups.get(b).push(id); } }
      if (groups.size > 1) for (const b of Object.keys(BUCKET)) {
        if (!groups.has(b)) continue;
        const m = medianGrowth({ seriesList: groups.get(b).map(id => seriesOf(A, id)), from: win.from, to: win.to, rescaleFrom });
        if (m.path) series.push({ id: 'bucket-' + b, label: b + ' median (' + m.complete + ')', colour: BUCKET[b], points: m.path });
        else left.push([b + ' median', m.why]);
      }
    }
    const span = mLabel(start) + (start === win.to ? '' : ' to ' + mLabel(win.to));
    host.appendChild(A.chartBox('Growth', growthChart({ periods, series, title: 'Cumulative return, ' + span + (g.rescale ? ' (re-based to 0% at ' + mLabel(start) + ')' : ''), asOf: mLabel(win.to),
      emptyText: 'Nothing to draw for ' + span + ': no fund has every month of the window.' }),
    'Compounded month by month (C). A line is drawn only for a fund with every month of the window and at least ' + MIN_MONTHS + ' months; missing months are never filled. Hover a month to see every line.'));
    if (left.length) host.appendChild(el('div', { class: 'pf-note', role: 'note' }, el('b', null, 'Not drawn'), el('ul', null, left.map(([n, w]) => el('li', null, n + ': ' + w)))));
    host.appendChild(comparableTable(A, ctx, win, redraw));
  }

  // The monthly returns of Taranis, the peer median and every comparable peer (Stage 4, 17 Dec 2026): one row each, one column
  // per month of the window, then the total. Only peers with every month Taranis has are listed (comparableMonths); the others
  // are counted and named with the reason. The peers are those of the page's current selection (categories, single funds,
  // "only the funds in the comparison"): ctx.universeIds. Each figure is tagged R (reported) or C (calculated here).
  const TABLE_ROWS = 12;
  function infoTip(label, items) {
    const d = el('details', { class: 'pf-i' });
    d.append(el('summary', { 'aria-label': label, title: label }, 'i'), el('div', { class: 'pf-i-pop', role: 'note' }, el('b', null, label), el('ul', null, items.map(t => el('li', null, t)))));
    return d;
  }
  function comparableTable(A, ctx, win, redraw) {
    const t = ST.table, wrap = el('section', { class: 'pf-mt', 'aria-label': 'Monthly returns: Taranis, the peer median and comparable peers' });
    const universe = [...new Set(ctx.universeIds || [])].filter(id => id !== 'taranis'), chosen = new Set(ctx.chosenIds || []);
    const byId = (A.data() && A.data().byId) || new Map();
    const cm = comparableMonths({ taranis: seriesOf(A, 'taranis'), peers: universe.map(id => ({ id, label: nameOf(A, id), series: seriesOf(A, id) })), from: win.from, to: win.to });
    const span = mLabel(win.from) + (win.from === win.to ? '' : ' to ' + mLabel(win.to));
    const T = A.taranis() || {}, refM = S.toMonth((A.data().bench || {}).period), ofYtd = T.values && T.values.ytd, ytdBasis = (T.b && T.b.ytd_basis) || (T.bases && T.bases.ytd) || 'stated';
    const officialFits = S.isNum(ofYtd) && refM && win.to === refM && win.from === refM.slice(0, 4) + '-01';
    const left = cm.left, nNone = left.filter(x => x.kind === 'none').length, nMiss = left.filter(x => x.kind === 'missing').length, nInv = left.filter(x => x.kind === 'invalid').length;
    wrap.appendChild(el('div', { class: 'pf-mt-head' }, el('h3', { class: 'pf-sub' }, 'Monthly returns: Taranis, the peer median and comparable peers'),
      infoTip('How this table is built', [
        'Comparable peers: the funds of the current selection (categories, single funds left in or out) that have a stored return for every month Taranis has in ' + span + '. Any other fund is left out and counted below, never filled in.',
        'R = reported: the monthly return as the source gives it (Taranis\'s own figures; the peers\' stored monthly returns). C = calculated here.',
        'Peer median (C): for each month, the median of the comparable peers\' returns that month; needs at least ' + MIN_MEDIAN + ' funds. Its total is the median of the funds\' totals, not the compounded monthly medians.',
        'Totals (C) compound the months: (1 + r1)(1 + r2)… − 1, never added up. A total is given only when Taranis has every month of the window.',
        officialFits ? 'Taranis\'s official YTD (R, ' + ytdBasis + ') is shown as stated under its compounded total; the months are never adjusted to match it.' : 'Taranis\'s official YTD is shown only when the window is the year to its reporting month.',
        'A month with no stored return shows "–" (hover for the reason); it is never read as 0. A stored 0.0% is a figure.'])));
    if (!cm.required.length) { wrap.appendChild(empty('No monthly returns', 'Taranis has no monthly return stored for ' + span + '.')); return wrap; }
    // the count line: who is in, who is left out and why
    wrap.appendChild(el('p', { class: 'pf-mt-count', role: 'status' }, el('b', null, cm.rows.length + ' of ' + universe.length), ' funds in the selection have every month Taranis has (' + cm.required.length + ' month' + (cm.required.length === 1 ? '' : 's') + ', ' + span + ').',
      left.length ? ' ' + left.length + ' left out: ' + [nMiss && nMiss + ' with missing months', nNone && nNone + ' with no monthly returns stored', nInv && nInv + ' with an invalid month'].filter(Boolean).join(', ') + '.' : '',
      cm.tMissing.length ? ' Taranis has no return for ' + listMonths(cm.tMissing) + '.' : ''));
    const cols = cm.periods;
    const tag = (k, title) => tagEl(k, title);
    const cellOf = (v, title, kind) => (isNum(v) ? el('td', { class: v > 0 ? 'pos' : v < 0 ? 'neg' : null, title, 'data-basis': kind }, pct(v, 1)) : el('td', { class: 'pf-miss', title, 'data-basis': 'na' }, '–'));
    const head = el('tr', null, el('th', { scope: 'col', class: 'pf-fund' }, 'Fund'), el('th', { scope: 'col', class: 'pf-basis', title: 'R = reported, C = calculated here' }, ''),
      cols.map(p => el('th', { scope: 'col' }, shortMonth(p))), el('th', { scope: 'col', class: 'pf-tot', title: 'Compounded over ' + span + ' (C)' }, 'Total'));
    const tb = el('tbody');
    // Taranis
    const tTot = isNum(cm.taranisTotal) ? el('span', { title: 'Compounded from Taranis\'s ' + cm.required.length + ' monthly returns, ' + span }, pct(cm.taranisTotal, 1), tag('c')) : naEl(cm.totalWhy);
    tb.appendChild(el('tr', { class: 'pf-row-t', 'data-row': 'taranis' }, el('th', { scope: 'row', class: 'pf-fund' }, 'Taranis'), el('td', { class: 'pf-basis' }, tag('r', 'Reported monthly returns')),
      cols.map(p => cellOf(cm.taranis.get(p), 'Taranis, ' + mLabel(p) + ': ' + (cm.taranis.has(p) ? pct(cm.taranis.get(p), 2) + ' (reported)' : 'no return stored'), 'r')),
      el('td', { class: 'pf-tot' }, el('div', { class: 'pf-two' }, tTot, officialFits ? el('span', { class: 'pf-off', title: 'Official YTD to ' + mLabel(refM) + ' (' + ytdBasis + '), as stated' }, pct(Number(ofYtd), 2), ' official', tag('r', 'Reported: official YTD')) : null))));
    // peer median
    const medAt = new Map(cm.median.map(m => [m.period, m]));
    tb.appendChild(el('tr', { class: 'pf-row-med', 'data-row': 'median' }, el('th', { scope: 'row', class: 'pf-fund' }, el('span', { class: 'pf-medkey', 'aria-hidden': 'true' }), 'Peer median', el('small', null, cm.median.length ? ' n = ' + cm.rows.length : '')),
      el('td', { class: 'pf-basis' }, tag('c', 'Calculated here: the median of the comparable peers each month')),
      cols.map(p => { const m = medAt.get(p); return cellOf(m ? m.value : null, m ? 'Peer median, ' + mLabel(p) + ': ' + pct(m.value, 2) + ' (median of ' + m.n + ' funds, calculated)' : (cm.medianWhy || 'Taranis has no return for ' + mLabel(p) + ': the month is not compared.'), 'c'); }),
      el('td', { class: 'pf-tot' }, isNum(cm.medianTotal) ? el('span', { title: 'Median of the ' + cm.rows.length + ' comparable funds\' totals' }, pct(cm.medianTotal, 1), tag('c')) : naEl(cm.medianWhy || cm.totalWhy))));
    // the comparable peers: chosen funds first, then by total (highest first)
    const rows = cm.rows.slice().sort((a, b) => (chosen.has(b.id) - chosen.has(a.id)) || ((isNum(b.total) ? b.total : -Infinity) - (isNum(a.total) ? a.total : -Infinity)) || String(a.label).localeCompare(String(b.label)));
    const shown = t.all ? rows : rows.slice(0, TABLE_ROWS);
    if (rows.length) tb.appendChild(el('tr', { class: 'pf-band' }, el('th', { scope: 'rowgroup', colspan: String(cols.length + 3) }, 'Comparable peers (' + rows.length + ')' + (chosen.size ? ', funds in the comparison first' : '') + ', then by total')));
    for (const r of shown) {
      const p = byId.get(r.id) || {};
      tb.appendChild(el('tr', { 'data-row': r.id }, el('th', { scope: 'row', class: 'pf-fund', title: r.label + (p.manager ? ' (' + p.manager + ')' : '') },
        BUCKET[p.bucket] ? el('i', { class: 'pf-bk', style: 'background:' + BUCKET[p.bucket], title: 'TMS bucket: ' + p.bucket, 'aria-label': p.bucket + ' bucket' }) : el('i', { class: 'pf-bk pf-bk-none', title: 'Not classified', 'aria-label': 'Not classified' }),
        A.openDrawer ? el('button', { type: 'button', class: 'pz-open', onclick: () => A.openDrawer(r.id) }, r.label) : r.label),
        el('td', { class: 'pf-basis' }, tag('r', 'Reported monthly returns (stored)')),
        cols.map(pp => cellOf(r.values.has(pp) ? r.values.get(pp) : null, r.label + ', ' + mLabel(pp) + ': ' + (r.values.has(pp) ? pct(r.values.get(pp), 2) + ' (reported)' : 'Taranis has no return for this month: not compared'), 'r')),
        el('td', { class: 'pf-tot' + (isNum(r.total) ? (r.total < 0 ? ' neg' : ' pos') : '') }, isNum(r.total) ? el('span', { title: 'Compounded over ' + span }, pct(r.total, 1), tag('c')) : naEl(cm.totalWhy))));
    }
    if (!rows.length) tb.appendChild(el('tr', null, el('td', { colspan: String(cols.length + 3), class: 'pf-none' }, 'No fund in the selection has every month Taranis has in ' + span + '.')));
    wrap.appendChild(el('div', { class: 'pz-scroll pf-mt-scroll' }, el('table', { class: 'pf-table pf-cmp' }, el('thead', null, head), tb)));
    const more = el('div', { class: 'pf-mt-foot' });
    if (rows.length > TABLE_ROWS) more.appendChild(el('button', { type: 'button', class: 'btn btn-sm btn-quiet', onclick: () => { t.all = !t.all; redraw(); } }, t.all ? 'Show the first ' + TABLE_ROWS : 'Show all ' + rows.length + ' comparable funds'));
    if (left.length) more.appendChild(el('details', { class: 'pf-left' }, el('summary', null, left.length + ' left out, and why'),
      el('ul', null, left.slice().sort((a, b) => a.kind.localeCompare(b.kind) || String(a.label).localeCompare(String(b.label))).map(x => el('li', null, el('b', null, x.label), ': ' + x.why)))));
    if (more.childNodes.length) wrap.appendChild(more);
    return wrap;
  }

  // Heatmap. ctx = { api, chosenIds, universeIds }
  function renderPerfHeatmap(host, ctx) {
    injectCss();
    const A = ctx.api, h = ST.heat, redraw = () => { clear(host); renderPerfHeatmap(host, ctx); };
    const chosen = [...new Set(ctx.chosenIds || [])].filter(id => id !== 'taranis');
    const universe = [...new Set(ctx.universeIds || [])].filter(id => id !== 'taranis');
    const noPeer = !peersWithData(A, universe.concat(chosen)).length;
    const opts = [['taranis', 'Taranis']];
    if (!noPeer) {
      chosen.filter(id => hasMonths(A, id)).forEach(id => opts.push(['f:' + id, nameOf(A, id)]));
      chosen.filter(id => hasMonths(A, id)).forEach(id => opts.push(['d:' + id, 'Taranis minus ' + nameOf(A, id)]));
      opts.push(['d:median', 'Taranis minus peer median']);
    }
    if (!opts.some(o => o[0] === h.series)) h.series = 'taranis';
    if (h.mode !== 'Q') h.mode = 'M';
    const seg = el('div', { class: 'pf-seg', role: 'group', 'aria-label': 'Months or quarters' },
      [['M', 'Months'], ['Q', 'Quarters']].map(([k, t]) => el('button', { type: 'button', class: h.mode === k ? 'on' : null, 'aria-pressed': String(h.mode === k), onclick: () => { h.mode = k; redraw(); } }, t)));
    host.appendChild(el('div', { class: 'pf-ctl' }, selectEl('Series', opts, h.series, (v) => { h.series = v; redraw(); }), seg));
    if (noPeer) host.appendChild(noPeerNote(A));
    const median = () => medianMonthly(universe.map(u => seriesOf(A, u)), null, MIN_MEDIAN);
    const [kind, id] = h.series === 'taranis' ? ['f', 'taranis'] : [h.series.slice(0, 1), h.series.slice(2)];
    const aId = kind === 'd' ? 'taranis' : id, a = seriesOf(A, aId), aLabel = nameOf(A, aId);
    const b = kind === 'd' ? (id === 'median' ? median() : seriesOf(A, id)) : null, bLabel = kind === 'd' ? (id === 'median' ? 'peer median' : nameOf(A, id)) : null;
    const rows = heatmapRows(a, b, h.mode, { aLabel, bLabel });
    const title = (kind === 'd' ? 'Taranis minus ' + bLabel + ' (percentage points)' : aLabel + ': ' + (h.mode === 'Q' ? 'quarterly' : 'monthly') + ' returns');
    const latest = [...cleanSeries(a).months, ...(b ? cleanSeries(b).months : [])].map(m => m.period).sort().pop();
    host.appendChild(A.chartBox('Performance heatmap', perfHeatmap({ rows, mode: h.mode, diff: kind === 'd', title, asOf: latest ? mLabel(latest) : '',
      emptyText: kind === 'd' ? 'No month where both have a return.' : 'No monthly returns stored for ' + aLabel + '.' }),
    'Totals compound the ' + (h.mode === 'Q' ? 'quarters\' months' : 'months') + ' (C) and need every month; a difference is shown only for months both have. Hatched: not stored (hover for the reason).', ctx.tipAll ? { tipAll: true } : undefined));
    const cov = (label, s) => {
      const c = cleanSeries(s), ms = c.months;
      if (!ms.length && !c.invalid.length) return label + ': no monthly returns stored.';
      const first = ms.length ? ms[0].period : c.invalid[0].period, last = ms.length ? ms[ms.length - 1].period : c.invalid[c.invalid.length - 1].period;
      const span = S.monthsBetween(first, last), have = new Set(ms.map(m => m.period)), gaps = span.filter(p => !have.has(p) && !c.invalid.some(x => x.period === p));
      return label + ': ' + ms.length + ' month' + (ms.length === 1 ? '' : 's') + ' stored, ' + mLabel(first) + ' to ' + mLabel(last) + (gaps.length ? '; missing ' + listMonths(gaps) : '; no gaps') + (c.invalid.length ? '; invalid ' + listMonths(c.invalid.map(x => x.period)) : '') + '.';
    };
    host.appendChild(el('p', { class: 'pf-note' }, el('b', null, 'Coverage. '), cov(aLabel, a) + (b ? ' ' + (id === 'median' ? 'Peer median: months with at least ' + MIN_MEDIAN + ' funds; ' + cov('', b).slice(2) : cov(bLabel, b)) : '')));
  }

  return { MIN_MONTHS, MIN_MEDIAN, MAX_FUNDS, cleanSeries, invalidMonths, invalidFromApi, medianMonthly, compoundPath, growthSeries, medianGrowth,
    yearTable, quarterize, diffSeries, comparableMonths, heatmapRows, growthChart, perfHeatmap, renderGrowth, renderPerfHeatmap, fmtPct: pct, _state: ST };
});
