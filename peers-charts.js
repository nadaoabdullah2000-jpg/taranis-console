/* Taranis's Peers: charts (14 Dec 2026). Small SVG charts with no library: the user chose in-house SVG over a chart library.
   Each builder returns { svg, plotted, dropped }: svg is markup, so the same code runs in the console and in the tests.
   Rules: nulls are dropped and counted, never plotted as 0; Taranis is a highlighted mark; every mark carries data-peer
   (the fund's id) so a click opens its drawer; every chart has a title, axis units and an "as of" line.
   Colours come from CSS variables, so light and dark themes both work. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.PeersCharts = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const W = 720, PAD = { l: 64, r: 16, t: 40, b: 56 };
  const isNum = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const pct = (v) => (v > 0 ? '+' : '') + (v * 100).toFixed(1) + '%';
  const BUCKET_COLOURS = { High: 'var(--chart-1, #0E7490)', Medium: 'var(--chart-2, #C2620E)', Low: 'var(--chart-3, #6B7280)' };

  function frame(h, title, asOf, body, xLabel, yLabel) {
    return '<svg xmlns="http://www.w3.org/2000/svg" class="pc-svg" viewBox="0 0 ' + W + ' ' + h + '" role="img" aria-label="' + esc(title) + '">'
      + '<title>' + esc(title) + '</title>'
      + '<text class="pc-title" x="' + PAD.l + '" y="20" font-size="14" font-weight="600" fill="var(--ink, #10233A)">' + esc(title) + '</text>'
      + (asOf ? '<text class="pc-asof" x="' + (W - PAD.r) + '" y="20" font-size="11" text-anchor="end" fill="var(--ink-3, #6B7280)">As of ' + esc(asOf) + '</text>' : '')
      + body
      + (xLabel ? '<text x="' + ((W + PAD.l - PAD.r) / 2) + '" y="' + (h - 8) + '" font-size="11" text-anchor="middle" fill="var(--ink-3, #6B7280)">' + esc(xLabel) + '</text>' : '')
      + (yLabel ? '<text transform="rotate(-90)" x="' + (-h / 2) + '" y="14" font-size="11" text-anchor="middle" fill="var(--ink-3, #6B7280)">' + esc(yLabel) + '</text>' : '')
      + '</svg>';
  }
  function scale(min, max, a, b) { const d = max - min || 1; return (v) => a + ((v - min) / d) * (b - a); }
  function niceRange(vals, zero) {
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    if (lo === hi) { lo -= 0.01; hi += 0.01; }
    const pad = (hi - lo) * 0.05; return [lo - pad, hi + pad];
  }
  function ticks(lo, hi, n) { const out = []; for (let i = 0; i <= n; i++) out.push(lo + (hi - lo) * i / n); return out; }
  // Round steps (1, 2, 2.5 or 5 times a power of ten) covering lo..hi with about n intervals: axes read 0%, 10%, 20%.
  function niceTicks(lo, hi, n) {
    const raw = (hi - lo) / (n || 4), p = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= raw * 0.8) || raw;
    const a = Math.floor(lo / step + 1e-9) * step, b = Math.ceil(hi / step - 1e-9) * step, out = [];
    for (let i = 0, n2 = Math.round((b - a) / step); i <= n2; i++) { const v = Number((a + i * step).toFixed(10)); out.push(v === 0 ? 0 : v); }
    return out;
  }

  // 1. Ranked bars: one bar per fund, Taranis highlighted, group median as a dashed line.
  function rankedBars(o) {
    const rows = o.rows.filter(r => isNum(r[o.valueKey]));
    const dropped = o.rows.length - rows.length;
    const items = rows.map(r => ({ id: r[o.idKey], label: r[o.labelKey], v: Number(r[o.valueKey]), taranis: false }));
    if (o.taranis && isNum(o.taranis.value)) items.push({ id: 'taranis', label: o.taranis.label || 'Taranis', v: Number(o.taranis.value), taranis: true });
    items.sort((a, b) => b.v - a.v);
    // A long list keeps its best and worst o.limit funds, plus Taranis wherever it falls; a row says how many are between.
    let gap = 0;
    if (o.limit && items.length > o.limit * 2 + 2) {
      const keep = new Set(items.slice(0, o.limit).concat(items.slice(-o.limit)).concat(items.filter(i => i.taranis)));
      const kept = []; let skipped = 0;
      for (const it of items) {
        if (keep.has(it)) { if (skipped) kept.push({ gap: true, label: skipped + ' more funds', v: 0 }); skipped = 0; kept.push(it); }
        else { skipped++; gap++; }
      }
      items.length = 0; items.push(...kept);
    }
    const bh = 14, h = PAD.t + PAD.b + Math.max(items.length, 1) * (bh + 4);
    if (!items.length) return { svg: frame(PAD.t + PAD.b + 40, o.title, o.asOf, '<text x="' + PAD.l + '" y="' + (PAD.t + 20) + '" font-size="12">No figures to plot</text>'), plotted: 0, dropped };
    const [lo, hi] = niceRange(items.filter(i => !i.gap).map(i => i.v), true), x = scale(lo, hi, PAD.l + 120, W - PAD.r - 46), x0 = x(0);
    let body = '';
    items.forEach((it, i) => {
      const y = PAD.t + i * (bh + 4), x1 = x(it.v);
      if (it.gap) { body += '<text class="pc-gap" x="' + (PAD.l + 116) + '" y="' + (y + bh - 3) + '" font-size="10" text-anchor="end" font-style="italic" fill="var(--ink-3, #6B7280)">⋯ ' + esc(it.label) + '</text>'; return; }
      body += '<g class="pc-mark' + (it.taranis ? ' pc-taranis' : '') + '" data-peer="' + esc(it.id) + '" tabindex="0">'
        + '<text x="' + (PAD.l + 116) + '" y="' + (y + bh - 3) + '" font-size="10" text-anchor="end" fill="var(--ink-2, #334155)"' + (it.taranis ? ' font-weight="700"' : '') + '>' + esc(String(it.label).slice(0, 26)) + '</text>'
        + '<rect x="' + Math.min(x0, x1) + '" y="' + y + '" width="' + Math.max(1, Math.abs(x1 - x0)) + '" height="' + bh + '" fill="' + (it.taranis ? 'var(--pc-taranis, #D97706)' : it.v < 0 ? 'var(--bad, #B91C1C)' : 'var(--good, #1E8A4C)') + '"/>'
        // a negative value sits left of its bar, unless that would run into the fund names: then inside the bar, in white
        + (it.v < 0 && Math.min(x0, x1) - 36 < PAD.l + 120 && Math.abs(x1 - x0) > 40
          ? '<text x="' + (Math.min(x0, x1) + 4) + '" y="' + (y + bh - 3) + '" font-size="9.5" font-weight="700" fill="#fff">' + pct(it.v) + '</text>'
          : '<text x="' + (it.v < 0 ? Math.min(x0, x1) - 3 : Math.max(x0, x1) + 3) + '" y="' + (y + bh - 3) + '" font-size="9.5" text-anchor="' + (it.v < 0 ? 'end' : 'start') + '" fill="var(--ink-3, #6B7280)"' + (it.taranis ? ' font-weight="700"' : '') + '>' + pct(it.v) + '</text>')
        + '<title>' + esc(it.label + ': ' + pct(it.v)) + '</title></g>';
    });
    if (isNum(o.median)) { const xm = x(Number(o.median)); body += '<line class="pc-median" x1="' + xm + '" x2="' + xm + '" y1="' + (PAD.t - 4) + '" y2="' + (h - PAD.b + 4) + '" stroke="var(--ink-3, #6B7280)" stroke-dasharray="4 3"/><text x="' + xm + '" y="' + (h - PAD.b + 16) + '" font-size="10" text-anchor="middle" fill="var(--ink-3, #6B7280)">Median ' + pct(Number(o.median)) + '</text>'; }
    for (const t of ticks(lo, hi, 4)) body += '<text x="' + x(t) + '" y="' + (h - PAD.b + 30) + '" font-size="10" text-anchor="middle" fill="var(--ink-3, #6B7280)">' + pct(t) + '</text>';
    return { svg: frame(h, o.title, o.asOf, body, o.xLabel || 'Return (%)'), plotted: items.filter(i => !i.gap).length + gap, dropped, hidden: gap };
  }

  // 2/3. Scatter: optional log x axis (AUM), colour by a category, Taranis highlighted.
  function scatter(o) {
    const ok = (r) => isNum(r[o.xKey]) && isNum(r[o.yKey]) && (!o.logX || Number(r[o.xKey]) > 0);
    const rows = o.rows.filter(ok), dropped = o.rows.length - rows.length, h = 420;
    const pts = rows.map(r => ({ id: r[o.idKey], label: r[o.labelKey], x: Number(r[o.xKey]), y: Number(r[o.yKey]), c: o.colorKey ? r[o.colorKey] : null }));
    if (o.taranis && isNum(o.taranis.x) && isNum(o.taranis.y) && (!o.logX || o.taranis.x > 0)) pts.push({ id: 'taranis', label: o.taranis.label || 'Taranis', x: Number(o.taranis.x), y: Number(o.taranis.y), taranis: true });
    if (!pts.length) return { svg: frame(PAD.t + PAD.b + 40, o.title, o.asOf, '<text x="' + PAD.l + '" y="' + (PAD.t + 20) + '" font-size="12">No figures to plot</text>'), plotted: 0, dropped };
    const fx = o.logX ? (v) => Math.log10(v) : (v) => v;
    const [xl, xh] = niceRange(pts.map(p => fx(p.x)), !o.logX), [yl, yh] = niceRange(pts.map(p => p.y), true);
    const X = scale(xl, xh, PAD.l, W - PAD.r), Y = scale(yl, yh, h - PAD.b, PAD.t);
    let body = '<line x1="' + PAD.l + '" x2="' + (W - PAD.r) + '" y1="' + Y(0) + '" y2="' + Y(0) + '" stroke="var(--rule, #CBD5E1)"/>';
    for (const t of ticks(yl, yh, 4)) body += '<text x="' + (PAD.l - 6) + '" y="' + (Y(t) + 3) + '" font-size="10" text-anchor="end" fill="var(--ink-3, #6B7280)">' + (o.yFmt === 'm' ? t.toFixed(0) + 'm' : pct(t)) + '</text>';
    for (const t of ticks(xl, xh, 4)) { const v = o.logX ? Math.pow(10, t) : t; body += '<text x="' + X(t) + '" y="' + (h - PAD.b + 16) + '" font-size="10" text-anchor="middle" fill="var(--ink-3, #6B7280)">' + (o.xFmt === 'm' ? (v >= 1000 ? (v / 1000).toFixed(1) + 'bn' : v.toFixed(v < 10 ? 1 : 0) + 'm') : pct(v)) + '</text>'; }
    for (const p of pts) {
      const fill = p.taranis ? 'var(--pc-taranis, #D97706)' : (BUCKET_COLOURS[p.c] || 'var(--chart-0, #475569)');
      body += '<g class="pc-mark' + (p.taranis ? ' pc-taranis' : '') + '" data-peer="' + esc(p.id) + '" tabindex="0"><circle cx="' + X(fx(p.x)) + '" cy="' + Y(p.y) + '" r="' + (p.taranis ? 7 : 4.5) + '" fill="' + fill + '" fill-opacity="' + (p.taranis ? 1 : 0.8) + '"' + (p.taranis ? ' stroke="var(--ink, #10233A)" stroke-width="1.5"' : '') + '/>'
        + '<title>' + esc(p.label + (p.c ? ' (' + p.c + ')' : '')) + '</title></g>';
    }
    if (o.colorKey) { let lx = PAD.l; for (const [k, c] of Object.entries(BUCKET_COLOURS)) { body += '<circle cx="' + lx + '" cy="' + (h - 22) + '" r="4" fill="' + c + '"/><text x="' + (lx + 8) + '" y="' + (h - 18) + '" font-size="10" fill="var(--ink-2, #334155)">' + k + '</text>'; lx += 70; } }
    const note = dropped ? '<text x="' + (W - PAD.r) + '" y="34" font-size="10" text-anchor="end" fill="var(--ink-3, #6B7280)">' + dropped + ' without both figures not shown</text>' : '';
    return { svg: frame(h, o.title, o.asOf, body + note, o.xLabel, o.yLabel), plotted: pts.length, dropped };
  }

  // 4. Histogram of returns with Taranis' position marked.
  function histogram(o) {
    const vals = o.values.filter(isNum).map(Number), dropped = o.values.length - vals.length, h = 300;
    if (!vals.length) return { svg: frame(PAD.t + PAD.b + 40, o.title, o.asOf, '<text x="' + PAD.l + '" y="' + (PAD.t + 20) + '" font-size="12">No figures to plot</text>'), plotted: 0, dropped };
    const all = isNum(o.taranis) ? vals.concat(Number(o.taranis)) : vals;
    const [lo, hi] = niceRange(all, false), n = o.bins || 10, step = (hi - lo) / n, counts = new Array(n).fill(0);
    for (const v of vals) counts[Math.min(n - 1, Math.floor((v - lo) / step))]++;
    const X = scale(lo, hi, PAD.l, W - PAD.r), Y = scale(0, Math.max(...counts), h - PAD.b, PAD.t);
    let body = '';
    counts.forEach((c, i) => { body += '<rect x="' + X(lo + i * step) + '" y="' + Y(c) + '" width="' + Math.max(1, X(lo + step) - X(lo) - 2) + '" height="' + (h - PAD.b - Y(c)) + '" fill="var(--chart-0, #475569)" fill-opacity="0.75"><title>' + c + ' funds, ' + pct(lo + i * step) + ' to ' + pct(lo + (i + 1) * step) + '</title></rect>'; });
    for (const t of ticks(lo, hi, 4)) body += '<text x="' + X(t) + '" y="' + (h - PAD.b + 16) + '" font-size="10" text-anchor="middle" fill="var(--ink-3, #6B7280)">' + pct(t) + '</text>';
    if (isNum(o.taranis)) { const xt = X(Number(o.taranis)); body += '<g class="pc-mark pc-taranis" data-peer="taranis"><line x1="' + xt + '" x2="' + xt + '" y1="' + PAD.t + '" y2="' + (h - PAD.b) + '" stroke="var(--pc-taranis, #D97706)" stroke-width="2"/><text x="' + xt + '" y="' + (PAD.t - 4) + '" font-size="10" text-anchor="middle" fill="var(--pc-taranis, #D97706)">Taranis ' + pct(Number(o.taranis)) + '</text></g>'; }
    return { svg: frame(h, o.title, o.asOf, body, o.xLabel || 'Return (%)', 'Funds'), plotted: vals.length, dropped };
  }

  // 5. Composition: counts per category, one stacked bar per dimension (bucket, style, vehicle, geography).
  function composition(o) {
    const dims = o.dimensions, h = PAD.t + PAD.b + dims.length * 34;
    const X = scale(0, Math.max(1, o.rows.length), PAD.l + 60, W - PAD.r);
    let body = '';
    dims.forEach((d, i) => {
      const counts = {}; for (const r of o.rows) { const k = r[d.key] === null || r[d.key] === undefined || r[d.key] === '' ? 'n/a' : String(r[d.key]); counts[k] = (counts[k] || 0) + 1; }
      const y = PAD.t + i * 34; let at = 0, ci = 0;
      body += '<text x="' + (PAD.l + 54) + '" y="' + (y + 15) + '" font-size="11" text-anchor="end" fill="var(--ink-2, #334155)">' + esc(d.label) + '</text>';
      for (const [k, c] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
        const x0 = X(at), x1 = X(at + c);
        body += '<rect x="' + x0 + '" y="' + y + '" width="' + Math.max(1, x1 - x0 - 1) + '" height="22" fill="var(--chart-' + (k === 'n/a' ? 'na' : ci % 6) + ', ' + ['#0E7490', '#C2620E', '#6B7280', '#1E8A4C', '#7C3AED', '#B91C1C'][ci % 6] + ')"' + (k === 'n/a' ? ' fill-opacity="0.35"' : '') + '><title>' + esc(d.label + ': ' + k + ' — ' + c) + '</title></rect>';
        if (x1 - x0 > 40) body += '<text x="' + (x0 + 4) + '" y="' + (y + 15) + '" font-size="10" fill="#fff">' + esc(k.slice(0, Math.floor((x1 - x0) / 7))) + '</text>';
        at += c; if (k !== 'n/a') ci++;
      }
    });
    return { svg: frame(h, o.title, o.asOf, body, 'Funds (count)'), plotted: o.rows.length, dropped: 0 };
  }

  // 6. Data coverage: share of peers holding each field (nulls count as missing, never as zero).
  function coverage(o) {
    const n = o.rows.length, h = PAD.t + PAD.b + o.fields.length * 26;
    const X = scale(0, 1, PAD.l + 120, W - PAD.r - 40);
    let body = '';
    o.fields.forEach((f, i) => {
      const have = o.rows.filter(r => (f.test ? f.test(r) : isNum(r[f.key]))).length, share = n ? have / n : 0, y = PAD.t + i * 26;
      body += '<text x="' + (PAD.l + 114) + '" y="' + (y + 13) + '" font-size="11" text-anchor="end" fill="var(--ink-2, #334155)">' + esc(f.label) + '</text>'
        + '<rect x="' + X(0) + '" y="' + y + '" width="' + (X(1) - X(0)) + '" height="16" fill="var(--rule, #E2E8F0)"/>'
        + '<rect x="' + X(0) + '" y="' + y + '" width="' + (X(share) - X(0)) + '" height="16" fill="var(--chart-1, #0E7490)"><title>' + have + ' of ' + n + '</title></rect>'
        + '<text x="' + (X(1) + 6) + '" y="' + (y + 13) + '" font-size="11" fill="var(--ink-2, #334155)">' + Math.round(share * 100) + '%</text>';
    });
    return { svg: frame(h, o.title, o.asOf, body, 'Share of peers (%)'), plotted: n, dropped: 0 };
  }

  // 7. Over time: Taranis vs group medians by month. Missing months leave a gap, never a 0.
  function overTime(o) {
    const periods = o.periods, h = 320;
    const vals = o.series.flatMap(s => s.points.map(p => p.value)).filter(isNum).map(Number);
    if (!vals.length || !periods.length) return { svg: frame(PAD.t + PAD.b + 40, o.title, o.asOf, '<text x="' + PAD.l + '" y="' + (PAD.t + 20) + '" font-size="12">No monthly history yet</text>'), plotted: 0, dropped: 0 };
    const [lo, hi] = niceRange(vals, true), X = scale(0, Math.max(1, periods.length - 1), PAD.l, W - PAD.r - 90), Y = scale(lo, hi, h - PAD.b, PAD.t);
    let body = '';
    for (const t of ticks(lo, hi, 4)) body += '<text x="' + (PAD.l - 6) + '" y="' + (Y(t) + 3) + '" font-size="10" text-anchor="end" fill="var(--ink-3, #6B7280)">' + pct(t) + '</text>';
    periods.forEach((p, i) => { body += '<text x="' + X(i) + '" y="' + (h - PAD.b + 16) + '" font-size="10" text-anchor="middle" fill="var(--ink-3, #6B7280)">' + esc(p) + '</text>'; });
    o.series.forEach((s, si) => {
      const at = new Map(s.points.map(p => [p.period, p.value]));
      let d = '', pen = false;
      periods.forEach((p, i) => { const v = at.get(p); if (isNum(v)) { d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(Number(v)).toFixed(1) + ' '; pen = true; } else pen = false; });
      const colour = s.taranis ? 'var(--pc-taranis, #D97706)' : ['#0E7490', '#C2620E', '#6B7280', '#1E8A4C'][si % 4];
      body += '<path d="' + d.trim() + '" fill="none" stroke="' + colour + '" stroke-width="' + (s.taranis ? 3 : 1.8) + '"><title>' + esc(s.name) + '</title></path>'
        + '<text x="' + (W - PAD.r - 84) + '" y="' + (PAD.t + 12 + si * 14) + '" font-size="10" fill="' + colour + '">' + esc(s.name) + '</text>';
    });
    return { svg: frame(h, o.title, o.asOf, body, 'Month', 'Return (%)'), plotted: vals.length, dropped: 0 };
  }

  const SERIES = ['var(--chart-1, #0E7490)', 'var(--chart-5, #7C3AED)', 'var(--chart-4, #1E8A4C)', 'var(--chart-2, #C2620E)', 'var(--chart-6, #BE185D)', 'var(--chart-0, #475569)'];
  const TARANIS = 'var(--pc-taranis, #D97706)';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthLabel = (p) => MONTHS[Number(String(p).slice(5, 7)) - 1] || String(p);
  const empty = (o, text) => ({ svg: frame(PAD.t + PAD.b + 40, o.title, o.asOf, '<text x="' + PAD.l + '" y="' + (PAD.t + 20) + '" font-size="12" fill="var(--ink-2, #334155)">' + esc(text) + '</text>'), plotted: 0, dropped: 0 });

  // 8. Monthly returns (14 Dec 2026): one bar per month (green up, red down) with its value, and the compounded return
  //    since the first month as a line. o.months: [{ period: 'YYYY-MM', value }]; o.cumulative: the same periods, compounded.
  function monthlyBars(o) {
    const months = (o.months || []).filter(m => isNum(m.value));
    if (!months.length) return empty(o, 'No monthly returns stored yet');
    const cum = (o.cumulative || []).filter(m => isNum(m.value)), h = 340;
    const [lo0, hi0] = niceRange(months.map(m => Number(m.value)).concat(cum.map(c => Number(c.value))), true);
    const tk = niceTicks(lo0, hi0, 5), lo = tk[0], hi = tk[tk.length - 1];
    const X = scale(0, months.length, PAD.l, W - PAD.r - 54), Y = scale(lo, hi, h - PAD.b, PAD.t + 10), bw = (X(1) - X(0)) * 0.62;
    let body = '';
    for (const t of tk) body += '<line x1="' + PAD.l + '" x2="' + (W - PAD.r) + '" y1="' + Y(t) + '" y2="' + Y(t) + '" stroke="var(--rule, #E2E8F0)" stroke-width="0.6"/>'
      + '<text x="' + (PAD.l - 6) + '" y="' + (Y(t) + 3) + '" font-size="10" text-anchor="end" fill="var(--ink-3, #6B7280)">' + pct(t) + '</text>';
    body += '<line x1="' + PAD.l + '" x2="' + (W - PAD.r) + '" y1="' + Y(0) + '" y2="' + Y(0) + '" stroke="var(--ink-3, #6B7280)" stroke-width="0.8"/>';
    months.forEach((m, i) => {
      const v = Number(m.value), cx = X(i + 0.5), y0 = Y(0), y1 = Y(v);
      body += '<g class="pc-mark pc-month" data-period="' + esc(m.period) + '"><rect x="' + (cx - bw / 2) + '" y="' + Math.min(y0, y1) + '" width="' + bw + '" height="' + Math.max(1, Math.abs(y1 - y0)) + '" rx="2" fill="' + (v < 0 ? 'var(--bad, #B91C1C)' : 'var(--good, #1E8A4C)') + '" fill-opacity="0.85"/>'
        + '<text x="' + cx + '" y="' + (v < 0 ? y1 + 12 : y1 - 4) + '" font-size="10" text-anchor="middle" fill="var(--ink-2, #334155)">' + pct(v) + '</text>'
        + '<text x="' + cx + '" y="' + (h - PAD.b + 16) + '" font-size="10.5" text-anchor="middle" fill="var(--ink-3, #6B7280)">' + esc(monthLabel(m.period)) + '</text>'
        + '<title>' + esc(monthLabel(m.period) + ' ' + String(m.period).slice(0, 4) + ': ' + pct(v)) + '</title></g>';
    });
    if (cum.length) {
      const at = new Map(cum.map(c => [c.period, Number(c.value)])); let d = '', pen = false, last = null;
      months.forEach((m, i) => { const v = at.get(m.period); if (isNum(v)) { d += (pen ? 'L' : 'M') + X(i + 0.5).toFixed(1) + ' ' + Y(v).toFixed(1) + ' '; pen = true; last = { i, v }; } else pen = false; });
      body += '<path class="pc-cum" d="' + d.trim() + '" fill="none" stroke="' + TARANIS + '" stroke-width="2.5" stroke-linejoin="round"/>';
      for (const m of months) { const v = at.get(m.period); if (isNum(v)) body += '<circle cx="' + X(months.indexOf(m) + 0.5) + '" cy="' + Y(v) + '" r="3" fill="' + TARANIS + '"><title>' + esc('Compounded to ' + monthLabel(m.period) + ': ' + pct(v)) + '</title></circle>'; }
      if (last) body += '<text x="' + (X(last.i + 0.5) + bw / 2 + 6) + '" y="' + (Y(last.v) + 4) + '" font-size="11" font-weight="700" text-anchor="start" fill="' + TARANIS + '">' + pct(last.v) + '</text>';
      body += '<g class="pc-legend"><rect x="' + PAD.l + '" y="' + (h - 22) + '" width="10" height="10" fill="var(--good, #1E8A4C)"/><text x="' + (PAD.l + 14) + '" y="' + (h - 13) + '" font-size="10" fill="var(--ink-2, #334155)">Month</text>'
        + '<line x1="' + (PAD.l + 60) + '" x2="' + (PAD.l + 76) + '" y1="' + (h - 17) + '" y2="' + (h - 17) + '" stroke="' + TARANIS + '" stroke-width="2.5"/><text x="' + (PAD.l + 80) + '" y="' + (h - 13) + '" font-size="10" fill="var(--ink-2, #334155)">' + esc(o.cumLabel || 'Compounded since ' + monthLabel(months[0].period)) + '</text></g>';
    }
    return { svg: frame(h, o.title, o.asOf, body, null, 'Return (%)'), plotted: months.length, dropped: 0 };
  }

  // 9. Taranis beside chosen peers (14 Dec 2026): for each metric a group of bars, Taranis first in amber, each peer in its
  //    own colour (the same colour as its column in the comparison table). A missing figure reads "n/a", never a 0 bar.
  //    o.metrics: [{ key, label }]; o.series: [{ id, label, values: { key: v }, taranis? }].
  function compareBars(o) {
    const series = o.series || [], metrics = o.metrics || [];
    const vals = series.flatMap(s => metrics.map(m => s.values[m.key])).filter(isNum).map(Number);
    if (!vals.length) return empty(o, 'No figures to compare');
    const bh = 13, gapM = 16, rowsH = metrics.length * (series.length * (bh + 3) + gapM);
    const legendRows = Math.ceil(series.length / 3), h = PAD.t + rowsH + 30 + legendRows * 16;
    const [lo0, hi0] = niceRange(vals, true), tk = niceTicks(lo0, hi0, 5), lo = tk[0], hi = tk[tk.length - 1];
    const X = scale(lo, hi, PAD.l + 70, W - PAD.r - 50), x0 = X(0);
    let body = '', y = PAD.t;
    for (const t of tk) body += '<line x1="' + X(t) + '" x2="' + X(t) + '" y1="' + PAD.t + '" y2="' + (PAD.t + rowsH - gapM + 4) + '" stroke="var(--rule, #E2E8F0)" stroke-width="0.6"/>'
      + '<text x="' + X(t) + '" y="' + (PAD.t + rowsH + 6) + '" font-size="10" text-anchor="middle" fill="var(--ink-3, #6B7280)">' + pct(t) + '</text>';
    body += '<line x1="' + x0 + '" x2="' + x0 + '" y1="' + PAD.t + '" y2="' + (PAD.t + rowsH - gapM + 4) + '" stroke="var(--ink-3, #6B7280)" stroke-width="0.8"/>';
    for (const m of metrics) {
      body += '<text x="' + (PAD.l + 62) + '" y="' + (y + (series.length * (bh + 3)) / 2 + 4) + '" font-size="11.5" font-weight="600" text-anchor="end" fill="var(--ink, #10233A)">' + esc(m.label) + '</text>';
      series.forEach((s, si) => {
        const v = s.values[m.key], c = s.taranis ? TARANIS : SERIES[(si - (series[0] && series[0].taranis ? 1 : 0)) % SERIES.length];
        if (isNum(v)) {
          const x1 = X(Number(v));
          body += '<g class="pc-mark' + (s.taranis ? ' pc-taranis' : '') + '" data-peer="' + esc(s.id) + '" tabindex="0"><rect x="' + Math.min(x0, x1) + '" y="' + y + '" width="' + Math.max(1.5, Math.abs(x1 - x0)) + '" height="' + bh + '" rx="2" fill="' + c + '"/>'
            + '<text x="' + (Number(v) < 0 ? Math.min(x0, x1) - 3 : Math.max(x0, x1) + 3) + '" y="' + (y + bh - 3) + '" font-size="9.5" text-anchor="' + (Number(v) < 0 ? 'end' : 'start') + '" fill="var(--ink-2, #334155)"' + (s.taranis ? ' font-weight="700"' : '') + '>' + pct(Number(v)) + '</text>'
            + '<title>' + esc(s.label + ', ' + m.label + ': ' + pct(Number(v))) + '</title></g>';
        } else body += '<text x="' + (x0 + 4) + '" y="' + (y + bh - 3) + '" font-size="9.5" font-style="italic" fill="var(--ink-3, #6B7280)">n/a<title>' + esc(s.label + ', ' + m.label + ': no figure') + '</title></text>';
        y += bh + 3;
      });
      y += gapM;
    }
    let lx = PAD.l, ly = PAD.t + rowsH + 26;
    series.forEach((s, si) => {
      const c = s.taranis ? TARANIS : SERIES[(si - (series[0] && series[0].taranis ? 1 : 0)) % SERIES.length];
      if (si && si % 3 === 0) { lx = PAD.l; ly += 16; }
      body += '<rect x="' + lx + '" y="' + (ly - 9) + '" width="10" height="10" rx="2" fill="' + c + '"/><text x="' + (lx + 14) + '" y="' + ly + '" font-size="10.5" fill="var(--ink-2, #334155)"' + (s.taranis ? ' font-weight="700"' : '') + '>' + esc(String(s.label).slice(0, 34)) + '</text>';
      lx += 215;
    });
    return { svg: frame(h, o.title, o.asOf, body), plotted: vals.length, dropped: 0 };
  }

  // 10. Where Taranis stands (14 Dec 2026): for each metric, every peer as a dot on one line, the middle half of the peers
  //     as a box with the median, Taranis as an amber diamond with its rank, and the chosen peers ringed in their colour.
  //     o.metrics: [{ key, label }]; o.rows: peers; o.taranis: { key: v }; o.highlight: [peer ids] (comparison order).
  function standing(o) {
    const metrics = o.metrics.filter(m => o.rows.some(r => isNum(r[m.key])));
    if (!metrics.length) return empty(o, 'No figures to place Taranis among');
    const rowH = 46, h = PAD.t + metrics.length * rowH + 30, L = PAD.l + 70, R = W - PAD.r - 110;
    let body = '';
    metrics.forEach((m, i) => {
      const vals = o.rows.map(r => r[m.key]).filter(isNum).map(Number), tv = o.taranis ? o.taranis[m.key] : null;
      const all = vals.concat(isNum(tv) ? [Number(tv)] : []), [lo, hi] = niceRange(all, false), X = scale(lo, hi, L, R), y = PAD.t + i * rowH + 18;
      const s = vals.slice().sort((a, b) => a - b), q = (p) => { const k = (s.length - 1) * p, a = Math.floor(k), b = Math.ceil(k); return s[a] + (s[b] - s[a]) * (k - a); };
      body += '<text x="' + (L - 8) + '" y="' + (y + 4) + '" font-size="11.5" font-weight="600" text-anchor="end" fill="var(--ink, #10233A)">' + esc(m.label) + '</text>'
        + '<text x="' + (L - 8) + '" y="' + (y + 17) + '" font-size="9.5" text-anchor="end" fill="var(--ink-3, #6B7280)">' + vals.length + ' peers</text>'
        + '<line x1="' + X(s[0]) + '" x2="' + X(s[s.length - 1]) + '" y1="' + y + '" y2="' + y + '" stroke="var(--rule, #CBD5E1)" stroke-width="1.5"/>'
        + '<rect x="' + X(q(0.25)) + '" y="' + (y - 7) + '" width="' + Math.max(1, X(q(0.75)) - X(q(0.25))) + '" height="14" rx="3" fill="var(--chart-1, #0E7490)" fill-opacity="0.14" stroke="var(--chart-1, #0E7490)" stroke-opacity="0.4"><title>Middle half of the peers: ' + pct(q(0.25)) + ' to ' + pct(q(0.75)) + '</title></rect>'
        + '<line x1="' + X(q(0.5)) + '" x2="' + X(q(0.5)) + '" y1="' + (y - 8) + '" y2="' + (y + 8) + '" stroke="var(--ink-2, #334155)" stroke-width="1.5"><title>Median ' + pct(q(0.5)) + '</title></line>'
        + '<text x="' + X(s[0]) + '" y="' + (y + 20) + '" font-size="9.5" text-anchor="middle" fill="var(--ink-3, #6B7280)">' + pct(s[0]) + '</text>'
        + '<text x="' + X(s[s.length - 1]) + '" y="' + (y + 20) + '" font-size="9.5" text-anchor="middle" fill="var(--ink-3, #6B7280)">' + pct(s[s.length - 1]) + '</text>';
      for (const r of o.rows) if (isNum(r[m.key])) body += '<circle class="pc-mark" data-peer="' + esc(r[o.idKey || 'id']) + '" cx="' + X(Number(r[m.key])) + '" cy="' + y + '" r="2.6" fill="var(--chart-0, #475569)" fill-opacity="0.45"><title>' + esc(r[o.labelKey || 'name'] + ': ' + pct(Number(r[m.key]))) + '</title></circle>';
      (o.highlight || []).forEach((id, hi2) => { const r = o.rows.find(x => x[o.idKey || 'id'] === id); if (r && isNum(r[m.key]))
        body += '<circle class="pc-mark" data-peer="' + esc(id) + '" cx="' + X(Number(r[m.key])) + '" cy="' + y + '" r="5.5" fill="none" stroke="' + SERIES[hi2 % SERIES.length] + '" stroke-width="2.2"><title>' + esc(r[o.labelKey || 'name'] + ': ' + pct(Number(r[m.key]))) + '</title></circle>'; });
      if (isNum(tv)) {
        const tx = X(Number(tv)), above = vals.filter(v => v > Number(tv)).length;
        body += '<g class="pc-mark pc-taranis" data-peer="taranis"><path d="M' + tx + ' ' + (y - 8) + ' L' + (tx + 7) + ' ' + y + ' L' + tx + ' ' + (y + 8) + ' L' + (tx - 7) + ' ' + y + ' Z" fill="' + TARANIS + '" stroke="var(--card, #fff)" stroke-width="1.2"/>'
          + '<title>Taranis: ' + pct(Number(tv)) + '</title></g>'
          + '<text x="' + (R + 10) + '" y="' + (y + 4) + '" font-size="11" font-weight="700" fill="' + TARANIS + '">Taranis ' + pct(Number(tv)) + '</text>'
          + '<text x="' + (R + 10) + '" y="' + (y + 17) + '" font-size="9.5" fill="var(--ink-3, #6B7280)">rank ' + (above + 1) + ' of ' + (vals.length + 1) + '</text>';
      } else body += '<text x="' + (R + 10) + '" y="' + (y + 4) + '" font-size="10" font-style="italic" fill="var(--ink-3, #6B7280)">Taranis: no figure</text>';
    });
    body += '<g class="pc-legend"><path d="M' + PAD.l + ' ' + (h - 18) + ' l6 6 l-6 6 l-6 -6 z" fill="' + TARANIS + '"/><text x="' + (PAD.l + 10) + '" y="' + (h - 8) + '" font-size="10" fill="var(--ink-2, #334155)">Taranis</text>'
      + '<circle cx="' + (PAD.l + 70) + '" cy="' + (h - 12) + '" r="3" fill="var(--chart-0, #475569)" fill-opacity="0.5"/><text x="' + (PAD.l + 78) + '" y="' + (h - 8) + '" font-size="10" fill="var(--ink-2, #334155)">A peer</text>'
      + '<rect x="' + (PAD.l + 130) + '" y="' + (h - 18) + '" width="18" height="11" rx="3" fill="var(--chart-1, #0E7490)" fill-opacity="0.14" stroke="var(--chart-1, #0E7490)" stroke-opacity="0.4"/><text x="' + (PAD.l + 152) + '" y="' + (h - 8) + '" font-size="10" fill="var(--ink-2, #334155)">Middle half, line = median</text>'
      + ((o.highlight || []).length ? '<circle cx="' + (PAD.l + 300) + '" cy="' + (h - 12) + '" r="5" fill="none" stroke="' + SERIES[0] + '" stroke-width="2"/><text x="' + (PAD.l + 310) + '" y="' + (h - 8) + '" font-size="10" fill="var(--ink-2, #334155)">A peer you chose</text>' : '') + '</g>';
    return { svg: frame(h, o.title, o.asOf, body), plotted: metrics.length, dropped: 0 };
  }

  // Browser only: download an <svg> element as PNG (2x), with a white background so it reads outside the app.
  function downloadPng(svgEl, fileName) {
    const xml = new XMLSerializer().serializeToString(svgEl), vb = svgEl.viewBox.baseVal, img = new Image();
    const resolved = xml.replace(/var\(--[a-z0-9-]+,\s*(#[0-9a-fA-F]{3,8})\)/g, '$1');      // CSS variables do not survive outside the page
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = vb.width * 2; c.height = vb.height * 2;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      const a = document.createElement('a'); a.download = fileName || 'chart.png'; a.href = c.toDataURL('image/png'); a.click();
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(resolved);
  }

  return { niceTicks, rankedBars, scatter, histogram, composition, coverage, overTime, monthlyBars, compareBars, standing, SERIES, downloadPng };
});
