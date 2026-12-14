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

  // 1. Ranked bars: one bar per fund, Taranis highlighted, group median as a dashed line.
  function rankedBars(o) {
    const rows = o.rows.filter(r => isNum(r[o.valueKey]));
    const dropped = o.rows.length - rows.length;
    const items = rows.map(r => ({ id: r[o.idKey], label: r[o.labelKey], v: Number(r[o.valueKey]), taranis: false }));
    if (o.taranis && isNum(o.taranis.value)) items.push({ id: 'taranis', label: o.taranis.label || 'Taranis', v: Number(o.taranis.value), taranis: true });
    items.sort((a, b) => b.v - a.v);
    const bh = 14, h = PAD.t + PAD.b + Math.max(items.length, 1) * (bh + 4);
    if (!items.length) return { svg: frame(PAD.t + PAD.b + 40, o.title, o.asOf, '<text x="' + PAD.l + '" y="' + (PAD.t + 20) + '" font-size="12">No figures to plot</text>'), plotted: 0, dropped };
    const [lo, hi] = niceRange(items.map(i => i.v), true), x = scale(lo, hi, PAD.l + 120, W - PAD.r), x0 = x(0);
    let body = '';
    items.forEach((it, i) => {
      const y = PAD.t + i * (bh + 4), x1 = x(it.v);
      body += '<g class="pc-mark' + (it.taranis ? ' pc-taranis' : '') + '" data-peer="' + esc(it.id) + '" tabindex="0">'
        + '<text x="' + (PAD.l + 116) + '" y="' + (y + bh - 3) + '" font-size="10" text-anchor="end" fill="var(--ink-2, #334155)"' + (it.taranis ? ' font-weight="700"' : '') + '>' + esc(String(it.label).slice(0, 26)) + '</text>'
        + '<rect x="' + Math.min(x0, x1) + '" y="' + y + '" width="' + Math.max(1, Math.abs(x1 - x0)) + '" height="' + bh + '" fill="' + (it.taranis ? 'var(--pc-taranis, #D97706)' : it.v < 0 ? 'var(--bad, #B91C1C)' : 'var(--good, #1E8A4C)') + '"/>'
        + '<title>' + esc(it.label + ': ' + pct(it.v)) + '</title></g>';
    });
    if (isNum(o.median)) { const xm = x(Number(o.median)); body += '<line class="pc-median" x1="' + xm + '" x2="' + xm + '" y1="' + (PAD.t - 4) + '" y2="' + (h - PAD.b + 4) + '" stroke="var(--ink-3, #6B7280)" stroke-dasharray="4 3"/><text x="' + xm + '" y="' + (h - PAD.b + 16) + '" font-size="10" text-anchor="middle" fill="var(--ink-3, #6B7280)">Median ' + pct(Number(o.median)) + '</text>'; }
    for (const t of ticks(lo, hi, 4)) body += '<text x="' + x(t) + '" y="' + (h - PAD.b + 30) + '" font-size="10" text-anchor="middle" fill="var(--ink-3, #6B7280)">' + pct(t) + '</text>';
    return { svg: frame(h, o.title, o.asOf, body, o.xLabel || 'Return (%)'), plotted: items.length, dropped };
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

  return { rankedBars, scatter, histogram, composition, coverage, overTime, downloadPng };
});
