/* Taranis's Peers: Peer universe (Analytics → "Peer universe", 15 Dec 2026). Display only: it reads the universe rows it is
   given and never changes stored data. Each card has a small "View" switch (segmented buttons, aria-pressed) with only the
   views that suit its data; the choice is kept in ST, so a redraw keeps it.
   Cards: Mix by TMS bucket, Vehicle, Strategy (With Intelligence), Geography, YTD bands, YTD against Taranis (17 Dec 2026: were Size bands and AUM against Taranis),
   AUM against performance, Data stored.
   Rules: a donut is drawn only for parts of one whole (each fund counted once; printed percentages add to exactly 100%, by
   largest remainder); a missing value is "Not available", never 0 and never dropped; orange is Taranis's colour only
   (var(--pc-taranis)), so no slice or category uses an orange or amber hue.
   Geography is grouped for display through GEO_MAP (edit it to assign a value); the stored `geo` text is unchanged.
   Pure builders (donut, sizeColumns, aumDots, coverageBars, geography, slices) run in node for the tests;
   renderUniverse(host, ctx) draws the section in the browser (see ctx below). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const opt = (p) => () => { try { return require(p); } catch (e) { return null; } };
    module.exports = factory(opt('./peers-aum.js'), opt('./peers-ytd.js'), opt('./peers-charts.js'), opt('./peers-stats.js'));
  } else root.PeersUniverse = factory(() => root.PeersAum, () => root.PeersYtd, () => root.PeersCharts, () => root.PeersStats);
})(typeof self !== 'undefined' ? self : this, function (getAum, getYtd, getCharts, getStats) {
  'use strict';
  const AUM = () => getAum() || {}, Y = () => getYtd() || {}, C = () => getCharts() || {}, S = () => getStats() || {};
  const isNum = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const r1 = (v) => Math.round(v * 10) / 10;
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));
  const NA_KEY = 'n/a', NA_LABEL = 'Not available', OTHER_KEY = 'other';
  let UID = 0;
  const uid = () => 'pu' + (++UID);
  const fmtAum = (m) => (!isNum(m) ? 'n/a' : Y().fmtAum ? Y().fmtAum(m) : Number(m) >= 1000 ? (Number(m) / 1000).toFixed(1) + 'bn' : Number(m).toFixed(0) + 'm');
  // the fund's own AUM (PeersCore.fundAum, 16 Dec 2026): WI fund AUM, else TMS AUM at level "Fund"; firm AUM never
  const defaultAumOf = (p) => { p = p || {}; if (isNum(p.aum_wi)) return Number(p.aum_wi); return isNum(p.aum_tms) && /^fund$/i.test(String(p.aum_tms_level || '').trim()) ? Number(p.aum_tms) : null; };
  const aumDateSrc = (p) => (isNum(p.aum_wi) ? [p.aum_wi_as_of, 'With Intelligence'] : isNum(defaultAumOf(p)) ? [p.aum_as_of, 'TMS'] : [null, null]);

  // ---- colours: theme variables (pu-css), light fallbacks for export. No orange / amber: that is Taranis's. ---------------
  const PALETTE = ['var(--pu-c1, #00A1C4)', 'var(--pu-c2, #C48500)', 'var(--pu-c3, #00657B)', 'var(--pu-c4, #DAB360)', 'var(--pu-c5, #9FDCE9)', 'var(--pu-c6, #936400)', 'var(--pu-c7, #14131B)'];
  const OTHER_FILL = 'var(--pu-other, rgba(20,19,27,.28))';
  const PALETTE_ON = ['#14131B', '#14131B', '#F6FBFC', '#14131B', '#14131B', '#F6FBFC', 'var(--pu-on7, #F6FBFC)'];
  const ON = 'var(--pu-on, #14131B)', ON_OTHER = 'var(--pu-on-o, #14131B)', INK = 'var(--ink, #14131B)', INK2 = 'var(--ink-2, #14131B)', INK3 = 'var(--ink-3, #00657B)', RULE = 'var(--rule, #9FDCE9)';
  const TARANIS = 'var(--pc-taranis, #C48500)';
  const TARANIS_TXT = 'var(--pc-taranis-text, #936400)';   // 17 Dec 2026: Taranis's label text (Accent 4: the gold that passes AA on Light)
  const BUCKET_FILL = { High: 'var(--bk-high, #00657B)', Medium: 'var(--bk-medium, #00A1C4)', Low: 'var(--bk-low, #DAB360)' };   // the hues of the app's bucket chips (green, blue, slate)
  function fillOf(s, i) {
    if (s.key === NA_KEY) return { fill: null, on: INK, na: true };
    if (s.key === OTHER_KEY) return { fill: OTHER_FILL, on: ON_OTHER };
    // 17 Dec 2026 (Taranis palette): the label colour follows the fill: Light on the dark fills (Accent 2, Accent 4), Dark on the rest
    if (s.colour) return { fill: s.colour, on: s.on || (/--bk-high/.test(s.colour) ? 'var(--bk-high-on, #F6FBFC)' : ON) };
    return { fill: PALETTE[i % PALETTE.length], on: PALETTE_ON[i % PALETTE.length] };
  }

  // ---- largest-remainder rounding: integer percentages that add to exactly `to` (100) ---------------------------------------
  function largestRemainder(counts, to) {
    to = to === undefined ? 100 : to;
    const tot = counts.reduce((a, b) => a + (isNum(b) ? Number(b) : 0), 0);
    if (!tot) return counts.map(() => 0);
    const raw = counts.map(c => (isNum(c) ? Number(c) : 0) * to / tot), out = raw.map(Math.floor);
    let left = to - out.reduce((a, b) => a + b, 0);
    const order = raw.map((v, i) => ({ i, f: v - Math.floor(v), c: counts[i] })).sort((a, b) => b.f - a.f || b.c - a.c || a.i - b.i);
    for (let k = 0; left > 0 && k < order.length; k++, left--) out[order[k].i]++;
    return out;
  }

  // ---- categories -> slices --------------------------------------------------------------------------------------------------
  const blank = (v) => v === null || v === undefined || String(v).trim() === '' || /^(n\/a|na|-|none)$/i.test(String(v).trim());
  /* rows, keyOf(row) -> value | null  =>  [{ key, label, n, members? }] each fund counted once.
     opts.order: known keys first in this order (then the rest by count); opts.labels: { key: label }; opts.top: keep the top
     values and put the rest in "Other" (members: [{ label, n }]); a lone leftover value is shown as itself, not as an Other of
     one. Missing values -> "Not available", last. Slices with n = 0 are not returned. */
  function slicesOf(rows, keyOf, opts) {
    const o = opts || {}, m = new Map(); let na = 0;
    for (const r of rows || []) { const v = keyOf(r); if (blank(v)) { na++; continue; } const k = String(v).trim(); m.set(k, (m.get(k) || 0) + 1); }
    const order = o.order || [];
    let arr = [...m.entries()].sort((a, b) => {
      const ia = order.indexOf(a[0]), ib = order.indexOf(b[0]);
      if (ia >= 0 || ib >= 0) return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib);
      return b[1] - a[1] || String(a[0]).localeCompare(String(b[0]));
    });
    let other = null;
    if (o.top && arr.length > o.top + 1) {
      const rest = arr.slice(o.top); arr = arr.slice(0, o.top);
      other = { key: OTHER_KEY, label: 'Other (' + rest.length + ' values)', n: rest.reduce((a, b) => a + b[1], 0), members: rest.map(([k, n]) => ({ label: k, n })) };
    }
    const out = arr.map(([k, n]) => ({ key: k, label: (o.labels && o.labels[k]) || k, n, colour: o.colours ? o.colours[k] : undefined }));
    if (other) out.push(other);
    if (na) out.push({ key: NA_KEY, label: o.naLabel || NA_LABEL, n: na });
    return out;
  }
  const bucketSlices = (rows) => slicesOf(rows, r => r.bucket, { order: ['High', 'Medium', 'Low'], colours: BUCKET_FILL, naLabel: 'Not classified' });
  const vehicleSlices = (rows) => slicesOf(rows, r => r.veh, { top: 7 });
  const strategySlices = (rows) => slicesOf(rows, r => r.strategy_primary, { top: 7 });

  // ---- geography: a display-only grouping. Edit GEO_MAP to assign a value; matching ignores case, dots and extra spaces. ----
  const GEO_MAP = {
    'North America': ['US', 'USA', 'U.S.', 'U.S.A.', 'United States', 'United States of America', 'North America', 'Canada'],
    'Europe': ['Europe', 'European', 'Pan-Europe', 'Pan Europe', 'Western Europe', 'Eurozone', 'United Kingdom', 'UK', 'Great Britain', 'England',
      'Switzerland', 'Germany', 'France', 'Nordics', 'Nordic', 'Scandinavia', 'Sweden', 'Norway', 'Denmark', 'Finland', 'Netherlands', 'Benelux',
      'Belgium', 'Luxembourg', 'Ireland', 'Italy', 'Spain', 'Portugal', 'Austria'],
    'Emerging markets & Asia': ['EM', 'Emerging Markets', 'Emerging', 'Global Emerging Markets', 'Frontier Markets', 'Asia', 'Asia Pacific', 'Asia-Pacific', 'APAC',
      'Asia ex Japan', 'Asia Pacific ex Japan', 'China', 'Greater China', 'Hong Kong', 'Japan', 'India', 'Korea', 'South Korea', 'Taiwan', 'Singapore',
      'Latin America', 'LatAm', 'Brazil', 'Middle East', 'Africa', 'MENA'],
    'Global': ['Global', 'Worldwide', 'World']
  };
  const GEO_ORDER = ['North America', 'Europe', 'Emerging markets & Asia', 'Global', 'Multi-region', 'Other', NA_LABEL];
  const normGeo = (v) => String(v || '').toLowerCase().replace(/\./g, '').replace(/[\s_]+/g, ' ').trim();
  function geoIndex(map) {
    const ix = new Map();
    for (const [region, vals] of Object.entries(map || GEO_MAP)) for (const v of vals || []) ix.set(normGeo(v), region);
    return ix;
  }
  // 16 Dec 2026: commas inside brackets do not split, so "Greater China (China, Hong Kong, Macau, and Taiwan)" stays one value
  const splitGeo = (s) => { if (blank(s)) return []; const out = []; let cur = '', depth = 0;
    for (const ch of String(s)) { if (ch === '(') depth++; if (ch === ')') depth = Math.max(0, depth - 1);
      if ((ch === ',' || ch === ';') && !depth) { out.push(cur); cur = ''; } else cur += ch; }
    out.push(cur); return out.map(x => x.trim()).filter(x => !blank(x)); };
  /* one fund's geo text -> { group, values, regions, unmapped }. Each fund counts ONCE:
     'Global' among its values -> Global; two or more mapped regions -> Multi-region; one region and nothing unmapped -> that
     region; an unmapped value that leaves the region uncertain -> Other (until GEO_MAP assigns it); blank -> Not available. */
  function geoOf(text, map) {
    const ix = map instanceof Map ? map : geoIndex(map), values = splitGeo(text), regions = new Set(), unmapped = [];
    for (const v of values) { const r = ix.get(normGeo(v)); if (r) regions.add(r); else unmapped.push(v); }
    let group;
    if (!values.length) group = NA_LABEL;
    else if (regions.has('Global')) group = 'Global';
    else if (regions.size >= 2) group = 'Multi-region';
    else if (regions.size === 1 && !unmapped.length) group = [...regions][0];
    else group = 'Other';
    return { group, values, regions: [...regions], unmapped };
  }
  const GEO_COLOUR = { 'North America': PALETTE[0], 'Europe': PALETTE[1], 'Emerging markets & Asia': PALETTE[2], 'Global': PALETTE[3], 'Multi-region': PALETTE[4] };
  /* rows -> { slices (each fund once, GEO_ORDER), unmapped: [{ value, n }] (funds holding it), byFund: Map id -> group } */
  function geography(rows, map) {
    const ix = geoIndex(map), counts = new Map(), members = new Map(), un = new Map(), byFund = new Map();
    for (const r of rows || []) {
      const g = geoOf(r.geo, ix);
      byFund.set(r.id, g.group);
      counts.set(g.group, (counts.get(g.group) || 0) + 1);
      const mm = members.get(g.group) || new Map(); members.set(g.group, mm);
      for (const v of g.values) mm.set(v, (mm.get(v) || 0) + 1);
      for (const v of new Set(g.unmapped)) un.set(v, (un.get(v) || 0) + 1);
    }
    const slices = GEO_ORDER.filter(k => counts.get(k)).map(k => ({
      key: k === NA_LABEL ? NA_KEY : k === 'Other' ? OTHER_KEY : k, label: k === 'Other' ? 'Other (not yet mapped)' : k, n: counts.get(k), colour: GEO_COLOUR[k],
      members: k === NA_LABEL ? undefined : [...members.get(k).entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([label, n]) => ({ label, n }))
    }));
    return { slices, unmapped: [...un.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([value, n]) => ({ value, n })), byFund };
  }
  // today's multi-count: each stored value, a fund counting once per value it lists (the "bars" view)
  function geoValueCounts(rows) {
    const m = new Map(); let na = 0;
    for (const r of rows || []) { const vs = [...new Set(splitGeo(r.geo))]; if (!vs.length) na++; for (const v of vs) m.set(v, (m.get(v) || 0) + 1); }
    return { items: [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])), na };
  }

  // ---- svg helpers -------------------------------------------------------------------------------------------------------------
  // the classic allocation-chart head: bold title, italic subtitle at the right, a rule under both
  function frame(W, H, title, subtitle, body, narrow) {
    const sub = subtitle ? String(subtitle) : '';
    const head = narrow
      ? '<text class="pu-title" x="16" y="22" font-size="14" font-weight="700" fill="' + INK + '">' + esc(clip(title, 44)) + '</text>'
        + (sub ? '<text class="pu-sub" x="' + (W - 16) + '" y="42" font-size="10.5" font-style="italic" text-anchor="end" fill="' + INK3 + '">' + esc(clip(sub, 58)) + '</text>' : '')
        + '<line class="pu-rule" x1="16" x2="' + (W - 16) + '" y1="' + (sub ? 52 : 34) + '" y2="' + (sub ? 52 : 34) + '" stroke="' + INK2 + '" stroke-width="1"/>'
      : '<text class="pu-title" x="16" y="24" font-size="14" font-weight="700" fill="' + INK + '">' + esc(clip(title, 56)) + '</text>'
        + (sub ? '<text class="pu-sub" x="' + (W - 16) + '" y="24" font-size="10.5" font-style="italic" text-anchor="end" fill="' + INK3 + '">' + esc(clip(sub, 56)) + '</text>' : '')
        + '<line class="pu-rule" x1="16" x2="' + (W - 16) + '" y1="34" y2="34" stroke="' + INK2 + '" stroke-width="1"/>';
    return '<svg xmlns="http://www.w3.org/2000/svg" class="pc-svg pu-svg' + (narrow ? ' pu-narrow' : '') + '" viewBox="0 0 ' + W + ' ' + Math.round(H) + '" role="img" aria-label="' + esc(title + (sub ? '. ' + sub : '')) + '">'
      + '<title>' + esc(title + (sub ? ' · ' + sub : '')) + '</title>' + head + body + '</svg>';
  }
  const headH = (narrow, sub) => (narrow && sub ? 62 : 46);
  function clip(s, n) { s = String(s); return s.length <= n ? s : s.slice(0, Math.max(1, n - 1)).trimEnd() + '…'; }
  // a label in at most `lines` lines of `chars`; the last one ends with an ellipsis when the label is longer
  function wrap(label, chars, lines) {
    const words = String(label).replace(/\s+/g, ' ').trim().split(' ').filter(Boolean), out = [];
    let cur = '';
    for (let w of words) {
      while (w.length > chars) { if (cur) { out.push(cur); cur = ''; } out.push(w.slice(0, chars)); w = w.slice(chars); }
      if (!w) continue;
      if (!cur) cur = w; else if (cur.length + 1 + w.length <= chars) cur += ' ' + w; else { out.push(cur); cur = w; }
    }
    if (cur) out.push(cur);
    if (out.length <= lines) return out;
    const keep = out.slice(0, lines), last = keep[lines - 1];
    keep[lines - 1] = (last.length >= chars ? last.slice(0, chars - 1) : last).trimEnd() + '…';
    return keep;
  }
  const hatch = (id) => '<pattern id="' + id + '" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--card, #F6FBFC)"/><line x1="0" y1="0" x2="0" y2="6" stroke="' + INK3 + '" stroke-width="1.6"/></pattern>';
  const emptySvg = (W, title, sub, text, narrow) => frame(W, headH(narrow, sub) + 50, title, sub, '<text x="16" y="' + (headH(narrow, sub) + 26) + '" font-size="11" fill="' + INK3 + '">' + esc(text) + '</text>', narrow);
  const membersText = (ms, max) => {
    if (!ms || !ms.length) return '';
    const shown = ms.slice(0, max || 12).map(m => m.label + ' (' + m.n + ')');
    return shown.join(', ') + (ms.length > (max || 12) ? ', and ' + (ms.length - (max || 12)) + ' more' : '');
  };

  /* ---- donut ----------------------------------------------------------------------------------------------------------------
     donut({ slices: [{ key, label, n, members?, colour? }], total?, title, subtitle, centreLabel, narrow, minLabelShare })
       -> { svg, plotted, dropped, total, slices: [{ ...slice, share, pct (printed, sums to 100), shown (printed on the slice) }] }
     Only for parts of one whole: each fund in one slice. A total that does not match the slices is reported (mismatch), and the
     centre shows the slices' sum, which is what is drawn. */
  function donut(o) {
    o = o || {};
    const narrow = !!o.narrow, W = narrow ? 400 : 720, title = o.title || 'Mix', sub = o.subtitle || '';
    const slices = (o.slices || []).filter(s => isNum(s.n) && Number(s.n) > 0).map(s => Object.assign({}, s, { n: Number(s.n) }));
    const dropped = (o.slices || []).length - slices.length;
    const total = slices.reduce((a, s) => a + s.n, 0);
    const mismatch = isNum(o.total) && Number(o.total) !== total;
    if (!total) return { svg: emptySvg(W, title, sub, 'No funds to show', narrow), plotted: 0, dropped, total: 0, slices: [], mismatch };
    const pcts = largestRemainder(slices.map(s => s.n), 100);
    const minShare = isNum(o.minLabelShare) ? o.minLabelShare : 0.04;
    const top = headH(narrow, sub) + 8, R = narrow ? 110 : 132, r = narrow ? 66 : 80;
    const cx = narrow ? W / 2 : 16 + R + 8, cy = top + R + 4;
    const hid = uid() + '-na';
    let body = '<defs>' + hatch(hid) + '</defs>', a0 = -Math.PI / 2;
    const P = (rad, ang) => (cx + rad * Math.cos(ang)).toFixed(2) + ' ' + (cy + rad * Math.sin(ang)).toFixed(2);
    const out = slices.map((s, i) => {
      const share = s.n / total, a1 = a0 + share * 2 * Math.PI, f = fillOf(s, i);
      const fill = f.na ? 'url(#' + hid + ')' : f.fill;
      let d;
      if (share >= 0.99999) {          // a full ring: two half arcs (one arc cannot close on itself)
        const m = a0 + Math.PI;
        d = 'M' + P(R, a0) + ' A' + R + ' ' + R + ' 0 1 1 ' + P(R, m) + ' A' + R + ' ' + R + ' 0 1 1 ' + P(R, a0) + ' Z M' + P(r, a0) + ' A' + r + ' ' + r + ' 0 1 0 ' + P(r, m) + ' A' + r + ' ' + r + ' 0 1 0 ' + P(r, a0) + ' Z';
      } else {
        const large = a1 - a0 > Math.PI ? 1 : 0;
        d = 'M' + P(R, a0) + ' A' + R + ' ' + R + ' 0 ' + large + ' 1 ' + P(R, a1) + ' L' + P(r, a1) + ' A' + r + ' ' + r + ' 0 ' + large + ' 0 ' + P(r, a0) + ' Z';
      }
      const mid = (a0 + a1) / 2, rm = (R + r) / 2, arcLen = (a1 - a0) * rm;
      const shown = share >= minShare && arcLen >= 28;
      const tip = s.label + ': ' + plural(s.n, 'fund') + ', ' + pcts[i] + '% of ' + total + (s.members && s.members.length && (s.key === OTHER_KEY || o.membersAll) ? '\nIncludes: ' + membersText(s.members) : '');
      body += '<g class="pu-slice" data-key="' + esc(s.key) + '" tabindex="0"><path d="' + d + '" fill="' + fill + '" fill-rule="evenodd" stroke="var(--card, #F6FBFC)" stroke-width="1.5"' + (f.na ? ' stroke-opacity="1"' : '') + '/>'
        + (shown ? '<text x="' + (cx + rm * Math.cos(mid)).toFixed(2) + '" y="' + (cy + rm * Math.sin(mid) + 4).toFixed(2) + '" font-size="11" font-weight="700" text-anchor="middle" fill="' + f.on + '"'
          + '' + '>' + pcts[i] + '%</text>' : '')
        + '<title>' + esc(tip) + '</title></g>';
      a0 = a1;
      return Object.assign({}, s, { share, pct: pcts[i], shown, fill, tip });
    });
    body += '<text class="pu-centre" x="' + cx + '" y="' + (cy + 6) + '" font-size="' + (narrow ? 27 : 31) + '" font-weight="700" text-anchor="middle" fill="' + INK + '">' + total + '</text>'
      + '<text x="' + cx + '" y="' + (cy + 26) + '" font-size="10.5" text-anchor="middle" fill="' + INK3 + '">' + esc(o.centreLabel || (total === 1 ? 'fund' : 'funds')) + '</text>';
    // legend: right of the donut (wide) or under it (narrow); only the categories present; long labels wrap to 2 lines, then …
    const lx = narrow ? 16 : cx + R + 36, labX = lx + 20, chars = narrow ? 34 : 32, nX = W - 64, pX = W - 16;
    const items = out.map((s, i) => ({ s, i, lines: wrap(s.label, chars, 2) }));
    const legH = items.reduce((a, it) => a + (it.lines.length > 1 ? 36 : 24), 0);
    let ly = narrow ? cy + R + 22 : Math.max(top, cy - legH / 2);
    for (const it of items) {
      const s = it.s, h = it.lines.length > 1 ? 36 : 24;
      body += '<g class="pu-leg" data-key="' + esc(s.key) + '" tabindex="0">'
        + '<rect x="' + lx + '" y="' + (ly + 4) + '" width="12" height="12" rx="2" fill="' + s.fill + '" stroke="' + RULE + '"/>'
        + '<text x="' + labX + '" y="' + (ly + 14) + '" font-size="10.5" fill="' + INK2 + '">' + it.lines.map((ln, k) => '<tspan x="' + labX + '"' + (k ? ' dy="14"' : '') + '>' + esc(ln) + '</tspan>').join('') + '</text>'
        + '<text x="' + nX + '" y="' + (ly + 14) + '" font-size="10.5" font-weight="700" text-anchor="end" fill="' + INK + '">' + s.n + '</text>'
        + '<text x="' + pX + '" y="' + (ly + 14) + '" font-size="10.5" text-anchor="end" fill="' + INK3 + '">' + s.pct + '%</text>'
        + '<title>' + esc(s.tip) + '</title></g>';
      ly += h;
    }
    const H = Math.max(cy + R + 16, ly + 10) + (mismatch ? 18 : 0);
    if (mismatch) body += '<text x="16" y="' + (H - 8) + '" font-size="10" fill="' + INK3 + '">The slices add to ' + total + ', not ' + Number(o.total) + '.</text>';
    return { svg: frame(W, H, title, sub, body, narrow), plotted: out.length, dropped, total, slices: out, mismatch };
  }

  /* ---- size bands: one column per band in band order (PeersAum.BANDS / bandOf, the Overview card's rule), then "No AUM" ------
     sizeColumns({ rows, aumOf, taranis: { aum }, title, subtitle, narrow }) -> { svg, plotted, dropped, cols }
     17 Dec 2026 (AUM -> YTD): o.metric = { bands, bandOf, valueOf, fmt, naLabel, naWhy } draws the same columns for another figure
     (the YTD bands: PeersAum.YTD_BANDS / ytdBandOf); o.taranis.value is then Taranis's figure. Without o.metric: AUM, as before. */
  function sizeColumns(o) {
    o = o || {};
    const narrow = !!o.narrow, W = narrow ? 400 : 720, title = o.title || 'Funds by AUM band', sub = o.subtitle || '';
    const mt = o.metric || null;
    const BANDS = mt ? mt.bands : AUM().BANDS || [], bandOf = mt ? mt.bandOf : AUM().bandOf || (() => null), aumOf = mt ? mt.valueOf : o.aumOf || defaultAumOf;
    const fmtV = mt ? mt.fmt : fmtAum, naLabel = mt ? mt.naLabel : 'No AUM', naWhy = mt ? mt.naWhy : 'no AUM stored: not counted as 0';
    const counts = Object.fromEntries(BANDS.map(b => [b.key, 0])); let no = 0;
    for (const p of o.rows || []) { const k = bandOf(aumOf(p)); if (k && k in counts) counts[k]++; else no++; }
    const cols = BANDS.map(b => ({ key: b.key, label: b.label, n: counts[b.key], fill: b.colour })).concat(no ? [{ key: NA_KEY, label: naLabel, n: no }] : []);
    const total = cols.reduce((a, c) => a + c.n, 0);
    if (!total) return { svg: emptySvg(W, title, sub, 'No funds to show', narrow), plotted: 0, dropped: 0, cols: [] };
    const pcts = largestRemainder(cols.map(c => c.n), 100); cols.forEach((c, i) => { c.pct = pcts[i]; });
    const tVal = o.taranis ? (mt ? o.taranis.value : o.taranis.aum) : null, tBand = isNum(tVal) ? bandOf(Number(tVal)) : null;
    const top = headH(narrow, sub) + 44, H = top + 180 + 56, base = top + 180, L = 16, R = W - 16, slot = (R - L) / cols.length, cw = Math.min(70, slot * 0.64);
    const max = Math.max(1, ...cols.map(c => c.n)), hid = uid() + '-na';
    let body = '<defs>' + hatch(hid) + '</defs><line x1="' + L + '" x2="' + R + '" y1="' + base + '" y2="' + base + '" stroke="' + RULE + '"/>';
    cols.forEach((c, i) => {
      const x = L + slot * i + (slot - cw) / 2, h = c.n ? Math.max(2, 180 * c.n / max) : 0, y = base - h, na = c.key === NA_KEY;
      const tip = c.label + ': ' + plural(c.n, 'fund') + ', ' + c.pct + '% of ' + total + (na ? ' (' + naWhy + ')' : '') + (c.key === tBand ? '\nTaranis is in this band (not counted)' : '');
      const lab = c.label.replace(' to ', ' to\n').split('\n');
      body += '<g class="pu-col" data-key="' + esc(c.key) + '" tabindex="0">'
        + '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + cw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2" fill="' + (na ? 'url(#' + hid + ')' : c.fill) + '" stroke="' + (na ? INK3 : 'none') + '"/>'
        + '<text x="' + (x + cw / 2).toFixed(1) + '" y="' + (y - 6).toFixed(1) + '" font-size="10.5" font-weight="700" text-anchor="middle" fill="' + INK + '">' + c.n + '<tspan font-weight="400" fill="' + INK3 + '"> (' + c.pct + '%)</tspan></text>'
        + '<text x="' + (x + cw / 2).toFixed(1) + '" y="' + (base + 16) + '" font-size="' + (narrow ? 9.5 : 10.5) + '" text-anchor="middle" fill="' + INK2 + '">' + lab.map((t, k) => '<tspan x="' + (x + cw / 2).toFixed(1) + '"' + (k ? ' dy="13"' : '') + '>' + esc(t) + '</tspan>').join('') + '</text>'
        + '<title>' + esc(tip) + '</title></g>';
      if (c.key === tBand) {
        const tx = x + cw / 2, ty = y - 24;
        body += '<g class="pc-mark pc-taranis" data-peer="taranis"><path d="M' + (tx - 6).toFixed(1) + ' ' + (ty - 8).toFixed(1) + ' L' + (tx + 6).toFixed(1) + ' ' + (ty - 8).toFixed(1) + ' L' + tx.toFixed(1) + ' ' + ty.toFixed(1) + ' Z" fill="' + TARANIS + '"/>'
          + '<text x="' + tx.toFixed(1) + '" y="' + (ty - 12).toFixed(1) + '" font-size="10.5" font-weight="700" text-anchor="middle" fill="' + TARANIS_TXT + '">Taranis ' + esc(fmtV(tVal)) + '</text>'
          + '<title>' + esc('Taranis: ' + fmtV(tVal) + ', in ' + c.label + ' (benchmark, not counted)') + '</title></g>';
      }
    });
    return { svg: frame(W, H, title, sub, body, narrow), plotted: total, dropped: 0, cols, taranisBand: tBand };
  }

  /* ---- AUM against Taranis: ranked dot plot on a log scale --------------------------------------------------------------------
     aumDots({ rows: [{ id, name, aum }], taranis: { aum, label }, median, limit, title, subtitle, narrow })
     -> { svg, plotted, dropped, hidden, items }. Largest first; the top `limit` funds plus Taranis wherever it falls (a row says
     how many funds sit between); AUM <= 0 or missing cannot sit on a log scale and is counted as dropped. */
  function aumDots(o) {
    o = o || {};
    const narrow = !!o.narrow, W = narrow ? 400 : 720, title = o.title || 'AUM: Taranis and the largest funds', sub = o.subtitle || '';
    const all = (o.rows || []).filter(r => isNum(r.aum) && Number(r.aum) > 0).map(r => ({ id: r.id, label: r.name || r.id, v: Number(r.aum) }));
    const dropped = (o.rows || []).length - all.length;
    const t = o.taranis && isNum(o.taranis.aum) && Number(o.taranis.aum) > 0 ? { id: 'taranis', label: o.taranis.label || 'Taranis', v: Number(o.taranis.aum), taranis: true } : null;
    const list = all.concat(t ? [t] : []).sort((a, b) => b.v - a.v || (a.taranis ? -1 : 0));
    if (!list.length) return { svg: emptySvg(W, title, sub, 'No AUM figures to plot', narrow), plotted: 0, dropped, hidden: 0, items: [] };
    const limit = o.limit || 0, items = [];
    let hidden = 0;
    if (limit && all.length > limit) {
      let peersSeen = 0, skipped = 0;
      for (const it of list) {
        const keep = it.taranis || peersSeen < limit;
        if (!it.taranis) peersSeen++;
        if (keep) { if (skipped) items.push({ gap: true, label: skipped + ' more fund' + (skipped === 1 ? '' : 's') }); skipped = 0; items.push(it); }
        else { skipped++; hidden++; }
      }
      if (skipped) items.push({ gap: true, label: skipped + ' smaller fund' + (skipped === 1 ? '' : 's') });
    } else items.push(...list);
    const vals = list.map(i => i.v).concat(isNum(o.median) && o.median > 0 ? [Number(o.median)] : []);
    let lo = Math.floor(Math.log10(Math.min(...vals))), hi = Math.ceil(Math.log10(Math.max(...vals)));
    if (hi === lo) hi = lo + 1;
    const top = headH(narrow, sub) + 10, rowH = 22, LW = narrow ? 128 : 200, x0 = 16 + LW + 10, x1 = W - (narrow ? 52 : 70);
    const X = (v) => x0 + (Math.log10(v) - lo) / (hi - lo) * (x1 - x0);
    const H = top + items.length * rowH + 52, base = top + items.length * rowH + 4;
    let body = '';
    const tks = [];
    for (let e = lo; e <= hi; e++) { tks.push(Math.pow(10, e)); if (hi - lo <= 2 && e < hi) tks.push(2 * Math.pow(10, e), 5 * Math.pow(10, e)); }
    for (const v of tks) body += '<line x1="' + X(v).toFixed(1) + '" x2="' + X(v).toFixed(1) + '" y1="' + top + '" y2="' + base + '" stroke="var(--rule-2, #F6FBFC)"/>'
      + '<text x="' + X(v).toFixed(1) + '" y="' + (base + 14) + '" font-size="9.5" text-anchor="middle" fill="' + INK3 + '">' + esc(fmtAum(v)) + '</text>';
    items.forEach((it, i) => {
      const y = top + i * rowH + rowH / 2;
      if (it.gap) { body += '<text x="' + (16 + LW) + '" y="' + (y + 4) + '" font-size="10" text-anchor="end" font-style="italic" fill="' + INK3 + '">⋯ ' + esc(it.label) + '</text>'; return; }
      const cx = X(it.v), lab = clip(it.label, narrow ? 20 : 32);
      body += '<g class="pc-mark' + (it.taranis ? ' pc-taranis' : '') + '" data-peer="' + esc(it.id) + '" tabindex="0">'
        + '<line x1="' + x0 + '" x2="' + cx.toFixed(1) + '" y1="' + y + '" y2="' + y + '" stroke="' + RULE + '" stroke-dasharray="2 3"/>'
        + '<text x="' + (16 + LW) + '" y="' + (y + 4) + '" font-size="10.5" text-anchor="end" fill="' + (it.taranis ? TARANIS_TXT : INK2) + '"' + (it.taranis ? ' font-weight="700"' : '') + '>' + esc(lab) + '</text>'
        + '<circle cx="' + cx.toFixed(1) + '" cy="' + y + '" r="' + (it.taranis ? 7 : 5) + '" fill="' + (it.taranis ? TARANIS : PALETTE[0]) + '"' + (it.taranis ? ' stroke="' + INK + '" stroke-width="1.5"' : '') + '/>'
        + '<text x="' + (cx + 10).toFixed(1) + '" y="' + (y + 4) + '" font-size="10" fill="' + (it.taranis ? TARANIS_TXT : INK3) + '"' + (it.taranis ? ' font-weight="700"' : '') + '>' + esc(fmtAum(it.v)) + '</text>'
        + '<title>' + esc(it.label + (it.taranis ? ' (benchmark)' : '') + ': AUM ' + fmtAum(it.v)) + '</title></g>';
    });
    if (isNum(o.median) && o.median > 0) {
      const xm = X(Number(o.median));
      body += '<g class="pu-median"><line x1="' + xm.toFixed(1) + '" x2="' + xm.toFixed(1) + '" y1="' + (top - 4) + '" y2="' + base + '" stroke="' + INK2 + '" stroke-dasharray="5 3"/>'
        + '<text x="' + xm.toFixed(1) + '" y="' + (base + 28) + '" font-size="10" text-anchor="middle" fill="' + INK2 + '">Median ' + esc(fmtAum(o.median)) + '</text><title>Median AUM of the universe: ' + esc(fmtAum(o.median)) + '</title></g>';
    }
    body += '<text x="' + ((x0 + x1) / 2).toFixed(1) + '" y="' + (H - 6) + '" font-size="10" text-anchor="middle" fill="' + INK3 + '">AUM (USD, log scale)</text>';
    return { svg: frame(W, H, title, sub, body, narrow), plotted: items.filter(i => !i.gap).length + hidden, dropped, hidden, items };
  }

  /* ---- data stored: one 100% bar per field (has / missing), sorted by coverage ---------------------------------------------------
     coverageBars({ rows, fields: [{ key, label } | { label, test }], title, subtitle, narrow }) -> { svg, plotted, dropped, fields } */
  function coverageBars(o) {
    o = o || {};
    const narrow = !!o.narrow, W = narrow ? 400 : 720, title = o.title || 'What is stored', sub = o.subtitle || '', rows = o.rows || [], n = rows.length;
    if (!n || !(o.fields || []).length) return { svg: emptySvg(W, title, sub, 'No funds to show', narrow), plotted: 0, dropped: 0, fields: [] };
    const fs = o.fields.map((f, i) => {
      const has = rows.filter(r => (f.test ? f.test(r) : isNum(r[f.key]))).length, [ph, pm] = largestRemainder([has, n - has], 100);
      return { label: f.label, has, miss: n - has, ph, pm, i };
    }).sort((a, b) => b.has - a.has || a.i - b.i);
    const top = headH(narrow, sub) + 10, rowH = narrow ? 34 : 26, LW = narrow ? 0 : 140, bx = 16 + LW + (narrow ? 0 : 8), bw = W - 16 - bx - (narrow ? 0 : 92), hid = uid() + '-na';
    const H = top + fs.length * rowH + 30;
    let body = '<defs>' + hatch(hid) + '</defs>';
    fs.forEach((f, i) => {
      const y = top + i * rowH + (narrow ? 14 : 0), wh = bw * f.has / n;
      const tip = f.label + ': stored for ' + f.has + ' of ' + n + ' (' + f.ph + '%), missing for ' + f.miss + ' (' + f.pm + '%)';
      body += '<g class="pu-cov" tabindex="0">'
        + (narrow ? '<text x="16" y="' + (y - 4) + '" font-size="10.5" fill="' + INK2 + '">' + esc(f.label) + '<tspan fill="' + INK3 + '"> · ' + f.ph + '% (' + f.has + ' of ' + n + ')</tspan></text>'
          : '<text x="' + (16 + LW) + '" y="' + (y + 13) + '" font-size="10.5" text-anchor="end" fill="' + INK2 + '">' + esc(clip(f.label, 22)) + '</text>')
        + '<rect x="' + bx + '" y="' + y + '" width="' + wh.toFixed(1) + '" height="16" fill="' + PALETTE[0] + '"/>'
        + '<rect x="' + (bx + wh).toFixed(1) + '" y="' + y + '" width="' + (bw - wh).toFixed(1) + '" height="16" fill="url(#' + hid + ')" stroke="' + RULE + '"/>'
        + (narrow ? '' : '<text x="' + (bx + bw + 8) + '" y="' + (y + 13) + '" font-size="10.5" fill="' + INK + '" font-weight="700">' + f.ph + '%<tspan font-weight="400" fill="' + INK3 + '"> ' + f.has + '/' + n + '</tspan></text>')
        + '<title>' + esc(tip) + '</title></g>';
    });
    const ly = H - 12;
    body += '<rect x="16" y="' + (ly - 9) + '" width="10" height="10" fill="' + PALETTE[0] + '"/><text x="30" y="' + ly + '" font-size="10" fill="' + INK2 + '">Stored</text>'
      + '<rect x="84" y="' + (ly - 9) + '" width="10" height="10" fill="url(#' + hid + ')" stroke="' + RULE + '"/><text x="98" y="' + ly + '" font-size="10" fill="' + INK2 + '">Missing (never counted as 0)</text>';
    return { svg: frame(W, H, title, sub, body, narrow), plotted: n, dropped: 0, fields: fs };
  }

  // ---- browser -------------------------------------------------------------------------------------------------------------------
  const ST = { mix: 'donut', veh: 'donut', strat: 'donut', geo: 'donut', size: 'columns', aum: 'dots' };
  const CSS = '.pu-root{display:flex;flex-direction:column;gap:12px;min-width:0;'
    + '--pu-c1:#00A1C4;--pu-c2:#C48500;--pu-c3:#00657B;--pu-c4:#DAB360;--pu-c5:#9FDCE9;--pu-c6:#936400;--pu-c7:#14131B;--pu-other:rgba(20,19,27,.28);--pu-low:#00657B;--pu-on:#14131B;--pu-on-o:#14131B;'
    + ''
    + '--pa2-b1:rgba(159,220,233,.45);--pa2-b2:#9FDCE9;--pa2-b3:#00A1C4;--pa2-b4:#00657B;--pa2-b5:#14131B;--pa2-t1:#14131B;--pa2-t2:#14131B;--pa2-t3:#14131B;--pa2-t4:#F6FBFC;--pa2-t5:#F6FBFC}'
    + '@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .pu-root{--pu-c1:#00A1C4;--pu-c2:#C48500;--pu-c3:#00657B;--pu-c4:#DAB360;--pu-c5:#9FDCE9;--pu-c6:#936400;--pu-c7:#F6FBFC;--pu-other:rgba(246,251,252,.32);--pu-low:#9FDCE9;--pu-on:#14131B;--pu-on-o:#F6FBFC;'
    + '--pa2-b1:rgba(159,220,233,.45);--pa2-b2:#9FDCE9;--pa2-b3:#00A1C4;--pa2-b4:#00657B;--pa2-b5:#14131B;--pa2-t1:#14131B;--pa2-t2:#14131B;--pa2-t3:#14131B;--pa2-t4:#F6FBFC;--pa2-t5:#F6FBFC}}'
    + '[data-theme="dark"] .pu-root{--pu-c1:#00A1C4;--pu-c2:#C48500;--pu-c3:#00657B;--pu-c4:#DAB360;--pu-c5:#9FDCE9;--pu-c6:#936400;--pu-c7:#F6FBFC;--pu-other:rgba(246,251,252,.32);--pu-low:#9FDCE9;--pu-on:#14131B;--pu-on-o:#F6FBFC;'
    + '--pa2-b1:rgba(159,220,233,.45);--pa2-b2:#9FDCE9;--pa2-b3:#00A1C4;--pa2-b4:#00657B;--pa2-b5:#14131B;--pa2-t1:#14131B;--pa2-t2:#14131B;--pa2-t3:#14131B;--pa2-t4:#F6FBFC;--pa2-t5:#F6FBFC}'
    + '.pu-intro{font-size:11px;color:var(--ink-2);margin:0;line-height:1.5}'
    + '.pu-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}'
    + '.pu-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,440px),1fr));gap:12px;align-items:start}.pu-wide{grid-column:1/-1}'
    + '.pu-slot{min-width:0}.pu-slot>.pz-chart,.pu-slot>figure{margin:0;min-width:0}'
    + '.pu-head{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;justify-content:space-between;margin:0 0 6px}.pu-h4{margin:0;font-size:12px;font-weight:650;color:var(--ink)}'
    + '.pu-views{display:inline-flex;align-items:center;gap:6px;font-size:10.5px;color:var(--ink-3)}'
    + '.pu-seg{display:inline-flex;border:1px solid var(--rule);border-radius:8px;overflow:hidden;background:var(--card)}'
    + '.pu-seg button{border:0;background:transparent;color:var(--ink-2);font:inherit;font-size:11px;padding:4px 10px;cursor:pointer;min-height:30px}'
    + '.pu-seg button+button{border-left:1px solid var(--rule)}.pu-seg button[aria-pressed="true"]{background:color-mix(in srgb,var(--ink-2) 15%,var(--card));color:var(--ink);font-weight:650}'
    + '.pu-root button:focus-visible,.pu-root [tabindex]:focus-visible{outline:2px solid var(--accent,#00657B);outline-offset:1px}'
    + '.pu-svg .pu-slice,.pu-svg .pu-leg,.pu-svg .pu-col{cursor:default}.pu-svg .pu-slice path{transition:opacity .12s}.pu-svg.pu-hl .pu-slice:not(.on) path{opacity:.35}.pu-svg .pu-leg.on text{font-weight:700}'
    + '.pu-ctl{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:flex-end;margin:0 0 8px}'
    + '.pu-tbl{font-size:11px;width:100%;border-collapse:collapse}.pu-tbl th,.pu-tbl td{padding:5px 8px;border-bottom:1px solid var(--rule-2,var(--rule));text-align:left;vertical-align:top}'
    + '.pu-tbl td.num,.pu-tbl th.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.pu-tbl tfoot td,.pu-tbl tfoot th{font-weight:700;border-bottom:0}'
    + '.pu-tbl .pu-mem{display:block;font-size:10.5px;color:var(--ink-3);font-weight:400;max-width:60ch}.pu-tbl tr.pu-t th,.pu-tbl tr.pu-t td{color:var(--pc-taranis-text, #936400);font-weight:700}'
    + '.pu-sw{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px;vertical-align:-1px;border:1px solid var(--rule)}.pu-sw.na{background:repeating-linear-gradient(45deg,var(--card) 0 3px,var(--ink-3) 3px 4px)}'
    + '.pu-scroll{overflow-x:auto;max-height:520px;overflow-y:auto}'
    + '.pu-cap{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;font-size:10.5px;color:var(--ink-3);margin-top:6px}'
    + '.pu-foot{font-size:10.5px;color:var(--ink-3);margin:6px 0 0;line-height:1.5;border-top:1px solid var(--rule);padding-top:6px}.pu-foot p{margin:0}.pu-foot .pu-t{color:var(--pc-taranis-text, #936400);font-weight:650}'
    + '.pu-unm{border:1px dashed var(--rule);border-radius:8px;padding:6px 10px;margin-top:6px;font-size:11px;color:var(--ink-2)}.pu-unm summary{cursor:pointer;font-weight:600}.pu-unm ul{margin:6px 0 0;padding-left:18px;columns:2 200px}.pu-unm li{break-inside:avoid}'
    + '@media (max-width:420px){.pu-seg button{padding:4px 8px}.pu-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.pu-unm ul{columns:1}}';
  function injectCss() {
    if (typeof document === 'undefined' || document.getElementById('pu-css')) return;
    const s = document.createElement('style'); s.id = 'pu-css'; s.textContent = CSS; document.head.appendChild(s);
  }
  // DOM helpers: the console's own el() / clear() (app.js) when present
  function mk(tag, attrs, ...kids) {
    if (typeof el === 'function') return el(tag, attrs, ...kids);           // eslint-disable-line no-undef
    const n = document.createElement(tag);
    for (const k in attrs || {}) { const v = attrs[k]; if (v === null || v === undefined) continue; if (k === 'class') n.className = v; else if (k === 'onclick') n.addEventListener('click', v); else n.setAttribute(k, v); }
    for (const c of kids.flat()) { if (c === null || c === undefined || c === false) continue; n.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c))); }
    return n;
  }
  const wipe = (n) => { while (n.firstChild) n.removeChild(n.firstChild); };

  // footnote: A.footnote(foot) when the page has it, else a plain block (As at, caveats, Source, Taranis)
  function footEl(A, foot) {
    if (!foot) return null;
    if (A && typeof A.footnote === 'function') return A.footnote(foot);
    return mk('div', { class: 'pu-foot' },
      foot.asAt ? mk('p', null, mk('b', null, 'As at: '), foot.asAt) : null,
      (foot.notes || []).filter(Boolean).map(t => mk('p', null, t)),
      foot.source ? mk('p', null, mk('b', null, 'Source: '), foot.source) : null,
      foot.taranis ? mk('p', null, mk('span', { class: 'pu-t' }, 'Gold = Taranis'), ', the benchmark: shown for comparison, never counted among the peers.') : null);
  }
  function chartFigure(A, title, chart, note, foot) {
    if (A && typeof A.chartBox === 'function') {
      if (typeof A.footnote === 'function') return A.chartBox(title, chart, note, foot);
      const b = A.chartBox(title, chart, note); const f = footEl(A, foot); if (f) b.appendChild(f); return b;
    }
    const holder = mk('div', { class: 'pz-svg-holder' }); holder.innerHTML = chart.svg;     // built from escaped text above
    return mk('figure', { class: 'card pz-chart' }, holder, note ? mk('figcaption', { class: 'pz-muted' }, note) : null, footEl(A, foot));
  }
  function tableFigure(A, title, table, note, foot, csv) {
    const wrapT = A && typeof A.scrollTable === 'function' ? A.scrollTable(table) : mk('div', { class: 'pz-scroll pu-scroll' }, table);
    const cap = mk('figcaption', { class: 'pu-cap' }, note || null,
      csv && Y().toCsv ? mk('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => {
        const a = mk('a', { href: URL.createObjectURL(new Blob(['﻿' + Y().toCsv(csv.rows, csv.columns)], { type: 'text/csv;charset=utf-8' })), download: csv.file || 'peers-universe.csv' });
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      } }, 'Export CSV') : null);
    return mk('figure', { class: 'card pz-chart pu-tablebox', 'aria-label': title }, wrapT, cap, footEl(A, foot));
  }
  // category table: Category | Funds | Share (largest remainder, adds to 100%) | what it holds
  function sliceTable(slices, total, head, withMembers) {
    const pcts = largestRemainder(slices.map(s => s.n), 100);
    const sw = (s, i) => { const f = fillOf(s, i); return mk('span', { class: 'pu-sw' + (f.na ? ' na' : ''), style: f.na ? null : 'background:' + f.fill, 'aria-hidden': 'true' }); };
    return mk('table', { class: 'pz-table pu-tbl' },
      mk('thead', null, mk('tr', null, mk('th', { scope: 'col' }, head), mk('th', { scope: 'col', class: 'num' }, 'Funds'), mk('th', { scope: 'col', class: 'num' }, 'Share'))),
      mk('tbody', null, slices.map((s, i) => mk('tr', null, mk('th', { scope: 'row' }, sw(s, i), s.label,
        s.members && s.members.length && (withMembers || s.key === OTHER_KEY) ? mk('span', { class: 'pu-mem' }, membersText(s.members, 40)) : null),
        mk('td', { class: 'num' }, String(s.n)), mk('td', { class: 'num' }, pcts[i] + '%')))),
      mk('tfoot', null, mk('tr', null, mk('th', { scope: 'row' }, 'Total'), mk('td', { class: 'num' }, String(total)), mk('td', { class: 'num' }, total ? '100%' : '–'))));
  }
  const sliceCsv = (slices, head, file) => {
    const pcts = largestRemainder(slices.map(s => s.n), 100);
    return { rows: slices.map((s, i) => ({ c: s.label, n: s.n, p: pcts[i], m: s.members ? membersText(s.members, 1000) : '' })), columns: [[head, 'c'], ['Funds', 'n'], ['Share (%)', 'p'], ['Includes', 'm']], file };
  };
  // legend hover lights its slice
  function linkLegend(box) {
    const svg = box.querySelector && box.querySelector('svg.pu-svg'); if (!svg) return;
    const on = (k) => { svg.classList.toggle('pu-hl', !!k); for (const g of svg.querySelectorAll('[data-key]')) g.classList.toggle('on', !!k && g.getAttribute('data-key') === k); };
    const keyOf = (e) => { const g = e.target.closest && e.target.closest('.pu-leg,.pu-slice'); return g ? g.getAttribute('data-key') : null; };
    svg.addEventListener('mouseover', (e) => on(keyOf(e))); svg.addEventListener('mouseleave', () => on(null));
    svg.addEventListener('focusin', (e) => on(keyOf(e))); svg.addEventListener('focusout', () => on(null));
  }

  /* renderUniverse(host, ctx): the Peer universe section. ctx:
       A            PeersPage.api (chartBox, footnote?, scrollTable?, aumOf, openDrawer)
       rows         the universe rows (Taranis excluded)
       bucketWords  e.g. 'High + Medium' (subtitles)
       asAt         text for "As at" (e.g. 'November 2026')
       taranis      { aum, aumAsOf }
       cmpIds       ids in the comparison (the AUM card shows them instead of the largest funds when there are any)
       hasMonths    (row) -> true when monthly returns are stored
       perf         { label, valueOf(row) -> decimal | null, taranis (decimal | null), controls() -> Node (period + measure) }
       fmtPct       (decimal) -> text, optional */
  function renderUniverse(host, ctx) {
    injectCss();
    ctx = ctx || {};
    const A = ctx.A || {}, aumOf = ctx.aumOf || A.aumOf || defaultAumOf, rows = (ctx.rows || []).map(p => Object.assign({}, p, { _aum: aumOf(p) }));
    const N = rows.length, words = ctx.bucketWords || 'All peers', sub = words + ' · ' + plural(N, 'fund'), asAt = ctx.asAt || null;
    const t = ctx.taranis || {}, tAum = isNum(t.aum) ? Number(t.aum) : null;
    const fp = ctx.fmtPct || Y().fmtPct || ((v) => (isNum(v) ? (v * 100).toFixed(1) + '%' : 'N/A'));
    const aums = rows.map(p => p._aum).filter(isNum).map(Number), med = AUM().median ? AUM().median(aums) : null;
    const dates = rows.filter(p => isNum(p._aum)).map(p => aumDateSrc(p)[0]).filter(Boolean).map(String).sort();
    const firmOnly = rows.filter(p => !isNum(p._aum) && isNum(p.aum_tms) && /^firm/i.test(String(p.aum_tms_level || ''))).length;
    const aumDates = dates.length ? 'AUM dates run from ' + dates[0] + ' to ' + dates[dates.length - 1] + '; each fund has one dated figure, no history.' : 'No AUM date stored.';
    const firmNote = firmOnly ? ' ' + plural(firmOnly, 'fund') + (firmOnly === 1 ? ' shows' : ' show') + ' only firm AUM and ' + (firmOnly === 1 ? 'is' : 'are') + ' left out: firm assets are not the fund\'s size.' : '';
    const SRC_WI = 'With Intelligence fund profiles and the TMS peer list, as stored in the Taranis Console';
    const SRC_AUM = 'AUM: the fund\'s own AUM, from With Intelligence or the TMS figure stated at fund level (USD millions, reported); firm AUM is left out';
    // 17 Dec 2026 (AUM -> YTD): the key figures, the bands card and the "against Taranis" card use each fund's YTD as reported (R)
    const tYtd = isNum(t.ytd) ? Number(t.ytd) : null, tMonth = t.month || null;
    const ytds = rows.map(p => p.ytd).filter(isNum).map(Number), ymed = AUM().median ? AUM().median(ytds) : null;
    const ytdMonthOf = (p) => (S().figurePeriod ? S().figurePeriod(p, 'ytd') : null);
    const yMonths = [...new Set(rows.filter(p => isNum(p.ytd)).map(p => ytdMonthOf(p) || '?'))].sort();
    const mLab = (m) => (m && m !== '?' && S().monthLabel ? S().monthLabel(m) : 'month unknown');
    const yMonthNote = yMonths.length > 1 ? 'YTDs run to different months (' + yMonths.slice().reverse().map(mLab).join(', ') + '): compare with care.' : yMonths.length ? 'Every YTD runs to ' + mLab(yMonths[0]) + '.' : 'No YTD stored.';
    const SRC_YTD = 'YTD: each fund\'s year-to-date return as reported (R) by With Intelligence, the TMS list or fund documents';
    const fy = (v) => (isNum(v) ? fp(v) : 'N/A');
    const root = mk('div', { class: 'pu-root' }); host.appendChild(root);

    // intro and key figures
    const mean = ytds.length ? ytds.reduce((a, b) => a + b, 0) / ytds.length : null, s2 = S().summary ? S().summary(ytds) : null;
    const st = S().standing && isNum(tYtd) && ytds.length ? S().standing(tYtd, ytds, true) : null;
    root.appendChild(mk('p', { class: 'pu-intro' }, 'The ' + plural(N, 'fund') + ' in ' + words + ': how they split, how their YTD returns spread, what is stored. Each mix counts every fund once, so its shares add to 100%. ' + yMonthNote));
    root.appendChild(mk('div', { class: 'pu-kpis' }, [['Funds', String(N)], ['With a YTD figure', ytds.length + ' of ' + N], ['Average YTD', fy(mean)], ['Median YTD', fy(ymed)],
      ['Middle half', s2 ? fy(s2.p25) + ' – ' + fy(s2.p75) : 'N/A'], ['Taranis YTD', isNum(tYtd) ? fy(tYtd) + (tMonth ? ' (' + mLab(tMonth) + ')' : '') : 'N/A'], ['Taranis is ahead of', st ? st.percentile + '% of peers' : 'N/A']]
      .map(([k, v]) => mk('div', { class: 'pz-tile' }, mk('div', { class: 'pz-tile-k' }, k), mk('div', { class: 'pz-tile-v' }, v)))));

    const grid = mk('div', { class: 'pu-grid' }); root.appendChild(grid);
    const narrowOf = (slot) => { const w = slot.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 720); return w < 600; };
    const views = (key, list, v, redraw) => mk('div', { class: 'pu-views' }, mk('span', { 'aria-hidden': 'true' }, 'View'),
      mk('span', { class: 'pu-seg', role: 'group', 'aria-label': 'View' }, list.map(([k, l]) => mk('button', { type: 'button', 'aria-pressed': String(k === v), 'data-pu-view': k,
        onclick: () => { if (ST[key] === k) return; ST[key] = k; redraw(k); } }, l))));
    function card(spec) {
      const slot = mk('div', { class: 'pu-slot' + (spec.wide ? ' pu-wide' : '') }); grid.appendChild(slot);
      let lastNarrow = null;
      const draw = (focusView) => {
        wipe(slot);
        const list = spec.views || [], v = list.some(x => x[0] === ST[spec.key]) ? ST[spec.key] : (list[0] || [null])[0];
        const narrow = lastNarrow = narrowOf(slot), out = spec.build(v, narrow);
        const box = out.table ? tableFigure(A, spec.title, out.table, out.note, out.foot, out.csv) : chartFigure(A, spec.title, out.chart, out.note, out.foot);
        const head = mk('div', { class: 'pu-head' }, mk('h4', { class: 'pu-h4' }, spec.title), list.length > 1 ? views(spec.key, list, v, draw) : null);
        box.insertBefore(head, box.firstChild);
        if (out.before) box.insertBefore(out.before, head.nextSibling);
        if (out.after) { const cap = box.querySelector('figcaption'); box.insertBefore(out.after, cap && cap.parentNode === box ? cap : null); }
        slot.appendChild(box);
        linkLegend(box);
        if (focusView) { const b = slot.querySelector('[data-pu-view="' + focusView + '"]'); if (b) b.focus(); }
      };
      draw();
      if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (slot.isConnected && narrowOf(slot) !== lastNarrow) draw(); }).observe(slot);
    }
    const mixCard = (key, title, head, slicesFn, notes, src, extra) => card({ key, title, views: [['donut', 'Donut'], ['bars', 'Bars'], ['table', 'Table']], build: (v, narrow) => {
      const slices = slicesFn(), foot = { asAt, notes: notes.concat(['Each fund counted once; shares rounded to add to exactly 100%.']), source: src };
      if (v === 'table') return { table: sliceTable(slices, N, head), foot, csv: sliceCsv(slices, head, 'peers-' + key + '.csv') };
      if (v === 'bars') return { chart: C().countBars ? C().countBars({ title: title + ' · ' + sub, width: narrow ? 400 : undefined, groups: [{ label: '', items: slices.map(s => [s.key === NA_KEY ? 'Not stored' : s.label, s.n]), total: N }] }) : donut({ slices, title, subtitle: sub, narrow }), note: 'Hatched: not available.', foot };
      return Object.assign({ chart: donut({ slices, total: N, title, subtitle: sub, centreLabel: N === 1 ? 'fund' : 'funds', narrow }), note: 'Hover a slice or a legend line for its count and share.', foot }, extra ? extra(v) : {});
    } });

    mixCard('mix', 'Mix by TMS bucket', 'TMS bucket', () => bucketSlices(rows), ['High, Medium, Low: similarity to Taranis (TMS bucket). Not classified: no bucket decided yet.'], 'TMS bucket as set in the Taranis Console (Classification)');
    mixCard('veh', 'Vehicle', 'Vehicle', () => vehicleSlices(rows), ['Vehicle as stored (HF / LP, UCITS, …); blank = not available.'], SRC_WI);
    mixCard('strat', 'Strategy (With Intelligence)', 'Strategy', () => strategySlices(rows), ['The seven most common primary strategies; the rest are grouped in Other (hover it for the list).'], 'With Intelligence primary strategy, as stored in the Taranis Console');

    // geography: each fund once through GEO_MAP; the bars view keeps the per-value multi-count
    card({ key: 'geo', title: 'Geography', views: [['donut', 'Donut'], ['bars', 'Bars'], ['table', 'Table']], build: (v, narrow) => {
      const g = geography(rows), src = SRC_WI + '. Grouping for display only (GEO_MAP in peers-universe.js); stored values unchanged';
      const rule = 'One region -> that region; Global among the values -> Global; two or more regions -> Multi-region; a value not yet mapped -> Other.';
      const unm = g.unmapped.length ? mk('details', { class: 'pu-unm' }, mk('summary', null, 'Not yet mapped: ' + g.unmapped.length + ' value' + (g.unmapped.length === 1 ? '' : 's')),
        mk('p', { class: 'pz-muted' }, 'Assign each to a region in GEO_MAP (peers-universe.js). Until then the funds holding them count as Other.'),
        mk('ul', null, g.unmapped.map(u => mk('li', null, u.value + ' (' + plural(u.n, 'fund') + ')')))) : null;
      if (v === 'bars') {
        const vc = geoValueCounts(rows), items = vc.items.slice(0, 10), rest = vc.items.slice(10);
        const its = items.concat(rest.length ? [['Other (' + rest.length + ' values)', rest.reduce((a, b) => a + b[1], 0)]] : []).concat(vc.na ? [['Not stored', vc.na]] : []);
        return { chart: C().countBars({ title: 'Geography as stored · ' + sub, width: narrow ? 400 : undefined, groups: [{ label: '', items: its, total: N }] }), note: 'Hatched: not available.',
          foot: { asAt, notes: ['Each stored value counted: a fund that lists several markets counts in each, so the bars add to more than ' + N + ' and the shares to more than 100%.'], source: SRC_WI } };
      }
      const foot = { asAt, notes: [rule, 'Each fund counted once; shares rounded to add to exactly 100%.'], source: src };
      if (v === 'table') return { table: sliceTable(g.slices, N, 'Region', true), foot, after: unm, csv: sliceCsv(g.slices, 'Region', 'peers-geography.csv') };
      return { chart: donut({ slices: g.slices, total: N, title: 'Geography', subtitle: sub, centreLabel: N === 1 ? 'fund' : 'funds', narrow, membersAll: true }), note: 'Hover a slice for the stored values it holds.', foot, after: unm };
    } });

    // YTD bands (17 Dec 2026: replaces "Size bands", the AUM bands)
    const ytdMetric = { bands: AUM().YTD_BANDS || [], bandOf: AUM().ytdBandOf || (() => null), valueOf: (p) => p.ytd, fmt: fy, naLabel: 'No YTD', naWhy: 'no YTD stored: not counted as 0%' };
    const ytdFoot = (extra) => ({ asAt, notes: [SRC_YTD + '. ' + yMonthNote].concat(extra), source: SRC_YTD, taranis: isNum(tYtd) });
    card({ key: 'size', title: 'YTD bands', wide: true, views: [['columns', 'Columns'], ['heatmap', 'Heatmap']], build: (v, narrow) => {
      const foot = ytdFoot(['Bands from the lower edge up to, not including, the upper one (exactly 0% is in 0% to +10%). No YTD: not counted as 0%.']);
      if (v === 'heatmap' && AUM().ytdBandTiles) {
        const items = rows.filter(p => isNum(p.ytd)).map(p => ({ id: p.id, name: p.name, manager: p.manager || null, bucket: p.bucket || null, ytd: Number(p.ytd), month: ytdMonthOf(p), source: p.source_name || p.src || null }));
        return { chart: AUM().ytdBandTiles({ rows: items, taranis: isNum(tYtd) ? { ytd: tYtd, month: tMonth, source: 'Taranis (stated)' } : null, title: 'YTD by fund · ' + sub, asOf: asAt, dropped: N - items.length }),
          note: 'One tile per fund, colour = YTD band, best first. Click a tile to open the fund.', foot };
      }
      return { chart: sizeColumns({ rows, metric: ytdMetric, taranis: { value: tYtd }, title: 'Funds by YTD band', subtitle: sub, narrow }), note: 'Hover a column for its count and share.', foot };
    } });

    // YTD against Taranis (17 Dec 2026: replaces "AUM against Taranis")
    const cmp = (ctx.cmpIds || []).map(id => rows.find(p => p.id === id)).filter(Boolean);
    card({ key: 'aum', title: 'YTD against Taranis', wide: true, views: [['dots', 'Ranked bars'], ['table', 'Table']], build: (v, narrow) => {
      const foot = ytdFoot(['Dashed line: median YTD of the ' + plural(ytds.length, 'fund') + ' with a figure.']);
      if (v === 'table') {
        const list = rows.filter(p => isNum(p.ytd)).map(p => ({ id: p.id, name: p.name, ytd: Number(p.ytd), month: mLab(ytdMonthOf(p)) }))
          .concat(isNum(tYtd) ? [{ id: 'taranis', name: 'Taranis (benchmark)', ytd: tYtd, month: mLab(tMonth), taranis: true }] : []).sort((x, y) => y.ytd - x.ytd);
        let rank = 0;
        const tb = mk('tbody', null, list.map(r => mk('tr', { class: r.taranis ? 'pu-t' : null }, mk('td', { class: 'num' }, r.taranis ? '–' : String(++rank)),
          mk('th', { scope: 'row' }, r.taranis || !A.openDrawer ? r.name : mk('button', { class: 'pz-open', type: 'button', onclick: () => A.openDrawer(r.id) }, r.name)),
          mk('td', { class: 'num' }, fy(r.ytd)), mk('td', null, r.month))));
        const table = mk('table', { class: 'pz-table pu-tbl' }, mk('thead', null, mk('tr', null, ['Rank', 'Fund', 'YTD (R)', 'YTD to'].map((h, i) => mk('th', { scope: 'col', class: i === 0 || i === 2 ? 'num' : null }, h)))), tb);
        return { table, note: (N - ytds.length) + ' without a YTD not listed. Taranis is not ranked.', foot,
          csv: { rows: list.map(r => Object.assign({}, r, { ytdPct: Number((r.ytd * 100).toFixed(2)) })), columns: [['Fund', 'name'], ['YTD (%)', 'ytdPct'], ['YTD to', 'month']], file: 'peers-ytd-vs-taranis.csv' } };
      }
      const chosen = cmp.length ? cmp : rows;
      return { chart: C().rankedBars({ rows: chosen.map(p => ({ id: p.id, name: p.name, ytd: p.ytd })), valueKey: 'ytd', labelKey: 'name', idKey: 'id', limit: cmp.length ? 0 : 6,
        taranis: isNum(tYtd) ? { label: 'Taranis', value: tYtd } : null, median: ymed, title: cmp.length ? 'YTD: Taranis and the funds in the comparison' : 'YTD: Taranis, the 6 best and the 6 worst funds', asOf: asAt, xLabel: 'YTD (%)' }),
        note: 'Click a bar to open the fund.', foot };
    } });

    // AUM against performance (the measure and period come from the Analytics tab)
    if (ctx.perf && typeof ctx.perf.valueOf === 'function' && C().scatter) {
      const pf = ctx.perf, label = pf.label || 'Return';
      card({ key: 'perf', title: 'AUM against performance', wide: true, views: [], build: () => {
        const pts = rows.map(p => { const y = pf.valueOf(p); return Object.assign({}, p, { _y: isNum(y) ? Number(y) : null, _tip: [p.name, 'TMS bucket: ' + (p.bucket || 'Not classified'), 'AUM: ' + fmtAum(p._aum), label + ': ' + fp(y)].join('\n') }); });
        const both = pts.filter(p => isNum(p._aum) && p._aum > 0 && isNum(p._y)).length;
        return { before: pf.controls ? mk('div', { class: 'pu-ctl' }, pf.controls()) : null,
          chart: C().scatter({ rows: pts, xKey: '_aum', yKey: '_y', idKey: 'id', labelKey: 'name', colorKey: 'bucket', logX: true, xFmt: 'm', tipKey: '_tip',
            taranis: { label: 'Taranis', x: tAum, y: pf.taranis, tip: 'Taranis (benchmark)\nAUM: ' + fmtAum(tAum) + '\n' + label + ': ' + fp(pf.taranis) }, title: 'AUM against ' + label + ' (log scale)', asOf: asAt, xLabel: 'AUM (USD m, log scale)', yLabel: label + ' (%)' }),
          note: both + ' of ' + N + ' funds have both figures. Click a point to open the fund.',
          foot: { asAt, notes: [SRC_AUM + '. ' + aumDates + firmNote, 'Colour = TMS bucket (faint: not classified). Returns: C = calculated from stored monthly returns, R = reported for exactly this period; anything else is left out.'], source: 'Returns as stored in the Taranis Console (With Intelligence, fund documents, TMS); ' + SRC_AUM, taranis: true } };
      } });
    }

    // data stored
    card({ key: 'cov', title: 'Data stored', views: [], build: (v, narrow) => ({
      chart: coverageBars({ rows, narrow, title: 'What is stored', subtitle: sub, fields: [{ key: 'nov', label: 'November' }, { key: 'ytd', label: 'YTD' }, { key: 'r2025', label: '2025' }, { key: 'ann3y', label: '3Y annualised' },
        { key: 'max_dd', label: 'Max drawdown' }, { key: 'vol_ann', label: 'Volatility' }, { key: '_aum', label: 'AUM' }, { label: 'Monthly returns', test: (p) => (ctx.hasMonths ? !!ctx.hasMonths(p) : false) },
        { label: 'Strategy', test: (p) => !blank(p.strategy_primary) }, { label: 'Geography', test: (p) => !blank(p.geo) }, { label: 'Vehicle', test: (p) => !blank(p.veh) }] }),
      note: 'Sorted by coverage, best first.', foot: { asAt, notes: ['A field counts as stored when it holds a figure or a value; a blank is missing, never 0.'], source: 'Peer records in the Taranis Console' } }) });
    return root;
  }

  return { GEO_MAP, GEO_ORDER, geoOf, geography, geoValueCounts, normGeo, largestRemainder, slicesOf, bucketSlices, vehicleSlices, strategySlices,
    donut, sizeColumns, aumDots, coverageBars, wrap, PALETTE, state: ST, CSS, renderUniverse };
});
