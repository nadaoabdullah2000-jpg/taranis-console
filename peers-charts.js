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
  const pctFmt = pct;
  const money = (v) => (v >= 1000 ? (v / 1000).toFixed(1) + 'bn' : v.toFixed(v < 10 ? 1 : 0) + 'm');
  const pctU = (v) => (v * 100).toFixed(1) + '%';          // unsigned: volatility
  // 17 Dec 2026: one reserved orange for Taranis (--pc-taranis). No peer series, bucket or slice uses an orange or a hue close
  // to it: Medium was #C48500 (orange) and the fourth series colour was the same orange (a fund chosen fourth, e.g. "GIM",
  // looked like Taranis); both are blue now. The CSS variables are set in peers.js for light and dark themes.
  const TARANIS_HEX = '#C48500';
  // 16 Dec 2026: one bucket palette for every Peers chart, the hues of the Classification chips (green, blue, slate)
  const BUCKET_COLOURS = { High: 'var(--bk-high, #00657B)', Medium: 'var(--bk-medium, #00A1C4)', Low: 'var(--bk-low, #DAB360)' };
  const NOBUCKET = 'var(--chart-0, #9FDCE9)';
  // Stage 4 (17 Dec 2026): one colour role per kind of series, the same in every Analytics and performance chart.
  //   Taranis: orange (--pc-taranis), reserved. Buckets: --bk-high / --bk-medium / --bk-low. With Intelligence indices: blue
  //   (--pc-index). The peer median: a dashed mid grey (--pc-median; 18 Dec 2026, was near-black), never orange, never a bucket hue.
  //   Chosen funds: violet, magenta, teal, plum, indigo-violet, rose (--pc-s1..6): none orange, none a bucket colour, none the
  //   index blue. The variables (light and dark) are set by peers-analytics.js; the fallbacks are the light values.
  const SERIES = ['var(--pc-s1, #00A1C4)', 'var(--pc-s2, #00657B)', 'var(--pc-s3, #DAB360)', 'var(--pc-s4, #9FDCE9)', 'var(--pc-s5, #936400)', 'var(--pc-s6, #14131B)'];
  const MEDIAN = 'var(--pc-median, #14131B)', INDEX = 'var(--pc-index, #00657B)';
  const NEG = 'var(--pc-neg, #936400)';
  // the light-theme values used when a chart leaves the page (PNG export: white background, no page CSS)
  // 17 Dec 2026: the Taranis palette (the light values of the Peers theme)
  const LIGHT = { '--pc-taranis': TARANIS_HEX, '--pc-taranis-text': '#936400', '--chart-0': '#9FDCE9', '--chart-1': '#00A1C4', '--chart-2': '#C48500', '--chart-3': '#00657B',
    '--chart-4': '#DAB360', '--chart-5': '#9FDCE9', '--chart-6': '#936400', '--bk-high': '#00657B', '--bk-medium': '#00A1C4', '--bk-low': '#DAB360', '--pc-s1': '#00A1C4', '--pc-s2': '#00657B', '--pc-s3': '#DAB360', '--pc-s4': '#9FDCE9', '--pc-s5': '#936400', '--pc-s6': '#14131B', '--pc-median': '#14131B', '--pc-index': '#00657B', '--pc-neg': '#936400', '--pc-grid': '#9FDCE9', '--ink': '#14131B', '--ink-2': '#00657B', '--ink-3': '#00657B', '--card': '#F6FBFC', '--paper': '#F6FBFC', '--rule': '#9FDCE9', '--good': '#00657B', '--bad': '#936400' };
  // Box and whiskers (and percentiles) only from this many peers up; below it each peer is a labelled dot and Taranis gets a rank.
  const MIN_BOX = 10;

  // ---- text that never gets cut off (17 Dec 2026) ----------------------------------------------------------------------
  // Break a label into at most `lines` lines of about `max` characters at word boundaries; the last line ends in "…" when
  // the text is longer. The full text always stays available (a <title>, shown on hover).
  function wrapLines(text, max, lines) {
    const words = String(text === null || text === undefined ? '' : text).trim().split(/\s+/).filter(Boolean), out = [];
    lines = lines || 2;
    let cur = '';
    for (let i = 0; i < words.length; i++) {
      let w = words[i];
      if (w.length > max) w = w.slice(0, max - 1) + '…';
      if (!cur) cur = w; else if ((cur + ' ' + w).length <= max) cur += ' ' + w; else { out.push(cur); cur = w; }
      if (out.length === lines) { cur = null; break; }
    }
    if (cur) out.push(cur);
    const all = words.join(' ');
    if (out.length > lines) out.length = lines;
    if (out.join(' ').replace(/…/g, '') !== all) { let last = out[out.length - 1] || ''; if (!/…$/.test(last)) { if (last.length >= max) last = last.slice(0, max - 1); out[out.length - 1] = last.replace(/\s+$/, '') + '…'; } }
    return out.length ? out : [''];
  }
  // An SVG text of one or two lines centred on y, with the full text as its tooltip when it was shortened.
  // o: { max, lines, size, anchor, fill, weight, lh, cls, italic }
  function svgLabel(x, y, text, o) {
    o = o || {};
    const full = String(text === null || text === undefined ? '' : text), size = o.size || 10, lh = o.lh || size + 1.5;
    const ls = wrapLines(full, o.max || 28, o.lines || 2), cut = ls.join(' ').replace(/…$/, '') !== full;
    const y0 = y - ((ls.length - 1) * lh) / 2;
    return '<text' + (o.cls ? ' class="' + o.cls + '"' : '') + ' x="' + x + '" y="' + y0.toFixed(1) + '" font-size="' + size + '" text-anchor="' + (o.anchor || 'end') + '" fill="' + (o.fill || 'var(--ink-2, #14131B)') + '"'
      + (o.weight ? ' font-weight="' + o.weight + '"' : '') + (o.italic ? ' font-style="italic"' : '') + '>'
      + ls.map((l, i) => (i ? '<tspan x="' + x + '" dy="' + lh + '">' : '<tspan>') + esc(l) + '</tspan>').join('')
      + (cut || o.title ? '<title>' + esc(o.title || full) + '</title>' : '') + '</text>';
  }
  // A short name for a fund on a crowded chart: legal and share-class words dropped, at most about 18 characters.
  function shortName(name, max) {
    max = max || 18;
    const raw = String(name || '').trim();
    let s = raw.replace(/\s*\([^)]*\)/g, ' ')
      .replace(/\b(fund|funds|l\.?\s?p\.?|ltd\.?|limited|inc\.?|llc|plc|s\.?a\.?|sicav|icav|ucits|master|offshore|onshore|feeder|class\s+[a-z0-9]+|usd|eur|gbp|the)\b\.?/gi, ' ')
      .replace(/\s*[,\-–|]+\s*$/, '').replace(/^\s*[,\-–|]+\s*/, '').replace(/\s+/g, ' ').trim();
    if (s.length < 3) s = raw;
    if (s.length <= max) return s;
    const cut = s.slice(0, max + 1).replace(/\s+\S*$/, '');
    return (cut.length >= 6 ? cut : s.slice(0, max - 1)).replace(/[\s,\-–]+$/, '') + '…';
  }
  // Round tick labels: 10%, +2.5%, 500m, 1bn (never 11.1% or 24.6%).
  const tPct = (v) => { const x = Number((v * 100).toFixed(6)); return (x > 0 ? '+' : '') + x + '%'; };
  const tPctU = (v) => Number((v * 100).toFixed(6)) + '%';
  const tMoney = (v) => (v >= 1000 ? Number((v / 1000).toFixed(3)) + 'bn' : Number(v.toFixed(3)) + 'm');
  const tickFmt = (kind) => (kind === 'm' ? tMoney : kind === 'u' ? tPctU : tPct);
  // ticks for a log axis (values, not logs): 1-2-5 steps over two decades or less, decades beyond
  function logTicks(lo, hi) {
    const out = [], dense = hi - lo <= 2;
    for (let k = Math.floor(lo); k <= Math.ceil(hi); k++) for (const m of dense ? [1, 2, 5] : [1]) { const v = m * Math.pow(10, k), l = Math.log10(v); if (l >= lo - 1e-9 && l <= hi + 1e-9) out.push(Number(v.toPrecision(6))); }
    return out;
  }
  // One axis: its domain and round ticks. A linear axis that includes 0 ends exactly at 0 when every value is on one side of
  // it (so a drawdown axis has 0 at its right end); a log axis runs from decade to decade.
  function axisOf(vals, o) {
    o = o || {};
    if (o.log) {
      const ls = vals.filter(v => v > 0).map(v => Math.log10(v));
      let lo = Math.floor(Math.min(...ls)), hi = Math.ceil(Math.max(...ls)); if (lo === hi) hi = lo + 1;
      return { lo, hi, ticks: logTicks(lo, hi), f: (v) => Math.log10(v) };
    }
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (o.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    if (lo === hi) { lo -= 0.01; hi += 0.01; }
    const pad = (hi - lo) * 0.05, a = o.zero && lo === 0 ? 0 : lo - pad, b = o.zero && hi === 0 ? 0 : hi + pad;
    const tk = niceTicks(a, b, o.n || 5);
    return { lo: tk[0], hi: tk[tk.length - 1], ticks: tk, f: (v) => v };
  }

  function frame(h, title, asOf, body, xLabel, yLabel) {
    // a long title takes two lines; the drawing moves down by one line so nothing is cut off
    const tl = wrapLines(title, asOf ? 74 : 88, 2), extra = tl.length > 1 ? 17 : 0, H = h + extra;
    return '<svg xmlns="http://www.w3.org/2000/svg" class="pc-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(title) + '">'
      + '<title>' + esc(title) + '</title>'
      + '<text class="pc-title" x="' + PAD.l + '" y="20" font-size="13" font-weight="600" fill="var(--ink, #14131B)">' + tl.map((l, i) => (i ? '<tspan x="' + PAD.l + '" dy="17">' : '<tspan>') + esc(l) + '</tspan>').join('') + '</text>'
      + (asOf ? '<text class="pc-asof" x="' + (W - PAD.r) + '" y="20" font-size="10" text-anchor="end" fill="var(--ink-3, #00657B)">As of ' + esc(asOf) + '</text>' : '')
      + (extra ? '<g transform="translate(0,' + extra + ')">' : '')
      + body
      + (xLabel ? '<text x="' + ((W + PAD.l - PAD.r) / 2) + '" y="' + (h - 8) + '" font-size="10" text-anchor="middle" fill="var(--ink-3, #00657B)">' + esc(xLabel) + '</text>' : '')
      + (yLabel ? '<text transform="rotate(-90)" x="' + (-h / 2) + '" y="14" font-size="10" text-anchor="middle" fill="var(--ink-3, #00657B)">' + esc(yLabel) + '</text>' : '')
      + (extra ? '</g>' : '')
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

  // 1. Ranked bars: one bar per fund, Taranis highlighted, group median as a dashed line. Fund names wrap onto two lines in
  //    a fixed label column (full name on hover); the axis has round ticks.
  function rankedBars(o) {
    const pct = o.fmt === 'm' ? money : pctFmt, tf = tickFmt(o.fmt === 'm' ? 'm' : 'pct');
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
    if (!items.length) return { svg: frame(PAD.t + PAD.b + 40, o.title, o.asOf, '<text x="' + PAD.l + '" y="' + (PAD.t + 20) + '" font-size="10.5">No figures to plot</text>'), plotted: 0, dropped };
    const bh = 14, LBL = 34;                                     // label column: about 34 characters a line, two lines at most
    const rowsH = items.map(it => (it.gap ? bh + 4 : wrapLines(it.label, LBL, 2).length > 1 ? 26 : bh + 4));
    const h = PAD.t + PAD.b + rowsH.reduce((a, b) => a + b, 0);
    let [lo, hi] = niceRange(items.filter(i => !i.gap).map(i => i.v), true);
    if (items.every(i => i.gap || i.v >= 0)) lo = 0; if (items.every(i => i.gap || i.v <= 0)) hi = 0;     // no axis past 0 that no value reaches
    const tk = niceTicks(lo, hi, 4); lo = tk[0]; hi = tk[tk.length - 1];
    const x = scale(lo, hi, PAD.l + 136, W - PAD.r - 46), x0 = x(0), LX = PAD.l + 130;
    let body = '', yAt = PAD.t;
    for (const t of tk) body += '<line x1="' + x(t) + '" x2="' + x(t) + '" y1="' + (PAD.t - 4) + '" y2="' + (h - PAD.b + 2) + '" stroke="var(--rule, #9FDCE9)" stroke-width="' + (t === 0 ? 1 : 0.5) + '"/>';
    items.forEach((it, i) => {
      const rh = rowsH[i], y = yAt + (rh - bh) / 2, x1 = x(it.v), cy = y + bh - 3; yAt += rh;
      if (it.gap) { body += '<text class="pc-gap" x="' + LX + '" y="' + cy + '" font-size="9.5" text-anchor="end" font-style="italic" fill="var(--ink-3, #00657B)">⋯ ' + esc(it.label) + '</text>'; return; }
      body += '<g class="pc-mark' + (it.taranis ? ' pc-taranis' : '') + '" data-peer="' + esc(it.id) + '" tabindex="0">'
        + svgLabel(LX, cy, it.label, { max: LBL, size: 10, lh: 11, fill: 'var(--ink-2, #14131B)', weight: it.taranis ? 700 : null })
        + '<rect x="' + Math.min(x0, x1) + '" y="' + y + '" width="' + Math.max(1, Math.abs(x1 - x0)) + '" height="' + bh + '" fill="' + (it.taranis ? 'var(--pc-taranis, ' + TARANIS_HEX + ')' : it.v < 0 ? NEG : 'var(--good, #00657B)') + '"/>'
        // a negative value sits left of its bar, unless that would run into the fund names: then inside the bar, in white
        + (it.v < 0 && Math.min(x0, x1) - 36 < LX + 6 && Math.abs(x1 - x0) > 40
          ? '<text x="' + (Math.min(x0, x1) + 4) + '" y="' + cy + '" font-size="9" font-weight="700" fill="' + (it.taranis ? '#14131B' : 'var(--pc-on-neg, #F6FBFC)') + '">' + pct(it.v) + '</text>'
          : '<text x="' + (it.v < 0 ? Math.min(x0, x1) - 3 : Math.max(x0, x1) + 3) + '" y="' + cy + '" font-size="9" text-anchor="' + (it.v < 0 ? 'end' : 'start') + '" fill="var(--ink-3, #00657B)"' + (it.taranis ? ' font-weight="700"' : '') + '>' + pct(it.v) + '</text>')
        + '<title>' + esc(it.label + ': ' + pct(it.v)) + '</title></g>';
    });
    if (isNum(o.median)) { const xm = x(Number(o.median)); body += '<line class="pc-median" x1="' + xm + '" x2="' + xm + '" y1="' + (PAD.t - 4) + '" y2="' + (h - PAD.b + 4) + '" stroke="' + MEDIAN + '" stroke-width="1.2" stroke-dasharray="5 3"/><text x="' + xm + '" y="' + (h - PAD.b + 16) + '" font-size="9.5" text-anchor="middle" fill="var(--ink-3, #00657B)">Median ' + pct(Number(o.median)) + '</text>'; }
    for (const t of tk) body += '<text class="pc-tick" x="' + x(t) + '" y="' + (h - PAD.b + 30) + '" font-size="9.5" text-anchor="middle" fill="var(--ink-3, #00657B)">' + tf(t) + '</text>';
    return { svg: frame(h, o.title, o.asOf, body, o.xLabel || 'Return (%)'), plotted: items.filter(i => !i.gap).length + gap, dropped, hidden: gap };
  }

  // 2/3. Scatter (17 Dec 2026): optional log axes (AUM), colour by bucket (legend: only the buckets present), Taranis an
  //    orange diamond with its name. Optional: dashed reference lines (o.refX, o.refY: the peer medians) with four labelled
  //    areas (o.quadrants: { tl, tr, bl, br }), a "Better ↗" hint (o.better), and a short name beside every dot
  //    (o.labels: 'all' | 'none' | 'auto' = all up to 20 dots). Round ticks on both axes.
  function scatter(o) {
    const lgX = !!o.logX, lgY = !!o.logY;
    const ok = (r) => isNum(r[o.xKey]) && isNum(r[o.yKey]) && (!lgX || Number(r[o.xKey]) > 0) && (!lgY || Number(r[o.yKey]) > 0);
    const rows = o.rows.filter(ok), dropped = o.rows.length - rows.length;
    const pts = rows.map(r => ({ id: r[o.idKey], label: r[o.labelKey], short: o.shortKey && r[o.shortKey] ? r[o.shortKey] : shortName(r[o.labelKey]), x: Number(r[o.xKey]), y: Number(r[o.yKey]), c: o.colorKey ? r[o.colorKey] : null, tip: o.tipKey ? r[o.tipKey] : null }));
    const tOk = o.taranis && isNum(o.taranis.x) && isNum(o.taranis.y) && (!lgX || o.taranis.x > 0) && (!lgY || o.taranis.y > 0);
    if (tOk) pts.push({ id: 'taranis', label: o.taranis.label || 'Taranis', short: o.taranis.label || 'Taranis', x: Number(o.taranis.x), y: Number(o.taranis.y), taranis: true, tip: o.taranis.tip });
    if (!pts.length) return { svg: frame(PAD.t + PAD.b + 40, o.title, o.asOf, '<text x="' + PAD.l + '" y="' + (PAD.t + 20) + '" font-size="10.5">No figures to plot</text>'), plotted: 0, dropped };
    const h = o.height || 420, R = W - PAD.r - 8, B = h - PAD.b - 12, T0 = PAD.t + 6;
    const ax = axisOf(pts.map(p => p.x).concat(isNum(o.refX) ? [Number(o.refX)] : []), { log: lgX, zero: !lgX }), ay = axisOf(pts.map(p => p.y).concat(isNum(o.refY) ? [Number(o.refY)] : []), { log: lgY, zero: !lgY });
    const X = (v) => scale(ax.lo, ax.hi, PAD.l, R)(ax.f(v)), Y = (v) => scale(ay.lo, ay.hi, B, T0)(ay.f(v));
    const fx = tickFmt(o.xFmt === 'm' ? 'm' : o.xFmt === 'u' ? 'u' : 'pct'), fy = tickFmt(o.yFmt === 'm' ? 'm' : o.yFmt === 'u' ? 'u' : 'pct');
    let body = '';
    for (const t of ay.ticks) body += '<line x1="' + PAD.l + '" x2="' + R + '" y1="' + Y(t) + '" y2="' + Y(t) + '" stroke="var(--rule, #9FDCE9)" stroke-width="' + (!lgY && t === 0 ? 1.2 : 0.5) + '"/>'
      + '<text class="pc-tick" x="' + (PAD.l - 6) + '" y="' + (Y(t) + 3) + '" font-size="9.5" text-anchor="end" fill="var(--ink-3, #00657B)">' + fy(t) + '</text>';
    for (const t of ax.ticks) body += '<line x1="' + X(t) + '" x2="' + X(t) + '" y1="' + T0 + '" y2="' + B + '" stroke="var(--rule, #9FDCE9)" stroke-width="' + (!lgX && t === 0 ? 1.2 : 0.5) + '"/>'
      + '<text class="pc-tick" x="' + X(t) + '" y="' + (B + 17) + '" font-size="9.5" text-anchor="middle" fill="var(--ink-3, #00657B)">' + fx(t) + '</text>';
    // reference lines (peer medians) and the four areas they make
    const q = o.quadrants || {}, small = (x, y, t, anchor, cls) => '<text class="' + (cls || 'pc-quad') + '" x="' + x + '" y="' + y + '" font-size="9.5" text-anchor="' + anchor + '" fill="var(--ink-3, #00657B)">' + esc(t) + '</text>';
    if (isNum(o.refX)) { const xm = X(Number(o.refX)); body += '<line class="pc-ref" x1="' + xm + '" x2="' + xm + '" y1="' + T0 + '" y2="' + B + '" stroke="var(--ink-3, #00657B)" stroke-dasharray="5 4"><title>' + esc((o.refXLabel || 'Peer median') + ': ' + fx(Number(o.refX)).replace(/^\+/, '')) + '</title></line>'; }
    if (isNum(o.refY)) { const ym = Y(Number(o.refY)); body += '<line class="pc-ref" x1="' + PAD.l + '" x2="' + R + '" y1="' + ym + '" y2="' + ym + '" stroke="var(--ink-3, #00657B)" stroke-dasharray="5 4"><title>' + esc((o.refYLabel || 'Peer median') + ': ' + fy(Number(o.refY)).replace(/^\+/, '')) + '</title></line>'; }
    const hint = o.better ? 16 : 0;
    if (q.tr) body += small(R - 4, T0 + 12 + hint, q.tr, 'end'); if (q.tl) body += small(PAD.l + 4, T0 + 12, q.tl, 'start');
    if (q.br) body += small(R - 4, B - 6, q.br, 'end'); if (q.bl) body += small(PAD.l + 4, B - 6, q.bl, 'start');
    if (o.better) body += '<text class="pc-better" x="' + (R - 4) + '" y="' + (T0 + 12) + '" font-size="10" font-weight="700" text-anchor="end" fill="var(--good, #00657B)">' + esc(o.better === true ? 'Better ↗' : o.better) + '</text>';
    // dots, then Taranis on top; labels placed where they do not overlap one already placed
    const placed = [], fits = (b) => b.x1 >= PAD.l && b.x2 <= R + 4 && b.y1 >= T0 - 2 && b.y2 <= B + 2 && !placed.some(p => b.x1 < p.x2 && b.x2 > p.x1 && b.y1 < p.y2 && b.y2 > p.y1);
    const labelAll = o.labels === 'all' || (o.labels !== 'none' && (o.labels === 'auto' || o.labels === undefined ? pts.filter(p => !p.taranis).length <= 20 : false));
    const order = pts.filter(p => !p.taranis).concat(pts.filter(p => p.taranis));
    for (const p of order) placed.push({ x1: X(p.x) - 5, x2: X(p.x) + 5, y1: Y(p.y) - 5, y2: Y(p.y) + 5 });
    const labelOf = (p) => {
      const t = p.taranis ? p.short : p.short, w = t.length * (p.taranis ? 6.4 : 5.4) + 4, cx = X(p.x), cy = Y(p.y);
      const tries = [[cx + 8, cy + 3.5, 'start'], [cx - 8, cy + 3.5, 'end'], [cx, cy - 9, 'middle'], [cx, cy + 15, 'middle']];
      for (const [lx, ly, an] of tries) {
        const x1 = an === 'start' ? lx : an === 'end' ? lx - w : lx - w / 2, b = { x1, x2: x1 + w, y1: ly - 9, y2: ly + 2 };
        if (fits(b)) { placed.push(b); return '<text class="pc-dotlabel" x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" font-size="' + (p.taranis ? 10 : 9) + '" text-anchor="' + an + '"' + (p.taranis ? ' font-weight="700" fill="var(--pc-taranis-text, #936400)"' : ' fill="var(--ink-2, #14131B)"') + ' pointer-events="none">' + esc(t) + '</text>'; }
      }
      return p.taranis ? '<text class="pc-dotlabel" x="' + (cx + 9) + '" y="' + (cy - 7) + '" font-size="10" font-weight="700" fill="var(--pc-taranis-text, #936400)" pointer-events="none">' + esc(t) + '</text>' : '';
    };
    const marks = [], labels = [];
    for (const p of order) {
      const cx = X(p.x), cy = Y(p.y);
      if (p.taranis) marks.push('<g class="pc-mark pc-taranis" data-peer="taranis" tabindex="0"><path d="M' + cx + ' ' + (cy - 8) + ' L' + (cx + 8) + ' ' + cy + ' L' + cx + ' ' + (cy + 8) + ' L' + (cx - 8) + ' ' + cy + ' Z" fill="var(--pc-taranis, ' + TARANIS_HEX + ')"/><title>' + esc(p.tip || p.label) + '</title></g>');
      else marks.push('<g class="pc-mark" data-peer="' + esc(p.id) + '" tabindex="0"><circle cx="' + cx + '" cy="' + cy + '" r="4.5" fill="' + (BUCKET_COLOURS[p.c] || NOBUCKET) + '" fill-opacity="0.85"/>'
        + '<title>' + esc(p.tip || (p.label + (p.c ? ' (' + p.c + ')' : ''))) + '</title></g>');
    }
    // Taranis's label first (always), then the peers' when they are labelled
    for (const p of order.slice().reverse()) if (p.taranis || labelAll) labels.push(labelOf(p));
    body += marks.join('') + labels.join('');
    // legend: only the categories present in this chart
    if (o.colorKey || tOk) {
      const peers = pts.filter(p => !p.taranis), leg = [];
      if (o.colorKey) { for (const k of Object.keys(BUCKET_COLOURS)) if (peers.some(p => p.c === k)) leg.push(['dot', BUCKET_COLOURS[k], k]); if (peers.some(p => !BUCKET_COLOURS[p.c])) leg.push(['dot', NOBUCKET, 'Not classified']); }
      if (tOk) leg.push(['diamond', 'var(--pc-taranis, ' + TARANIS_HEX + ')', 'Taranis']);
      let lx = PAD.l; body += '<g class="pc-legend">';
      for (const [kind, c, k] of leg) {
        body += (kind === 'dot' ? '<circle cx="' + lx + '" cy="' + (h - 30) + '" r="4" fill="' + c + '"/>' : '<path class="pc-taranis-t" d="M' + lx + ' ' + (h - 36) + ' l6 6 l-6 6 l-6 -6 z" fill="' + c + '"/>')
          + '<text x="' + (lx + 8) + '" y="' + (h - 26) + '" font-size="9.5" fill="var(--ink-2, #14131B)">' + esc(k) + '</text>';
        lx += 18 + k.length * 6;
      }
      body += '</g>';
    }
    // the count left out goes to the card's footnote (chartBox: "n without a figure not shown"); kept here as a description
    const note = dropped ? '<desc>' + dropped + ' without both figures not shown</desc>' : '';
    return { svg: frame(h, o.title, o.asOf, note + body, o.xLabel, o.yLabel), plotted: pts.length, dropped };
  }

  // Count bars (16 Dec 2026): one block per characteristic (size band, bucket, style, strategy, geography), one bar per value,
  // with the count at the end of the bar and the share in the tooltip. 'n/a' (not stored) is drawn hatched, never left out.
  function countBars(o) {
    const groups = (o.groups || []).filter(g => g.items && g.items.length);
    const rowH = 20, gapG = 24, nBars = groups.reduce((a, g) => a + g.items.length, 0);
    if (!nBars) return { svg: frame(PAD.t + PAD.b + 40, o.title, o.asOf, '<text x="' + PAD.l + '" y="' + (PAD.t + 20) + '" font-size="10.5">No funds to count</text>'), plotted: 0, dropped: 0 };
    // o.width (16 Dec 2026): a narrower drawing for small multiples, so the text keeps its size when two sit side by side
    const WW = o.width || W, h = PAD.t + groups.length * gapG + nBars * rowH + 36, L = o.width ? 150 : 200, R = WW - PAD.r - 70;
    const max = Math.max(1, ...groups.flatMap(g => g.items.map(i => i[1])));
    let y = PAD.t, body = '<defs><pattern id="pc-hatch-c" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="var(--ink-3, #00657B)" stroke-width="1.2"/></pattern></defs>';
    for (const g of groups) {
      body += '<text x="16" y="' + (y + 15) + '" font-size="10.5" font-weight="700" fill="var(--ink, #14131B)">' + esc(g.label) + (g.note ? '<tspan font-weight="400" fill="var(--ink-3, #00657B)"> · ' + esc(g.note) + '</tspan>' : '') + '</text>';
      y += gapG;
      for (const [k, c] of g.items) {
        const w = Math.max(2, (R - L) * c / max), na = k === 'n/a' || k === 'Not stored', share = g.total ? Math.round(c / g.total * 100) : null;
        body += '<g class="pc-bar"><text x="' + (L - 8) + '" y="' + (y + 11) + '" font-size="9.5" text-anchor="end" fill="var(--ink-2, #14131B)">' + esc(String(k).length > 30 ? String(k).slice(0, 29) + '…' : k) + '</text>'
          + '<rect x="' + L + '" y="' + y + '" width="' + w.toFixed(1) + '" height="' + (rowH - 6) + '" rx="2" fill="' + (na ? 'url(#pc-hatch-c)' : 'var(--chart-1, #00A1C4)') + '"' + (na ? ' stroke="var(--rule, #9FDCE9)"' : ' fill-opacity="0.85"') + '/>'
          + '<text x="' + (L + w + 6).toFixed(1) + '" y="' + (y + 11) + '" font-size="9.5" font-weight="600" fill="var(--ink, #14131B)">' + c + (share !== null ? '<tspan font-weight="400" fill="var(--ink-3, #00657B)"> (' + share + '%)</tspan>' : '') + '</text>'
          + '<title>' + esc(g.label + ': ' + k + ', ' + c + ' fund' + (c === 1 ? '' : 's') + (share !== null ? ' (' + share + '% of ' + g.total + ')' : '')) + '</title></g>';
        y += rowH;
      }
    }
    let svg = frame(h, o.title, o.asOf, body, 'Funds (count)');
    if (o.width) svg = svg.replace('viewBox="0 0 ' + W + ' ', 'viewBox="0 0 ' + WW + ' ').replace('<text x="' + ((W + PAD.l - PAD.r) / 2) + '"', '<text x="' + ((WW + PAD.l - PAD.r) / 2) + '"');
    return { svg, plotted: nBars, dropped: 0 };
  }

  // 4. Histogram of returns with Taranis' position marked. Bins run between round values (17 Dec 2026).
  function histogram(o) {
    const vals = o.values.filter(isNum).map(Number), dropped = o.values.length - vals.length, h = 300;
    if (!vals.length) return { svg: frame(PAD.t + PAD.b + 40, o.title, o.asOf, '<text x="' + PAD.l + '" y="' + (PAD.t + 20) + '" font-size="10.5">No figures to plot</text>'), plotted: 0, dropped };
    const all = isNum(o.taranis) ? vals.concat(Number(o.taranis)) : vals;
    let a = Math.min(...all), b = Math.max(...all); if (a === b) { a -= 0.01; b += 0.01; }
    const edges = niceTicks(a, b, o.bins || 8), lo = edges[0], hi = edges[edges.length - 1], n = edges.length - 1, counts = new Array(n).fill(0);
    for (const v of vals) { let i = edges.findIndex((e, k) => k < n && v >= e - 1e-12 && v < edges[k + 1] - 1e-12); if (i < 0) i = n - 1; counts[i]++; }
    const X = scale(lo, hi, PAD.l, W - PAD.r), Y = scale(0, Math.max(...counts), h - PAD.b, PAD.t);
    let body = '';
    counts.forEach((c, i) => { body += '<rect x="' + X(edges[i]) + '" y="' + Y(c) + '" width="' + Math.max(1, X(edges[i + 1]) - X(edges[i]) - 2) + '" height="' + (h - PAD.b - Y(c)) + '" fill="var(--chart-0, #9FDCE9)" fill-opacity="0.75"><title>' + c + ' funds, ' + tPct(edges[i]) + ' to ' + tPct(edges[i + 1]) + '</title></rect>'; });
    const every = edges.length > 9 ? 2 : 1;
    edges.forEach((t, i) => { if (i % every === 0 || i === edges.length - 1) body += '<text class="pc-tick" x="' + X(t) + '" y="' + (h - PAD.b + 16) + '" font-size="9.5" text-anchor="middle" fill="var(--ink-3, #00657B)">' + tPct(t) + '</text>'; });
    if (isNum(o.taranis)) { const xt = X(Number(o.taranis)); body += '<g class="pc-mark pc-taranis" data-peer="taranis"><line x1="' + xt + '" x2="' + xt + '" y1="' + PAD.t + '" y2="' + (h - PAD.b) + '" stroke="var(--pc-taranis, ' + TARANIS_HEX + ')" stroke-width="2"/><text x="' + xt + '" y="' + (PAD.t - 4) + '" font-size="9.5" text-anchor="middle" fill="var(--pc-taranis-text, #936400)">Taranis ' + pct(Number(o.taranis)) + '</text></g>'; }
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
      body += '<text x="' + (PAD.l + 54) + '" y="' + (y + 15) + '" font-size="10" text-anchor="end" fill="var(--ink-2, #14131B)">' + esc(d.label) + '</text>';
      for (const [k, c] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
        const x0 = X(at), x1 = X(at + c);
        body += '<rect x="' + x0 + '" y="' + y + '" width="' + Math.max(1, x1 - x0 - 1) + '" height="22" fill="var(--chart-' + (k === 'n/a' ? 'na' : [1, 2, 3, 4, 5, 6][ci % 6]) + ', ' + ['#00A1C4', '#C48500', '#00657B', '#DAB360', '#9FDCE9', '#936400'][ci % 6] + ')"' + (k === 'n/a' ? ' fill-opacity="0.35"' : '') + '><title>' + esc(d.label + ': ' + k + ' — ' + c) + '</title></rect>';
        if (x1 - x0 > 40) body += '<text x="' + (x0 + 4) + '" y="' + (y + 15) + '" font-size="9.5" fill="' + (k === 'n/a' ? 'var(--ink, #14131B)' : ['#14131B', '#14131B', 'var(--bk-high-on, #F6FBFC)', '#14131B', 'var(--ink, #14131B)', '#F6FBFC'][ci % 6]) + '">' + esc(k.slice(0, Math.floor((x1 - x0) / 7))) + '</text>';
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
      body += '<text x="' + (PAD.l + 114) + '" y="' + (y + 13) + '" font-size="10" text-anchor="end" fill="var(--ink-2, #14131B)">' + esc(f.label) + '</text>'
        + '<rect x="' + X(0) + '" y="' + y + '" width="' + (X(1) - X(0)) + '" height="16" fill="var(--rule, #9FDCE9)"/>'
        + '<rect x="' + X(0) + '" y="' + y + '" width="' + (X(share) - X(0)) + '" height="16" fill="var(--chart-1, #00A1C4)"><title>' + have + ' of ' + n + '</title></rect>'
        + '<text x="' + (X(1) + 6) + '" y="' + (y + 13) + '" font-size="10" fill="var(--ink-2, #14131B)">' + Math.round(share * 100) + '%</text>';
    });
    return { svg: frame(h, o.title, o.asOf, body, 'Share of peers (%)'), plotted: n, dropped: 0 };
  }

  // 7. Over time: Taranis vs group medians by month. Missing months leave a gap, never a 0.
  function overTime(o) {
    const periods = o.periods, h = 320;
    const vals = o.series.flatMap(s => s.points.map(p => p.value)).filter(isNum).map(Number);
    if (!vals.length || !periods.length) return { svg: frame(PAD.t + PAD.b + 40, o.title, o.asOf, '<text x="' + PAD.l + '" y="' + (PAD.t + 20) + '" font-size="10.5">No monthly history yet</text>'), plotted: 0, dropped: 0 };
    const [lo0, hi0] = niceRange(vals, true), tk = niceTicks(lo0, hi0, 4), lo = tk[0], hi = tk[tk.length - 1], X = scale(0, Math.max(1, periods.length - 1), PAD.l, W - PAD.r - 90), Y = scale(lo, hi, h - PAD.b, PAD.t);
    let body = '';
    for (const t of tk) body += '<text class="pc-tick" x="' + (PAD.l - 6) + '" y="' + (Y(t) + 3) + '" font-size="9.5" text-anchor="end" fill="var(--ink-3, #00657B)">' + tPct(t) + '</text>';
    periods.forEach((p, i) => { body += '<text x="' + X(i) + '" y="' + (h - PAD.b + 16) + '" font-size="9.5" text-anchor="middle" fill="var(--ink-3, #00657B)">' + esc(p) + '</text>'; });
    o.series.forEach((s, si) => {
      const at = new Map(s.points.map(p => [p.period, p.value]));
      let d = '', pen = false;
      periods.forEach((p, i) => { const v = at.get(p); if (isNum(v)) { d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(Number(v)).toFixed(1) + ' '; pen = true; } else pen = false; });
      const colour = s.taranis ? 'var(--pc-taranis, #C48500)' : SERIES[si % SERIES.length];
      body += '<path d="' + d.trim() + '" fill="none" stroke="' + colour + '" stroke-width="' + (s.taranis ? 3 : 1.8) + '"><title>' + esc(s.name) + '</title></path>'
        + '<text x="' + (W - PAD.r - 84) + '" y="' + (PAD.t + 12 + si * 14) + '" font-size="9.5" fill="' + (s.taranis ? 'var(--pc-taranis-text, #936400)' : 'var(--ink, #14131B)') + '">' + esc(s.name) + '</text>';
    });
    return { svg: frame(h, o.title, o.asOf, body, 'Month', 'Return (%)'), plotted: vals.length, dropped: 0 };
  }

  const TARANIS = 'var(--pc-taranis, ' + TARANIS_HEX + ')';
  const TARANIS_TXT = 'var(--pc-taranis-text, #936400)';   // 17 Dec 2026: Taranis's label text, AA on Light (Accent 4) and Dark (Accent 3)
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthLabel = (p) => MONTHS[Number(String(p).slice(5, 7)) - 1] || String(p);
  const empty = (o, text) => ({ svg: frame(PAD.t + PAD.b + 40, o.title, o.asOf, '<text x="' + PAD.l + '" y="' + (PAD.t + 20) + '" font-size="10.5" fill="var(--ink-2, #14131B)">' + esc(text) + '</text>'), plotted: 0, dropped: 0 });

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
    for (const t of tk) body += '<line x1="' + PAD.l + '" x2="' + (W - PAD.r) + '" y1="' + Y(t) + '" y2="' + Y(t) + '" stroke="var(--rule, #9FDCE9)" stroke-width="0.6"/>'
      + '<text class="pc-tick" x="' + (PAD.l - 6) + '" y="' + (Y(t) + 3) + '" font-size="9.5" text-anchor="end" fill="var(--ink-3, #00657B)">' + tPct(t) + '</text>';
    body += '<line x1="' + PAD.l + '" x2="' + (W - PAD.r) + '" y1="' + Y(0) + '" y2="' + Y(0) + '" stroke="var(--ink-3, #00657B)" stroke-width="0.8"/>';
    months.forEach((m, i) => {
      const v = Number(m.value), cx = X(i + 0.5), y0 = Y(0), y1 = Y(v);
      body += '<g class="pc-mark pc-month" data-period="' + esc(m.period) + '"><rect x="' + (cx - bw / 2) + '" y="' + Math.min(y0, y1) + '" width="' + bw + '" height="' + Math.max(1, Math.abs(y1 - y0)) + '" rx="2" fill="' + (v < 0 ? NEG : 'var(--good, #00657B)') + '" fill-opacity="0.85"/>'
        + '<text x="' + cx + '" y="' + (v < 0 ? y1 + 12 : y1 - 4) + '" font-size="9.5" text-anchor="middle" fill="var(--ink-2, #14131B)">' + pct(v) + '</text>'
        + '<text x="' + cx + '" y="' + (h - PAD.b + 16) + '" font-size="9.5" text-anchor="middle" fill="var(--ink-3, #00657B)">' + esc(monthLabel(m.period)) + '</text>'
        + '<title>' + esc(monthLabel(m.period) + ' ' + String(m.period).slice(0, 4) + ': ' + pct(v)) + '</title></g>';
    });
    if (cum.length) {
      const at = new Map(cum.map(c => [c.period, Number(c.value)])); let d = '', pen = false, last = null;
      months.forEach((m, i) => { const v = at.get(m.period); if (isNum(v)) { d += (pen ? 'L' : 'M') + X(i + 0.5).toFixed(1) + ' ' + Y(v).toFixed(1) + ' '; pen = true; last = { i, v }; } else pen = false; });
      body += '<path class="pc-cum" d="' + d.trim() + '" fill="none" stroke="' + TARANIS + '" stroke-width="2.5" stroke-linejoin="round"/>';
      for (const m of months) { const v = at.get(m.period); if (isNum(v)) body += '<circle cx="' + X(months.indexOf(m) + 0.5) + '" cy="' + Y(v) + '" r="3" fill="' + TARANIS + '"><title>' + esc('Compounded to ' + monthLabel(m.period) + ': ' + pct(v)) + '</title></circle>'; }
      if (last) body += '<text x="' + (X(last.i + 0.5) + bw / 2 + 6) + '" y="' + (Y(last.v) + 4) + '" font-size="10" font-weight="700" text-anchor="start" fill="' + TARANIS_TXT + '">' + pct(last.v) + '</text>';
      body += '<g class="pc-legend"><rect x="' + PAD.l + '" y="' + (h - 22) + '" width="10" height="10" fill="var(--good, #00657B)"/><text x="' + (PAD.l + 14) + '" y="' + (h - 13) + '" font-size="9.5" fill="var(--ink-2, #14131B)">Month</text>'
        + '<line x1="' + (PAD.l + 60) + '" x2="' + (PAD.l + 76) + '" y1="' + (h - 17) + '" y2="' + (h - 17) + '" stroke="' + TARANIS + '" stroke-width="2.5"/><text x="' + (PAD.l + 80) + '" y="' + (h - 13) + '" font-size="9.5" fill="var(--ink-2, #14131B)">' + esc(o.cumLabel || 'Compounded since ' + monthLabel(months[0].period)) + '</text></g>';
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
    for (const t of tk) body += '<line x1="' + X(t) + '" x2="' + X(t) + '" y1="' + PAD.t + '" y2="' + (PAD.t + rowsH - gapM + 4) + '" stroke="var(--rule, #9FDCE9)" stroke-width="0.6"/>'
      + '<text class="pc-tick" x="' + X(t) + '" y="' + (PAD.t + rowsH + 6) + '" font-size="9.5" text-anchor="middle" fill="var(--ink-3, #00657B)">' + tPct(t) + '</text>';
    body += '<line x1="' + x0 + '" x2="' + x0 + '" y1="' + PAD.t + '" y2="' + (PAD.t + rowsH - gapM + 4) + '" stroke="var(--ink-3, #00657B)" stroke-width="0.8"/>';
    for (const m of metrics) {
      body += '<text x="' + (PAD.l + 62) + '" y="' + (y + (series.length * (bh + 3)) / 2 + 4) + '" font-size="10.5" font-weight="600" text-anchor="end" fill="var(--ink, #14131B)">' + esc(m.label) + '</text>';
      series.forEach((s, si) => {
        const v = s.values[m.key], c = s.taranis ? TARANIS : SERIES[(si - (series[0] && series[0].taranis ? 1 : 0)) % SERIES.length];
        if (isNum(v)) {
          const x1 = X(Number(v));
          body += '<g class="pc-mark' + (s.taranis ? ' pc-taranis' : '') + '" data-peer="' + esc(s.id) + '" tabindex="0"><rect x="' + Math.min(x0, x1) + '" y="' + y + '" width="' + Math.max(1.5, Math.abs(x1 - x0)) + '" height="' + bh + '" rx="2" fill="' + c + '"/>'
            + '<text x="' + (Number(v) < 0 ? Math.min(x0, x1) - 3 : Math.max(x0, x1) + 3) + '" y="' + (y + bh - 3) + '" font-size="9" text-anchor="' + (Number(v) < 0 ? 'end' : 'start') + '" fill="var(--ink-2, #14131B)"' + (s.taranis ? ' font-weight="700"' : '') + '>' + pct(Number(v)) + '</text>'
            + '<title>' + esc(s.label + ', ' + m.label + ': ' + pct(Number(v))) + '</title></g>';
        } else body += '<text x="' + (x0 + 4) + '" y="' + (y + bh - 3) + '" font-size="9" font-style="italic" fill="var(--ink-3, #00657B)">n/a<title>' + esc(s.label + ', ' + m.label + ': no figure') + '</title></text>';
        y += bh + 3;
      });
      y += gapM;
    }
    let lx = PAD.l, ly = PAD.t + rowsH + 26;
    series.forEach((s, si) => {
      const c = s.taranis ? TARANIS : SERIES[(si - (series[0] && series[0].taranis ? 1 : 0)) % SERIES.length];
      if (si && si % 3 === 0) { lx = PAD.l; ly += 16; }
      body += '<rect x="' + lx + '" y="' + (ly - 9) + '" width="10" height="10" rx="2" fill="' + c + '"/><text x="' + (lx + 14) + '" y="' + ly + '" font-size="9.5" fill="var(--ink-2, #14131B)"' + (s.taranis ? ' font-weight="700"' : '') + '>' + esc(String(s.label).length > 34 ? String(s.label).slice(0, 33) + '…' : s.label) + '<title>' + esc(s.label) + '</title></text>';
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
      body += svgLabel(L - 8, y + 2, m.label, { max: 18, size: 11.5, lh: 12, weight: 600, fill: 'var(--ink, #14131B)' })
        + '<text x="' + (L - 8) + '" y="' + (y + 19) + '" font-size="9" text-anchor="end" fill="var(--ink-3, #00657B)">' + vals.length + ' peers</text>'
        + '<line x1="' + X(s[0]) + '" x2="' + X(s[s.length - 1]) + '" y1="' + y + '" y2="' + y + '" stroke="var(--rule, #9FDCE9)" stroke-width="1.5"/>'
        + '<rect x="' + X(q(0.25)) + '" y="' + (y - 7) + '" width="' + Math.max(1, X(q(0.75)) - X(q(0.25))) + '" height="14" rx="3" fill="var(--chart-1, #00A1C4)" fill-opacity="0.14" stroke="var(--chart-1, #00A1C4)" stroke-opacity="0.4"><title>Middle half of the peers: ' + pct(q(0.25)) + ' to ' + pct(q(0.75)) + '</title></rect>'
        + '<line x1="' + X(q(0.5)) + '" x2="' + X(q(0.5)) + '" y1="' + (y - 8) + '" y2="' + (y + 8) + '" stroke="var(--ink-2, #14131B)" stroke-width="1.5"><title>Median ' + pct(q(0.5)) + '</title></line>'
        + '<text x="' + X(s[0]) + '" y="' + (y + 20) + '" font-size="9" text-anchor="middle" fill="var(--ink-3, #00657B)">' + pct(s[0]) + '</text>'
        + '<text x="' + X(s[s.length - 1]) + '" y="' + (y + 20) + '" font-size="9" text-anchor="middle" fill="var(--ink-3, #00657B)">' + pct(s[s.length - 1]) + '</text>';
      for (const r of o.rows) if (isNum(r[m.key])) body += '<circle class="pc-mark" data-peer="' + esc(r[o.idKey || 'id']) + '" cx="' + X(Number(r[m.key])) + '" cy="' + y + '" r="2.6" fill="var(--chart-0, #9FDCE9)" fill-opacity="0.45"><title>' + esc(r[o.labelKey || 'name'] + ': ' + pct(Number(r[m.key]))) + '</title></circle>';
      (o.highlight || []).forEach((id, hi2) => { const r = o.rows.find(x => x[o.idKey || 'id'] === id); if (r && isNum(r[m.key]))
        body += '<circle class="pc-mark" data-peer="' + esc(id) + '" cx="' + X(Number(r[m.key])) + '" cy="' + y + '" r="5.5" fill="none" stroke="' + SERIES[hi2 % SERIES.length] + '" stroke-width="2.2"><title>' + esc(r[o.labelKey || 'name'] + ': ' + pct(Number(r[m.key]))) + '</title></circle>'; });
      if (isNum(tv)) {
        const tx = X(Number(tv)), above = vals.filter(v => v > Number(tv)).length;
        body += '<g class="pc-mark pc-taranis" data-peer="taranis"><path d="M' + tx + ' ' + (y - 8) + ' L' + (tx + 7) + ' ' + y + ' L' + tx + ' ' + (y + 8) + ' L' + (tx - 7) + ' ' + y + ' Z" fill="' + TARANIS + '"/>'
          + '<title>Taranis: ' + pct(Number(tv)) + '</title></g>'
          + '<text x="' + (R + 10) + '" y="' + (y + 4) + '" font-size="10" font-weight="700" fill="' + TARANIS_TXT + '">Taranis ' + pct(Number(tv)) + '</text>'
          + '<text x="' + (R + 10) + '" y="' + (y + 17) + '" font-size="9" fill="var(--ink-3, #00657B)">rank ' + (above + 1) + ' of ' + (vals.length + 1) + '</text>';
      } else body += '<text x="' + (R + 10) + '" y="' + (y + 4) + '" font-size="9.5" font-style="italic" fill="var(--ink-3, #00657B)">Taranis: no figure</text>';
    });
    body += '<g class="pc-legend"><path class="pc-taranis-t" d="M' + PAD.l + ' ' + (h - 18) + ' l6 6 l-6 6 l-6 -6 z" fill="' + TARANIS + '"/><text x="' + (PAD.l + 10) + '" y="' + (h - 8) + '" font-size="9.5" fill="var(--ink-2, #14131B)">Taranis</text>'
      + '<circle cx="' + (PAD.l + 70) + '" cy="' + (h - 12) + '" r="3" fill="var(--chart-0, #9FDCE9)" fill-opacity="0.5"/><text x="' + (PAD.l + 78) + '" y="' + (h - 8) + '" font-size="9.5" fill="var(--ink-2, #14131B)">A peer</text>'
      + '<rect x="' + (PAD.l + 130) + '" y="' + (h - 18) + '" width="18" height="11" rx="3" fill="var(--chart-1, #00A1C4)" fill-opacity="0.14" stroke="var(--chart-1, #00A1C4)" stroke-opacity="0.4"/><text x="' + (PAD.l + 152) + '" y="' + (h - 8) + '" font-size="9.5" fill="var(--ink-2, #14131B)">Middle half, line = median</text>'
      + ((o.highlight || []).length ? '<circle cx="' + (PAD.l + 300) + '" cy="' + (h - 12) + '" r="5" fill="none" stroke="' + SERIES[0] + '" stroke-width="2"/><text x="' + (PAD.l + 310) + '" y="' + (h - 8) + '" font-size="9.5" fill="var(--ink-2, #14131B)">A peer you chose</text>' : '') + '</g>';
    return { svg: frame(h, o.title, o.asOf, body), plotted: metrics.length, dropped: 0 };
  }

  // 11. Lines over months (15 Dec 2026): cumulative return or drawdown. o.series: [{ id, label, points: [{ period, value }], taranis? }],
  //     o.periods: the months on the x axis. A missing month breaks the line (never read as 0). o.area fills down to 0 (drawdowns).
  function lines(o) {
    const periods = o.periods || [], series = (o.series || []).filter(s => s.points && s.points.some(p => isNum(p.value)));
    const vals = series.flatMap(s => s.points.map(p => p.value)).filter(isNum).map(Number);
    if (!vals.length || !periods.length) return empty(o, o.emptyText || 'No monthly returns for this period');
    const legendRows = Math.ceil(series.length / 3), h = 330 + legendRows * 16;
    let [lo0, hi0] = niceRange(vals, true); if (o.cap0) hi0 = 0;          // a drawdown is never above 0
    const tk = niceTicks(lo0, hi0, 5), lo = tk[0], hi = tk[tk.length - 1];
    const L = PAD.l, R = W - PAD.r - 58, X = (i) => L + (periods.length === 1 ? (R - L) / 2 : (i / (periods.length - 1)) * (R - L)), Y = scale(lo, hi, 330 - PAD.b, PAD.t + 6);
    let body = '';
    for (const t of tk) body += '<line x1="' + L + '" x2="' + R + '" y1="' + Y(t) + '" y2="' + Y(t) + '" stroke="var(--rule, #9FDCE9)" stroke-width="' + (t === 0 ? 1.2 : 0.6) + '"' + (t === 0 ? '' : '') + '/>'
      + '<text class="pc-tick" x="' + (L - 6) + '" y="' + (Y(t) + 3) + '" font-size="9.5" text-anchor="end" fill="var(--ink-3, #00657B)">' + tPct(t) + '</text>';
    const every = Math.max(1, Math.ceil(periods.length / 12));
    periods.forEach((p, i) => { if (i % every === 0 || i === periods.length - 1) body += '<text x="' + X(i) + '" y="' + (330 - PAD.b + 16) + '" font-size="9.5" text-anchor="middle" fill="var(--ink-3, #00657B)">' + esc(monthLabel(p) + (i === 0 || p.slice(5) === '01' ? ' ' + p.slice(2, 4) : '')) + '</text>'; });
    const colourOf = (s, i) => s.taranis ? TARANIS : s.median ? MEDIAN : s.index ? INDEX : (s.colour || SERIES[i % SERIES.length]);
    let pi = 0;
    const ordered = series.filter(s => !s.taranis).concat(series.filter(s => s.taranis));     // Taranis drawn last, on top
    const ends = [];
    for (const s of ordered) {
      const c = colourOf(s, s.taranis || s.median || s.index ? 0 : pi++), at = new Map(s.points.map(p => [p.period, p.value]));
      let d = '', pen = false, last = null, area = '';
      periods.forEach((p, i) => { const v = at.get(p); if (isNum(v)) { d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(Number(v)).toFixed(1) + ' '; pen = true; last = { i, v: Number(v) }; } else pen = false; });
      if (o.area && !/M.*M/.test(d)) area = '<path d="' + d.trim() + ' L' + X(last.i).toFixed(1) + ' ' + Y(0).toFixed(1) + ' L' + X(periods.indexOf(s.points.find(p => isNum(p.value)).period)).toFixed(1) + ' ' + Y(0).toFixed(1) + ' Z" fill="' + c + '" fill-opacity="' + (s.taranis ? 0.16 : 0) + '" stroke="none"/>';
      body += '<g class="pc-mark' + (s.taranis ? ' pc-taranis' : '') + '" data-peer="' + esc(s.id) + '">' + area
        + '<path d="' + d.trim() + '" fill="none" stroke="' + c + '" stroke-width="' + (s.taranis ? 3 : 1.8) + '" stroke-linejoin="round"' + (s.dashed || s.median ? ' stroke-dasharray="6 4"' : s.dotted ? ' stroke-dasharray="2 3"' : '') + '/>';
      periods.forEach((p, i) => { const v = at.get(p); if (isNum(v)) body += '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(Number(v)).toFixed(1) + '" r="' + (s.taranis ? 3 : 2.2) + '" fill="' + c + '"><title>' + esc(s.label + ', ' + monthLabel(p) + ' ' + p.slice(0, 4) + ': ' + pct(Number(v))) + '</title></circle>'; });
      if (last) ends.push({ x: X(last.i) + 6, y: Y(last.v) + 4, c, t: pct(last.v), b: s.taranis });
      body += '<title>' + esc(s.label) + '</title></g>';
    }
    // end labels, spread apart so that close values stay readable (12 px at least)
    ends.sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 12) ends[i].y = ends[i - 1].y + 12;
    for (const e of ends) body += '<text' + (e.b ? ' class="pc-taranis-t"' : '') + ' x="' + e.x + '" y="' + e.y.toFixed(1) + '" font-size="9.5" font-weight="' + (e.b ? 700 : 500) + '" fill="' + (e.b ? TARANIS_TXT : 'var(--ink, #14131B)') + '">' + e.t + '</text>';
    let lx = PAD.l, ly = 330 + 6; pi = 0;
    series.forEach((s, i) => {
      const c = colourOf(s, s.taranis || s.median || s.index ? 0 : pi++);
      if (i && i % 3 === 0) { lx = PAD.l; ly += 16; }
      body += '<line' + (s.taranis ? ' class="pc-taranis-t"' : '') + ' x1="' + lx + '" x2="' + (lx + 22) + '" y1="' + (ly - 4) + '" y2="' + (ly - 4) + '" stroke="' + c + '" stroke-width="' + (s.taranis ? 3 : 2) + '"' + (s.dashed || s.median ? ' stroke-dasharray="6 4"' : s.dotted ? ' stroke-dasharray="2 3"' : '') + '/><text x="' + (lx + 28) + '" y="' + ly + '" font-size="9.5" fill="var(--ink-2, #14131B)"' + (s.taranis ? ' font-weight="700"' : '') + '>' + esc(String(s.label).length > 36 ? String(s.label).slice(0, 35) + '…' : s.label) + '</text>';
      lx += 215;
    });
    return { svg: frame(h, o.title, o.asOf, body, null, o.yLabel || 'Return (%)'), plotted: series.length, dropped: (o.series || []).length - series.length };
  }

  // 12. Box and whisker (15 Dec 2026; 17 Dec 2026: small groups). One row per measure, each with its own scale.
  //     From o.minBox peers up (MIN_BOX = 10): whiskers 5th to 95th percentile, box 25th to 75th, line = median, each peer a
  //     faint dot, Taranis an orange diamond with its percentile and quartile. Below it there are too few peers for
  //     percentiles: each peer is a dot labelled with its short name on a round-ticked scale, and Taranis gets its rank
  //     ("2nd of 4"). Under each measure: "n of N peers"; its tooltip (o.rows[].leftOut) says which funds are left out and why.
  //     o.rows: [{ key, label, summary: { n, p5, p25, p50, p75, p95, min, max }, points: [{ id, label, short?, v }], taranis,
  //     standing, of, leftOut, taranisNote, fmt }]
  const ORD = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th');
  function boxWhisker(o) {
    const minBox = isNum(o.minBox) ? Number(o.minBox) : MIN_BOX;
    const rows = (o.rows || []).filter(r => r.summary);
    if (!rows.length) return empty(o, o.emptyText || 'No figures to summarise');
    const L = PAD.l + 104, R = W - PAD.r - 150, mode = (r) => (r.summary.n >= minBox ? 'box' : 'dots');
    const rowHs = rows.map(r => (mode(r) === 'box' ? 62 : 78)), h = PAD.t + rowHs.reduce((a, b) => a + b, 0) + 34;
    let body = '', yTop = PAD.t;
    rows.forEach((r, i) => {
      const s = r.summary, f = r.fmt === 'u' ? pctU : pct, tf = tickFmt(r.fmt === 'u' ? 'u' : 'pct'), m = mode(r);
      const vals = (r.points || []).map(p => Number(p.v)).concat([s.min, s.max]).concat(isNum(r.taranis) ? [Number(r.taranis)] : []);
      let lo = Math.min(...vals), hi = Math.max(...vals); if (lo === hi) { lo -= 0.01; hi += 0.01; }
      const tk = niceTicks(lo - (hi - lo) * 0.04, hi + (hi - lo) * 0.04, 4), X = scale(tk[0], tk[tk.length - 1], L, R);
      const y = yTop + (m === 'box' ? 24 : 32); yTop += rowHs[i];
      const lab = wrapLines(r.label, 24, 2);
      body += svgLabel(L - 12, y - (lab.length > 1 ? 3 : 1), r.label, { max: 24, size: 11.5, lh: 12.5, weight: 600, fill: 'var(--ink, #14131B)' })
        + '<g class="pc-n" tabindex="0"><text x="' + (L - 12) + '" y="' + (y + (lab.length > 1 ? 20 : 13)) + '" font-size="9" text-anchor="end" fill="var(--ink-3, #00657B)">'
        + s.n + (isNum(r.of) ? ' of ' + r.of : '') + ' peers' + (r.leftOut ? ' ⓘ' : '') + '</text>'
        + '<title>' + esc(r.leftOut || (s.n + ' peers have this figure')) + '</title></g>';
      if (m === 'box') {
        body += '<line x1="' + X(s.p5) + '" x2="' + X(s.p95) + '" y1="' + y + '" y2="' + y + '" stroke="var(--ink-3, #00657B)" stroke-width="1.2"/>'
          + '<line x1="' + X(s.p5) + '" x2="' + X(s.p5) + '" y1="' + (y - 6) + '" y2="' + (y + 6) + '" stroke="var(--ink-3, #00657B)" stroke-width="1.2"/>'
          + '<line x1="' + X(s.p95) + '" x2="' + X(s.p95) + '" y1="' + (y - 6) + '" y2="' + (y + 6) + '" stroke="var(--ink-3, #00657B)" stroke-width="1.2"/>'
          + '<rect x="' + X(s.p25) + '" y="' + (y - 10) + '" width="' + Math.max(1, X(s.p75) - X(s.p25)) + '" height="20" rx="3" fill="var(--chart-1, #00A1C4)" fill-opacity="0.16" stroke="var(--chart-1, #00A1C4)" stroke-opacity="0.55"><title>' + esc('25th to 75th percentile: ' + f(s.p25) + ' to ' + f(s.p75)) + '</title></rect>'
          + '<line x1="' + X(s.p50) + '" x2="' + X(s.p50) + '" y1="' + (y - 11) + '" y2="' + (y + 11) + '" stroke="var(--ink, #14131B)" stroke-width="2"><title>Median ' + f(s.p50) + '</title></line>';
        for (const p of r.points || []) body += '<circle class="pc-mark" data-peer="' + esc(p.id) + '" cx="' + X(p.v).toFixed(1) + '" cy="' + y + '" r="2.4" fill="var(--chart-0, #9FDCE9)" fill-opacity="0.35"><title>' + esc(p.label + ': ' + f(p.v)) + '</title></circle>';
        // percentile labels: the median first, then the others where they do not overlap one already placed (all are in the tooltips)
        const placed = { top: [], bottom: [] };
        for (const [k, labk, row] of [['p50', 'Median', 'bottom'], ['p25', '25th', 'top'], ['p75', '75th', 'top'], ['p5', '5th', 'bottom'], ['p95', '95th', 'bottom']]) {
          const t = labk + ' ' + f(s[k]), w = t.length * 5 + 6, x = X(s[k]);
          if (placed[row].some(([l, r2]) => x - w / 2 < r2 && x + w / 2 > l)) continue;
          placed[row].push([x - w / 2, x + w / 2]);
          body += '<text x="' + x + '" y="' + (y + (row === 'top' ? -15 : 22)) + '" font-size="8.5" text-anchor="middle" fill="var(--ink-3, #00657B)">' + esc(t) + '</text>';
        }
      } else {
        // few peers: a round-ticked scale, each peer a labelled dot (name and value on hover, click opens the fund)
        body += '<line x1="' + L + '" x2="' + R + '" y1="' + y + '" y2="' + y + '" stroke="var(--rule, #9FDCE9)" stroke-width="1.2"/>';
        for (const t of tk) body += '<line x1="' + X(t) + '" x2="' + X(t) + '" y1="' + (y - 3) + '" y2="' + (y + 3) + '" stroke="var(--ink-3, #00657B)" stroke-width="0.8"/>'
          + '<text class="pc-tick" x="' + X(t) + '" y="' + (y + 33) + '" font-size="8.5" text-anchor="middle" fill="var(--ink-3, #00657B)">' + tf(t) + '</text>';
        const lv = { a1: [], b1: [], a2: [] }, pts = (r.points || []).slice().sort((a, b) => a.v - b.v);
        for (const p of pts) {
          const cx = X(p.v), name = p.short || shortName(p.label, 16), w = name.length * 5 + 6, x1 = cx - w / 2, x2 = cx + w / 2;
          const lvl = ['a1', 'b1', 'a2'].find(k => !lv[k].some(([l, r2]) => x1 < r2 && x2 > l)) || 'a1'; lv[lvl].push([x1, x2]);
          const ly = lvl === 'a1' ? y - 9 : lvl === 'b1' ? y + 17 : y - 20;
          body += '<g class="pc-mark pc-dot" data-peer="' + esc(p.id) + '" tabindex="0"><circle cx="' + cx.toFixed(1) + '" cy="' + y + '" r="4.2" fill="var(--chart-1, #00A1C4)" fill-opacity="0.85"/>'
            + '<text x="' + cx.toFixed(1) + '" y="' + ly + '" font-size="8.5" text-anchor="middle" fill="var(--ink-2, #14131B)">' + esc(name) + '</text>'
            + '<title>' + esc(p.label + ': ' + f(p.v)) + '</title></g>';
        }
      }
      if (isNum(r.taranis)) {
        const tx = X(Number(r.taranis)), st = r.standing;
        const sub = !st ? '' : m === 'box' ? ORD(st.percentile) + ' percentile · ' + ['top', '2nd', '3rd', 'bottom'][st.quartile - 1] + ' quartile' : ORD(st.rank) + ' of ' + st.of;
        body += '<g class="pc-mark pc-taranis" data-peer="taranis"><path d="M' + tx + ' ' + (y - 9) + ' L' + (tx + 8) + ' ' + y + ' L' + tx + ' ' + (y + 9) + ' L' + (tx - 8) + ' ' + y + ' Z" fill="' + TARANIS + '"/><title>' + esc('Taranis: ' + f(Number(r.taranis)) + (sub ? ', ' + sub : '')) + '</title></g>'
          + '<text x="' + (R + 14) + '" y="' + (y - 2) + '" font-size="10" font-weight="700" fill="' + TARANIS_TXT + '">Taranis ' + f(Number(r.taranis)) + '</text>'
          + (sub ? '<text class="pc-standing" x="' + (R + 14) + '" y="' + (y + 12) + '" font-size="9" fill="var(--ink-2, #14131B)">' + esc(sub) + '</text>' : '');
      } else body += svgLabel(R + 14, y + 3, r.taranisNote || 'Taranis: no figure', { anchor: 'start', max: 26, size: 9.5, lh: 11, italic: true, fill: 'var(--ink-3, #00657B)' });
    });
    // legend: only what this chart shows
    const ly = h - 12, anyBox = rows.some(r => mode(r) === 'box'), anyDots = rows.some(r => mode(r) === 'dots'), anyT = rows.some(r => isNum(r.taranis));
    let lx = PAD.l, leg = '';
    if (anyBox) { leg += '<line x1="' + lx + '" x2="' + (lx + 30) + '" y1="' + (ly - 4) + '" y2="' + (ly - 4) + '" stroke="var(--ink-3, #00657B)"/><text x="' + (lx + 34) + '" y="' + ly + '" font-size="9.5" fill="var(--ink-2, #14131B)">5th to 95th percentile</text>'
      + '<rect x="' + (lx + 160) + '" y="' + (ly - 10) + '" width="20" height="11" rx="3" fill="var(--chart-1, #00A1C4)" fill-opacity="0.16" stroke="var(--chart-1, #00A1C4)" stroke-opacity="0.55"/><text x="' + (lx + 184) + '" y="' + ly + '" font-size="9.5" fill="var(--ink-2, #14131B)">25th to 75th, line = median</text>'; lx += 330; }
    if (anyT) { leg += '<path class="pc-taranis-t" d="M' + (lx + 6) + ' ' + (ly - 10) + ' l6 6 l-6 6 l-6 -6 z" fill="' + TARANIS + '"/><text x="' + (lx + 16) + '" y="' + ly + '" font-size="9.5" fill="var(--ink-2, #14131B)">Taranis</text>'; lx += 70; }
    leg += anyDots ? '<circle cx="' + (lx + 4) + '" cy="' + (ly - 4) + '" r="4" fill="var(--chart-1, #00A1C4)" fill-opacity="0.85"/><text x="' + (lx + 12) + '" y="' + ly + '" font-size="9.5" fill="var(--ink-2, #14131B)">A peer</text>'
      : '<circle cx="' + (lx + 4) + '" cy="' + (ly - 4) + '" r="3" fill="var(--chart-0, #9FDCE9)" fill-opacity="0.4"/><text x="' + (lx + 12) + '" y="' + ly + '" font-size="9.5" fill="var(--ink-2, #14131B)">A peer</text>';
    body += '<g class="pc-legend">' + leg + '</g>';
    const notes = anyDots ? ['Fewer than ' + minBox + ' peers: percentiles not shown.'] : [];
    return { svg: frame(h, o.title, o.asOf, body), plotted: rows.length, dropped: 0, notes, modes: rows.map(mode) };
  }

  // 13. Monthly returns heatmap (15 Dec 2026): a row per fund, a column per month, the return written in each cell, green up and
  //     red down (darker = larger), an empty hatched cell where no figure is stored; then one column per calendar year
  //     (compounded when the year is complete, marked * when partial). Taranis's row is outlined in amber.
  //     o.rows: [{ id, label, taranis?, cells: Map(period -> value), years: [{ year, value, complete, months }] }], o.periods, o.years
  function heatmap(o) {
    const rows = o.rows || [], periods = o.periods || [], years = o.years || [];
    if (!rows.length || !periods.length) return empty(o, o.emptyText || 'No monthly returns for this selection');
    const labelW = 160, yearW = 52, rowH = 22, top = PAD.t + 18, h = top + rows.length * rowH + 40;
    const cw = Math.max(14, (W - PAD.r - labelW - PAD.l + 50 - years.length * yearW) / periods.length), x0 = PAD.l - 50 + labelW;
    const vals = rows.flatMap(r => periods.map(p => r.cells.get(p))).filter(isNum).map(v => Math.abs(Number(v))).sort((a, b) => a - b);
    const cap = Math.max(0.02, vals.length ? vals[Math.floor((vals.length - 1) * 0.95)] : 0.1);
    const ST = typeof PeersStats !== 'undefined' ? PeersStats : require('./peers-stats.js');
    const fill = (v) => { const s = ST.heatShade(v < 0, 0.12 + 0.86 * Math.min(1, Math.abs(v) / cap)); return { c: s.hex, o: s.o.toFixed(3), dark: s.dark }; };
    let body = '<defs><pattern id="pc-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="var(--rule, #9FDCE9)" stroke-width="1.2"/></pattern></defs>';
    periods.forEach((p, j) => { body += '<text x="' + (x0 + j * cw + cw / 2) + '" y="' + (top - 6) + '" font-size="' + (cw < 26 ? 8 : 9.5) + '" text-anchor="middle" fill="var(--ink-3, #00657B)">' + esc(monthLabel(p) + (j === 0 || p.slice(5) === '01' ? " '" + p.slice(2, 4) : '')) + '</text>'; });
    years.forEach((y, k) => { body += '<text x="' + (x0 + periods.length * cw + 8 + k * yearW + yearW / 2) + '" y="' + (top - 6) + '" font-size="9.5" font-weight="600" text-anchor="middle" fill="var(--ink-2, #14131B)">' + esc(y) + '</text>'; });
    rows.forEach((r, i) => {
      const y = top + i * rowH;
      body += '<g class="pc-mark' + (r.taranis ? ' pc-taranis' : '') + '" data-peer="' + esc(r.id) + '">' + svgLabel(x0 - 6, y + (wrapLines(r.label, 30, 2).length > 1 ? 12 : 15), r.label, { max: 30, size: wrapLines(r.label, 30, 2).length > 1 ? 9 : 10.5, lh: 9.5, fill: r.taranis ? TARANIS_TXT : 'var(--ink-2, #14131B)', weight: r.taranis ? 700 : null, title: r.label });
      periods.forEach((p, j) => {
        const v = r.cells.get(p), x = x0 + j * cw;
        if (isNum(v)) { const f = fill(Number(v)); body += '<rect x="' + x + '" y="' + y + '" width="' + (cw - 1.5) + '" height="' + (rowH - 2) + '" rx="2" fill="' + f.c + '" fill-opacity="' + f.o + '"><title>' + esc(r.label + ', ' + monthLabel(p) + ' ' + p.slice(0, 4) + ': ' + pct(Number(v))) + '</title></rect>'
          + (cw >= 30 ? '<text x="' + (x + cw / 2) + '" y="' + (y + 14.5) + '" font-size="8.5" text-anchor="middle" fill="' + (f.dark ? '#F6FBFC' : 'var(--ink, #14131B)') + '" pointer-events="none">' + (Number(v) * 100).toFixed(1) + '</text>' : ''); }
        else body += '<rect x="' + x + '" y="' + y + '" width="' + (cw - 1.5) + '" height="' + (rowH - 2) + '" rx="2" fill="url(#pc-hatch)"><title>' + esc(r.label + ', ' + monthLabel(p) + ' ' + p.slice(0, 4) + ': no figure stored') + '</title></rect>';
      });
      years.forEach((yr, k) => {
        const a = (r.years || []).find(x => x.year === yr), x = x0 + periods.length * cw + 8 + k * yearW;
        if (a && isNum(a.value)) { const f = fill(Number(a.value) / 3); body += '<rect x="' + x + '" y="' + y + '" width="' + (yearW - 3) + '" height="' + (rowH - 2) + '" rx="2" fill="' + f.c + '" fill-opacity="' + f.o + '"><title>' + esc(r.label + ', ' + yr + ': ' + pct(Number(a.value)) + (a.complete ? ' (12 months compounded)' : ' (' + a.months + ' months only: partial year)') + (a.reported ? ', reported' : '')) + '</title></rect>'
          + '<text x="' + (x + (yearW - 3) / 2) + '" y="' + (y + 14.5) + '" font-size="9" font-weight="600" text-anchor="middle" fill="' + (f.dark ? '#F6FBFC' : 'var(--ink, #14131B)') + '" pointer-events="none">' + (Number(a.value) * 100).toFixed(1) + (a.complete || a.reported ? '' : '*') + '</text>'; }
        else body += '<text x="' + (x + (yearW - 3) / 2) + '" y="' + (y + 14.5) + '" font-size="8.5" text-anchor="middle" fill="var(--ink-3, #00657B)">n/a</text>';
      });
      if (r.taranis) body += '<rect x="' + (x0 - 2) + '" y="' + (y - 1) + '" width="' + (periods.length * cw + 2) + '" height="' + rowH + '" fill="none" stroke="' + TARANIS + '" stroke-width="1.6" rx="3"/>';
      body += '</g>';
    });
    const ly = h - 14;
    body += '<g class="pc-legend"><rect x="' + PAD.l + '" y="' + (ly - 10) + '" width="12" height="12" rx="2" fill="var(--good, #00657B)" fill-opacity="0.7"/><text x="' + (PAD.l + 16) + '" y="' + ly + '" font-size="9.5" fill="var(--ink-2, #14131B)">Up</text>'
      + '<rect x="' + (PAD.l + 46) + '" y="' + (ly - 10) + '" width="12" height="12" rx="2" fill="' + NEG + '" fill-opacity="0.7"/><text x="' + (PAD.l + 62) + '" y="' + ly + '" font-size="9.5" fill="var(--ink-2, #14131B)">Down (darker = larger; % in each cell)</text>'
      + '<rect x="' + (PAD.l + 262) + '" y="' + (ly - 10) + '" width="12" height="12" rx="2" fill="url(#pc-hatch)" stroke="var(--rule, #9FDCE9)"/><text x="' + (PAD.l + 278) + '" y="' + ly + '" font-size="9.5" fill="var(--ink-2, #14131B)">No figure stored</text>'
      + '<text x="' + (PAD.l + 380) + '" y="' + ly + '" font-size="9.5" fill="var(--ink-2, #14131B)">Year: compounded; * = partial year</text></g>';
    return { svg: frame(h, o.title, o.asOf, body), plotted: rows.length, dropped: 0 };
  }

  // ---- the footnote block and the PNG export (17 Dec 2026) ------------------------------------------------------------
  // The lines of a chart's or a table's footnote, in order: "As at <date>", then "* <caveat>" lines (a caveat that already
  // starts with "*", e.g. "*1 …", keeps its own marker), the fee notes when Taranis is shown, then "Source: …".
  // foot: a string (one caveat) or { asAt, notes: [..], source, taranis }; t: { taranisNote, peerNote } (the texts kept once in
  // peers.js next to Taranis's profile).
  function footLines(foot, t) {
    if (!foot) return [];
    if (typeof foot === 'string') foot = { notes: [foot] };
    t = t || {};
    const out = [], star = (n) => (/^\*/.test(n) ? n : '* ' + n);
    if (foot.asAt) out.push('As at ' + foot.asAt);
    for (const n of [].concat(foot.notes || [])) if (n !== null && n !== undefined && String(n).trim()) out.push(star(String(n).trim()));
    if (foot.taranis) { if (t.taranisNote) out.push(star(t.taranisNote)); if (t.peerNote) out.push(star(t.peerNote)); }
    if (foot.source) out.push('Source: ' + [].concat(foot.source).filter(Boolean).join('; '));
    return out;
  }
  // CSS variables do not survive outside the page: the chart palette takes its light-theme value, anything else its fallback.
  function resolveVars(xml) {
    return String(xml).replace(/var\((--[a-z0-9-]+)\s*(?:,\s*(#[0-9a-fA-F]{3,8}|[a-z]+))?\)/g, (m, name, fb) => LIGHT[name] || fb || '#14131B');
  }
  // The exported picture: the chart's title (added above when the drawing has none), the drawing, then the footnote lines
  // bottom right, small, italic and grey, each wrapped to the width (never cut off). Pure string work, so it is tested.
  function exportSvg(xml, o) {
    o = o || {};
    xml = String(xml);
    const vb = (xml.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/) || [0, W, 300]), w = Number(vb[1]), hh = Number(vb[2]);
    const hasTitle = /class="pc-title"/.test(xml) || !o.title, titleH = hasTitle ? 0 : 28;
    const per = Math.max(30, Math.floor((w - 32) / 5.7)), lines = [];
    for (const l of o.lines || []) for (const part of wrapLines(l, per, 12)) lines.push(part);
    const footH = lines.length ? 12 + lines.length * 14 : 0, H = hh + titleH + footH;
    const inner = xml.replace(/^<svg\b/, '<svg x="0" y="' + titleH + '" width="' + w + '" height="' + hh + '"');
    return resolveVars('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + H + '" viewBox="0 0 ' + w + ' ' + H + '" font-family="Hanken Grotesk, Segoe UI, system-ui, -apple-system, sans-serif">'
      + '<rect width="' + w + '" height="' + H + '" fill="#F6FBFC"/>'
      + (titleH ? '<text x="16" y="20" font-size="13" font-weight="600" fill="#14131B">' + esc(o.title) + '</text>' : '')
      + inner
      + lines.map((l, i) => '<text class="pc-foot" x="' + (w - 16) + '" y="' + (hh + titleH + 14 + i * 14) + '" font-size="9.5" font-style="italic" text-anchor="end" fill="#00657B">' + esc(l) + '</text>').join('')
      + '</svg>');
  }
  // Browser only: download an <svg> element as PNG (2x), white background, with the title and the footnote lines.
  function downloadPng(svgEl, fileName, o) {
    const src = exportSvg(new XMLSerializer().serializeToString(svgEl), o), img = new Image();
    const size = src.match(/width="([\d.]+)" height="([\d.]+)"/);
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = Number(size[1]) * 2; c.height = Number(size[2]) * 2;
      const g = c.getContext('2d'); g.fillStyle = '#F6FBFC'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      const a = document.createElement('a'); a.download = fileName || 'chart.png'; a.href = c.toDataURL('image/png'); a.click();
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
  }

  // every builder reports its "as of" date, so the card's footnote can say "As at …"
  const meta = (fn) => (o) => { const r = fn(o); if (r && o && o.asOf && !r.asOf) r.asOf = o.asOf; return r; };
  return { niceTicks, countBars: meta(countBars), lines: meta(lines), boxWhisker: meta(boxWhisker), heatmap: meta(heatmap), rankedBars: meta(rankedBars), scatter: meta(scatter),
    histogram: meta(histogram), composition: meta(composition), coverage: meta(coverage), overTime: meta(overTime), monthlyBars: meta(monthlyBars), compareBars: meta(compareBars),
    standing: meta(standing), SERIES, MEDIAN, INDEX, NEG, BUCKET_COLOURS, TARANIS_HEX, LIGHT, MIN_BOX, downloadPng, exportSvg, footLines, resolveVars, wrapLines, svgLabel, shortName, axisOf, logTicks, tickFmt };
});
