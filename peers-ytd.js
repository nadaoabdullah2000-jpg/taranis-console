/* Taranis's Peers: YTD ranking and YTD heatmap (17 Dec 2026). Replaces the Overview "YTD ranking" card.
   Pure functions (rows, standing, colour scales, squarified treemap, CSV, SVG tiles) run in node for the tests; renderYtdCard
   draws the card in the browser with the page API (window.PeersPage.api).
   Rules: a missing YTD is never 0% and is never ranked; a missing AUM is never size 0 (those funds sit in a "No AUM" strip);
   reported figures are tagged R; YTDs to different months are not compared as equivalent (same-month filter, month shown).
   tiles() is the one tile component: the YTD heatmap and the per-fund AUM heatmap both draw with it. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(() => require('./peers-stats.js'));
  else root.PeersYtd = factory(() => root.PeersStats);
})(typeof self !== 'undefined' ? self : this, function (getStats) {
  'use strict';
  const S = () => getStats() || {};
  const W = 720, M = 8, INNER = W - 2 * M;
  const MINUS = '−';
  const isNum = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const f1 = (v) => (Math.round(v * 10) / 10).toString();
  const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
  const toMonth = (t) => (S().toMonth ? S().toMonth(t) : null);
  const monthLabel = (m) => (m && MONTH.test(m) ? S().monthLabel(m) : 'month unknown');
  const BUCKETS = [['High', 'High'], ['Medium', 'Medium'], ['Low', 'Low'], ['n/a', 'Not classified']];
  const bucketKey = (b) => (b === 'High' || b === 'Medium' || b === 'Low' ? b : 'n/a');
  const bucketLabel = (b) => (bucketKey(b) === 'n/a' ? 'Not classified' : b);

  // ---- formatting --------------------------------------------------------------------------------------------------------
  // +80.0% / −9.2% (true minus sign); null -> 'n/a', never 0
  function fmtPct(v, d) {
    if (!isNum(v)) return 'n/a';
    let s = (Number(v) * 100).toFixed(d === undefined ? 1 : d);
    if (Number(s) === 0) s = s.replace('-', '');
    return (Number(s) > 0 ? '+' : '') + s.replace('-', MINUS) + '%';
  }
  // AUM in USD millions: '21.4m', '507m', '1.2bn', '12bn'; null -> 'n/a'
  function fmtAum(m) {
    if (!isNum(m)) return 'n/a';
    const n = Number(m);
    if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'bn';
    return (n >= 100 ? n.toFixed(0) : n.toFixed(1)) + 'm';
  }
  const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th');
  // a short fund name for a tile: legal forms and bracketed notes dropped
  function shortName(name) {
    const s = String(name || '').replace(/\(.*?\)/g, ' ').replace(/\b(L\.?P\.?|LLC|Ltd\.?|Limited|Inc\.?|plc|SICAV|ICAV|Fund|Master|Offshore|Class [A-Z0-9]+)\b/gi, ' ')
      .replace(/[,\-–]\s*$/, '').replace(/\s+/g, ' ').trim();
    return s || String(name || '');
  }
  const clip = (s, chars) => (s.length <= chars ? s : chars <= 1 ? '' : s.slice(0, chars - 1).trimEnd() + '…');

  // ---- rows ----------------------------------------------------------------------------------------------------------------
  // the fund's own AUM (PeersCore.fundAum, 16 Dec 2026): WI fund AUM, else TMS AUM at level "Fund"; firm AUM never
  const defaultAumOf = (p) => { p = p || {}; if (isNum(p.aum_wi)) return Number(p.aum_wi); return isNum(p.aum_tms) && /^fund$/i.test(String(p.aum_tms_level || '').trim()) ? Number(p.aum_tms) : null; };
  // the date of the AUM figure actually used: TMS when there is a TMS figure, else With Intelligence's
  const aumDateOf = (p) => (isNum(p.aum_wi) ? p.aum_wi_as_of || null : isNum(defaultAumOf(p)) ? p.aum_as_of || null : null);

  /* peers -> { rows (YTD, sorted best first), noYtd, leftOut }.
     opts.buckets: [] = all; 'n/a' = not classified. opts.sameMonth: 'YYYY-MM' keeps only YTDs to that month. */
  function ytdRows(peers, opts) {
    const o = opts || {}, want = (o.buckets || []).map(bucketKey), aumOf = o.aumOf || defaultAumOf;
    const rows = [], noYtd = [], leftOut = [];
    for (const p of peers || []) {
      if (!p) continue;
      if (want.length && !want.includes(bucketKey(p.bucket))) continue;
      const base = { id: p.id, name: p.name || p.id, manager: p.manager || null, bucket: p.bucket || null,
        nov: isNum(p.nov) ? Number(p.nov) : null, sep_nov: isNum(p.sep_nov) ? Number(p.sep_nov) : null };
      if (!isNum(p.ytd)) { noYtd.push(Object.assign(base, { why: 'No YTD reported' })); continue; }
      const month = S().figurePeriod ? S().figurePeriod(p, 'ytd') : null;
      if (o.sameMonth && month !== o.sameMonth) {
        leftOut.push(Object.assign(base, { month, ytd: Number(p.ytd), why: month ? 'YTD to ' + monthLabel(month) + ', not ' + monthLabel(o.sameMonth) : 'YTD month unknown' }));
        continue;
      }
      const aumRaw = aumOf(p), aum = isNum(aumRaw) && Number(aumRaw) > 0 ? Number(aumRaw) : null;
      const aumAsOf = aum !== null ? aumDateOf(p) : null, aumM = toMonth(aumAsOf);
      rows.push(Object.assign(base, { ytd: Number(p.ytd), month, aum, aumAsOf, aumDated: !!(aumM && month && aumM < month),
        source: p.source_name || p.src || null }));
    }
    rows.sort((a, b) => b.ytd - a.ytd || String(a.name).localeCompare(String(b.name)));
    return { rows, noYtd, leftOut };
  }
  // left-out funds grouped by reason: [{ month, label, n }], latest month first, unknown last
  function leftOutSummary(leftOut) {
    const by = new Map();
    for (const r of leftOut || []) by.set(r.month || '', (by.get(r.month || '') || 0) + 1);
    return [...by.entries()].sort((a, b) => (!a[0] ? 1 : !b[0] ? -1 : b[0].localeCompare(a[0])))
      .map(([m, n]) => ({ month: m || null, label: m ? 'YTD to ' + monthLabel(m) : 'month unknown', n }));
  }

  // Taranis among the rows: { rank (1 = best), of (rows + Taranis), percentile (100 = best), n (funds) } or null
  function taranisStanding(taranisYtd, rows) {
    if (!isNum(taranisYtd) || !rows || !rows.length) return null;
    const st = S().standing(Number(taranisYtd), rows.map(r => r.ytd), true);
    return st ? { rank: st.rank, of: st.of, percentile: st.percentile, n: rows.length } : null;
  }
  // why taranisStanding is null (or null when it is not)
  function standingWhy(taranisYtd, rows) {
    if (!isNum(taranisYtd)) return 'Taranis has no YTD figure stored, so it cannot be ranked.';
    if (!rows || !rows.length) return 'No fund in this selection has a YTD to rank against.';
    return null;
  }

  // ---- colour ---------------------------------------------------------------------------------------------------------------
  const NOFILL = 'var(--paper, #F6FBFC)';
  const mix = (hex, p) => 'color-mix(in srgb, ' + hex + ' ' + Math.round(p) + '%, var(--card, #F6FBFC))';
  /* Diverging green / red around a centre (0 or Taranis's YTD). Intensity grows to the 5th / 95th percentiles and stops
     there, so one +80% fund does not wash out the rest; a capped tile still prints its real value. */
  function colourScale(values, o) {
    o = o || {};
    const vals = (values || []).filter(isNum).map(Number), sm = S().summary ? S().summary(vals) : null;
    const centre = isNum(o.centre) ? Number(o.centre) : 0;
    let lo = o.cap && isNum(o.cap[0]) ? Number(o.cap[0]) : sm ? sm.p5 : centre - 0.1;
    let hi = o.cap && isNum(o.cap[1]) ? Number(o.cap[1]) : sm ? sm.p95 : centre + 0.1;
    const far = vals.length ? Math.max(...vals.map(v => Math.abs(v - centre))) : 0.1;
    const up = hi - centre > 1e-9 ? hi - centre : far || 0.1, down = centre - lo > 1e-9 ? centre - lo : far || 0.1;
    function colour(v) {
      if (!isNum(v)) return null;
      const d = Number(v) - centre, span = d >= 0 ? up : down, intensity = Math.min(1, Math.abs(d) / span);
      const sh = S().heatShade(d < 0, 0.12 + 0.86 * intensity), flat = Math.abs(d) < 1e-12;
      return { fill: flat ? mix('#9FDCE9', 22) : mix(sh.hex, 100 * sh.o), text: flat ? 'var(--ink, #14131B)' : sh.text,
        intensity, capped: Math.abs(d) > span + 1e-12, side: d > 0 ? 'above' : d < 0 ? 'below' : 'equal' };
    }
    const lab = (v) => fmtPct(v, 1);
    const legend = [
      { fill: colour(centre - down).fill, label: '≤ ' + lab(centre - down) },
      { fill: colour(centre - down / 2).fill, label: lab(centre - down / 2) },
      { fill: colour(centre).fill, label: lab(centre) + (o.centreLabel ? ' (' + o.centreLabel + ')' : '') },
      { fill: colour(centre + up / 2).fill, label: lab(centre + up / 2) },
      { fill: colour(centre + up).fill, label: '≥ ' + lab(centre + up) }];
    return { centre, lo: centre - down, hi: centre + up, colour, legend };
  }
  // One hue, log scale, for AUM in USD m; legend ticks in $m / $bn. Missing or non-positive AUM -> null (drawn grey "No AUM").
  function aumScale(values) {
    const vals = (values || []).filter(v => isNum(v) && Number(v) > 0).map(Number);
    const lo = vals.length ? Math.min(...vals) : 1, hi = vals.length ? Math.max(...vals) : 10;
    const L = (v) => Math.log10(v), span = L(hi) - L(lo);
    function colour(v) {
      if (!isNum(v) || Number(v) <= 0) return null;
      const t = span > 0 ? Math.max(0, Math.min(1, (L(Number(v)) - L(lo)) / span)) : 0.5;
      const sh = S().heatShade(false, 0.14 + 0.76 * t);
      return { fill: mix(sh.hex, 100 * sh.o), text: sh.text, intensity: t };
    }
    const steps = [1, 3, 10, 30, 100, 300, 1000, 3000, 10000, 30000, 100000, 300000];
    let tv = steps.filter(s => s >= lo && s <= hi);
    if (tv.length < 2) tv = [lo, hi].filter((v, i, a) => a.indexOf(v) === i);
    if (tv.length > 5) tv = tv.filter((v, i) => i % 2 === 0);
    const ticks = tv.map(v => ({ value: v, label: '$' + fmtAum(v), fill: colour(v).fill }));
    return { lo, hi, colour, ticks, n: vals.length };
  }

  // ---- squarified treemap (Bruls, Huizing, van Wijk) -------------------------------------------------------------------------
  // items [{ value > 0, ... }] -> [{ item, x, y, w, h }]: areas proportional to value, inside 0..w x 0..h. Others are skipped.
  function treemap(items, w, h) {
    const list = (items || []).filter(it => it && isNum(it.value) && Number(it.value) > 0).slice().sort((a, b) => b.value - a.value);
    const total = list.reduce((a, it) => a + Number(it.value), 0), out = [];
    if (!list.length || !(w > 0) || !(h > 0)) return out;
    const k = (w * h) / total;
    let rect = { x: 0, y: 0, w, h }, row = [];
    const worst = (r, side) => {
      const s = r.reduce((a, it) => a + it.a, 0), mx = Math.max(...r.map(it => it.a)), mn = Math.min(...r.map(it => it.a));
      return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
    };
    const layout = (r) => {
      const s = r.reduce((a, it) => a + it.a, 0);
      if (rect.w >= rect.h) {                       // a column on the left
        const cw = rect.h > 0 ? s / rect.h : 0; let y = rect.y;
        for (const it of r) { const ih = cw > 0 ? it.a / cw : 0; out.push({ item: it.item, x: rect.x, y, w: cw, h: ih }); y += ih; }
        rect = { x: rect.x + cw, y: rect.y, w: Math.max(0, rect.w - cw), h: rect.h };
      } else {                                      // a row on top
        const rh = rect.w > 0 ? s / rect.w : 0; let x = rect.x;
        for (const it of r) { const iw = rh > 0 ? it.a / rh : 0; out.push({ item: it.item, x, y: rect.y, w: iw, h: rh }); x += iw; }
        rect = { x: rect.x, y: rect.y + rh, w: rect.w, h: Math.max(0, rect.h - rh) };
      }
    };
    for (const item of list.map(it => ({ item: it, a: Number(it.value) * k }))) {
      const side = Math.min(rect.w, rect.h);
      if (!row.length || worst(row.concat(item), side) <= worst(row, side)) row.push(item);
      else { layout(row); row = [item]; }
    }
    if (row.length) layout(row);
    // clamp float drift to the box
    return out.map(r => ({ item: r.item, x: Math.max(0, r.x), y: Math.max(0, r.y), w: Math.min(r.w, w - Math.max(0, r.x)), h: Math.min(r.h, h - Math.max(0, r.y)) }));
  }

  // ---- CSV ----------------------------------------------------------------------------------------------------------------------
  const YTD_COLUMNS = [
    ['Fund', r => r.name], ['Manager', r => r.manager], ['TMS bucket', r => bucketLabel(r.bucket)],
    ['YTD (%)', r => (isNum(r.ytd) ? Number((r.ytd * 100).toFixed(2)) : null)], ['YTD month', r => r.month],
    ['Source', r => r.source]];   // 17 Dec 2026 (AUM -> YTD): no AUM columns in the export
  function csvCell(v) {
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;                 // a spreadsheet must not run a cell as a formula
    return /[",;\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  // rows -> CSV text (CRLF). columns: [[label, key | (row) => value]]; default = the tile's hover fields
  function toCsv(rows, columns) {
    const cols = (columns || YTD_COLUMNS).map(c => (Array.isArray(c) ? c : [c.label, c.get || c.key]));
    const get = (r, g) => (typeof g === 'function' ? g(r) : r[g]);
    return [cols.map(c => csvCell(c[0])).join(',')].concat((rows || []).map(r => cols.map(c => csvCell(get(r, c[1]))).join(','))).join('\r\n') + '\r\n';
  }

  // ---- tiles: the one tile component ----------------------------------------------------------------------------------------------
  /* tiles(o) -> { svg, plotted, dropped }
     o.items     [{ id, label (short), name?, size?, dated?, taranis?, ... }]  one tile each, carries data-peer
     o.title, o.asOf
     o.colourOf(item) -> { fill, text } | fill string | null (null = grey)
     o.valueText(item) -> printed value (kept whenever the tile has room); o.subText(item) -> optional small line
     o.tipOf(item) -> hover text (<title>);  o.order(a, b) -> sort before layout
     o.groups    [{ key, label, colour? }] in order, with o.groupOf(item) -> key: one block with a header per group
     o.filterGroup  a group key: draw only that group
     o.sizeBy    'equal' | 'size' (treemap of item.size; items without a size go to a grey strip, never sized 0)
     o.noSizeLabel  the strip's label (default 'No AUM')
     o.highlight array | Set of ids drawn emphasised; the others are dimmed
     o.legend    [{ fill, label, stroke?, dash? }] always drawn; o.legendNote a line under it
     o.dropped   count reported back (e.g. funds without the figure) */
  function tiles(o) {
    o = o || {};
    const order = o.order || null, hl = o.highlight ? new Set(o.highlight) : null, dimOn = !!(hl && hl.size);
    let items = (o.items || []).filter(Boolean).slice();
    if (order) items.sort(order);
    let sections;
    if (o.groups && o.groups.length && o.groupOf) {
      sections = o.groups.map(g => ({ g, items: items.filter(it => o.groupOf(it) === g.key) }));
      if (o.filterGroup !== undefined && o.filterGroup !== null && o.filterGroup !== '') sections = sections.filter(s => s.g.key === o.filterGroup);
      sections = sections.filter(s => s.items.length);
    } else sections = [{ g: null, items }];
    const sized = o.sizeBy === 'size' || o.sizeBy === 'aum';
    const hasSize = (it) => isNum(it.size) && Number(it.size) > 0;

    let body = '', y = 30;
    // legend (always)
    const leg = (o.legend || []).slice();
    if (items.some(it => it.taranis)) leg.push({ fill: 'none', stroke: 'var(--pc-taranis, #C48500)', label: 'Taranis (gold outline)' });
    if (items.some(it => it.dated)) leg.push({ fill: 'none', mark: '*', label: o.datedLabel || 'AUM older than the YTD month' });
    let lx = M;
    for (const e of leg) {
      const wv = 18 + String(e.label).length * 5.6 + 14;
      if (lx + wv > W - M && lx > M) { lx = M; y += 16; }
      body += e.mark
        ? '<text x="' + f1(lx + 5) + '" y="' + f1(y + 10) + '" font-size="10.5" font-weight="700" fill="var(--ink, #14131B)">' + esc(e.mark) + '</text>'
        : '<rect x="' + f1(lx) + '" y="' + f1(y + 1) + '" width="12" height="11" rx="2" fill="' + e.fill + '" stroke="' + (e.stroke || 'var(--rule, #9FDCE9)') + '" stroke-width="' + (e.stroke ? 2.5 : 1) + '"' + (e.dash ? ' stroke-dasharray="3 2"' : '') + '/>';
      body += '<text x="' + f1(lx + 17) + '" y="' + f1(y + 10) + '" font-size="9.5" fill="var(--ink-2, #14131B)">' + esc(e.label) + '</text>';
      lx += wv;
    }
    y += 16;
    if (o.legendNote) { body += '<text x="' + M + '" y="' + f1(y + 9) + '" font-size="9.5" fill="var(--ink-3, #00657B)">' + esc(o.legendNote) + '</text>'; y += 14; }
    y += 6;

    // treemap scale: one money-per-pixel figure for every group, so areas compare across groups
    const sizedAll = sections.flatMap(s => s.items.filter(hasSize));
    const totalSize = sizedAll.reduce((a, it) => a + Number(it.size), 0);
    const hTot = Math.max(180, Math.min(560, sizedAll.length * 22));
    const kArea = totalSize > 0 ? (INNER * hTot) / totalSize : 0;
    const tileW = o.tileW || 116, tileH = o.tileH || 46;
    let plotted = 0, taranisRect = null;

    const tile = (it, x, yy, w, h) => {
      if (!(w > 0) || !(h > 0) || ![x, yy, w, h].every(Number.isFinite)) return '';
      plotted++;
      const c0 = o.colourOf ? o.colourOf(it) : null, c = typeof c0 === 'string' ? { fill: c0 } : c0;
      const fill = c && c.fill ? c.fill : NOFILL, txt = c && c.text ? c.text : 'var(--ink, #14131B)';
      const dim = dimOn && !hl.has(it.id);
      const ix = x + 1, iy = yy + 1, iw = Math.max(0.5, w - 2), ih = Math.max(0.5, h - 2);
      let s = '<g class="py-tile' + (it.taranis ? ' py-taranis' : '') + (dim ? ' py-dim' : '') + '" data-peer="' + esc(it.id) + '" tabindex="0"' + (dim ? ' opacity="0.3"' : '') + '>'
        + '<rect x="' + f1(ix) + '" y="' + f1(iy) + '" width="' + f1(iw) + '" height="' + f1(ih) + '" rx="' + (iw > 8 && ih > 8 ? 3 : 0) + '" fill="' + fill + '"'
        + (c && c.fill ? '' : ' stroke="var(--rule, #9FDCE9)" stroke-dasharray="3 2"') + '/>';
      const val = o.valueText ? String(o.valueText(it)) : '', name = String(it.label || it.name || it.id || '');
      const showName = iw >= 52 && ih >= 30, bold = it.taranis ? ' font-weight="700"' : '';
      if (showName) s += '<text x="' + f1(ix + 4) + '" y="' + f1(iy + 12) + '" font-size="9.5" fill="' + txt + '"' + bold + '>' + esc(clip(name, Math.floor((iw - 8) / 5.4))) + '</text>';
      if (val && ih >= 13) {
        let fs = 12; if (val.length * 6.8 > iw - 6) fs = 9; if (val.length * 5.2 > iw - 4) fs = 0;
        if (fs) s += '<text x="' + f1(ix + (showName ? 4 : iw / 2)) + '" y="' + f1(showName ? iy + 27 : iy + ih / 2 + fs * 0.35) + '" font-size="' + fs + '" font-weight="700"'
          + (showName ? '' : ' text-anchor="middle"') + ' fill="' + txt + '">' + esc(val) + '</text>';
      }
      if (o.subText && showName && ih >= 42) { const st = o.subText(it); if (st) s += '<text x="' + f1(ix + 4) + '" y="' + f1(iy + 39) + '" font-size="8.5" fill="' + txt + '">' + esc(clip(String(st), Math.floor((iw - 8) / 5))) + '</text>'; }
      if (it.dated && iw >= 14 && ih >= 12) s += '<text x="' + f1(ix + iw - 3) + '" y="' + f1(iy + 11) + '" font-size="10.5" font-weight="700" text-anchor="end" fill="' + txt + '">*</text>';
      if (o.tipOf) s += '<title>' + esc(o.tipOf(it)) + '</title>';
      s += '</g>';
      if (it.taranis) taranisRect = { x: ix, y: iy, w: iw, h: ih };
      return s;
    };
    const grid = (list, y0, tw0, th) => {
      const cols = Math.max(1, Math.floor(INNER / tw0)), tw = INNER / cols;
      list.forEach((it, i) => { body += tile(it, M + (i % cols) * tw, y0 + Math.floor(i / cols) * th, tw, th); });
      return Math.ceil(list.length / cols) * th;
    };

    for (const sec of sections) {
      if (sec.g) {
        if (sec.g.colour) body += '<rect x="' + M + '" y="' + f1(y + 3) + '" width="10" height="10" rx="2" fill="' + sec.g.colour + '"/>';
        body += '<text x="' + (M + (sec.g.colour ? 15 : 0)) + '" y="' + f1(y + 12) + '" font-size="10.5" font-weight="700" fill="var(--ink, #14131B)">' + esc(sec.g.label)
          + '<tspan font-weight="400" fill="var(--ink-3, #00657B)"> (' + sec.items.length + ')</tspan></text>';
        y += 18;
      }
      if (!sized) { y += grid(sec.items, y, tileW, tileH); }
      else {
        const withS = sec.items.filter(hasSize), without = sec.items.filter(it => !hasSize(it));
        if (withS.length) {
          const sum = withS.reduce((a, it) => a + Number(it.size), 0), hb = Math.max(4, (sum * kArea) / INNER);
          for (const r of treemap(withS.map(it => ({ value: Number(it.size), it })), INNER, hb)) body += tile(r.item.it, M + r.x, y + r.y, r.w, r.h);
          y += hb;
        }
        if (without.length) {
          y += 4;
          const rows = Math.ceil(without.length / Math.max(1, Math.floor(INNER / 104)));
          body += '<rect class="py-nosize" x="' + (M - 2) + '" y="' + f1(y) + '" width="' + (INNER + 4) + '" height="' + f1(18 + rows * 36 + 2) + '" rx="4" fill="var(--paper, #F6FBFC)" stroke="var(--rule, #9FDCE9)" stroke-dasharray="4 3"/>'
            + '<text x="' + (M + 4) + '" y="' + f1(y + 13) + '" font-size="9.5" font-weight="600" fill="var(--ink-3, #00657B)">' + esc((o.noSizeLabel || 'No AUM') + ' (' + without.length + '): not sized') + '</text>';
          y += 18; y += grid(without, y, 104, 36) + 2;
        }
      }
      y += 10;
    }
    if (!plotted) body += '<text x="' + M + '" y="' + f1(y + 14) + '" font-size="10.5" fill="var(--ink-2, #14131B)">' + esc(o.emptyText || 'No funds to show') + '</text>', y += 24;
    if (taranisRect) body += '<rect class="py-t-outline" x="' + f1(taranisRect.x + 1) + '" y="' + f1(taranisRect.y + 1) + '" width="' + f1(Math.max(1, taranisRect.w - 2)) + '" height="' + f1(Math.max(1, taranisRect.h - 2))
      + '" rx="3" fill="none" stroke="var(--pc-taranis, #C48500)" stroke-width="3.5" pointer-events="none"/>';
    const h = Math.ceil(y + 4), title = o.title || 'Funds';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" class="pc-svg py-svg" viewBox="0 0 ' + W + ' ' + h + '" role="img" aria-label="' + esc(title) + '">'
      + '<title>' + esc(title) + '</title>'
      + '<text x="' + M + '" y="18" font-size="13" font-weight="600" fill="var(--ink, #14131B)">' + esc(title) + '</text>'
      + (o.asOf ? '<text x="' + (W - M) + '" y="18" font-size="10" text-anchor="end" fill="var(--ink-3, #00657B)">As of ' + esc(o.asOf) + '</text>' : '')
      + body + '</svg>';
    return { svg, plotted, dropped: o.dropped || 0 };
  }

  // ---- the YTD heatmap -----------------------------------------------------------------------------------------------------
  const BUCKET_GROUPS = [{ key: 'taranis', label: 'Taranis' }, { key: 'High', label: 'High' }, { key: 'Medium', label: 'Medium' }, { key: 'Low', label: 'Low' }, { key: 'n/a', label: 'Not classified' }];
  // the hover text of one fund (or Taranis)
  function ytdTip(r, ctx) {
    ctx = ctx || {};
    const lines = [r.name + (r.taranis ? ' (Taranis)' : '')];
    if (r.manager) lines.push('Manager: ' + r.manager);
    if (!r.taranis) lines.push('TMS bucket: ' + bucketLabel(r.bucket));
    lines.push('YTD: ' + fmtPct(r.ytd, 2) + ' (R, reported) to ' + monthLabel(r.month));
    if (isNum(ctx.centre) && !r.taranis && ctx.centreIsTaranis) lines.push((r.ytd - ctx.centre >= 0 ? 'Above' : 'Below') + ' Taranis by ' + fmtPct(Math.abs(r.ytd - ctx.centre), 2).replace('+', '') + ' points');
    // 17 Dec 2026 (AUM -> YTD): the AUM line only when the tiles are sized by AUM (the one AUM control kept)
    if (ctx.sized) lines.push('AUM: ' + (isNum(r.aum) ? '$' + fmtAum(r.aum) + (r.aumAsOf ? ' as of ' + r.aumAsOf : ', date unknown') + (r.aumDated ? ' (older than the YTD month)' : '') : 'No AUM'));
    if (r.source) lines.push('Source: ' + r.source);
    return lines.join('\n');
  }
  /* ytdTiles({ items: ytdRows().rows, colourBy, centre, sizeBy, orderBy, taranis: { ytd, month, aum, aumAsOf, name }, title, asOf, dropped })
     -> { svg, plotted, dropped, centreUsed, note } */
  function ytdTiles(o) {
    o = o || {};
    const rows = (o.items || []).filter(r => r && isNum(r.ytd)).map(r => Object.assign({}, r, { label: shortName(r.name) }));
    const t = o.taranis;
    if (t && isNum(t.ytd)) {
      const tm = t.month || null, am = toMonth(t.aumAsOf);
      rows.push({ id: 'taranis', taranis: true, name: t.name || 'Taranis', label: 'Taranis', manager: t.manager || null, bucket: null, ytd: Number(t.ytd), month: tm,
        aum: isNum(t.aum) && t.aum > 0 ? Number(t.aum) : null, aumAsOf: t.aumAsOf || null, aumDated: !!(am && tm && am < tm), source: t.source || 'Taranis (stated)' });
    }
    const byAum = o.colourBy === 'aum', sizeAum = o.sizeBy === 'aum';
    let centreUsed = 0, note = '';
    if (o.centre === 'taranis') { if (t && isNum(t.ytd)) centreUsed = Number(t.ytd); else note = 'Taranis has no YTD, so colours are centred on 0%.'; }
    const centreIsTaranis = o.centre === 'taranis' && t && isNum(t.ytd);
    const cs = colourScale(rows.map(r => r.ytd), { centre: centreUsed, centreLabel: centreIsTaranis ? 'Taranis' : null });
    const as = aumScale(rows.map(r => r.aum));
    const items = rows.map(r => Object.assign(r, { size: r.aum, dated: (byAum || sizeAum) && r.aumDated }));
    const cmp = {
      ytd: (a, b) => b.ytd - a.ytd,
      aum: (a, b) => (isNum(b.aum) ? b.aum : -1) - (isNum(a.aum) ? a.aum : -1) || b.ytd - a.ytd,
      bucket: (a, b) => b.ytd - a.ytd
    }[o.orderBy] || ((a, b) => b.ytd - a.ytd);
    const legend = byAum
      ? as.ticks.map(k => ({ fill: k.fill, label: k.label })).concat([{ fill: NOFILL, dash: true, label: 'No AUM' }])
      : cs.legend;
    const legendNote = byAum ? 'Colour: AUM (USD, log scale). Printed: YTD (R, reported).'
      : 'Colour: YTD ' + (centreIsTaranis ? 'against Taranis (teal = above Taranis, gold = below)' : 'against 0% (teal = gain, gold = loss)')
        + '. The strongest shades start at the 5th / 95th percentiles; every tile prints its real value.';
    const res = tiles({
      items, title: o.title || 'YTD by fund', asOf: o.asOf, order: cmp, dropped: o.dropped,
      groups: o.orderBy === 'bucket' ? BUCKET_GROUPS : null, groupOf: (it) => (it.taranis ? 'taranis' : bucketKey(it.bucket)),
      sizeBy: sizeAum ? 'size' : 'equal', noSizeLabel: 'No AUM',
      colourOf: (it) => (byAum ? as.colour(it.aum) : cs.colour(it.ytd)),
      valueText: (it) => fmtPct(it.ytd, 1),
      subText: (it) => (byAum || sizeAum ? (isNum(it.aum) ? '$' + fmtAum(it.aum) : 'No AUM') : monthLabel(it.month)),
      tipOf: (it) => ytdTip(it, { centre: centreUsed, centreIsTaranis, sized: sizeAum || byAum }),
      legend, legendNote, highlight: o.highlight, datedLabel: 'AUM older than the YTD month', emptyText: 'No fund with a YTD in this selection'
    });
    return Object.assign(res, { centreUsed, note });
  }

  // ---- browser: the Overview card ------------------------------------------------------------------------------------------------
  const ST = { n: 5, buckets: [], same: null, colourBy: 'ytd', centre: 'zero', sizeBy: 'equal', orderBy: 'ytd' };
  const CSS = '.py-card{display:flex;flex-direction:column;gap:10px;min-width:0}.py-card h3,.py-card h4{margin:0}.py-h4{font-size:12px;font-weight:650;color:var(--ink)}'
    + '.py-ctl{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;font-size:11px;color:var(--ink-2)}.py-ctl-l{font-weight:600;color:var(--ink-3);margin-right:4px}'
    + '.py-seg{display:inline-flex;border:1px solid var(--rule);border-radius:8px;overflow:hidden;background:var(--card)}.py-seg button{border:0;background:transparent;color:var(--ink-2);font:inherit;font-size:11px;padding:4px 10px;cursor:pointer;min-height:28px}'
    + '.py-seg button+button{border-left:1px solid var(--rule)}.py-seg button[aria-pressed="true"]{background:color-mix(in srgb,var(--ink-2) 15%,var(--card));color:var(--ink);font-weight:650}.py-seg button:disabled{opacity:.45;cursor:not-allowed}'
    + '.py-chips{display:inline-flex;flex-wrap:wrap;gap:4px}.py-chip{border:1px solid transparent;background:none;padding:2px;border-radius:999px;cursor:pointer}.py-chip[aria-pressed="false"]>*{background:none!important;color:var(--ink-3)!important;box-shadow:inset 0 0 0 1px var(--rule)}.py-chip[aria-pressed="true"]{border-color:var(--ink-2)}'
    + '.py-chip:focus-visible,.py-seg button:focus-visible{outline:2px solid var(--accent,#00657B);outline-offset:1px}.py-check{display:inline-flex;gap:6px;align-items:center;cursor:pointer}'
    + '.py-note{font-size:10.5px;color:var(--ink-3);margin:0;line-height:1.45}.py-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}'
    + '.py-list{list-style:none;margin:6px 0 0;padding:0;display:flex;flex-direction:column;gap:4px}.py-row{display:grid;grid-template-columns:2em minmax(0,1fr) auto;gap:2px 8px;align-items:baseline;padding:5px 6px;border-radius:8px;background:color-mix(in srgb,var(--ink-2) 4%,var(--card));color:var(--ink)}'
    + '.py-rank{font-variant-numeric:tabular-nums;color:var(--ink-3);font-size:10.5px;text-align:right}.py-name{min-width:0}.py-name .pz-open{font-weight:600;text-align:left}'
    + '.py-val{font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}.py-val.neg{color:var(--bad,#936400)}.py-val.pos{color:var(--good,#00657B)}'
    + '.py-meta{grid-column:2/4;display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center;font-size:10.5px;color:var(--ink-3)}.py-r{font-size:8px;font-weight:700;margin-left:3px;padding:0 3px;border-radius:3px;text-decoration:none;vertical-align:1px;border:1px solid currentColor}'
    + '.py-add{margin-left:auto;font-size:10.5px;padding:1px 8px;border:1px solid var(--rule);border-radius:6px;background:var(--card);color:var(--ink-2);cursor:pointer}.py-add:disabled{opacity:.55;cursor:default}'
    + '.py-taranis{border-left:3px solid var(--pc-taranis, #C48500);padding:6px 10px;border-radius:0 8px 8px 0;background:color-mix(in srgb,var(--pc-taranis, #C48500) 8%,var(--card));color:var(--ink);font-size:11.5px;margin:0}'
    + '.py-foot{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;font-size:11px;color:var(--ink-2)}.py-heat{display:flex;flex-direction:column;gap:8px;border-top:1px solid var(--rule);padding-top:10px;scroll-margin-top:72px}'
    + '.py-heat .pz-chart{margin:0}.py-details{border-top:1px solid var(--rule);padding-top:6px}.py-details summary{cursor:pointer;font-size:10.5px;font-weight:600;color:var(--ink-2);padding:2px 0}.py-lnote{font-style:italic;color:var(--ink-3);font-size:10.5px;line-height:1.5}.py-flist{list-style:none;margin:6px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,330px),1fr));column-gap:22px;font-size:10.5px;font-style:italic;color:var(--ink-3)}.py-fgrp{grid-column:1/-1;font-style:normal;font-size:9.5px;font-weight:650;text-transform:uppercase;letter-spacing:.04em;color:var(--ink-3);margin:10px 0 2px;padding-bottom:3px;border-bottom:1px solid var(--rule)}.py-fi{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:1px 8px;align-items:start;padding:5px 0;border-bottom:1px dotted color-mix(in srgb,var(--rule) 80%,transparent);line-height:1.4;min-width:0}.py-fn{min-width:0;overflow-wrap:anywhere}.py-fn .pz-open{font-style:normal;font-weight:550;font-size:10.5px;color:var(--ink-2);text-align:left;white-space:normal;text-decoration:none}.py-fn .pz-open:hover{text-decoration:underline}.py-fi .pz-bk{justify-self:end;font-style:normal}.py-fm{grid-column:1/-1}'
    + '@media (max-width:640px){.py-two{grid-template-columns:1fr}.py-ctl{gap:6px 10px}.py-seg button{padding:4px 8px}}';
  function injectCss() {
    if (typeof document === 'undefined' || document.getElementById('py-css')) return;
    const s = document.createElement('style'); s.id = 'py-css'; s.textContent = CSS; document.head.appendChild(s);
  }

  /* renderYtdCard(host, A): host is an empty element in the Overview grid (e.g. a <section class="card pz-sec">); A = PeersPage.api.
     Choices live in ST, so a redraw (or a later call) keeps them. */
  // list (16 Dec 2026, optional): the funds in view on the Overview (de-duplicated, narrowed by the selection); default: every stored fund
  function renderYtdCard(host, A, list) {
    injectCss();
    const redraw = () => renderYtdCard(host, A, list);
    clear(host); host.classList.add('py-card');
    const D = A.data() || {}, peers = list || D.peers || [], T = A.taranis() || {}, tv = T.values || {}, tb = T.b || {};
    const tMonth = toMonth(D.bench && D.bench.period) || null;
    const aumOf = A.aumOf || defaultAumOf;
    const base = ytdRows(peers, { buckets: ST.buckets, aumOf });
    const months = new Set(base.rows.map(r => r.month || '?'));
    const differ = months.size > 1 || (months.size === 1 && tMonth && !months.has(tMonth));
    const sameOn = !!tMonth && (ST.same === null ? differ : ST.same);
    const res = sameOn ? ytdRows(peers, { buckets: ST.buckets, sameMonth: tMonth, aumOf }) : base;
    const rows = res.rows, n = Math.min(ST.n, rows.length);
    const taranisT = { name: 'Taranis', ytd: tv.ytd, month: tMonth, aum: isNum(tv.aum) ? tv.aum : null, aumAsOf: tb.aum_as_of || null, source: tb.ytd_basis ? 'Taranis, ' + tb.ytd_basis : 'Taranis (stated)' };

    const seg = (label, key, opts, onPick) => el('span', { class: 'py-ctlg' }, el('span', { class: 'py-ctl-l' }, label),
      el('span', { class: 'py-seg', role: 'group', 'aria-label': label }, opts.map(([v, l, dis, why]) => el('button', { type: 'button', 'aria-pressed': String(ST[key] === v),
        disabled: dis ? '' : null, title: why || null, onclick: () => { ST[key] = v; if (onPick) onPick(v); redraw(); } }, l))));
    const chips = el('span', { class: 'py-chips', role: 'group', 'aria-label': 'TMS bucket' }, BUCKETS.map(([k, l]) => el('button', { type: 'button', class: 'py-chip',
      'aria-pressed': String(ST.buckets.includes(k)), title: (ST.buckets.includes(k) ? 'Remove ' : 'Show only ') + l + (ST.buckets.length ? '' : ' (none chosen: all buckets shown)'),
      onclick: () => { ST.buckets = ST.buckets.includes(k) ? ST.buckets.filter(x => x !== k) : ST.buckets.concat(k); redraw(); } }, A.bucketChip(k === 'n/a' ? null : k))));
    const cb = el('input', { type: 'checkbox', disabled: tMonth ? null : '' }); cb.checked = sameOn;
    cb.addEventListener('change', () => { ST.same = cb.checked; redraw(); });
    const filters = el('div', { class: 'py-ctl' },
      seg('Show', 'n', [[5, '5'], [10, '10'], [25, '25']]),
      el('span', null, el('span', { class: 'py-ctl-l' }, 'TMS bucket'), chips),
      el('label', { class: 'py-check' }, cb, 'Same reporting month as Taranis only' + (tMonth ? ' (' + monthLabel(tMonth) + ')' : ' (Taranis\'s month unknown)')));

    const lo = leftOutSummary(res.leftOut);
    const leftNote = sameOn
      ? (res.leftOut.length ? res.leftOut.length + ' fund' + (res.leftOut.length === 1 ? '' : 's') + ' with a YTD left out because the figure runs to another month: '
          + lo.map(x => x.label.replace('YTD to ', '') + ' ' + x.n).join(', ') + '. Untick the box to see them (not like for like).' : 'Every YTD here runs to ' + monthLabel(tMonth) + '.')
      : (differ ? 'These YTDs run to different months (' + [...months].filter(m => m !== '?').sort().reverse().map(monthLabel).join(', ') + (months.has('?') ? ', unknown' : '') + '): the ranks are only indicative.' : '');

    const fmtVal = (r) => el('span', { class: 'py-val ' + (r.ytd < 0 ? 'neg' : 'pos') }, fmtPct(r.ytd, 1), el('abbr', { class: 'py-r', title: 'Reported by the source' }, 'R'));
    const cmpBtn = (r) => {
      const cur = (A.filters() || {}).cmp || [], max = A.CMP_MAX ? A.CMP_MAX() : 6, inIt = cur.includes(r.id);
      return el('button', { type: 'button', class: 'py-add', disabled: inIt ? '' : null, title: inIt ? 'Already in Compare' : 'Add to the Compare tab (up to ' + max + ')',
        onclick: () => {
          const now = (A.filters() || {}).cmp || [];
          if (now.includes(r.id)) return;
          if (now.length >= max) { toast('Compare already has ' + max + ' funds. Remove one on the Compare tab first.', true); return; }
          A.setFilter('cmp', now.concat(r.id)); toast(r.name + ' added to Compare (' + (now.length + 1) + ' of ' + max + ')'); redraw();
        } }, inIt ? 'In Compare' : '+ Compare');
    };
    const rowEl = (r, rank) => el('li', { class: 'py-row' }, el('span', { class: 'py-rank' }, rank + '.'),
      el('span', { class: 'py-name' }, el('button', { class: 'pz-open', type: 'button', onclick: () => A.openDrawer(r.id) }, r.name)), fmtVal(r),
      el('span', { class: 'py-meta' }, 'YTD to ' + monthLabel(r.month), A.bucketChip(r.bucket), cmpBtn(r)));   // 17 Dec 2026: no AUM in the row (the YTD is the figure)
    const best = rows.slice(0, n), worst = rows.slice(rows.length - n).reverse();

    const st = taranisStanding(tv.ytd, rows);
    const tLine = el('p', { class: 'py-taranis' }, st
      ? ['Taranis: ', el('b', null, st.rank + ' of ' + st.of), ', ' + ordinal(st.percentile) + ' percentile, YTD ', el('b', null, fmtPct(tv.ytd, 2)), ' to ' + monthLabel(tMonth)
        + (sameOn ? '' : ' (against YTDs to different months: indicative)') + '.']
      : ['Taranis: not ranked. ' + standingWhy(tv.ytd, rows)]);

    const heat = el('div', { class: 'py-heat', id: 'py-heat' });
    host.append(el('h3', { class: 'pz-h3 pz-h3-0' }, 'YTD ranking'), filters, leftNote ? el('p', { class: 'py-note' + (sameOn && res.leftOut.length ? ' py-lnote' : '') }, leftNote) : '',   // '' not null: append() would print "null"
      rows.length
        ? el('div', { class: 'py-two' },
          el('div', null, el('h4', { class: 'py-h4' }, 'Best ' + n), el('ol', { class: 'py-list' }, best.map((r, i) => rowEl(r, i + 1)))),
          el('div', null, el('h4', { class: 'py-h4' }, 'Worst ' + n), el('ol', { class: 'py-list' }, worst.map((r, i) => rowEl(r, rows.length - i)))))
        : el('p', { class: 'py-note' }, 'No fund in this selection has a YTD' + (sameOn ? ' to ' + monthLabel(tMonth) : '') + '.'),
      tLine,
      el('div', { class: 'py-foot' }, el('span', null, rows.length + ' fund' + (rows.length === 1 ? '' : 's') + ' ranked. ' + res.noYtd.length + ' fund' + (res.noYtd.length === 1 ? ' has' : 's have') + ' no YTD (not ranked).'),
        el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => heat.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, 'See all')),
      heat);

    // heatmap
    const tByYtd = isNum(tv.ytd);
    // 17 Dec 2026 (AUM -> YTD): "Colour by AUM" and "Order by AUM" are gone (colour and order by YTD remain); "Size by AUM" is kept:
    // tile area has no YTD meaning (a return can be negative), so it stays for the user to confirm
    if (ST.colourBy !== 'ytd') ST.colourBy = 'ytd';
    if (ST.orderBy === 'aum') ST.orderBy = 'ytd';
    heat.append(el('h4', { class: 'py-h4' }, 'YTD heatmap'),
      el('div', { class: 'py-ctl' },
        seg('Centre on', 'centre', [['zero', '0%'], ['taranis', 'Taranis', !tByYtd, tByYtd ? null : 'Taranis has no YTD']]),
        seg('Size by', 'sizeBy', [['equal', 'Equal'], ['aum', 'AUM']]),
        seg('Order by', 'orderBy', [['ytd', 'YTD'], ['bucket', 'Bucket']])));
    const chart = ytdTiles({ items: rows, colourBy: ST.colourBy, centre: ST.centre, sizeBy: ST.sizeBy, orderBy: ST.orderBy, taranis: taranisT,
      title: 'YTD by fund' + (sameOn ? ', to ' + monthLabel(tMonth) : ', reporting months differ'), asOf: tMonth ? monthLabel(tMonth) : null, dropped: res.noYtd.length });
    const notes = [chart.note, sameOn && res.leftOut.length ? res.leftOut.length + ' with a YTD to another month left out.' : '',
      ST.sizeBy === 'aum' ? 'Tile area is proportional to AUM; funds without AUM are in the grey strip, not sized.' : '',
      'Click a tile to open the fund.'].filter(Boolean).join(' ');
    heat.appendChild(A.chartBox('YTD heatmap', chart, notes));
    // 18 Dec 2026: the two lists in one order (TMS bucket, then funds with November and Sep–Nov before funds missing one, then
    // the figure, best first), one fund per row with its name on its own line and the figures below, two columns when wide
    const P = (typeof self !== 'undefined' && self.PeersCore) || null;
    const fmtFig = (k, v) => k + ' ' + (isNum(v) ? fmtPct(v, 1) + ' R' : 'n/a');
    const figs = (p) => [fmtFig('Nov', p.nov), fmtFig('Sep–Nov', p.sep_nov)].join(' · ');
    const fundList = (items, perf, meta) => {
      const ord = P && P.tmsOrder ? P.tmsOrder(items, { values: (p) => [p.nov, p.sep_nov], perf, nameOf: (p) => p.name }) : { groups: [{ label: '', rows: items }] };
      return el('ul', { class: 'py-flist' }, ord.groups.map(g => [g.label ? el('li', { class: 'py-fgrp' }, g.label + ' (' + g.rows.length + ')') : null]
        .concat(g.rows.map(p => el('li', { class: 'py-fi' }, el('span', { class: 'py-fn' }, el('button', { class: 'pz-open', type: 'button', onclick: () => A.openDrawer(p.id) }, p.name)),
          A.bucketChip(p.bucket), el('span', { class: 'py-fm' }, meta(p)))))).flat().filter(Boolean));
    };
    if (res.leftOut.length) heat.appendChild(el('details', { class: 'py-details' }, el('summary', null, 'Left out: YTD to another month (' + res.leftOut.length + ')'),
      el('p', { class: 'py-lnote' }, 'Kept apart from the like-for-like ranking: ' + lo.map(x => x.label.replace('YTD to ', '') + ' ' + x.n).join(' · ') + '. Their YTD and its month are shown as reported.'),
      fundList(res.leftOut, (p) => [p.ytd], (p) => 'YTD ' + fmtPct(p.ytd, 1) + ' R, ' + (p.month ? 'to ' + monthLabel(p.month) : 'month unknown') + ' · ' + figs(p))));
    heat.appendChild(el('details', { class: 'py-details' }, el('summary', null, 'No YTD (' + res.noYtd.length + ')'),
      res.noYtd.length ? fundList(res.noYtd, (p) => [p.nov, p.sep_nov], (p) => 'No YTD reported · ' + figs(p)) : el('p', { class: 'py-note' }, 'Every fund in this selection has a YTD.')));
    heat.appendChild(el('div', { class: 'py-foot' }, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => {
      const csvRows = (tByYtd ? [Object.assign({}, taranisT, { aumAsOf: taranisT.aumAsOf, bucket: null, manager: null })] : []).concat(rows);
      const a = el('a', { href: URL.createObjectURL(new Blob(['﻿' + toCsv(csvRows)], { type: 'text/csv;charset=utf-8' })), download: 'peers-ytd' + (sameOn ? '-' + tMonth : '') + '.csv' });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } }, 'Export CSV'), el('span', { class: 'py-note' }, 'The funds in this view' + (tByYtd ? ' and Taranis' : '') + ', with the hover columns.')));
    return host;
  }

  return { ytdRows, leftOutSummary, taranisStanding, standingWhy, colourScale, aumScale, treemap, toCsv, csvCell, YTD_COLUMNS, tiles, ytdTiles, ytdTip,
    fmtPct, fmtAum, shortName, bucketKey, bucketLabel, renderYtdCard, state: ST, CSS };
});
