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
  const COLUMNS = [['name', 'Fund'], ['bucket', 'Bucket'], ['nov', 'Nov'], ['sep_nov', 'Sep–Nov'], ['ytd', 'YTD'], ['r2025', '2025'],
    ['ann3y', '3Y ann.'], ['max_dd', 'Max DD'], ['aum', 'AUM']];
  const LABEL = { nov: 'November', sep_nov: 'Sep–Nov', ytd: 'YTD', r2025: '2025', ann3y: '3-year annualised', max_dd: 'maximum drawdown', aum: 'AUM' };
  const MEASURE = { nov: 'a November return', sep_nov: 'a Sep–Nov return', ytd: 'a YTD to the same month', r2025: 'a 2025 return',
    ann3y: 'a 3-year annualised return', max_dd: 'a maximum drawdown', aum: 'an AUM' };
  const AUM_BANDS = [['', 'Any size'], ['0..100', 'Under 100m'], ['100..500', '100m to 500m'], ['500..1000', '500m to 1bn'], ['1000..5000', '1bn to 5bn'], ['5000..', '5bn and more']];
  const BUCKETS = [['High', 'High'], ['Medium', 'Medium'], ['Low', 'Low'], ['n/a', 'Not classified']];
  const bucketKey = (b) => (b === 'High' || b === 'Medium' || b === 'Low' ? b : 'n/a');
  const bucketLabel = (b) => (bucketKey(b) === 'n/a' ? 'Not classified' : b);
  const isTaranisRec = (p) => /^taranis( sa| fund| capital)?$/i.test(String((p && p.name) || '').trim());
  const defaultAumOf = (p) => (isNum(p.aum_tms) ? Number(p.aum_tms) : isNum(p.aum_wi) ? Number(p.aum_wi) : null);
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
    const side = key === 'aum' || Math.abs(raw) < 1e-12 ? null : raw < 0 ? 'ahead' : 'behind';   // the fund below Taranis = Taranis ahead
    return { diff, side, why: null };
  }
  function bandOf(aum) {
    if (!aum) return null;
    if (typeof aum === 'string') { if (!aum.includes('..')) return null; const [a, b] = aum.split('..'); return { min: isNum(a) ? Number(a) : null, max: isNum(b) ? Number(b) : null }; }
    return { min: isNum(aum.min) ? Number(aum.min) : null, max: isNum(aum.max) ? Number(aum.max) : null };
  }
  const arr = (x) => (x === null || x === undefined || x === '' ? [] : Array.isArray(x) ? x : x instanceof Set ? [...x] : [x]);

  /* allPeersRows(peers, taranis, opts) -> [Taranis row, ...one row per fund that passes the filters]
     opts: taranisMonth ('YYYY-MM' of Taranis's YTD), aumOf(p), passes(p) (the page's own filter, optional),
           buckets | bucket ([] = all; 'n/a' = not classified), style (array or string), aum ({min,max} or '100..500'),
           ax (ids left out), sameMonth (keep only YTDs to Taranis's month), q (search in name and manager).
     Row: { id, name, manager, bucket, style, taranis, nov, sep_nov, ytd, ytdMonth, r2025, ann3y, max_dd, aum,
            diff: { key: pp | USD m | null }, side: { key: 'ahead' | 'behind' | null }, why: { key: reason when no diff } } */
  function allPeersRows(peers, taranis, opts) {
    const o = opts || {}, T = taranisOf(taranis, o), tMonth = T.ytdMonth, aumOf = o.aumOf || defaultAumOf;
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
  function summary(rows, key) {
    if (!KEYS.includes(key)) return null;
    const T = (rows || []).find(r => r && r.taranis) || {}, peers = (rows || []).filter(r => r && !r.taranis);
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
    }), [['AUM (USD m)', r => d2(r.aum)], ['AUM vs Taranis (USD m)', r => (r.taranis ? null : d2(r.diff.aum))]]);
  function csvCell(v) {
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",;\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(rows, columns) {
    const cols = columns || CSV_COLUMNS, Y = getYtd();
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
  const TARANIS = 'var(--pc-taranis, #D97706)';
  const SERIES = ['var(--chart-1, #0E7490)', 'var(--chart-5, #7C3AED)', 'var(--chart-4, #1E8A4C)', 'var(--chart-2, #C2620E)', 'var(--chart-6, #BE185D)', 'var(--chart-0, #475569)'];
  const INK = 'var(--ink, #10233A)', INK2 = 'var(--ink-2, #334155)', INK3 = 'var(--ink-3, #6B7280)', RULE = 'var(--rule, #CBD5E1)', GREY = 'var(--pcm-peer-line, #94A3B8)';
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
      + '<title>' + esc(title) + '</title><text x="' + PAD.l + '" y="20" font-size="14" font-weight="600" fill="' + INK + '">' + esc(title) + '</text>'
      + (o.asOf ? '<text x="' + (W - PAD.r) + '" y="20" font-size="11" text-anchor="end" fill="' + INK3 + '">As of ' + esc(o.asOf) + '</text>' : '') + body + '</svg>';
    if (!periods.length || (!peers.length && !hl.length && !med && !tar)) {
      return { svg: frame(110, '<text x="' + PAD.l + '" y="' + (PAD.t + 30) + '" font-size="12.5" fill="' + INK2 + '">' + esc(o.emptyText || 'Nothing to draw: no fund has every month of this window.') + '</text>'), plotted: 0, dropped, peers: 0 };
    }
    const all = peers.concat(hl, med ? [med] : [], tar ? [tar] : []);
    const vals = all.flatMap(s => s.points.filter(p => isNum(p.value)).map(p => Number(p.value))).concat(0);
    let lo = Math.min(...vals), hi = Math.max(...vals); if (lo === hi) { lo -= 0.01; hi += 0.01; }
    const tk = niceTicks(lo - (hi - lo) * 0.04, hi + (hi - lo) * 0.06, 5), y0 = tk[0], y1 = tk[tk.length - 1];
    const legend = [{ kind: 'peer', label: 'Peers (' + peers.length + ')' }].concat(med ? [{ kind: 'median', label: med.label || 'Peer median' }] : [],
      tar ? [{ kind: 'taranis', label: tar.label || 'Taranis' }] : [], hl.map((s, i) => ({ kind: 'hl', label: s.label, colour: s.colour || SERIES[i % SERIES.length], id: s.id })));
    const legW = (it) => 34 + Math.min(36, String(it.label).length) * 6.2;
    const legRows = []; let row = [], used = 0;
    for (const it of legend) { if (row.length && used + legW(it) > W - PAD.l - PAD.r) { legRows.push(row); row = []; used = 0; } row.push(it); used += legW(it) + 10; }
    if (row.length) legRows.push(row);
    const plotH = 260, top = PAD.t + 6, bottom = top + plotH, h = bottom + 30 + legRows.length * 18 + 10;
    const L = PAD.l, R = W - PAD.r, n = periods.length, idx = new Map(periods.map((p, i) => [p, i]));
    const X = (i) => (n === 1 ? (L + R) / 2 : L + i * (R - L) / (n - 1)), Y = (v) => bottom - ((v - y0) / (y1 - y0 || 1)) * plotH;
    let body = '';
    for (const t of tk) body += '<line x1="' + L + '" x2="' + R + '" y1="' + Y(t).toFixed(1) + '" y2="' + Y(t).toFixed(1) + '" stroke="' + RULE + '" stroke-width="' + (t === 0 ? 1.4 : 0.6) + '"' + (t === 0 ? '' : ' stroke-dasharray="2 3"') + '/>'
      + '<text x="' + (L - 6) + '" y="' + (Y(t) + 3).toFixed(1) + '" font-size="10" text-anchor="end" fill="' + INK3 + '">' + (t === 0 ? '0%' : fmtPct(t, Math.abs(t) < 0.1 && Math.round(t * 100) !== t * 100 ? 1 : 0)) + '</text>';
    const step = Math.max(1, Math.ceil(n / 8));
    periods.forEach((p, i) => { if (i % step === 0 || i === n - 1) body += '<text x="' + X(i).toFixed(1) + '" y="' + (bottom + 16) + '" font-size="10" text-anchor="middle" fill="' + INK3 + '">' + esc(monthShort(p)) + '</text>'; });
    const path = (s) => { let d = '', pen = false;
      const at = new Map(s.points.filter(p => isNum(p.value)).map(p => [p.period, Number(p.value)]));
      periods.forEach((p, i) => { if (at.has(p)) { d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(at.get(p)).toFixed(1) + ' '; pen = true; } else pen = false; });
      return d.trim(); };
    const last = (s) => { const pts = s.points.filter(p => isNum(p.value) && idx.has(p.period)); return pts.length ? pts[pts.length - 1] : null; };
    const tip = (s) => { const e = last(s); return s.label + (e ? ', ' + monthLabel(e.period) + ': ' + fmtPct(e.value) : ''); };
    body += '<g class="pcm-peers" fill="none" stroke="' + GREY + '" stroke-width="1" stroke-opacity="0.38" stroke-linejoin="round">';
    for (const s of peers) body += '<path class="pc-mark" data-peer="' + esc(s.id) + '" d="' + path(s) + '"><title>' + esc(tip(s)) + '</title></path>';
    body += '</g>';
    if (med) body += '<g class="pcm-median"><path d="' + path(med) + '" fill="none" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/><title>' + esc(tip(med)) + '</title></g>';
    hl.forEach((s, i) => { body += '<g class="pc-mark" data-peer="' + esc(s.id) + '"><path d="' + path(s) + '" fill="none" stroke="' + (s.colour || SERIES[i % SERIES.length]) + '" stroke-width="2.2" stroke-linejoin="round"/><title>' + esc(tip(s)) + '</title></g>'; });
    if (tar) body += '<g class="pc-mark pc-taranis"><path d="' + path(tar) + '" fill="none" stroke="' + TARANIS + '" stroke-width="3.4" stroke-linejoin="round"/><title>' + esc(tip(tar)) + '</title></g>';
    legRows.forEach((r, ri) => {
      let x = L; const y = bottom + 34 + ri * 18;
      for (const it of r) {
        const st = it.kind === 'peer' ? 'stroke="' + GREY + '" stroke-width="1.5" stroke-opacity="0.7"' : it.kind === 'median' ? 'stroke="' + INK + '" stroke-width="3"'
          : it.kind === 'taranis' ? 'stroke="' + TARANIS + '" stroke-width="3.4"' : 'stroke="' + it.colour + '" stroke-width="2.2"';
        body += '<g' + (it.id ? ' class="pc-mark" data-peer="' + esc(it.id) + '"' : '') + '><line x1="' + x + '" x2="' + (x + 22) + '" y1="' + (y - 4) + '" y2="' + (y - 4) + '" ' + st + '/>'
          + '<text x="' + (x + 28) + '" y="' + y + '" font-size="10.5" fill="' + INK2 + '"' + (it.kind === 'taranis' || it.kind === 'median' ? ' font-weight="700"' : '') + '>' + esc(String(it.label).slice(0, 36)) + '</text></g>';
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
    const median = m.path ? { id: 'peer-median', label: 'Peer median (' + m.funds + ' funds)', points: m.path } : null;
    if (!median) left.push(['Peer median', m.why]);
    return { periods: S.monthsBetween(o.from, o.to), peers, highlight, median, taranis, left };
  }

  // ---- browser ------------------------------------------------------------------------------------------------------------
  const ST = { sort: { key: 'ytd', dir: 'desc' }, q: '', same: false, view: null, scroll: 0 };
  const ROW_H = 44, HEAD_H = 40;
  const CSS = '.pcm-root{--pcm-ahead:#15803D;--pcm-behind:#B91C1C;--pcm-t:color-mix(in srgb,#D97706 12%,var(--card,#fff));--pcm-zebra:color-mix(in srgb,var(--ink-2,#334155) 4%,var(--card,#fff));--pcm-head:color-mix(in srgb,var(--ink-2,#334155) 11%,var(--card,#fff));--pcm-peer-line:#94A3B8;display:flex;flex-direction:column;gap:10px;min-width:0;color:var(--ink)}'
    + '@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .pcm-root{--pcm-ahead:#4ADE80;--pcm-behind:#F87171;--pcm-peer-line:#64748B}}'
    + '[data-theme="dark"] .pcm-root{--pcm-ahead:#4ADE80;--pcm-behind:#F87171;--pcm-peer-line:#64748B}'
    + '.pcm-switch{display:inline-flex;border:1px solid var(--rule);border-radius:9px;padding:3px;gap:2px;background:var(--card);margin:0 0 10px;max-width:100%}'
    + '.pcm-switch button{border:0;background:transparent;border-radius:7px;padding:7px 12px;font:inherit;font-size:13px;color:var(--ink-2);cursor:pointer;white-space:nowrap}'
    + '.pcm-switch button[aria-pressed="true"]{background:color-mix(in srgb,var(--ink-2) 14%,var(--card));color:var(--ink);font-weight:650}'
    + '.pcm-switch button:focus-visible,.pcm-root button:focus-visible,.pcm-root input:focus-visible,.pcm-root select:focus-visible,.pcm-scroll:focus-visible{outline:2px solid var(--accent,#00657B);outline-offset:1px}'
    + '.pcm-bar{display:flex;flex-direction:column;gap:8px}.pcm-chips{display:flex;flex-wrap:wrap;gap:6px}.pcm-frow{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:flex-end}'
    + '.pcm-frow .search{min-width:0}.pcm-q{flex:1 1 200px;max-width:340px}.pcm-check{display:inline-flex;gap:6px;align-items:center;font-size:13px;white-space:normal}'
    + '.pcm-sum{margin:0;font-size:14px;font-weight:600;color:var(--ink)}.pcm-meta{margin:0;font-size:12.5px;color:var(--ink-3);display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center}'
    + '.pcm-tick{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;font-size:13px;padding:8px 10px;border:1px dashed var(--rule);border-radius:9px}'
    + '.pcm-scroll{position:relative;height:min(70vh,560px);overflow:auto;border:1px solid var(--rule);border-radius:10px;background:var(--card);-webkit-overflow-scrolling:touch}'
    + '.pcm-table{border-collapse:separate;border-spacing:0;table-layout:fixed;width:max-content;min-width:100%;font-size:13px;color:var(--ink)}'
    + '.pcm-table th,.pcm-table td{box-sizing:border-box;height:' + ROW_H + 'px;padding:3px 8px;border-bottom:1px solid color-mix(in srgb,var(--rule) 80%,var(--card));white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:right;vertical-align:middle;background:var(--card)}'
    + '.pcm-table thead th{position:sticky;top:0;z-index:3;height:' + HEAD_H + 'px;background:var(--pcm-head);font-size:12px;font-weight:650;border-bottom:1px solid color-mix(in srgb,var(--ink-2) 32%,var(--card))}'
    + '.pcm-table .pcm-fund{position:sticky;left:0;z-index:1;text-align:left;box-shadow:1px 0 0 var(--rule)}.pcm-table thead th.pcm-fund{z-index:5}'
    + '.pcm-table td.pcm-bk{text-align:left}.pcm-table thead th.pcm-bkh{text-align:left}'
    + '.pcm-table tr.pcm-t>*{position:sticky;top:' + HEAD_H + 'px;z-index:2;background:var(--pcm-t);font-weight:650;border-bottom:2px solid color-mix(in srgb,#D97706 45%,var(--card))}.pcm-table tr.pcm-t>.pcm-fund{z-index:4}'
    + '.pcm-table tr.pcm-odd>*{background:var(--pcm-zebra)}.pcm-table tbody tr:not(.pcm-t):not(.pcm-pad):hover>*{background:color-mix(in srgb,var(--ink-2) 9%,var(--card))}'
    + '.pcm-table tr.pcm-pad>td{height:auto;padding:0;border:0;background:transparent}'
    + '.pcm-sort{all:unset;cursor:pointer;display:inline-flex;gap:4px;align-items:center;color:var(--ink)}.pcm-sort:focus-visible{outline:2px solid var(--accent,#00657B)}.pcm-arrow{font-size:10px;color:var(--ink-3);min-width:8px}'
    + '.pcm-fcell{display:flex;gap:6px;align-items:center;min-width:0}.pcm-fcell input{flex:none;margin:0;width:16px;height:16px}.pcm-ftext{display:flex;flex-direction:column;min-width:0;line-height:1.2}'
    + '.pcm-open{all:unset;cursor:pointer;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink)}.pcm-open:hover{text-decoration:underline}.pcm-open:focus-visible{outline:2px solid var(--accent,#00657B)}'
    + '.pcm-mgr{font-size:11px;color:var(--ink-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '.pcm-v{display:block;font-variant-numeric:tabular-nums;font-weight:500;line-height:1.2}.pcm-v.neg{color:var(--bad,#A6402E)}.pcm-na{color:var(--ink-3);font-style:italic;font-weight:400}'
    + '.pcm-v small{font-size:10.5px;color:var(--ink-3);font-weight:400;margin-left:3px}'
    + '.pcm-d{display:block;font-size:11px;line-height:1.2;font-variant-numeric:tabular-nums;color:var(--ink-3)}.pcm-d.ahead{color:var(--pcm-ahead);font-weight:600}.pcm-d.behind{color:var(--pcm-behind);font-weight:600}'
    + '.pcm-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}'
    + '.pcm-foot{font-size:12px;color:var(--ink-3);margin:0;line-height:1.45}.pcm-empty{padding:18px;text-align:left;color:var(--ink-3)}'
    + '@media (max-width:640px){.pcm-scroll{height:min(64vh,520px)}.pcm-table{font-size:12.5px}.pcm-switch{display:flex}.pcm-switch button{flex:1 1 0;padding:7px 8px}.pcm-q{max-width:none;flex-basis:100%}}';
  const COLW = { name: 230, bucket: 112, nov: 92, sep_nov: 92, ytd: 112, r2025: 92, ann3y: 92, max_dd: 92, aum: 96 };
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
      btn('all', 'All peers'), btn('detail', 'Detailed, up to ' + max + (n ? ' (' + n + ')' : '')));
    if (host) host.appendChild(box);
    return box;
  }

  // Taranis's YTD month: the benchmark period, else its last stored month
  function taranisMonthOf(A) {
    const D = A.data() || {}, T = A.taranis ? A.taranis() : {};
    return toMonth(D.bench && D.bench.period) || (T && T.months && T.months.length ? T.months[T.months.length - 1].period : null);
  }
  function bucketCounts(A) {
    const D = A.data() || {}, f = A.filters() || {}, keep = f.bucket, out = { all: 0, High: 0, Medium: 0, Low: 0, 'n/a': 0 };
    f.bucket = [];
    try { for (const p of D.peers || []) { if (isTaranisRec(p) || (A.passes && !A.passes(p))) continue; out.all++; out[bucketKey(p.bucket)]++; } }
    finally { f.bucket = keep; }
    return out;
  }
  // the funds in the universe (no search, no same-month): the grey lines of the chart
  function universeIds(A) {
    const D = A.data() || {}, f = A.filters() || {};
    return allPeersRows(D.peers, {}, { passes: A.passes, ax: f.ax, buckets: f.bucket, style: f.style, aum: f.aum, aumOf: A.aumOf }).filter(r => !r.taranis).map(r => r.id);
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
    const redraw = () => renderAllPeers(host, A, ctx);
    const D = A.data() || {}, f = A.filters() || {}, T = A.taranis ? A.taranis() : {}, tMonth = taranisMonthOf(A);
    const max = CMP(A), narrow = typeof matchMedia === 'function' && matchMedia('(max-width:640px)').matches;
    const setF = (k, v) => A.setFilter(k, v);
    const cmpIds = () => (A.filters() || {}).cmp || [];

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
    const aumNow = f.aum && (isNum(f.aum.min) || isNum(f.aum.max)) ? (isNum(f.aum.min) ? f.aum.min : '') + '..' + (isNum(f.aum.max) ? f.aum.max : '') : '';
    const same = h('input', { type: 'checkbox', id: 'pcm-same', disabled: !tMonth }); same.checked = !!(ST.same && tMonth);
    same.addEventListener('change', () => { ST.same = same.checked; refresh(); });
    const q = h('input', { class: 'search', type: 'search', id: 'pcm-q', placeholder: 'Search a fund or manager', 'aria-label': 'Search a fund or manager', 'aria-controls': 'pcm-scroll' });
    q.value = ST.q;
    q.addEventListener('input', () => { ST.q = q.value; refresh(); });
    const csvBtn = h('button', { type: 'button', class: 'btn btn-sm', id: 'pcm-csv', onclick: () => download('peers-vs-taranis' + (ST.same && tMonth ? '-' + tMonth : '') + '.csv', toCsv(rows)) }, 'Export CSV');
    const frow = h('div', { class: 'pcm-frow' },
      sel('pcm-style', 'Strategy', [['', 'All strategies']].concat(styles.map(x => [x, x])), (f.style || [])[0] || '', (v) => { setF('style', v ? [v] : []); redraw(); }),
      sel('pcm-aum', 'AUM', AUM_BANDS, AUM_BANDS.some(b => b[0] === aumNow) ? aumNow : '', (v) => { const [a, b] = v.split('..'); setF('aum', v ? { min: a ? Number(a) : null, max: b ? Number(b) : null } : { min: null, max: null }); redraw(); }),
      h('label', { class: 'field find-field pcm-q', for: 'pcm-q' }, h('span', { class: 'find-lab' }, 'Search'), q),
      h('label', { class: 'pcm-check', for: 'pcm-same' }, same, 'Same YTD month as Taranis only' + (tMonth ? ' (' + monthLabel(tMonth) + ')' : ' (Taranis\'s month unknown)')),
      csvBtn);
    const axN = (f.ax || []).length;
    const dirty = cur.length || (f.style || []).length || aumNow || axN;
    const meta = h('p', { class: 'pcm-meta', role: 'status' });
    const sum = h('p', { class: 'pcm-sum', id: 'pcm-sum', 'aria-live': 'polite' });
    host.appendChild(h('section', { class: 'card pcm-bar', 'aria-label': 'Peer universe' },
      h('div', { class: 'pa-fgroup' }, h('span', { class: 'find-lab' }, 'Categories (the same as Analytics)'), chips), frow,
      axN || dirty ? h('p', { class: 'pcm-meta' }, axN ? axN + ' fund' + (axN === 1 ? ' is' : 's are') + ' left out in Analytics and hidden here. ' : '',
        axN ? h('button', { type: 'button', class: 'btn btn-sm btn-quiet', onclick: () => { setF('ax', []); redraw(); } }, 'Include them again (also in Analytics)') : null,
        dirty ? h('button', { type: 'button', class: 'btn btn-sm btn-quiet', onclick: () => { setF('bucket', []); setF('style', []); setF('aum', { min: null, max: null }); setF('ax', []); ST.q = ''; ST.same = false; redraw(); } }, 'Reset the filters') : null) : null));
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
    const cols = COLUMNS.map(([k, l]) => ({ k, l, w: (narrow && COLW_NARROW[k]) || COLW[k] }));
    const scroller = h('div', { class: 'pcm-scroll', id: 'pcm-scroll', role: 'region', 'aria-label': 'Every fund against Taranis (scrolls both ways)', tabindex: '0' });
    const table = h('table', { class: 'pcm-table' });
    const colgroup = h('colgroup', null, cols.map(c => h('col', { style: 'width:' + c.w + 'px' })));
    const thead = h('thead'), tbody = h('tbody');
    table.append(h('caption', { class: 'pcm-sr' }, 'Every fund with its reported figures and the difference to Taranis in percentage points (the fund minus Taranis). Taranis is the first row.'), colgroup, thead, tbody);
    scroller.appendChild(table); host.appendChild(scroller);

    let rows = [], peerRows = [], lastRange = null;
    const paintHead = () => {
      empty(thead);
      thead.appendChild(h('tr', { 'aria-rowindex': '1' }, cols.map(c => {
        const on = ST.sort.key === c.k, dir = on ? ST.sort.dir : null;
        return h('th', { scope: 'col', class: c.k === 'name' ? 'pcm-fund' : c.k === 'bucket' ? 'pcm-bkh' : null, 'aria-sort': on ? (dir === 'asc' ? 'ascending' : 'descending') : 'none' },
          h('button', { type: 'button', class: 'pcm-sort', id: 'pcm-s-' + c.k, title: 'Sort by ' + c.l + (on ? (dir === 'asc' ? ' (now lowest first)' : ' (now highest first)') : ''),
            onclick: () => { ST.sort = on ? { key: c.k, dir: dir === 'asc' ? 'desc' : 'asc' } : { key: c.k, dir: c.k === 'name' || c.k === 'bucket' ? 'asc' : 'desc' }; paintHead(); refresh(true); document.getElementById('pcm-s-' + c.k).focus(); } },
            c.l, h('span', { class: 'pcm-arrow', 'aria-hidden': 'true' }, on ? (dir === 'asc' ? '▲' : '▼') : '')));
      })));
    };
    const figCell = (r, k) => {
      const v = r[k];
      if (!isNum(v)) return h('td', { title: r.why[k] || null }, h('span', { class: 'pcm-v pcm-na' }, 'n/a'));
      const text = k === 'aum' ? '$' + fmtAum(v) : fmtPct(v, 1);
      const month = k === 'ytd' ? h('small', { title: 'YTD to ' + monthLabel(r.ytdMonth) }, monthShort(r.ytdMonth)) : null;
      const d = r.diff[k], side = r.side[k];
      const sideWord = side === 'ahead' ? 'Taranis ahead' : side === 'behind' ? 'Taranis behind' : '';
      const diffEl = r.taranis ? null : isNum(d)
        ? h('span', { class: 'pcm-d' + (side ? ' ' + side : '') }, fmtDiff(k, d), sideWord ? h('span', { class: 'pcm-sr' }, ', ' + sideWord) : null)
        : h('span', { class: 'pcm-d' }, r.why[k] && k === 'ytd' ? 'other month' : '');
      const title = r.taranis ? (k === 'ytd' && tMonth ? 'Taranis YTD to ' + monthLabel(tMonth) : null)
        : isNum(d) ? (k === 'aum' ? 'The fund minus Taranis: ' + fmtDiff(k, d).slice(1, -1) : 'The fund minus Taranis: ' + fmtDiff(k, d).slice(1, -1) + (sideWord ? '. ' + sideWord : ''))
          + (k === 'max_dd' ? '. Each drawdown covers its own period.' : '') : r.why[k] || null;
      return h('td', { title }, h('span', { class: 'pcm-v' + (k !== 'aum' && v < 0 ? ' neg' : '') }, text, month), diffEl);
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
        FIGS.map(k => figCell(r, k)), figCell(r, 'aum'));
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
      const all = allPeersRows(D.peers, T, { taranisMonth: tMonth, aumOf: A.aumOf, passes: A.passes, ax: f.ax, buckets: f.bucket, style: f.style, aum: f.aum, sameMonth: ST.same, q: ST.q });
      rows = sortRows(all, ST.sort.key, ST.sort.dir); peerRows = rows.slice(1);
      table.setAttribute('aria-rowcount', String(rows.length + 1));
      const s = summary(rows, KEYS.includes(ST.sort.key) ? ST.sort.key : 'ytd');
      sum.textContent = s ? s.text : '';
      const total = allPeersRows(D.peers, T, { passes: A.passes }).length - 1;
      empty(meta);
      meta.append(h('span', null, 'Showing ', h('b', null, String(peerRows.length)), ' of ' + total + ' funds, Taranis pinned at the top.'),
        h('span', null, '(± pp) = the fund minus Taranis; ', h('b', { style: 'color:var(--pcm-ahead)' }, 'green'), ': Taranis ahead, ', h('b', { style: 'color:var(--pcm-behind)' }, 'red'), ': Taranis behind.'));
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
    const notes = ['Reported figures as stored (R): each fund\'s own source and date; nothing is estimated and a missing figure is never 0.',
      'YTD is compared only when it runs to the same month as Taranis\'s' + (tMonth ? ' (' + monthLabel(tMonth) + ')' : '') + '.',
      'Max drawdown: a smaller loss counts as ahead; Taranis\'s is ' + ((T.bases && T.bases.max_dd) || 'not stated') + ', the funds\' cover their own periods.',
      'AUM: TMS figure when there is one, else With Intelligence; no colour.'];
    if (A.footnote) host.appendChild(A.footnote({ asAt: tMonth ? monthLabel(tMonth) : null, notes, source: 'Peers database (With Intelligence, TMS list, fund documents)', taranis: true }));
    else host.appendChild(h('p', { class: 'pcm-foot' }, notes.join(' ')));
    if (focusId) { const e = document.getElementById(focusId); if (e) e.focus(); }
    return host;
  }

  /* renderManyLines(host, A, ctx): the cumulative-return chart with every peer as a thin grey line, the peer median in bold,
     Taranis in orange and the ticked funds in colour. ctx: { win: { from, to } (default: Taranis's year to its last month),
     ids (default: the ticked funds), universeIds (default: the funds of the All peers filters) }. */
  function renderManyLines(host, A, ctx) {
    ctx = ctx || {};
    injectCss();
    const D = A.data() || {}, T = A.taranis ? A.taranis() : {}, f = A.filters() || {};
    let win = ctx.win;
    if (!win) {
      const tm = T.months && T.months.length ? T.months[T.months.length - 1].period : taranisMonthOf(A);
      win = tm ? { from: tm.slice(0, 4) + '-01', to: tm } : null;
    }
    const box = h('div', { class: 'pcm-root pcm-lines' });
    host.appendChild(box);
    if (!win || !getPerf() || !getStats()) { box.appendChild(h('p', { class: 'pcm-foot' }, 'No period to draw: Taranis has no stored months.')); return box; }
    const nameOf = (id) => (id === 'taranis' ? 'Taranis' : ((D.byId && D.byId.get(id)) || {}).name || id);
    const getSeries = (id) => (id === 'taranis' ? T.months || [] : (D.months && D.months.get(id)) || []);
    const data = manyLinesData({ from: win.from, to: win.to, ids: ctx.ids || f.cmp || [], universeIds: ctx.universeIds || universeIds(A), getSeries, nameOf });
    const span = monthLabel(win.from) + (win.from === win.to ? '' : ' to ' + monthLabel(win.to));
    const res = manyLinesChart({ periods: data.periods, peers: data.peers, highlight: data.highlight, median: data.median, taranis: data.taranis,
      title: 'Cumulative return, ' + span + ': Taranis and every peer', asOf: monthLabel(win.to),
      emptyText: 'Nothing to draw for ' + span + ': no fund has every month of the window.' });
    const note = 'Compounded month by month (C). Grey: each peer with every month of the window (' + data.peers.length + '); bold: the peer median; orange: Taranis; colours: the ticked funds. Click a line to open the fund.'
      + (data.left.length ? ' Not drawn: ' + data.left.map(([n, w]) => n + ' (' + w + ')').slice(0, 8).join('; ') + (data.left.length > 8 ? '; and ' + (data.left.length - 8) + ' more' : '') + '.' : '');
    const foot = { asAt: monthLabel(win.to), notes: ['A line needs every month of the window; missing months are never filled.', 'The median needs at least 3 funds each month.'], source: 'Stored monthly returns', taranis: true };
    if (A.chartBox) box.appendChild(A.chartBox('Taranis and every peer', res, note, foot));
    else { const d = h('div'); d.innerHTML = res.svg; box.append(d, h('p', { class: 'pcm-foot' }, note)); }
    return box;
  }

  return { allPeersRows, sortRows, summary, toCsv, csvCell, CSV_COLUMNS, COLUMNS, KEYS, FIGS, AUM_BANDS, visibleRange, scrollFor,
    manyLinesChart, manyLinesData, fmtPct, fmtDiff, fmtAum, bucketKey, toMonth, monthLabel,
    currentView, setView, viewSwitch, renderAllPeers, renderManyLines, state: ST, CSS, ROW_H };
});
