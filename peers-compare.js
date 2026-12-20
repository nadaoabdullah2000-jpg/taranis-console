/* Taranis's Peers: "Compare with Taranis", All peers view (17 Dec 2026).
   One row per fund (every fund in the chosen universe), Taranis pinned at the top, the reported figures (Nov, Sep–Nov, YTD
   with its month, 2025, 3Y annualised, max drawdown, AUM), each followed by its difference to Taranis in percentage points:
   green when Taranis is ahead, red when it is behind. Ticked funds go to the "Detailed, up to 6" view (the cmp list).
   Pure parts (rows, sorting, summary, CSV, the visible window of the virtual table, the many-lines chart) run in node for
   the tests; renderAllPeers / viewSwitch / renderManyLines run in the browser with the page API (window.PeersPage.api).
   Rules:
   - The difference is the fund minus Taranis. Higher return is better; for drawdown a smaller loss (less negative) is better;
     AUM has a difference but no colour.
   - YTD figures are compared only when they run to the same month as Taranis's; otherwise no difference, with the reason.
   - A missing figure is never 0, is never compared, and sorts last in both directions. Taranis is never a peer row.
   - The filters are the Analytics ones and share its state keys (bucket, style, aum, ax), so both tabs stay in sync. */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? () => { try { return require('./peers-stats.js'); } catch (_) { return null; } } : () => root.PeersStats,
    node ? () => { try { return require('./peers-ytd.js'); } catch (_) { return null; } } : () => root.PeersYtd,
    node ? () => { try { return require('./peers-perf.js'); } catch (_) { return null; } } : () => root.PeersPerf);
  if (node) module.exports = api; else root.PeersCompare = api;
})(typeof self !== 'undefined' ? self : this, function (getStats, getYtd, getPerf) {
  'use strict';
  const isNum = (v) => v !== null && v !== undefined && v !== '' && typeof v !== 'boolean' && Number.isFinite(Number(v));
  const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MINUS = '−';
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const MONTH_WORDS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  // the same reading as PeersStats.toMonth / figurePeriod (used when peers-stats.js is not loaded)
  function toMonth(text) {
    const S = getStats(); if (S && S.toMonth) return S.toMonth(text);
    const t = String(text || '').trim().toLowerCase();
    let m = t.match(/^(\d{4})-(\d{2})/); if (m) return m[1] + '-' + m[2];
    m = t.match(/^([a-z]{3})[a-z]*\.?\s+(\d{4})$/); if (m && MONTH_WORDS[m[1]]) return m[2] + '-' + String(MONTH_WORDS[m[1]]).padStart(2, '0');
    return null;
  }
  const ytdMonthOf = (p) => { const S = getStats(); return S && S.figurePeriod ? S.figurePeriod(p, 'ytd') : (toMonth(p.ytd_as_of) || toMonth(p.as_of) || null); };
  const monthLabel = (m) => (m && MONTH.test(m) ? MON[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4) : 'month unknown');
  const monthShort = (m) => (m && MONTH.test(m) ? MON[Number(m.slice(5, 7)) - 1] + " '" + m.slice(2, 4) : '?');

  // ---- columns and words -------------------------------------------------------------------------------------------------
  const FIGS = ['nov', 'sep_nov', 'ytd', 'r2025', 'ann3y', 'max_dd'];
  const KEYS = FIGS.concat('aum');
  // the reported, fixed-period columns (R); the period columns (ptot, pann, pvol, pmdd) come from columnsFor(win)
  const COLUMNS = [['name', 'Fund'], ['bucket', 'Bucket'], ['nov', 'Nov (R)'], ['sep_nov', 'Sep–Nov (R)'], ['ytd', 'YTD (R)'], ['r2025', '2025 (R)'],
    ['ann3y', '3Y ann. (R)'], ['max_dd', 'Max DD (R)']];   // 17 Dec 2026 (AUM -> YTD): no AUM column; YTD (R) is the figure kept
  const LABEL = { nov: 'November', sep_nov: 'Sep–Nov', ytd: 'YTD', r2025: '2025', ann3y: '3-year annualised', max_dd: 'maximum drawdown', aum: 'AUM',
    ptot: 'return over the period', pann: 'annualised return over the period', pvol: 'volatility over the period', pmdd: 'maximum drawdown over the period' };
  const MEASURE = { nov: 'a November return', sep_nov: 'a Sep–Nov return', ytd: 'a YTD to the same month', r2025: 'a 2025 return',
    ann3y: 'a 3-year annualised return', max_dd: 'a maximum drawdown', aum: 'an AUM' };
  // 17 Dec 2026 (AUM -> YTD): the AUM size filter is replaced by a YTD range in percent (the shared "ytd" key: Funds, Analytics, Compare)
  const YTD_RANGES = [['', 'Any YTD'], ['..-10', 'Below −10%'], ['-10..0', '−10% to 0%'], ['0..10', '0% to +10%'], ['10..25', '+10% to +25%'], ['25..', '+25% and more']];
  const AUM_BANDS = YTD_RANGES;   // old export name kept
  const BUCKETS = [['High', 'High'], ['Medium', 'Medium'], ['Low', 'Low'], ['n/a', 'Not classified']];
  const bucketKey = (b) => (b === 'High' || b === 'Medium' || b === 'Low' ? b : 'n/a');
  const bucketLabel = (b) => (bucketKey(b) === 'n/a' ? 'Not classified' : b);
  const isTaranisRec = (p) => /^taranis( sa| fund| capital)?$/i.test(String((p && p.name) || '').trim());
  // the fund's own AUM (PeersCore.fundAum, 16 Dec 2026): WI fund AUM, else TMS AUM at level "Fund"; firm AUM never
  const defaultAumOf = (p) => { p = p || {}; if (isNum(p.aum_wi)) return Number(p.aum_wi); return isNum(p.aum_tms) && /^fund$/i.test(String(p.aum_tms_level || '').trim()) ? Number(p.aum_tms) : null; };
  // a drawdown is a loss: stored -0.2 or 0.2 both read as −20%
  const ddNorm = (v) => (isNum(v) ? (Number(v) === 0 ? 0 : -Math.abs(Number(v))) : null);

  // ---- formatting --------------------------------------------------------------------------------------------------------
  function fmtPct(v, d) {
    if (!isNum(v)) return 'n/a';
    let s = (Number(v) * 100).toFixed(d === undefined ? 1 : d);
    if (Number(s) === 0) s = s.replace('-', '');
    return (Number(s) > 0 ? '+' : '') + s.replace('-', MINUS) + '%';
  }
  function fmtAum(m) {
    const Y = getYtd(); if (Y && Y.fmtAum) return Y.fmtAum(m);
    if (!isNum(m)) return 'n/a';
    const n = Number(m);
    if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'bn';
    return (n >= 100 ? n.toFixed(0) : n.toFixed(1)) + 'm';
  }
  // the difference after a figure: '(+3.2 pp)', '(−120m)' for AUM
  function fmtDiff(key, d) {
    if (!isNum(d)) return '';
    if (key === 'aum') { const a = Math.abs(d); return '(' + (d > 0 ? '+' : d < 0 ? MINUS : '') + fmtAum(a) + ')'; }
    let s = Number(d).toFixed(1); if (Number(s) === 0) s = '0.0';
    return '(' + (Number(s) > 0 ? '+' : '') + s.replace('-', MINUS) + ' pp)';
  }

  // ---- rows --------------------------------------------------------------------------------------------------------------
  // Taranis's figures: A.taranis() (with .values) or a flat object; its YTD month from opts.taranisMonth, t.month or t.ytdMonth.
  function taranisOf(t, o) {
    const v = (t && t.values) || t || {};
    const out = { id: 'taranis', name: 'Taranis', manager: null, bucket: null, style: null, taranis: true };
    for (const k of FIGS) out[k] = isNum(v[k]) ? Number(v[k]) : null;
    out.max_dd = ddNorm(out.max_dd);
    out.aum = isNum(v.aum) ? Number(v.aum) : isNum(v.aum_m) ? Number(v.aum_m) : null;
    out.ytdMonth = toMonth(o.taranisMonth) || toMonth((t && (t.ytdMonth || t.month)) || null) || null;
    out.diff = {}; out.side = {}; out.why = {};
    return out;
  }
  function compare(key, pv, tv, ytdSame, tMonth, pMonth) {
    if (!isNum(pv)) return { diff: null, side: null, why: 'No ' + LABEL[key] + ' figure' };
    if (!isNum(tv)) return { diff: null, side: null, why: 'Taranis has no ' + LABEL[key] + ' figure' };
    if (key === 'ytd' && !ytdSame) return { diff: null, side: null,
      why: !tMonth ? 'Taranis\'s YTD month is unknown' : !pMonth ? 'YTD month unknown: not compared with Taranis\'s YTD to ' + monthLabel(tMonth)
        : 'YTD to ' + monthLabel(pMonth) + ', Taranis\'s to ' + monthLabel(tMonth) + ': not compared' };
    const raw = Number(pv) - Number(tv);
    const diff = key === 'aum' ? raw : raw * 100;
    let side = key === 'aum' || Math.abs(raw) < 1e-12 ? null : raw < 0 ? 'ahead' : 'behind';   // the fund below Taranis = Taranis ahead
    if (key === 'pvol' && side) side = side === 'ahead' ? 'behind' : 'ahead';                       // volatility: lower is better
    return { diff, side, why: null };
  }
  function bandOf(aum) {
    if (!aum) return null;
    if (typeof aum === 'string') { if (!aum.includes('..')) return null; const [a, b] = aum.split('..'); return { min: isNum(a) ? Number(a) : null, max: isNum(b) ? Number(b) : null }; }
    return { min: isNum(aum.min) ? Number(aum.min) : null, max: isNum(aum.max) ? Number(aum.max) : null };
  }
  const arr = (x) => (x === null || x === undefined || x === '' ? [] : Array.isArray(x) ? x : x instanceof Set ? [...x] : [x]);

  // ---- the measurement period (18 Dec 2026) -------------------------------------------------------------------------------
  /* The same period choice as the Analytics sections: one shared filter key 'per' (['ytd'], ['3m'], ['custom', 'YYYY-MM',
     'YYYY-MM'], ...), the same presets (PeersStats.presets) and the same rule for a fund's figure over the window as
     PeersAnalytics' periodFigure:
     - calculated (C) by compounding the stored monthly returns when the fund has every month of the window;
     - otherwise a reported figure (R) only when it covers exactly this window (November for 1 month ending in November,
       Sep–Nov for 3 months ending in November, YTD to the same month, 1Y / 3Y reported to the window's end month; a 3-year
       annualised figure is never used as a 3-year total);
     - otherwise N/A with the reason. A missing month is never 0.
     Taranis: its official YTD (R) is its figure for "YTD to its own month"; the compounded months (C) go in the tooltip. */
  const PKEYS = ['ptot', 'pann', 'pvol', 'pmdd'];
  const spanOf = (w) => (w ? monthLabel(w.from) + (w.from === w.to ? '' : ' to ' + monthLabel(w.to)) : 'n/a');
  const spanShort = (w) => (w ? (w.from === w.to ? monthShort(w.to) : monthShort(w.from) + '–' + monthShort(w.to)) : '?');
  const pLabel = (p) => (p.key === 'si' ? 'Since the first stored month' : p.label);
  const nOf = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
  // the latest and earliest month with returns (as PeersAnalytics.latestMonth): Taranis's and every peer's stored months,
  // else the data's "as of" month, else the benchmark period
  function monthBounds(o) {
    o = o || {};
    const S = getStats(), T = S ? S.series(o.taranisMonths) : [];
    let latest = T.length ? T[T.length - 1].period : null, earliest = T.length ? T[0].period : null;
    if (o.months) for (const m of o.months.values()) for (const p of m.keys()) if (MONTH.test(p)) { if (!latest || p > latest) latest = p; if (!earliest || p < earliest) earliest = p; }
    return { latest: latest || toMonth(o.latest) || toMonth(o.benchPeriod) || null, earliest };
  }
  // the 'per' filter value -> the period object (as PeersAnalytics' periodOf; an invalid custom period falls back to YTD)
  function periodFrom(per, latest, earliest, fallback) {
    const S = getStats(); if (!S || !latest) return null;
    const v = arr(per), want = v[0] || fallback || 'ytd';
    if (want === 'custom') { const c = S.customPeriod({ from: v[1], to: v[2] }, latest); return c.period || S.resolvePeriod('ytd', latest, earliest); }
    return S.resolvePeriod(want, latest, earliest) || S.resolvePeriod('ytd', latest, earliest) || S.presets(latest, earliest)[0] || null;
  }
  // the period columns shown for a window: the return always, annualised from 12 months, volatility from 6, max drawdown
  const periodKeys = (win) => (win ? PKEYS.filter(k => k === 'ptot' || k === 'pmdd' || (k === 'pann' && win.months >= 12) || (k === 'pvol' && win.months >= 6)) : []);
  // a fund's statistics over the window (complete windows only)
  function statsOver(series, win) {
    const S = getStats(), s = S.series(series);
    const w = S.window(s, win.from, win.to);
    if (!w.months.length) return Object.assign(S.stats([]), { missing: w.missing });
    if (!w.complete) { const o = S.stats([]); o.why.all = 'Missing ' + nOf(w.missing.length, 'month') + ' (' + w.missing.slice(0, 3).map(monthLabel).join(', ') + (w.missing.length > 3 ? '…' : '') + ').'; o.partial = w.months.length; return o; }
    return S.stats(w.months, { rf: 0 });
  }
  /* periodFigure(o) -> { v, kind: 'c' | 'r' | null, title, why, st, calc }
     o: { id ('taranis' for Taranis), win, what ('total' | 'ann'), series (the stored months), peer (the fund's record),
          taranis: { ytd, ytdBasis, ref ('YYYY-MM' of the official YTD), nov, sep_nov } } */
  function periodFigure(o) {
    const S = getStats(), win = o.win, what = o.what || 'total';
    if (!S || !win) return { v: null, kind: null, why: 'No period chosen.', st: null };
    const st = statsOver(o.series, win);
    const cv = what === 'ann' ? st.annReturn : st.total;
    if (o.id === 'taranis') {
      const t = o.taranis || {}, ref = toMonth(t.ref);
      // the official YTD is Taranis's figure for YTD to its own month; the compounded months are shown beside it
      if (what === 'total' && win.key === 'ytd' && win.to === ref && isNum(t.ytd) && !/^compounded/i.test(String(t.ytdBasis || '')))
        return { v: Number(t.ytd), kind: 'r', st, calc: isNum(cv) ? cv : null,
          title: 'Official YTD to ' + monthLabel(ref) + ' (R)' + (isNum(cv) ? '; compounded from the ' + st.months + ' stored months: ' + fmtPct(cv, 1) + ' (C)' : '') };
    }
    if (isNum(cv)) return { v: cv, kind: 'c', st, title: 'Calculated from ' + st.months + ' months, ' + spanOf(win) + ' (C)' };
    const why0 = st.why.all || (what === 'ann' ? st.why.annReturn : null) || 'Not enough months.';
    if (what === 'ann' && win.months < 12) return { v: null, kind: null, st, why: 'Shorter than 12 months: not annualised.' };
    if (o.id === 'taranis') {
      const t = o.taranis || {}, ref = toMonth(t.ref);
      if (win.to === ref && what === 'total') {
        if (/-11$/.test(ref) && win.key === '1m' && isNum(t.nov)) return { v: Number(t.nov), kind: 'r', st, title: 'Reported November (R)' };
        if (/-11$/.test(ref) && win.key === '3m' && isNum(t.sep_nov)) return { v: Number(t.sep_nov), kind: 'r', st, title: 'Reported Sep–Nov (R)' };
      }
      return { v: null, kind: null, st, why: why0 };
    }
    const spec = S.reportedFor(win.key, win.to);
    if (spec && (what === 'ann' ? (spec.annualised || win.key === '1y') : !spec.annualised)) {
      const rv = S.reportedValue(o.peer || {}, win.key, win.to);
      if (rv && isNum(rv.value)) {
        if ((win.key === '1y' || win.key === '3y') && rv.period !== win.to) return { v: null, kind: null, st, why: 'Reported to ' + (rv.period ? monthLabel(rv.period) : 'an unknown month') + ', not ' + monthLabel(win.to) + '.' };
        return { v: Number(rv.value), kind: 'r', st, title: (rv.note || 'Reported') + ' (R)' };
      }
      return { v: null, kind: null, st, why: why0 + (rv && rv.why ? ' ' + rv.why + '.' : '') };
    }
    return { v: null, kind: null, st, why: why0 };
  }
  // the four period figures of one fund: { ptot, pann, pvol, pmdd } values, with kind / title / why per key
  function periodFigures(o) {
    const out = { v: {}, kind: {}, title: {}, why: {}, calc: null };
    const keys = periodKeys(o.win);
    if (!keys.length) return out;
    const tot = periodFigure(Object.assign({}, o, { what: 'total' })), st = tot.st || {};
    const put = (k, f) => { out.v[k] = isNum(f.v) ? Number(f.v) : null; out.kind[k] = isNum(f.v) ? f.kind : null; if (f.title) out.title[k] = f.title; if (!isNum(f.v)) out.why[k] = f.why || 'Not available.'; };
    put('ptot', tot); out.calc = isNum(tot.calc) ? tot.calc : null;
    if (keys.includes('pann')) put('pann', periodFigure(Object.assign({}, o, { what: 'ann' })));
    const calcOnly = (v, why) => (isNum(v) ? { v, kind: 'c', title: 'Calculated from ' + st.months + ' months, ' + spanOf(o.win) + ' (C)' } : { v: null, why: (st.why && (st.why.all || why)) || 'Not enough months.' });
    if (keys.includes('pvol')) put('pvol', calcOnly(st.vol, st.why && st.why.vol));
    put('pmdd', calcOnly(st.maxDD, null));
    return out;
  }

  /* allPeersRows(peers, taranis, opts) -> [Taranis row, ...one row per fund that passes the filters]
     opts: taranisMonth ('YYYY-MM' of Taranis's YTD), aumOf(p), passes(p) (the page's own filter, optional),
           buckets | bucket ([] = all; 'n/a' = not classified), style (array or string), aum ({min,max} or '100..500'),
           ax (ids left out), sameMonth (keep only YTDs to Taranis's month), q (search in name and manager),
           win (the measurement period, PeersStats.presets / customPeriod; no period columns without it),
           getSeries(id) or months (Map id -> Map month -> return) for the stored monthly returns (Taranis: taranis.months).
     Period figures: ptot (return), pann (annualised, 12 months or more), pvol (volatility, 6 or more), pmdd (max drawdown),
     each with pkind[key] ('c' | 'r'), ptitle[key], why[key]; differences only between figures for the same window.
     Row: { id, name, manager, bucket, style, taranis, nov, sep_nov, ytd, ytdMonth, r2025, ann3y, max_dd, aum,
            diff: { key: pp | USD m | null }, side: { key: 'ahead' | 'behind' | null }, why: { key: reason when no diff } } */
  function allPeersRows(peers, taranis, opts) {
    const o = opts || {}, T = taranisOf(taranis, o), tMonth = T.ytdMonth, aumOf = o.aumOf || defaultAumOf;
    const win = o.win && MONTH.test(o.win.from || '') && MONTH.test(o.win.to || '') && getStats() ? o.win : null, pk = periodKeys(win);
    const tv = (taranis && taranis.values) || taranis || {};
    const seriesOf = (id) => (id === 'taranis' ? (o.getSeries ? o.getSeries('taranis') : null) || (taranis && taranis.months) || []
      : (o.getSeries ? o.getSeries(id) : o.months && o.months.get ? o.months.get(id) : null) || []);
    const putPeriod = (r, id, peer) => {
      r.pkind = {}; r.ptitle = {};
      if (!win) return;
      const pf = periodFigures({ id, win, series: seriesOf(id), peer, taranis: { ytd: tv.ytd, ytdBasis: taranis && taranis.bases && taranis.bases.ytd, ref: tMonth, nov: tv.nov, sep_nov: tv.sep_nov } });
      for (const k of pk) { r[k] = pf.v[k]; r.pkind[k] = pf.kind[k]; if (pf.title[k]) r.ptitle[k] = pf.title[k]; if (pf.why[k]) r.why[k] = pf.why[k]; }
      r.pcalc = pf.calc;
    };
    T.win = win; T.pkeys = pk; putPeriod(T, 'taranis', null);
    const want = arr(o.buckets !== undefined ? o.buckets : o.bucket).map(bucketKey);
    const styles = arr(o.style), band = bandOf(o.aum), ax = new Set(arr(o.ax)), q = String(o.q || '').trim().toLowerCase();
    const rows = [];
    for (const p of peers || []) {
      if (!p || !p.id || isTaranisRec(p)) continue;
      if (o.passes && !o.passes(p)) continue;
      if (ax.has(p.id)) continue;
      if (want.length && !want.includes(bucketKey(p.bucket))) continue;
      if (styles.length && !styles.includes(p.style === null || p.style === undefined || p.style === '' ? 'n/a' : String(p.style))) continue;
      const aumRaw = aumOf(p), aum = isNum(aumRaw) && Number(aumRaw) > 0 ? Number(aumRaw) : null;
      if (band && (band.min !== null || band.max !== null)) {
        if (aum === null) continue;
        if ((band.min !== null && aum < band.min) || (band.max !== null && aum > band.max)) continue;
      }
      if (q && !((String(p.name || '') + ' ' + String(p.manager || '')).toLowerCase().includes(q))) continue;
      const r = { id: p.id, name: p.name || p.id, manager: p.manager || null, bucket: p.bucket || null, style: p.style || null, taranis: false,
        ytdMonth: isNum(p.ytd) ? ytdMonthOf(p) : null, aum, diff: {}, side: {}, why: {} };
      for (const k of FIGS) r[k] = isNum(p[k]) ? Number(p[k]) : null;
      r.max_dd = ddNorm(r.max_dd);
      if (o.sameMonth && tMonth && r.ytdMonth !== tMonth) continue;
      const ytdSame = !!tMonth && r.ytdMonth === tMonth;
      for (const k of KEYS) { const c = compare(k, r[k], T[k], ytdSame, tMonth, r.ytdMonth); r.diff[k] = c.diff; r.side[k] = c.side; if (c.why) r.why[k] = c.why; }
      putPeriod(r, p.id, p);
      for (const k of pk) {   // both figures cover exactly the same window, so they are compared
        if (!isNum(r[k])) { r.diff[k] = null; r.side[k] = null; continue; }
        const c = compare(k, r[k], T[k]); r.diff[k] = c.diff; r.side[k] = c.side;
        if (c.why) r.why[k] = 'Taranis has no figure for ' + spanOf(win) + (T.why[k] ? ' (' + T.why[k].replace(/\.$/, '') + ')' : '');
      }
      rows.push(r);
    }
    return [T].concat(rows);
  }

  // ---- sorting -----------------------------------------------------------------------------------------------------------
  const BUCKET_RANK = { High: 0, Medium: 1, Low: 2 };
  const byName = (a, b) => String(a.name).localeCompare(String(b.name), undefined, { sensitivity: 'base', numeric: true });
  // sortRows(rows, key, dir): Taranis first always; blanks last in both directions; ties by name. dir 'asc' | 'desc' | 1 | -1
  function sortRows(rows, key, dir) {
    const d = dir === 'desc' || dir === -1 ? -1 : 1;
    const t = (rows || []).filter(r => r && r.taranis), rest = (rows || []).filter(r => r && !r.taranis);
    const val = (r) => {
      if (key === 'name') return String(r.name || '').trim() || null;
      if (key === 'manager') return String(r.manager || '').trim() || null;
      if (key === 'bucket') return r.bucket in BUCKET_RANK ? BUCKET_RANK[r.bucket] : null;
      if (key === 'ytd_month') return r.ytdMonth || null;
      if (/^diff\./.test(key)) { const v = r.diff && r.diff[key.slice(5)]; return isNum(v) ? Number(v) : null; }
      return isNum(r[key]) ? Number(r[key]) : null;
    };
    const out = rest.map(r => ({ r, v: val(r) })).sort((a, b) => {
      const ba = a.v === null, bb = b.v === null;
      if (ba || bb) return ba && bb ? byName(a.r, b.r) : ba ? 1 : -1;
      const c = typeof a.v === 'number' && typeof b.v === 'number' ? a.v - b.v : String(a.v).localeCompare(String(b.v), undefined, { sensitivity: 'base', numeric: true });
      return (c * d) || byName(a.r, b.r);
    }).map(x => x.r);
    return t.concat(out);
  }

  // ---- summary -----------------------------------------------------------------------------------------------------------
  /* summary(rows, key) -> { key, ahead, behind, level, n, text } or null for a column that is not a figure.
     n = the peers that have the measure over the same period as Taranis (the ones with a difference). */
  const PMEASURE = { ptot: 'a return over ', pann: 'an annualised return over ', pvol: 'a volatility over ', pmdd: 'a maximum drawdown over ' };
  function summary(rows, key) {
    const T = (rows || []).find(r => r && r.taranis) || {}, peers = (rows || []).filter(r => r && !r.taranis);
    if (PKEYS.includes(key)) {
      if (!T.win || !(T.pkeys || []).includes(key)) return null;
      // only figures for this one window: every period figure is for exactly T.win (calculated or reported for it)
      const span = spanOf(T.win), cmp = peers.filter(r => isNum(r[key]) && isNum(r.diff && r.diff[key]));
      const ahead = cmp.filter(r => r.side[key] === 'ahead').length, behind = cmp.filter(r => r.side[key] === 'behind').length, n = cmp.length;
      const calc = cmp.filter(r => r.pkind[key] === 'c').length, rank = isNum(T[key]) && n ? behind + 1 : null;
      let text;
      if (!isNum(T[key])) text = 'Taranis has no ' + PMEASURE[key].replace(/^an? /, '') + span + (T.why[key] ? ' (' + T.why[key].replace(/\.$/, '') + ')' : '') + ', so it is not compared.';
      else if (!n) {
        // 18 Dec 2026: say what is missing (incomplete monthly histories, figures for other periods, no data at all), so the
        // line is never read as "there is no monthly data"
        const na = peers.filter(r => !isNum(r[key])), inc = na.filter(r => /^Missing /.test(String((r.why || {})[key] || ''))).length;
        const other = na.filter(r => /Reported to /.test(String((r.why || {})[key] || ''))).length, none = na.length - inc - other;
        text = 'No peer in this view has ' + PMEASURE[key] + span + ' to compare with Taranis'
          + (na.length ? ': ' + [inc ? inc + ' with an incomplete monthly history' : null, other ? other + ' with a reported figure for another period' : null,
            none ? none + ' with no monthly returns and no reported figure for exactly this period' : null].filter(Boolean).join(', ') : '') + '.';
      }
      else text = 'Taranis is ahead of ' + ahead + ' of ' + n + ' peers with ' + PMEASURE[key] + span
        + (key === 'pvol' ? ' (lower volatility is ahead)' : key === 'pmdd' ? ' (a smaller loss is ahead)' : '') + '.';
      return { key, ahead, behind, level: n - ahead - behind, n, calc, reported: n - calc, rank, of: n + 1, text };
    }
    if (!KEYS.includes(key)) return null;
    const cmp = peers.filter(r => isNum(r.diff && r.diff[key]));
    const ahead = cmp.filter(r => (key === 'aum' ? r.diff[key] < 0 : r.side[key] === 'ahead')).length;
    const behind = cmp.filter(r => (key === 'aum' ? r.diff[key] > 0 : r.side[key] === 'behind')).length;
    const n = cmp.length, level = n - ahead - behind;
    let text;
    if (!isNum(T[key])) text = 'Taranis has no ' + LABEL[key] + ' figure, so it is not compared.';
    else if (!n) text = 'No peer in this view has ' + MEASURE[key] + (key === 'ytd' && T.ytdMonth ? ' (' + monthLabel(T.ytdMonth) + ')' : '') + ' to compare with Taranis.';
    else if (key === 'aum') text = 'Taranis is larger than ' + ahead + ' of ' + n + ' peers with an AUM.';
    else text = 'Taranis is ahead of ' + ahead + ' of ' + n + ' peers with ' + MEASURE[key] + (key === 'ytd' && T.ytdMonth ? ' (' + monthLabel(T.ytdMonth) + ')' : '')
      + (key === 'max_dd' ? ' (a smaller loss is ahead; each fund\'s drawdown covers its own period)' : '') + '.';
    return { key, ahead, behind, level, n, text };
  }

  // ---- CSV ---------------------------------------------------------------------------------------------------------------
  const r2 = (v, k) => (isNum(v) ? Number((Number(v) * (k || 100)).toFixed(2)) : null);
  const d2 = (v) => (isNum(v) ? Number(Number(v).toFixed(2)) : null);
  const CSV_COLUMNS = [['Fund', r => r.name], ['Manager', r => r.manager], ['TMS bucket', r => (r.taranis ? 'Taranis' : bucketLabel(r.bucket))]]
    .concat(...FIGS.map(k => {
      const lab = { nov: 'Nov', sep_nov: 'Sep–Nov', ytd: 'YTD', r2025: '2025', ann3y: '3Y annualised', max_dd: 'Max drawdown' }[k];
      const cols = [[lab + ' (%)', r => r2(r[k])]];
      if (k === 'ytd') cols.push(['YTD month', r => r.ytdMonth]);
      cols.push([lab + ' vs Taranis (pp)', r => (r.taranis ? null : d2(r.diff[k]))]);
      return cols;
    }));   // 17 Dec 2026 (AUM -> YTD): no AUM columns in the export
  function csvCell(v) {
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",;\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  // the period block at the end of the CSV (stable headings; the window itself is in the "Period" column)
  function csvColumns(win) {
    if (!win) return CSV_COLUMNS;
    const pk = periodKeys(win), lab = { ptot: 'Period return', pann: 'Period annualised return', pvol: 'Period volatility', pmdd: 'Period max drawdown' };
    return CSV_COLUMNS.concat([['Period', () => spanOf(win)], ['Period months', () => win.months]], ...pk.map(k => [[lab[k] + ' (%)', r => r2(r[k])],
      [lab[k] + ' basis', r => (r.pkind && r.pkind[k] ? (r.pkind[k] === 'c' ? 'C calculated' : 'R reported') : isNum(r[k]) ? null : 'N/A')],
      [lab[k] + ' vs Taranis (pp)', r => (r.taranis ? null : d2(r.diff[k]))]]));
  }
  function toCsv(rows, columns) {
    const t = (rows || []).find(r => r && r.taranis);
    const cols = columns || (t && t.win ? csvColumns(t.win) : CSV_COLUMNS), Y = getYtd();
    if (Y && Y.toCsv) return Y.toCsv(rows, cols);
    return [cols.map(c => csvCell(c[0])).join(',')].concat((rows || []).map(r => cols.map(c => csvCell(typeof c[1] === 'function' ? c[1](r) : r[c[1]])).join(','))).join('\r\n') + '\r\n';
  }

  // ---- the virtual table's window ----------------------------------------------------------------------------------------
  // visibleRange({ scrollTop, height, rowHeight, total, overscan }) -> { start, end (exclusive), padTop, padBottom }
  function visibleRange(o) {
    const rh = Math.max(1, Number(o.rowHeight) || 44), total = Math.max(0, Number(o.total) || 0), over = isNum(o.overscan) ? Number(o.overscan) : 8;
    const top = Math.max(0, Number(o.scrollTop) || 0), h = Math.max(rh, Number(o.height) || rh * 12);
    let start = Math.max(0, Math.floor(top / rh) - over), end = Math.min(total, Math.ceil((top + h) / rh) + over);
    if (start > end) start = Math.max(0, end - over);
    return { start, end, padTop: start * rh, padBottom: (total - end) * rh };
  }
  // the scrollTop that brings row i into view (or the current one when it is already visible)
  function scrollFor(i, scrollTop, height, rowHeight) {
    const top = i * rowHeight, bottom = top + rowHeight;
    if (top < scrollTop) return top;
    if (bottom > scrollTop + height) return Math.max(0, bottom - height);
    return scrollTop;
  }

  // ---- many-lines chart (pure SVG) ---------------------------------------------------------------------------------------
  const W = 720, PAD = { l: 64, r: 16, t: 40, b: 48 };
  const TARANIS = 'var(--pc-taranis, #C48500)';
  const SERIES = ['var(--pc-s1, #00A1C4)', 'var(--pc-s2, #00657B)', 'var(--pc-s3, #DAB360)', 'var(--pc-s4, #9FDCE9)', 'var(--pc-s5, #936400)', 'var(--pc-s6, #14131B)'];   // 17 Dec 2026: the palette order; Secondary is Taranis's own line
  const INK = 'var(--ink, #14131B)', INK2 = 'var(--ink-2, #14131B)', INK3 = 'var(--ink-3, #00657B)', RULE = 'var(--rule, #9FDCE9)', GREY = 'var(--pcm-peer-line, #00657B)';
  // 18 Dec 2026: the peer median is grey (dashed, darker than the peer lines); orange is Taranis only, blue the index
  const MEDIAN = 'var(--pc-median, #14131B)';   // 17 Dec 2026: the peer median is Dark (Light in dark mode), never a bucket colour
  function niceTicks(lo, hi, n) {
    const raw = (hi - lo) / (n || 4) || 0.01, p = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= raw * 0.8) || raw;
    const a = Math.floor(lo / step + 1e-9) * step, b = Math.ceil(hi / step - 1e-9) * step, out = [];
    for (let i = 0, k = Math.round((b - a) / step); i <= k; i++) { const v = Number((a + i * step).toFixed(10)); out.push(v === 0 ? 0 : v); }
    return out;
  }
  /* manyLinesChart(o) -> { svg, plotted, dropped, peers }
     o: { periods: ['YYYY-MM'], peers: [{ id, label, points }] thin grey, median: { label, points } bold, taranis: { label, points },
          highlight: [{ id, label, points, colour? }] in colour, title, asOf, emptyText }. points: [{ period, value }] (cumulative). */
  function manyLinesChart(o) {
    o = o || {};
    const periods = o.periods || [], title = o.title || 'Cumulative return', has = (s) => s && s.points && s.points.some(p => isNum(p.value));
    const peers = (o.peers || []).filter(has), hl = (o.highlight || []).filter(has);
    const med = has(o.median) ? o.median : null, tar = has(o.taranis) ? o.taranis : null;
    const dropped = (o.peers || []).length - peers.length + (o.highlight || []).length - hl.length;
    const frame = (h, body) => '<svg xmlns="http://www.w3.org/2000/svg" class="pc-svg pcm-svg" viewBox="0 0 ' + W + ' ' + h + '" width="100%" preserveAspectRatio="xMinYMin meet" role="img" aria-label="' + esc(title) + '">'
      + '<title>' + esc(title) + '</title><text x="' + PAD.l + '" y="20" font-size="13" font-weight="600" fill="' + INK + '">' + esc(title) + '</text>'
      + (o.asOf ? '<text x="' + (W - PAD.r) + '" y="20" font-size="10" text-anchor="end" fill="' + INK3 + '">As of ' + esc(o.asOf) + '</text>' : '') + body + '</svg>';
    if (!periods.length || (!peers.length && !hl.length && !med && !tar)) {
      return { svg: frame(110, '<text x="' + PAD.l + '" y="' + (PAD.t + 30) + '" font-size="11" fill="' + INK2 + '">' + esc(o.emptyText || 'Nothing to draw: no fund has every month of this window.') + '</text>'), plotted: 0, dropped, peers: 0 };
    }
    const all = peers.concat(hl, med ? [med] : [], tar ? [tar] : []);
    const vals = all.flatMap(s => s.points.filter(p => isNum(p.value)).map(p => Number(p.value))).concat(0);
    let lo = Math.min(...vals), hi = Math.max(...vals); if (lo === hi) { lo -= 0.01; hi += 0.01; }
    const tk = niceTicks(lo - (hi - lo) * 0.04, hi + (hi - lo) * 0.06, 5), y0 = tk[0], y1 = tk[tk.length - 1];
    const legend = [{ kind: 'peer', label: 'Peers (' + peers.length + ')' }].concat(med ? [{ kind: 'median', label: med.label || 'Peer median' }] : [],
      tar ? [{ kind: 'taranis', label: tar.label || 'Taranis', id: 'taranis' }] : [], hl.map((s, i) => ({ kind: 'hl', label: s.label, colour: s.colour || SERIES[i % SERIES.length], id: s.id })));
    const legW = (it) => 34 + Math.min(44, String(it.label).length) * 6.2;
    const legRows = []; let row = [], used = 0;
    for (const it of legend) { if (row.length && used + legW(it) > W - PAD.l - PAD.r) { legRows.push(row); row = []; used = 0; } row.push(it); used += legW(it) + 10; }
    if (row.length) legRows.push(row);
    const plotH = 260, top = PAD.t + 6, bottom = top + plotH, h = bottom + 30 + legRows.length * 18 + 10;
    const L = PAD.l, R = W - PAD.r, n = periods.length, idx = new Map(periods.map((p, i) => [p, i]));
    const X = (i) => (n === 1 ? (L + R) / 2 : L + i * (R - L) / (n - 1)), Y = (v) => bottom - ((v - y0) / (y1 - y0 || 1)) * plotH;
    let body = '';
    for (const t of tk) body += '<line x1="' + L + '" x2="' + R + '" y1="' + Y(t).toFixed(1) + '" y2="' + Y(t).toFixed(1) + '" stroke="' + RULE + '" stroke-width="' + (t === 0 ? 1.4 : 0.6) + '"' + (t === 0 ? '' : ' stroke-dasharray="2 3"') + '/>'
      + '<text x="' + (L - 6) + '" y="' + (Y(t) + 3).toFixed(1) + '" font-size="9.5" text-anchor="end" fill="' + INK3 + '">' + (t === 0 ? '0%' : fmtPct(t, Math.abs(t) < 0.1 && Math.round(t * 100) !== t * 100 ? 1 : 0)) + '</text>';
    const step = Math.max(1, Math.ceil(n / 8));
    periods.forEach((p, i) => { if (i % step === 0 || i === n - 1) body += '<text x="' + X(i).toFixed(1) + '" y="' + (bottom + 16) + '" font-size="9.5" text-anchor="middle" fill="' + INK3 + '">' + esc(monthShort(p)) + '</text>'; });
    const path = (s) => { let d = '', pen = false;
      const at = new Map(s.points.filter(p => isNum(p.value)).map(p => [p.period, Number(p.value)]));
      periods.forEach((p, i) => { if (at.has(p)) { d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(at.get(p)).toFixed(1) + ' '; pen = true; } else pen = false; });
      return d.trim(); };
    const last = (s) => { const pts = s.points.filter(p => isNum(p.value) && idx.has(p.period)); return pts.length ? pts[pts.length - 1] : null; };
    const tip = (s) => { const e = last(s); return s.label + (e ? ', ' + monthLabel(e.period) + ': ' + fmtPct(e.value) : ''); };
    body += '<g class="pcm-peers" fill="none" stroke="' + GREY + '" stroke-width="1" stroke-opacity="0.38" stroke-linejoin="round">';
    for (const s of peers) body += '<path class="pc-mark" data-peer="' + esc(s.id) + '" d="' + path(s) + '"><title>' + esc(tip(s)) + '</title></path>';
    body += '</g>';
    if (med) body += '<g class="pcm-median" data-peer="peer-median"><path d="' + path(med) + '" fill="none" stroke="' + MEDIAN + '" stroke-width="2.6" stroke-dasharray="7 4" stroke-linejoin="round"/><title>' + esc(tip(med)) + '</title></g>';
    hl.forEach((s, i) => { body += '<g class="pc-mark" data-peer="' + esc(s.id) + '"><path d="' + path(s) + '" fill="none" stroke="' + (s.colour || SERIES[i % SERIES.length]) + '" stroke-width="2.2" stroke-linejoin="round"/><title>' + esc(tip(s)) + '</title></g>'; });
    if (tar) body += '<g class="pc-mark pc-taranis" data-peer="taranis"><path d="' + path(tar) + '" fill="none" stroke="' + TARANIS + '" stroke-width="3.4" stroke-linejoin="round"/><title>' + esc(tip(tar)) + '</title></g>';
    legRows.forEach((r, ri) => {
      let x = L; const y = bottom + 34 + ri * 18;
      for (const it of r) {
        const st = it.kind === 'peer' ? 'stroke="' + GREY + '" stroke-width="1.5" stroke-opacity="0.7"' : it.kind === 'median' ? 'stroke="' + MEDIAN + '" stroke-width="2.6" stroke-dasharray="7 4"'
          : it.kind === 'taranis' ? 'stroke="' + TARANIS + '" stroke-width="3.4"' : 'stroke="' + it.colour + '" stroke-width="2.2"';
        body += '<g' + (it.id ? ' class="pc-mark" data-peer="' + esc(it.id) + '"' : '') + '><line x1="' + x + '" x2="' + (x + 22) + '" y1="' + (y - 4) + '" y2="' + (y - 4) + '" ' + st + '/>'
          + '<text x="' + (x + 28) + '" y="' + y + '" font-size="9.5" fill="' + INK2 + '"' + (it.kind === 'taranis' || it.kind === 'median' ? ' font-weight="700"' : '') + '>' + esc(String(it.label).slice(0, 44)) + '</text></g>';
        x += legW(it) + 10;
      }
    });
    return { svg: frame(h, body), plotted: peers.length + hl.length + (med ? 1 : 0) + (tar ? 1 : 0), dropped, peers: peers.length };
  }
  /* manyLinesData(o) -> { periods, peers, highlight, median, taranis, left }
     o: { from, to, ids (ticked funds, in colour), universeIds (grey lines and the median), getSeries(id) (id 'taranis' too), nameOf(id) }
     Lines need every month of the window (PeersPerf.growthSeries); the median needs 3 funds a month (PeersPerf.medianGrowth). */
  function manyLinesData(o) {
    const Pf = getPerf(), S = getStats();
    if (!Pf || !S || !o || !MONTH.test(o.from || '') || !MONTH.test(o.to || '') || o.from > o.to) return { periods: [], peers: [], highlight: [], median: null, taranis: null, left: [] };
    const nameOf = o.nameOf || ((id) => id), ids = [...new Set(arr(o.ids))].filter(id => id !== 'taranis');
    const uni = [...new Set(arr(o.universeIds))].filter(id => id !== 'taranis');
    const want = ['taranis'].concat(uni, ids.filter(id => !uni.includes(id)));
    const lines = Pf.growthSeries({ ids: want, getSeries: o.getSeries, from: o.from, to: o.to });
    const left = [], peers = [], highlight = [];
    let taranis = null;
    if (lines.taranis && lines.taranis.path) taranis = { id: 'taranis', label: 'Taranis', points: lines.taranis.path }; else left.push(['Taranis', (lines.taranis || {}).why || 'No months']);
    ids.forEach((id, i) => { const l = lines[id]; if (l && l.path) highlight.push({ id, label: nameOf(id), colour: SERIES[i % SERIES.length], points: l.path }); else left.push([nameOf(id), (l || {}).why || 'No months']); });
    for (const id of uni) { if (ids.includes(id)) continue; const l = lines[id]; if (l && l.path) peers.push({ id, label: nameOf(id), points: l.path }); }
    const m = Pf.medianGrowth({ seriesList: uni.map(id => o.getSeries(id)), from: o.from, to: o.to });
    const median = m.path ? { id: 'peer-median', label: 'Peer median (' + (isNum(m.complete) ? m.complete : m.funds) + ' funds with every month)', points: m.path } : null;
    if (!median) left.push(['Peer median', m.why]);
    return { periods: S.monthsBetween(o.from, o.to), peers, highlight, median, taranis, left };
  }

  // ---- browser ------------------------------------------------------------------------------------------------------------
  const ST = { sort: { key: 'ptot', dir: 'desc' }, q: '', same: false, view: null, scroll: 0, lines: null, hl: null };
  const ROW_H = 44, HEAD_H = 40;
  const CSS = '.pcm-root{--pcm-ahead:#00657B;--pcm-behind:#936400;--pcm-t:color-mix(in srgb,#C48500 6%,var(--card,#F6FBFC));--pcm-zebra:color-mix(in srgb,var(--ink-2,#14131B) 4%,var(--card,#F6FBFC));--pcm-head:color-mix(in srgb,var(--ink-2,#14131B) 11%,var(--card,#F6FBFC));--pcm-peer-line:#00657B;display:flex;flex-direction:column;gap:10px;min-width:0;color:var(--ink)}'
    + '@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .pcm-root{--pcm-ahead:#00A1C4;--pcm-behind:#DAB360;--pcm-peer-line:#9FDCE9}}'
    + '[data-theme="dark"] .pcm-root{--pcm-ahead:#00A1C4;--pcm-behind:#DAB360;--pcm-peer-line:#9FDCE9}'
    + '.pcm-switch{display:inline-flex;border:1px solid var(--rule);border-radius:9px;padding:3px;gap:2px;background:var(--card);margin:0 0 10px;max-width:100%}'
    + '.pcm-switch button{border:0;background:transparent;border-radius:7px;padding:7px 12px;font:inherit;font-size:11.5px;color:var(--ink-2);cursor:pointer;white-space:nowrap}'
    + '.pcm-switch button[aria-pressed="true"]{background:color-mix(in srgb,var(--ink-2) 14%,var(--card));color:var(--ink);font-weight:650}'
    + '.pcm-switch button:focus-visible,.pcm-root button:focus-visible,.pcm-root input:focus-visible,.pcm-root select:focus-visible,.pcm-scroll:focus-visible{outline:2px solid var(--accent,#00657B);outline-offset:1px}'
    + '.pcm-bar{display:flex;flex-direction:column;gap:8px}.pcm-chips{display:flex;flex-wrap:wrap;gap:6px}.pcm-frow{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:flex-end}'
    + '.pcm-frow .search{min-width:0}.pcm-q{flex:1 1 200px;max-width:340px}.pcm-check{display:inline-flex;gap:6px;align-items:center;font-size:11.5px;white-space:normal}'
    + '.pcm-sum{margin:0;font-size:13px;font-weight:600;color:var(--ink)}.pcm-meta{margin:0;font-size:11px;color:var(--ink-3);display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center}'
    + '.pcm-tick{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;font-size:11.5px;padding:8px 10px;border:1px dashed var(--rule);border-radius:9px}'
    + '.pcm-scroll{position:relative;height:min(70vh,560px);overflow:auto;border:1px solid var(--rule);border-radius:10px;background:var(--card);-webkit-overflow-scrolling:touch}'
    + '.pcm-table{border-collapse:separate;border-spacing:0;table-layout:fixed;width:max-content;min-width:100%;font-size:11.5px;color:var(--ink)}'
    + '.pcm-table th,.pcm-table td{box-sizing:border-box;height:' + ROW_H + 'px;padding:3px 8px;border-bottom:1px solid color-mix(in srgb,var(--rule) 80%,var(--card));white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:right;vertical-align:middle;background:var(--card)}'
    + '.pcm-table thead th{position:sticky;top:0;z-index:3;height:' + HEAD_H + 'px;background:var(--pcm-head);font-size:10.5px;font-weight:650;border-bottom:1px solid color-mix(in srgb,var(--ink-2) 32%,var(--card))}'
    + '.pcm-table .pcm-fund{position:sticky;left:0;z-index:1;text-align:left;box-shadow:1px 0 0 var(--rule)}.pcm-table thead th.pcm-fund{z-index:5}'
    + '.pcm-table td.pcm-bk{text-align:left}.pcm-table thead th.pcm-bkh{text-align:left}'
    + '.pcm-table tr.pcm-t>*{position:sticky;top:' + HEAD_H + 'px;z-index:2;background:var(--pcm-t);font-weight:650;border-bottom:2px solid color-mix(in srgb,#C48500 45%,var(--card))}.pcm-table tr.pcm-t>.pcm-fund{z-index:4}'
    + '.pcm-table tr.pcm-odd>*{background:var(--pcm-zebra)}.pcm-table tbody tr:not(.pcm-t):not(.pcm-pad):hover>*{background:color-mix(in srgb,var(--ink-2) 9%,var(--card))}'
    + '.pcm-table tr.pcm-pad>td{height:auto;padding:0;border:0;background:transparent}'
    + '.pcm-sort{all:unset;cursor:pointer;display:inline-flex;gap:4px;align-items:center;color:var(--ink)}.pcm-sort:focus-visible{outline:2px solid var(--accent,#00657B)}.pcm-arrow{font-size:9.5px;color:var(--ink-3);min-width:8px}'
    + '.pcm-fcell{display:flex;gap:6px;align-items:center;min-width:0}.pcm-fcell input{flex:none;margin:0;width:16px;height:16px}.pcm-ftext{display:flex;flex-direction:column;min-width:0;line-height:1.2}'
    + '.pcm-open{all:unset;cursor:pointer;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink)}.pcm-open:hover{text-decoration:underline}.pcm-open:focus-visible{outline:2px solid var(--accent,#00657B)}'
    + '.pcm-mgr{font-size:10px;color:var(--ink-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '.pcm-v{display:block;font-variant-numeric:tabular-nums;font-weight:500;line-height:1.2}.pcm-v.neg{color:var(--bad,#936400)}.pcm-na{color:var(--ink-3);font-style:italic;font-weight:400}'
    + '.pcm-v small{font-size:9.5px;color:var(--ink-3);font-weight:400;margin-left:3px}.pcm-k{font-size:9px;font-weight:700;color:var(--ink-3);margin-left:3px;text-decoration:none;border:0}'
    + '.pcm-table th.pcm-ph{background:color-mix(in srgb,var(--accent,#00657B) 12%,var(--card,#F6FBFC))}.pcm-per{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:flex-end}.pcm-pcov{margin:0;font-size:11px;color:var(--ink-2);flex-basis:100%}.pcm-warn{margin:0;font-size:11px;color:var(--bad,#936400);flex-basis:100%}'
    + '.pcm-d{display:block;font-size:10px;line-height:1.2;font-variant-numeric:tabular-nums;color:var(--ink-3)}.pcm-d.ahead{color:var(--pcm-ahead);font-weight:600}.pcm-d.behind{color:var(--pcm-behind);font-weight:600}'
    + '.pcm-cov{flex-basis:100%;display:flex;flex-direction:column;gap:3px;min-width:0}.pcm-cov p{margin:0;line-height:1.45}.pcm-cov-h{font-size:10.5px;font-weight:650;color:var(--ink-2)}.pcm-cov-l{font-size:10.5px;color:var(--ink-2)}'
    + '.pcm-cov-x{font-size:10.5px;color:var(--ink-3);display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center}.pcm-cov-b{font-size:10.5px}.pcm-cov-n{font-size:10px;color:var(--ink-3);font-style:italic}'
    + '.pcm-cov{flex-basis:100%;display:flex;flex-direction:column;gap:3px;min-width:0}.pcm-cov p{margin:0;line-height:1.45}.pcm-cov-h{font-size:10.5px;font-weight:650;color:var(--ink-2)}.pcm-cov-l{font-size:10.5px;color:var(--ink-2)}'
    + '.pcm-cov-x{font-size:10.5px;color:var(--ink-3);display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center}.pcm-cov-b{font-size:10.5px}.pcm-cov-n{font-size:10px;color:var(--ink-3);font-style:italic}'
    + '.pcm-svg .pcm-peers path{pointer-events:stroke;cursor:pointer}.pcm-svg .pcm-peers path:hover{stroke:var(--ink-2,#14131B);stroke-opacity:1;stroke-width:2.2}.pcm-lctl{display:flex;flex-wrap:wrap;gap:6px 16px;align-items:flex-end;margin-bottom:6px}.pcm-lctl select{max-width:min(100%,360px)}.pcm-lcov{margin:0;font-size:10.5px;color:var(--ink-3);flex:1 1 260px}'
    + '.pcm-foot.pcm-method{border-top:1px solid var(--rule);padding-top:8px;font-size:10px;color:var(--ink-3)}.pcm-method-h{margin:0 0 3px;font-size:9.5px;font-weight:650;color:var(--ink-3);text-transform:uppercase;letter-spacing:.04em}.pcm-method ul{margin:0;padding-left:16px;line-height:1.5}.pcm-method li{margin:1px 0}.pcm-method .pz-foot{text-align:left;margin:4px 0 0}'
    + '.pcm-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}'
    + '.pcm-foot{font-size:10.5px;color:var(--ink-3);margin:0;line-height:1.45}.pcm-empty{padding:18px;text-align:left;color:var(--ink-3)}'
    + '@media (max-width:640px){.pcm-scroll{height:min(64vh,520px)}.pcm-table{font-size:11px}.pcm-switch{display:flex}.pcm-switch button{flex:1 1 0;padding:7px 8px}.pcm-q{max-width:none;flex-basis:100%}}';
  const COLW = { name: 230, bucket: 112, ptot: 140, pann: 128, pvol: 116, pmdd: 132, nov: 100, sep_nov: 112, ytd: 120, r2025: 100, ann3y: 112, max_dd: 112, aum: 96 };
  // the table's columns for a window: Fund, Bucket, the period block (driven by the selector), then the reported block
  function columnsFor(win) {
    const ss = spanShort(win), lab = { ptot: 'Return, ' + ss, pann: 'Ann., ' + ss, pvol: 'Vol., ' + ss, pmdd: 'Max DD, ' + ss };
    const full = { ptot: 'Return over ' + spanOf(win), pann: 'Annualised return over ' + spanOf(win), pvol: 'Annualised volatility over ' + spanOf(win) + ' (calculated)', pmdd: 'Maximum drawdown over ' + spanOf(win) + ' (calculated)' };
    return COLUMNS.slice(0, 2).map(([k, l]) => ({ k, l, full: l })).concat(periodKeys(win).map(k => ({ k, l: lab[k], full: full[k], period: true })),
      COLUMNS.slice(2).map(([k, l]) => ({ k, l, full: k === 'aum' ? 'AUM' : l.replace(' (R)', '') + ' (reported, fixed period)' })));
  }
  const COLW_NARROW = { name: 168 };
  function injectCss() {
    if (typeof document === 'undefined' || document.getElementById('pcm-css')) return;
    const s = document.createElement('style'); s.id = 'pcm-css'; s.textContent = CSS; document.head.appendChild(s);
  }
  function h(tag, attrs) {
    const n = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') n.className = v;
      else if (/^on[a-z]+$/.test(k) && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (let i = 2; i < arguments.length; i++) add(n, arguments[i]);
    return n;
  }
  function add(n, c) {
    if (c === null || c === undefined || c === false || c === '') return;
    if (Array.isArray(c)) { for (const x of c) add(n, x); return; }
    n.appendChild(typeof c === 'object' && c.nodeType ? c : document.createTextNode(String(c)));
  }
  const empty = (n) => { while (n.firstChild) n.removeChild(n.firstChild); };
  const say = (msg, bad) => { if (typeof toast === 'function') toast(msg, bad); };   // app.js
  const CMP = (A) => (A.CMP_MAX ? A.CMP_MAX() : 6);

  /* coverageNote(o) (18 Dec 2026): the measurement period and what the stored months allow, for Compare and Analytics.
     o: { win, tc (PeersStats.periodCoverage of Taranis), detail (PeersStats.coverageDetail of the universe), word ('funds'),
          onShorter(to) (optional: measure the shorter window instead) }. Incomplete histories are named as such ("stop at
     Oct 2026"), so "none with every month" is never read as "no data". */
  function coverageNote(o) {
    const win = o.win, tc = o.tc || {}, d = o.detail || {}, word = o.word || 'funds';
    injectCss();
    injectCss();
    const box = h('div', { class: 'pcm-cov' + (o.cls ? ' ' + o.cls : ''), role: 'status' });
    box.appendChild(h('p', { class: 'pcm-cov-h' }, spanOf(win) + ' (' + nOf(win.months, 'month') + ')'));
    box.appendChild(h('p', { class: 'pcm-cov-l' }, 'Monthly data: Taranis ' + (tc.have || 0) + ' of ' + (tc.need || win.months) + ' · ' + word + ' with every month ' + (d.complete || 0) + ', some ' + (d.partial || 0) + ', none ' + (d.none || 0) + '.'));
    if (d.partial) {
      const stops = (d.stopsEarly || []), parts = stops.slice(0, 4).map(x => x.n + ' stop at ' + monthLabel(x.month));
      if (stops.length > 4) parts.push(stops.slice(4).reduce((a, x) => a + x.n, 0) + ' earlier');
      if (d.otherGaps) parts.push(d.otherGaps + ' with a gap or a later start');
      const line = h('p', { class: 'pcm-cov-x' }, 'Incomplete histories (' + d.partial + '): ' + parts.join(', ') + '. Missing months are never filled or estimated.');
      if (d.shorter && o.onShorter) line.appendChild(h('button', { type: 'button', class: 'btn btn-sm btn-quiet pcm-cov-b', onclick: () => o.onShorter(d.shorter.to) },
        'Measure ' + monthLabel(win.from) + ' to ' + monthLabel(d.shorter.to) + ' instead (' + d.shorter.complete + ' ' + word + ' with every month)'));
      box.appendChild(line);
    }
    box.appendChild(h('p', { class: 'pcm-cov-n' }, 'Without every month, a fund uses a reported figure only when it covers exactly this period; otherwise N/A with the reason.'));
    return box;
  }

  // the two views of "Compare with Taranis"
  function currentView(A) {
    const f = (A && A.filters && A.filters()) || {}, v = Array.isArray(f.cview) ? f.cview[0] : f.cview;
    if (v === 'all' || v === 'detail') return v;
    return ST.view || 'all';
  }
  function setView(A, v) { ST.view = v; if (A && A.setFilter) A.setFilter('cview', [v]); }
  /* viewSwitch(host, A, current, onChange): appends the switch "All peers" / "Detailed, up to 6" to host and returns it.
     The choice is kept in ST.view and in the filter key cview (in the page address once cview is in PeersCore's MULTI). */
  function viewSwitch(host, A, current, onChange) {
    injectCss();
    const cur = current || currentView(A), n = (((A.filters && A.filters()) || {}).cmp || []).length, max = CMP(A);
    const btn = (v, label) => h('button', { type: 'button', 'aria-pressed': String(cur === v), 'data-view': v,
      onclick: () => { if (cur === v) return; setView(A, v); if (onChange) onChange(v); } }, label);
    const box = h('div', { class: 'pcm-switch', role: 'group', 'aria-label': 'Compare view' },
      btn('all', 'All peers'), btn('detail', 'Detailed comparison'));
    void n; void max;
    if (host) host.appendChild(box);
    return box;
  }

  // Taranis's YTD month: the benchmark period, else its last stored month
  function taranisMonthOf(A) {
    const D = A.data() || {}, T = A.taranis ? A.taranis() : {};
    return toMonth(D.bench && D.bench.period) || (T && T.months && T.months.length ? T.months[T.months.length - 1].period : null);
  }
  // 18 Dec 2026 (Peers integration): the analysis universe of Analytics (PeersPage.api.inUniverse: the Funds filters, each fund
  // once as the Overview counts it, and the Geography / Strategy groups); A.passes on pages without it
  const uni = (A) => (A.inUniverse || A.passes || (() => true));
  /* groupSelects(A, sel, redraw): Strategy group and Geography (the Overview's display groups; URL keys astrat / ageo, the same
     choice as Analytics), each option with its count over the universe with every other filter */
  function groupSelects(A, sel, redraw) {
    const OV = typeof window !== 'undefined' && window.PeersOverview; if (!OV || !A.inUniverse) return [];
    const D = A.data() || {}, f = A.filters() || {}, out = [];
    for (const [k, kind, label, all] of [['astrat', 'strat', 'Strategy group', 'All strategies'], ['ageo', 'geo', 'Geography', 'All geographies']]) {
      const keep = f[k]; f[k] = [];
      let pool; try { pool = (D.peers || []).filter(p => !isTaranisRec(p) && A.inUniverse(p)); } finally { f[k] = keep; }
      const opts = OV.facetOptions(pool, kind, keep || []);
      out.push(sel('pcm-' + k, label, [['', all + ' (' + pool.length + ')']].concat(opts.map(o => [o.key, (o.key === OV.NONE ? 'Not stated' : o.label + (o.kind === 'wi' ? ' (WI)' : '')) + ' (' + o.n + ')'])),
        (keep || [])[0] || '', (v) => { A.setFilter(k, v ? [v] : []); redraw(); }));
    }
    return out;
  }
  function bucketCounts(A) {
    const D = A.data() || {}, f = A.filters() || {}, keep = f.bucket, out = { all: 0, High: 0, Medium: 0, Low: 0, 'n/a': 0 };
    f.bucket = [];
    try { for (const p of D.peers || []) { if (isTaranisRec(p) || !uni(A)(p)) continue; out.all++; out[bucketKey(p.bucket)]++; } }
    finally { f.bucket = keep; }
    return out;
  }
  // the funds in the universe (no search, no same-month): the grey lines of the chart
  function universeIds(A) {
    const D = A.data() || {}, f = A.filters() || {};
    return allPeersRows(D.peers, {}, { passes: uni(A), ax: f.ax, buckets: f.bucket, style: f.style, aumOf: A.aumOf }).filter(r => !r.taranis).map(r => r.id);
  }
  function download(name, text) {
    const a = h('a', { href: URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' })), download: name });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* renderAllPeers(host, A, ctx): the "All peers" view. ctx: { onOpenDetail() } (optional: what "Open the detailed view" does;
     default: switch the view and redraw the Compare tab with A.openTab('compare')). */
  function renderAllPeers(host, A, ctx) {
    ctx = ctx || {};
    injectCss();
    const focusId = document.activeElement && host.contains(document.activeElement) ? document.activeElement.id : null;
    empty(host); host.classList.add('pcm-root');
    // 18 Dec 2026: every filter change redraws the chart below too (it drew the old bucket choice until the period changed)
    const redraw = () => { renderAllPeers(host, A, ctx); repaintLines(); };
    const D = A.data() || {}, f = A.filters() || {}, T = A.taranis ? A.taranis() : {}, tMonth = taranisMonthOf(A);
    const max = CMP(A), narrow = typeof matchMedia === 'function' && matchMedia('(max-width:640px)').matches;
    const setF = (k, v) => A.setFilter(k, v);
    const cmpIds = () => (A.filters() || {}).cmp || [];
    // the measurement period: the shared 'per' filter (the same choice as Analytics)
    const S = getStats(), bounds = monthBounds({ taranisMonths: T.months, months: D.months, latest: D.latest, benchPeriod: D.bench && D.bench.period });
    const win = periodFrom(f.per, bounds.latest, bounds.earliest, 'ytd'), pk = periodKeys(win);
    const getSeries = (id) => (id === 'taranis' ? T.months || [] : (D.months && D.months.get(id)) || []);
    if (PKEYS.includes(ST.sort.key) && !pk.includes(ST.sort.key)) ST.sort = { key: pk.length ? 'ptot' : 'ytd', dir: 'desc' };
    const setPeriod = (v) => { setF('per', v); ST.scroll = 0; redraw(); repaintLines(); };

    // filters (the Analytics keys: bucket, style, aum, ax)
    const cnts = bucketCounts(A), cur = f.bucket || [];
    const chip = (id, label, n, on, onclick, title) => h('button', { type: 'button', id, class: 'chip' + (on ? ' on' : ''), 'aria-pressed': String(on), title, onclick },
      label + ' ', h('span', { class: 'pz-n' }, String(n)));
    const chips = h('div', { class: 'pcm-chips', role: 'group', 'aria-label': 'TMS bucket' },
      chip('pcm-b-all', 'All peers', cnts.all, !cur.length, () => { setF('bucket', []); redraw(); }, 'Every classification'),
      BUCKETS.map(([k, l]) => { const on = cur.includes(k);
        return chip('pcm-b-' + (k === 'n/a' ? 'na' : k.toLowerCase()), l, cnts[k] || 0, on, () => { const x = new Set(A.filters().bucket || []); on ? x.delete(k) : x.add(k); setF('bucket', [...x]); redraw(); },
          (on ? 'Remove ' : 'Add ') + l + (on ? '' : ' (combine as many as you like)')); }));
    const sel = (id, label, opts, value, on) => { const s = h('select', { class: 'search', id, 'aria-label': label });
      for (const [v, t] of opts) s.appendChild(h('option', { value: v }, t)); s.value = value; s.addEventListener('change', () => on(s.value));
      return h('label', { class: 'field find-field', for: id }, h('span', { class: 'find-lab' }, label), s); };
    const styles = [...new Set((D.peers || []).map(p => p.style).filter(Boolean))].sort();
    const aumNow = f.ytd && (isNum(f.ytd.min) || isNum(f.ytd.max)) ? (isNum(f.ytd.min) ? f.ytd.min : '') + '..' + (isNum(f.ytd.max) ? f.ytd.max : '') : '';
    const same = h('input', { type: 'checkbox', id: 'pcm-same', disabled: !tMonth }); same.checked = !!(ST.same && tMonth);
    same.addEventListener('change', () => { ST.same = same.checked; refresh(); });
    const q = h('input', { class: 'search', type: 'search', id: 'pcm-q', placeholder: 'Search a fund or manager', 'aria-label': 'Search a fund or manager', 'aria-controls': 'pcm-scroll' });
    q.value = ST.q;
    q.addEventListener('input', () => { ST.q = q.value; refresh(); });
    const csvBtn = h('button', { type: 'button', class: 'btn btn-sm', id: 'pcm-csv', onclick: () => download('peers-vs-taranis' + (win ? '-' + win.from + '-to-' + win.to : '') + (ST.same && tMonth ? '-ytd-' + tMonth : '') + '.csv', toCsv(rows)) }, 'Export CSV');
    // the period selector (as Analytics' periodControl): presets, or a custom From / To stored as custom,YYYY-MM,YYYY-MM
    const perBox = h('div', { class: 'pcm-per', role: 'group', 'aria-label': 'Measurement period' });
    const list = S && bounds.latest ? S.presets(bounds.latest, bounds.earliest) : [], raw = arr(f.per), isCustom = raw[0] === 'custom';
    if (!list.length || !win) perBox.appendChild(h('p', { class: 'pcm-pcov' }, 'No month to measure from yet: the period columns are not shown.'));
    else {
      perBox.appendChild(sel('pcm-per', 'Measurement period (the same as Analytics)', list.map(p => [p.key, pLabel(p) + ' (' + spanOf(p) + ')']).concat([['custom', 'Custom period']]),
        isCustom ? 'custom' : win.key, (v) => setPeriod(v === 'custom' ? ['custom', win.from, bounds.latest] : [v])));
      if (isCustom) {
        const mk = (id, lab, v) => { const i = h('input', { class: 'search', type: 'month', id, value: v || '', min: bounds.earliest || '', max: bounds.latest || '' });
          i.addEventListener('change', () => setPeriod(['custom', document.getElementById('pcm-cf').value, document.getElementById('pcm-ct').value]));
          return h('label', { class: 'field find-field', for: id }, h('span', { class: 'find-lab' }, lab), i); };
        perBox.append(mk('pcm-cf', 'From', raw[1]), mk('pcm-ct', 'To', raw[2]));
        const c = S.customPeriod({ from: raw[1], to: raw[2] }, bounds.latest);
        if (!c.period) perBox.appendChild(h('p', { class: 'pcm-warn', role: 'alert' }, c.why + ' Showing YTD instead.'));
        else if (c.period.clamped) perBox.appendChild(h('p', { class: 'pcm-pcov' }, 'The end was moved to ' + monthLabel(bounds.latest) + ', the latest month with returns.'));
      }
      const tc = S.periodCoverage(getSeries('taranis'), win);
      const detail = S.coverageDetail ? S.coverageDetail(universeIds(A).map(getSeries), win) : S.periodAvailability(universeIds(A).map(getSeries), win);
      perBox.appendChild(coverageNote({ win, tc, detail, cls: 'pcm-pcov', onShorter: (to) => setPeriod(['custom', win.from, to]) }));
    }
    const frow = h('div', { class: 'pcm-frow' },
      sel('pcm-style', 'Style', [['', 'All styles']].concat(styles.map(x => [x, x])), (f.style || [])[0] || '', (v) => { setF('style', v ? [v] : []); redraw(); }),
      ...groupSelects(A, sel, redraw),
      sel('pcm-ytdr', 'YTD', YTD_RANGES.some(b => b[0] === aumNow) ? YTD_RANGES : YTD_RANGES.concat([[aumNow, 'Custom range (Funds tab)']]), aumNow, (v) => { const [a, b] = v.split('..'); setF('ytd', v ? { min: a ? Number(a) : null, max: b ? Number(b) : null } : { min: null, max: null }); redraw(); }),
      h('label', { class: 'field find-field pcm-q', for: 'pcm-q' }, h('span', { class: 'find-lab' }, 'Search'), q),
      h('label', { class: 'pcm-check', for: 'pcm-same' }, same, 'Same YTD month as Taranis only' + (tMonth ? ' (' + monthLabel(tMonth) + ')' : ' (Taranis\'s month unknown)')),
      csvBtn);
    const axN = (f.ax || []).length;
    const dirty = cur.length || (f.style || []).length || aumNow || axN || (f.ageo || []).length || (f.astrat || []).length;
    const meta = h('p', { class: 'pcm-meta', role: 'status' });
    const sum = h('p', { class: 'pcm-sum', id: 'pcm-sum', 'aria-live': 'polite' });
    host.appendChild(h('section', { class: 'card pcm-bar', 'aria-label': 'Peer universe' },
      h('div', { class: 'pa-fgroup' }, h('span', { class: 'find-lab' }, 'Categories (the same as Analytics)'), chips), perBox, frow,
      axN || dirty ? h('p', { class: 'pcm-meta' }, axN ? axN + ' fund' + (axN === 1 ? ' is' : 's are') + ' left out in Analytics and hidden here. ' : '',
        axN ? h('button', { type: 'button', class: 'btn btn-sm btn-quiet', onclick: () => { setF('ax', []); redraw(); } }, 'Include them again (also in Analytics)') : null,
        dirty ? h('button', { type: 'button', class: 'btn btn-sm btn-quiet', onclick: () => { setF('bucket', []); setF('style', []); setF('ytd', { min: null, max: null }); setF('ax', []); setF('ageo', []); setF('astrat', []); ST.q = ''; ST.same = false; redraw(); } }, 'Reset the filters') : null) : null));
    host.append(sum, meta);

    // ticked funds -> the detailed view
    const tick = h('div', { class: 'pcm-tick', 'aria-label': 'Funds ticked for the detailed view', role: 'group' });
    const openDetail = () => { if (ctx.onOpenDetail) return ctx.onOpenDetail(); setView(A, 'detail'); if (A.openTab) A.openTab('compare'); };
    const paintTick = () => {
      empty(tick); const ids = cmpIds();
      tick.append(...[h('span', null, 'Tick up to ' + max + ' funds for the detailed view: ', h('b', null, ids.length + ' of ' + max), ' ticked.'),
        ids.length ? h('button', { type: 'button', class: 'btn btn-sm', id: 'pcm-open-detail', onclick: openDetail }, 'Open the detailed view') : null,
        ids.length ? h('button', { type: 'button', class: 'btn btn-sm btn-quiet', id: 'pcm-clear', onclick: () => { setF('cmp', []); paintTick(); paintBody(); } }, 'Clear the ticks') : null].filter(Boolean));
    };
    paintTick(); host.appendChild(tick);

    // the table
    const cols = columnsFor(win).map(c => Object.assign(c, { w: (narrow && COLW_NARROW[c.k]) || COLW[c.k] }));
    const scroller = h('div', { class: 'pcm-scroll', id: 'pcm-scroll', role: 'region', 'aria-label': 'Every fund against Taranis (scrolls both ways)', tabindex: '0' });
    const table = h('table', { class: 'pcm-table' });
    const colgroup = h('colgroup', null, cols.map(c => h('col', { style: 'width:' + c.w + 'px' })));
    const thead = h('thead'), tbody = h('tbody');
    table.append(h('caption', { class: 'pcm-sr' }, 'Every fund with its figures over ' + spanOf(win) + ' (calculated C or reported R for exactly that period), its reported fixed-period figures (R), and the difference to Taranis in percentage points (the fund minus Taranis). Taranis is the first row.'), colgroup, thead, tbody);
    scroller.appendChild(table); host.appendChild(scroller);

    let rows = [], peerRows = [], lastRange = null;
    const paintHead = () => {
      empty(thead);
      thead.appendChild(h('tr', { 'aria-rowindex': '1' }, cols.map(c => {
        const on = ST.sort.key === c.k, dir = on ? ST.sort.dir : null;
        return h('th', { scope: 'col', class: c.k === 'name' ? 'pcm-fund' : c.k === 'bucket' ? 'pcm-bkh' : c.period ? 'pcm-ph' : null, 'aria-sort': on ? (dir === 'asc' ? 'ascending' : 'descending') : 'none' },
          h('button', { type: 'button', class: 'pcm-sort', id: 'pcm-s-' + c.k, title: 'Sort by ' + c.full + (on ? (dir === 'asc' ? ' (now lowest first)' : ' (now highest first)') : ''),
            onclick: () => { ST.sort = on ? { key: c.k, dir: dir === 'asc' ? 'desc' : 'asc' } : { key: c.k, dir: c.k === 'name' || c.k === 'bucket' ? 'asc' : 'desc' }; paintHead(); refresh(true); document.getElementById('pcm-s-' + c.k).focus(); } },
            c.l, h('span', { class: 'pcm-arrow', 'aria-hidden': 'true' }, on ? (dir === 'asc' ? '▲' : '▼') : '')));
      })));
    };
    const figCell = (r, k) => {
      const v = r[k], per = PKEYS.includes(k);
      if (!isNum(v)) return h('td', { title: r.why[k] || null }, h('span', { class: 'pcm-v pcm-na' }, per ? 'N/A' : 'n/a'),
        per && !r.taranis && r.why[k] ? h('span', { class: 'pcm-sr' }, ': ' + r.why[k]) : null);
      const text = k === 'aum' ? '$' + fmtAum(v) : k === 'pvol' ? (Number(v) * 100).toFixed(1) + '%' : fmtPct(v, 1);
      const kind = per && r.pkind ? r.pkind[k] : null;
      const month = k === 'ytd' ? h('small', { title: 'YTD to ' + monthLabel(r.ytdMonth) }, monthShort(r.ytdMonth))
        : kind ? h('abbr', { class: 'pcm-k', title: kind === 'c' ? 'Calculated here from the stored monthly returns' : 'Reported for exactly this period' }, kind === 'c' ? 'C' : 'R') : null;
      const d = r.diff[k], side = r.side[k];
      const sideWord = side === 'ahead' ? 'Taranis ahead' : side === 'behind' ? 'Taranis behind' : '';
      const diffEl = r.taranis ? null : isNum(d)
        ? h('span', { class: 'pcm-d' + (side ? ' ' + side : '') }, fmtDiff(k, d), sideWord ? h('span', { class: 'pcm-sr' }, ', ' + sideWord) : null)
        : h('span', { class: 'pcm-d' }, r.why[k] && k === 'ytd' ? 'other month' : '');
      const pt = per && r.ptitle && r.ptitle[k] ? r.ptitle[k] + '. ' : '';
      const title = r.taranis ? (per ? pt.slice(0, -2) || null : k === 'ytd' && tMonth ? 'Taranis YTD to ' + monthLabel(tMonth) : null)
        : isNum(d) ? pt + (k === 'aum' ? 'The fund minus Taranis: ' + fmtDiff(k, d).slice(1, -1) : 'The fund minus Taranis: ' + fmtDiff(k, d).slice(1, -1) + (sideWord ? '. ' + sideWord : ''))
          + (k === 'max_dd' ? '. Each drawdown covers its own period.' : '') : pt + (r.why[k] || '') || null;
      return h('td', { title }, h('span', { class: 'pcm-v' + (k !== 'aum' && k !== 'pvol' && v < 0 ? ' neg' : '') }, text, month), diffEl);
    };
    const rowEl = (r, i) => {
      const ids = cmpIds(), on = ids.includes(r.id);
      const box = r.taranis ? null : h('input', { type: 'checkbox', id: 'pcm-c-' + i, 'data-col': 'c', 'aria-label': 'Tick ' + r.name + ' for the detailed view' });
      if (box) { box.checked = on;
        box.addEventListener('change', () => {
          const now = cmpIds();
          if (box.checked && !now.includes(r.id)) {
            if (now.length >= max) { box.checked = false; say('The detailed view holds ' + max + ' funds: untick one first.', true); return; }
            setF('cmp', now.concat(r.id));
          } else if (!box.checked) setF('cmp', now.filter(x => x !== r.id));
          paintTick();
        }); }
      const name = r.taranis ? h('span', { class: 'pcm-open' }, 'Taranis')
        : h('button', { type: 'button', class: 'pcm-open', id: 'pcm-n-' + i, 'data-col': 'n', title: r.name, onclick: () => A.openDrawer && A.openDrawer(r.id) }, r.name);
      const cls = r.taranis ? 'pcm-t' : (i % 2 ? 'pcm-odd' : null);
      return h('tr', { class: cls, 'aria-rowindex': String(r.taranis ? 2 : i + 3), 'data-i': r.taranis ? null : String(i) },
        h('th', { scope: 'row', class: 'pcm-fund' }, h('div', { class: 'pcm-fcell' }, box, h('div', { class: 'pcm-ftext' }, name,
          r.taranis ? h('span', { class: 'pcm-mgr' }, 'Pinned · the benchmark') : r.manager ? h('span', { class: 'pcm-mgr', title: r.manager }, r.manager) : null))),
        h('td', { class: 'pcm-bk' }, r.taranis ? '—' : A.bucketChip ? A.bucketChip(r.bucket) : bucketLabel(r.bucket)),
        cols.slice(2).map(c => figCell(r, c.k)));
    };
    const bodyHeight = () => Math.max(ROW_H * 4, (scroller.clientHeight || 520) - HEAD_H - ROW_H);
    function paintBody(force) {
      const range = visibleRange({ scrollTop: scroller.scrollTop, height: bodyHeight(), rowHeight: ROW_H, total: peerRows.length, overscan: 8 });
      if (!force && lastRange && lastRange.start === range.start && lastRange.end === range.end) return;   // same window: nothing to redraw
      const a = document.activeElement, keep = a && tbody.contains(a) && a.id ? a.id : null;
      lastRange = range;
      empty(tbody);
      tbody.appendChild(rowEl(rows[0], -1));
      if (!peerRows.length) tbody.appendChild(h('tr', null, h('td', { colspan: String(cols.length), class: 'pcm-empty' }, 'No fund matches these filters' + (ST.q ? ' and "' + ST.q + '"' : '') + '.')));
      tbody.appendChild(h('tr', { class: 'pcm-pad', 'aria-hidden': 'true' }, h('td', { colspan: String(cols.length), style: 'height:' + range.padTop + 'px' })));
      for (let i = range.start; i < range.end; i++) tbody.appendChild(rowEl(peerRows[i], i));
      tbody.appendChild(h('tr', { class: 'pcm-pad', 'aria-hidden': 'true' }, h('td', { colspan: String(cols.length), style: 'height:' + range.padBottom + 'px' })));
      if (keep) { const e = document.getElementById(keep); if (e) e.focus({ preventScroll: true }); }
    }
    function refresh(keepScroll) {
      const all = allPeersRows(D.peers, T, { taranisMonth: tMonth, aumOf: A.aumOf, passes: uni(A), ax: f.ax, buckets: f.bucket, style: f.style, sameMonth: ST.same, q: ST.q, win, getSeries });
      rows = sortRows(all, ST.sort.key, ST.sort.dir); peerRows = rows.slice(1);
      table.setAttribute('aria-rowcount', String(rows.length + 1));
      const s = summary(rows, KEYS.includes(ST.sort.key) || pk.includes(ST.sort.key) ? ST.sort.key : pk.length ? 'ptot' : 'ytd');
      sum.textContent = s ? s.text : '';
      const total = allPeersRows(D.peers, T, { passes: (p) => A.passes(p) && (!A.isFundRep || A.isFundRep(p)) }).length - 1;
      empty(meta);
      meta.append(h('span', null, 'Showing ', h('b', null, String(peerRows.length)), ' of ' + total + ' funds, Taranis pinned at the top.'),
        h('span', null, '(± pp) = the fund minus Taranis; ', h('b', { style: 'color:var(--pcm-ahead)' }, 'teal'), ': Taranis ahead, ', h('b', { style: 'color:var(--pcm-behind)' }, 'gold'), ': Taranis behind.'));
      if (!keepScroll) scroller.scrollTop = 0;
      paintBody(true);
    }
    let raf = 0;
    scroller.addEventListener('scroll', () => { ST.scroll = scroller.scrollTop; if (raf) return; raf = requestAnimationFrame(() => { raf = 0; paintBody(false); }); });
    // arrows move between rows (same control), Home / End jump to the first / last fund; the window follows
    scroller.addEventListener('keydown', (e) => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const tr = e.target.closest && e.target.closest('tr[data-i]'); if (!tr || e.target.tagName === 'SELECT') return;
      const i = Number(tr.getAttribute('data-i')), col = e.target.getAttribute('data-col') || 'n';
      const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : peerRows.length - 1;
      if (to < 0 || to >= peerRows.length) return;
      e.preventDefault();
      scroller.scrollTop = scrollFor(to, scroller.scrollTop, bodyHeight(), ROW_H);
      paintBody(true);
      const t = document.getElementById('pcm-' + col + '-' + to); if (t) t.focus({ preventScroll: true });
    });
    paintHead(); refresh(true);
    if (ST.scroll) { scroller.scrollTop = ST.scroll; paintBody(true); }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => paintBody(true));   // the real height once laid out

    // the footnote (A.footnote when the page has it)
    const base = win ? allPeersRows(D.peers, T, { taranisMonth: tMonth, aumOf: A.aumOf, passes: uni(A), ax: f.ax, buckets: f.bucket, style: f.style, win, getSeries }) : [];
    const bp = base.slice(1), nC = bp.filter(r => r.pkind.ptot === 'c').length, nR = bp.filter(r => r.pkind.ptot === 'r').length, t0 = base[0];
    const pnotes = win ? ['Measurement period: ' + spanOf(win) + ' (' + nOf(win.months, 'month') + '), the same choice as Analytics. Return over it for ' + (nC + nR) + ' of ' + bp.length + ' peers: '
      + nC + ' calculated (C) from every stored month, ' + nR + ' reported for exactly this period (R), ' + (bp.length - nC - nR) + ' N/A (a missing month, or no reported figure for exactly this period; the reason is on the cell).',
    'Taranis over ' + spanOf(win) + ': ' + (isNum(t0.ptot) ? fmtPct(t0.ptot, /^Official YTD/.test(t0.ptitle.ptot || '') ? 1 : 2) + (t0.ptitle.ptot ? ', ' + t0.ptitle.ptot.charAt(0).toLowerCase() + t0.ptitle.ptot.slice(1) : '') : 'N/A (' + (t0.why.ptot || 'no figure') + ')') + '.',
    'Annualised from 12 months, volatility from 6; volatility and max drawdown over the period are calculated only. Differences and counts only compare figures for this same window.'] : [];
    const notes = pnotes.concat(['Columns marked (R) are reported figures for fixed periods, as stored: each fund\'s own source and date; nothing is estimated and a missing figure is never 0.',
      'YTD is compared only when it runs to the same month as Taranis\'s' + (tMonth ? ' (' + monthLabel(tMonth) + ')' : '') + '.',
      'Max drawdown: a smaller loss counts as ahead; Taranis\'s is ' + ((T.bases && T.bases.max_dd) || 'not stated') + ', the funds\' cover their own periods.',
      'YTD range filter: in percent, the same as the Funds tab\'s YTD range.']);
    // 18 Dec 2026: the method notes as a short list in small muted type (secondary to the table); nothing removed. The page's
    // footnote keeps the as-at date, the source and the fee notes behind its 'i'.
    host.appendChild(h('div', { class: 'pcm-foot pcm-method', role: 'note' }, h('p', { class: 'pcm-method-h' }, 'Method and notes'), h('ul', null, notes.map(n => h('li', null, n))),
      A.footnote ? A.footnote({ asAt: tMonth ? monthLabel(tMonth) : null, notes: [], source: 'Peers database (With Intelligence, TMS list, fund documents)', taranis: true }) : null));
    if (focusId) { const e = document.getElementById(focusId); if (e) e.focus(); }
    return host;
  }

  /* renderManyLines(host, A, ctx): the cumulative-return chart with every peer as a thin grey line, the peer median in bold,
     Taranis in orange and the ticked funds in colour. ctx: { win: { from, to } (default: Taranis's year to its last month),
     ids (default: the ticked funds), universeIds (default: the funds of the All peers filters) }. */
  function renderManyLines(host, A, ctx) {
    ctx = ctx || {};
    injectCss();
    const box = h('div', { class: 'pcm-root pcm-lines' });
    host.appendChild(box);
    ST.lines = { box, A, ctx };
    return paintLines(box, A, ctx);
  }
  // redraws the chart drawn by renderManyLines (after a period change in the All peers view)
  function repaintLines() { const L = ST.lines; if (L && L.box && L.box.isConnected) paintLines(L.box, L.A, L.ctx); }
  function paintLines(box, A, ctx) {
    empty(box);
    const D = A.data() || {}, T = A.taranis ? A.taranis() : {}, f = A.filters() || {};
    let win = ctx.win;
    if (!win) {   // the measurement period chosen in the All peers view / Analytics (filter 'per')
      const b = monthBounds({ taranisMonths: T.months, months: D.months, latest: D.latest, benchPeriod: D.bench && D.bench.period });
      win = periodFrom(f.per, b.latest, b.earliest, 'ytd');
    }
    if (!win || !getPerf() || !getStats()) { box.appendChild(h('p', { class: 'pcm-foot' }, 'No period to draw: no month with returns yet.')); return box; }
    const nameOf = (id) => (id === 'taranis' ? 'Taranis' : ((D.byId && D.byId.get(id)) || {}).name || id);
    const getSeries = (id) => (id === 'taranis' ? T.months || [] : (D.months && D.months.get(id)) || []);
    const uIds = ctx.universeIds || universeIds(A), baseIds = ctx.ids || f.cmp || [];
    // 18 Dec 2026: one fund can be highlighted without changing the universe (the grey lines, the median and the counts stay)
    if (ST.hl && !uIds.includes(ST.hl)) ST.hl = null;
    const data = manyLinesData({ from: win.from, to: win.to, ids: ST.hl && !baseIds.includes(ST.hl) ? baseIds.concat(ST.hl) : baseIds, universeIds: uIds, getSeries, nameOf });
    const S = getStats(), cov = S.coverageDetail ? S.coverageDetail(uIds.map(getSeries), win) : null;
    const drawable = data.peers.concat(data.highlight).filter(s => s.id !== 'taranis').sort((a, b) => String(a.label).localeCompare(String(b.label)));
    const pick = h('select', { class: 'search', id: 'pcm-hl', 'aria-label': 'Highlight a fund on the chart' }, h('option', { value: '' }, 'None (' + drawable.length + ' funds drawn)'),
      drawable.map(s => { const o = h('option', { value: s.id }, s.label); if (s.id === ST.hl) o.selected = true; return o; }));
    pick.addEventListener('change', () => { ST.hl = pick.value || null; paintLines(box, A, ctx); const p = document.getElementById('pcm-hl'); if (p) p.focus(); });
    box.appendChild(h('div', { class: 'pcm-lctl' }, h('label', { class: 'field find-field', for: 'pcm-hl' }, h('span', { class: 'find-lab' }, 'Highlight a fund'), pick),
      cov ? h('p', { class: 'pcm-lcov' }, h('b', null, data.peers.length + data.highlight.length), ' of ' + uIds.length + ' peers drawn (every month of ' + spanOf(win) + ')'
        + (cov.partial ? ' · ' + cov.partial + ' not drawn: incomplete monthly history' + (cov.stopsEarly.length ? ' (' + cov.stopsEarly.slice(0, 3).map(x => x.n + ' stop at ' + monthLabel(x.month)).join(', ') + (cov.otherGaps ? ', ' + cov.otherGaps + ' with a gap' : '') + ')' : '') : '')
        + (cov.none ? ' · ' + cov.none + ' without monthly returns' : '') + '.') : null));
    const span = monthLabel(win.from) + (win.from === win.to ? '' : ' to ' + monthLabel(win.to));
    const res = manyLinesChart({ periods: data.periods, peers: data.peers, highlight: data.highlight, median: data.median, taranis: data.taranis,
      title: 'Cumulative return, ' + span + ': Taranis and every peer', asOf: monthLabel(win.to),
      emptyText: 'Nothing to draw for ' + span + ': no fund has every month of the window.' });
    const note = 'Compounded month by month (C). Thin teal: each peer with every month of the window (' + data.peers.length + '); dashed dark line: the peer median; gold: Taranis; colours: the ticked or highlighted funds. Hover a line for the fund and its return. Click a line to open the fund.'
      + (data.left.length ? ' Not drawn: ' + data.left.map(([n, w]) => n + ' (' + w + ')').slice(0, 8).join('; ') + (data.left.length > 8 ? '; and ' + (data.left.length - 8) + ' more' : '') + '.' : '');
    const foot = { asAt: monthLabel(win.to), notes: ['Window: ' + span + ' (the measurement period above). A line needs every month of the window; missing months are never filled.',
      'The median needs at least 3 funds each month.', 'Taranis\'s line is compounded from its stored months (C); its official YTD (R) can differ slightly.'], source: 'Stored monthly returns', taranis: true };
    if (A.chartBox) box.appendChild(A.chartBox('Taranis and every peer', res, note, foot));
    else { const d = h('div'); d.innerHTML = res.svg; box.append(d, h('p', { class: 'pcm-foot' }, note)); }
    return box;
  }

  return { allPeersRows, sortRows, summary, toCsv, csvCell, CSV_COLUMNS, COLUMNS, KEYS, FIGS, AUM_BANDS, YTD_RANGES, visibleRange, scrollFor,
    manyLinesChart, manyLinesData, PKEYS, periodKeys, periodFigure, periodFigures, periodFrom, monthBounds, columnsFor, csvColumns, spanOf, fmtPct, fmtDiff, fmtAum, bucketKey, toMonth, monthLabel,
    currentView, setView, viewSwitch, renderAllPeers, renderManyLines, coverageNote, state: ST, CSS, ROW_H };
});
