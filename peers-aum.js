/* Taranis's Peers: AuM bands card and AuM heatmap (17 Dec 2026), and the YTD bands card that replaces it on the Overview (below).
   Pure functions (bands, rows, counts, Taranis's standing, tiles) run in node for the tests; renderAumCard draws the card in
   the browser with the page API (window.PeersPage.api).
   Rules: the bands are the Overview card's rule, [lo, hi) with Under 100m starting at 0, one source of truth (BANDS / bandOf);
   the card's counts are the heatmap's tiles per band; a missing AUM is never 0 and is never drawn (it sits in "No AUM");
   the AUM used is TMS's where there is one, else With Intelligence's (USD millions), reported (R); an AUM older than 12 months
   before the benchmark period is marked *. The tiles are PeersYtd.tiles(), the one tile component. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(() => require('./peers-ytd.js'), () => require('./peers-stats.js'));
  else root.PeersAum = factory(() => root.PeersYtd, () => root.PeersStats);
})(typeof self !== 'undefined' ? self : this, function (getYtd, getStats) {
  'use strict';
  const Y = () => getYtd() || {};
  const S = () => getStats() || {};
  const isNum = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  const fmtAum = (m) => (Y().fmtAum ? Y().fmtAum(m) : String(m));
  const bucketKey = (b) => (b === 'High' || b === 'Medium' || b === 'Low' ? b : 'n/a');
  const bucketLabel = (b) => (bucketKey(b) === 'n/a' ? 'Not classified' : b);
  const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th');
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));

  // ---- bands: the Overview card's rule (peers-admin.js "AuM": a >= lo && a < hi, the first band from 0) ---------------------
  // One hue, light -> dark by band; the colours are theme variables (pa2-css), with light-theme fallbacks for export.
  const BANDS = [
    { key: 'u100', label: 'Under 100m', lo: 0, hi: 100, colour: 'var(--pa2-b1, rgba(159,220,233,.45))', text: 'var(--pa2-t1, #14131B)' },
    { key: '100-500', label: '100m to 500m', lo: 100, hi: 500, colour: 'var(--pa2-b2, #9FDCE9)', text: 'var(--pa2-t2, #14131B)' },
    { key: '500-1000', label: '500m to 1bn', lo: 500, hi: 1000, colour: 'var(--pa2-b3, #00A1C4)', text: 'var(--pa2-t3, #14131B)' },
    { key: '1000-5000', label: '1bn to 5bn', lo: 1000, hi: 5000, colour: 'var(--pa2-b4, #00657B)', text: 'var(--pa2-t4, #F6FBFC)' },
    { key: '5000+', label: '5bn and more', lo: 5000, hi: Infinity, colour: 'var(--pa2-b5, #14131B)', text: 'var(--pa2-t5, #F6FBFC)' }];
  const BAND = Object.fromEntries(BANDS.map(b => [b.key, b]));
  // AUM in USD m -> band key, or null (no figure, or a figure below 0 that no band holds: the card's rule)
  function bandOf(aumM) {
    if (!isNum(aumM)) return null;
    const v = Number(aumM), b = BANDS.find(x => v >= x.lo && v < x.hi);
    return b ? b.key : null;
  }

  // ---- the AUM figure used --------------------------------------------------------------------------------------------------
  // 16 Dec 2026, the fund's own AUM (PeersCore.fundAum): With Intelligence fund AUM first, else TMS AUM stated at level
  // "Fund". Firm AUM (or any other level) is not the fund's AUM: value null, firm: true when it is firm-level.
  function aumSource(p) {
    p = p || {};
    if (isNum(p.aum_wi)) return { value: Number(p.aum_wi), date: p.aum_wi_as_of || null, source: 'With Intelligence' };
    const lvl = String(p.aum_tms_level || '').trim();
    if (isNum(p.aum_tms) && /^fund$/i.test(lvl)) return { value: Number(p.aum_tms), date: p.aum_as_of || null, source: 'TMS' };
    if (isNum(p.aum_tms)) return { value: null, date: null, source: null, other: /^firm/i.test(lvl) ? 'firm' : 'other' };
    return { value: null, date: null, source: null };
  }
  // 'YYYY-MM', 'YYYY-MM-DD', 'Nov 2026' -> months since year 0, or null
  function monthIdx(t) {
    const m = (S().toMonth ? S().toMonth(t) : null) || (String(t || '').match(/^\d{4}-\d{2}/) || [null])[0];
    const mm = m ? String(m).match(/^(\d{4})-(\d{2})$/) : null;
    return mm ? Number(mm[1]) * 12 + Number(mm[2]) - 1 : null;
  }
  // true when the AUM date is more than 12 months before refDate (a month, or a date); unknown dates -> false
  function isDated(date, refDate) {
    const a = monthIdx(date), r = monthIdx(refDate);
    return a !== null && r !== null && r - a > 12;
  }
  const normSource = (s) => (/^(tms)$/i.test(String(s)) ? 'TMS' : /^(wi|with intelligence)$/i.test(String(s)) ? 'With Intelligence' : null);

  /* peers -> { rows (AUM in a band, largest first), noAum }.
     opts.buckets: [] = all; 'n/a' = not classified. opts.sources: [] | 'all' = all; 'TMS' / 'WI' (or 'With Intelligence').
     opts.aumOf: the page's aumOf (same rule as aumSource). opts.refDate: the benchmark period, for the dated mark.
     The source filter applies to funds with a figure; noAum honours the bucket filter only (no source has a figure for them). */
  function aumRows(peers, opts) {
    const o = opts || {}, want = (o.buckets || []).map(bucketKey);
    const srcs = (Array.isArray(o.sources) ? o.sources : o.sources && o.sources !== 'all' ? [o.sources] : []).map(normSource).filter(Boolean);
    const rows = [], noAum = [];
    for (const p of peers || []) {
      if (!p) continue;
      if (want.length && !want.includes(bucketKey(p.bucket))) continue;
      const base = { id: p.id, name: p.name || p.id, manager: p.manager || null, bucket: p.bucket || null };
      const src = aumSource(p), raw = o.aumOf ? o.aumOf(p) : src.value;
      if (!isNum(raw)) { noAum.push(Object.assign(base, { why: src.other === 'firm' ? 'Only firm AUM (not fund AUM)' : src.other ? 'Only AUM at another level (not this fund\'s)' : 'No AUM from TMS or With Intelligence', firmOnly: src.other === 'firm' })); continue; }
      const aum = Number(raw), band = bandOf(aum);
      if (!band) { noAum.push(Object.assign(base, { why: 'AUM ' + aum + ' is below 0, not usable' })); continue; }
      if (srcs.length && !srcs.includes(src.source)) continue;
      rows.push(Object.assign(base, { aum, aumAsOf: src.date, source: src.source, band, dated: isDated(src.date, o.refDate) }));
    }
    rows.sort((a, b) => b.aum - a.aum || String(a.name).localeCompare(String(b.name)));
    noAum.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    return { rows, noAum };
  }

  function median(values) {
    const ns = (values || []).filter(isNum).map(Number).sort((a, b) => a - b);
    if (!ns.length) return null;
    const m = ns.length >> 1;
    return ns.length % 2 ? ns[m] : (ns[m - 1] + ns[m]) / 2;
  }
  // rows -> { bands: [{ key, label, colour, n, share }], counts: { key: n }, median, n }
  function bandCounts(rows) {
    const list = (rows || []).filter(r => r && bandOf(r.aum));
    const counts = Object.fromEntries(BANDS.map(b => [b.key, 0]));
    for (const r of list) counts[bandOf(r.aum)]++;
    const n = list.length;
    return { bands: BANDS.map(b => ({ key: b.key, label: b.label, colour: b.colour, n: counts[b.key], share: n ? counts[b.key] / n : 0 })),
      counts, median: median(list.map(r => r.aum)), n };
  }

  // Taranis among the rows (1 = largest AUM; percentile 100 = largest) or { null, why }
  function taranisLine(aum, rows) {
    const vals = (rows || []).map(r => r && r.aum).filter(isNum);
    if (!isNum(aum)) return { standing: null, why: 'Taranis has no AUM stored, so it cannot be placed.' };
    if (!vals.length) return { standing: null, why: 'No fund in this selection has an AUM to compare with.' };
    const st = S().standing ? S().standing(Number(aum), vals, true) : null;
    if (!st) return { standing: null, why: 'Taranis cannot be placed.' };
    return { standing: { rank: st.rank, of: st.of, n: vals.length, percentile: st.percentile, band: bandOf(aum) }, why: null };
  }
  const taranisText = (aum, tl) => (tl.standing
    ? 'Taranis: ' + fmtAum(aum) + ', ' + tl.standing.rank + ' of ' + tl.standing.of + ' (' + plural(tl.standing.n, 'fund') + ' with AUM, and Taranis), ' + ordinal(tl.standing.percentile) + ' percentile (100th = largest).'
    : 'Taranis: not placed. ' + tl.why);

  // ---- the heatmap ------------------------------------------------------------------------------------------------------------
  function aumTip(r) {
    const lines = [r.name + (r.taranis ? ' (Taranis)' : '')];
    if (r.manager) lines.push('Manager: ' + r.manager);
    if (!r.taranis) lines.push('TMS bucket: ' + bucketLabel(r.bucket));
    lines.push('AUM: $' + fmtAum(r.aum) + ' (R, reported)' + (r.band ? ', ' + BAND[r.band].label : ''));
    lines.push('AUM date: ' + (r.aumAsOf || 'unknown') + (r.dated ? ' (older than 12 months)' : ''));
    lines.push('Source: ' + (r.source || 'unknown'));
    return lines.join('\n');
  }
  /* aumTiles({ rows: aumRows().rows, taranis: { aum, aumAsOf, source }, band, highlight, refDate, title, asOf, dropped })
     -> PeersYtd.tiles() result { svg, plotted, dropped }: colour = band colour, equal tiles, largest first, one group per band. */
  function aumTiles(o) {
    o = o || {};
    const items = (o.rows || []).filter(r => r && bandOf(r.aum)).map(r => Object.assign({}, r, { label: Y().shortName ? Y().shortName(r.name) : r.name, band: bandOf(r.aum) }));
    const t = o.taranis, tBand = t ? bandOf(t.aum) : null;
    if (tBand) items.push({ id: 'taranis', taranis: true, name: 'Taranis', label: 'Taranis', manager: null, bucket: null, aum: Number(t.aum), aumAsOf: t.aumAsOf || null,
      source: t.source || 'Taranis (stated)', band: tBand, dated: isDated(t.aumAsOf, o.refDate) });
    const groups = BANDS.map(b => ({ key: b.key, label: b.label + (b.key === tBand ? ', incl. Taranis' : ''), colour: b.colour }));
    return Y().tiles({
      items, title: o.title || 'AUM by fund', asOf: o.asOf, dropped: o.dropped,
      order: (a, b) => b.aum - a.aum || String(a.name).localeCompare(String(b.name)),
      groups, groupOf: (it) => it.band, filterGroup: o.band || null, sizeBy: 'equal', tileW: o.tileW || 66, tileH: o.tileH || 34,
      colourOf: (it) => ({ fill: BAND[it.band].colour, text: BAND[it.band].text }),
      valueText: (it) => fmtAum(it.aum), tipOf: aumTip, highlight: o.highlight,
      legend: [], legendNote: 'Colour: AUM band (the card is the legend). Equal tiles, largest AUM first. Printed: AUM in USD (R, reported).',
      datedLabel: 'AUM older than 12 months', emptyText: 'No fund with an AUM in this selection'
    });
  }

  const CSV_COLUMNS = [['Fund', r => r.name], ['Manager', r => r.manager], ['TMS bucket', r => (r.taranis ? null : bucketLabel(r.bucket))],
    ['AUM (USD m)', r => (isNum(r.aum) ? Number(r.aum) : null)], ['AUM date', r => r.aumAsOf], ['Source', r => r.source], ['Band', r => (r.band ? BAND[r.band].label : null)]];

  // ---- browser: the Overview card -----------------------------------------------------------------------------------------------
  const ST = { buckets: [], source: 'all', band: null, hover: null, q: '', noAumOpen: false, focus: null };
  const CSS = '.pa2-card{grid-column:1/-1;display:flex;flex-direction:column;gap:10px;min-width:0;'
    + '--pa2-b1:rgba(159,220,233,.45);--pa2-b2:#9FDCE9;--pa2-b3:#00A1C4;--pa2-b4:#00657B;--pa2-b5:#14131B;--pa2-t1:#14131B;--pa2-t2:#14131B;--pa2-t3:#14131B;--pa2-t4:#F6FBFC;--pa2-t5:#F6FBFC}'
    + '@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .pa2-card{--pa2-b1:rgba(159,220,233,.25);--pa2-b2:#9FDCE9;--pa2-b3:#00A1C4;--pa2-b4:#00657B;--pa2-b5:#F6FBFC;--pa2-t1:#F6FBFC;--pa2-t2:#14131B;--pa2-t3:#14131B;--pa2-t4:#F6FBFC;--pa2-t5:#14131B}}'
    + '[data-theme="dark"] .pa2-card{--pa2-b1:rgba(159,220,233,.25);--pa2-b2:#9FDCE9;--pa2-b3:#00A1C4;--pa2-b4:#00657B;--pa2-b5:#F6FBFC;--pa2-t1:#F6FBFC;--pa2-t2:#14131B;--pa2-t3:#14131B;--pa2-t4:#F6FBFC;--pa2-t5:#14131B}'
    + '.pa2-card h3,.pa2-card h4{margin:0}.pa2-h4{font-size:12px;font-weight:650;color:var(--ink)}'
    + '.pa2-ctl{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;font-size:11px;color:var(--ink-2)}.pa2-ctl-l{font-weight:600;color:var(--ink-3);margin-right:4px}'
    + '.pa2-seg{display:inline-flex;border:1px solid var(--rule);border-radius:8px;overflow:hidden;background:var(--card)}.pa2-seg button{border:0;background:transparent;color:var(--ink-2);font:inherit;font-size:11px;padding:4px 10px;cursor:pointer;min-height:28px}'
    + '.pa2-seg button+button{border-left:1px solid var(--rule)}.pa2-seg button[aria-pressed="true"]{background:color-mix(in srgb,var(--ink-2) 15%,var(--card));color:var(--ink);font-weight:650}'
    + '.pa2-chips{display:inline-flex;flex-wrap:wrap;gap:4px}.pa2-chip{border:1px solid transparent;background:none;padding:2px;border-radius:999px;cursor:pointer}.pa2-chip[aria-pressed="false"]>*{background:none!important;color:var(--ink-3)!important;box-shadow:inset 0 0 0 1px var(--rule)}.pa2-chip[aria-pressed="true"]{border-color:var(--ink-2)}'
    + '.pa2-card button:focus-visible,.pa2-card input:focus-visible{outline:2px solid var(--accent,#00657B);outline-offset:1px}'
    + '.pa2-two{display:grid;grid-template-columns:minmax(240px,320px) minmax(0,1fr);gap:16px;align-items:start}'
    + '.pa2-bands{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:3px}'
    + '.pa2-band{display:grid;grid-template-columns:14px minmax(0,1fr) auto 3.2em;gap:8px;align-items:center;width:100%;padding:6px 8px;border:1px solid transparent;border-radius:8px;background:color-mix(in srgb,var(--ink-2) 4%,var(--card));color:var(--ink);font:inherit;font-size:11.5px;text-align:left;cursor:pointer;min-height:34px}'
    + '.pa2-band:hover{border-color:var(--rule)}.pa2-band[aria-pressed="true"]{border-color:var(--ink-2);font-weight:650;background:color-mix(in srgb,var(--ink-2) 12%,var(--card))}.pa2-band:disabled{cursor:default;opacity:.6}'
    + '.pa2-sw{width:14px;height:14px;border-radius:3px;border:1px solid var(--rule)}.pa2-sw.na{background:repeating-linear-gradient(45deg,var(--paper) 0 3px,var(--rule) 3px 4px)}'
    + '.pa2-n{font-weight:700;font-variant-numeric:tabular-nums}.pa2-sh{font-size:10.5px;color:var(--ink-3);font-variant-numeric:tabular-nums;text-align:right}'
    + '.pa2-t{margin-left:6px;font-size:9.5px;font-weight:700;color:var(--pc-taranis-text, #936400)}'
    + '.pa2-note{font-size:10.5px;color:var(--ink-3);margin:0;line-height:1.45}.pa2-sum{font-size:11.5px;color:var(--ink);margin:4px 0 0}'
    + '.pa2-taranis{border-left:3px solid var(--pc-taranis, #C48500);padding:6px 10px;border-radius:0 8px 8px 0;background:color-mix(in srgb,var(--pc-taranis, #C48500) 8%,var(--card));color:var(--ink);font-size:11.5px;margin:0}'
    + '.pa2-heat{display:flex;flex-direction:column;gap:8px;min-width:0}.pa2-heat .pz-chart{margin:0}.pa2-heat .pz-svg-holder{max-height:720px;overflow:auto}'
    + '.pa2-search{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:11px;color:var(--ink-2)}.pa2-search input{font:inherit;font-size:11.5px;padding:4px 8px;border:1px solid var(--rule);border-radius:6px;background:var(--card);color:var(--ink);min-width:0;width:min(100%,240px);min-height:30px}'
    + '.pa2-noaum{border:1px dashed var(--rule);border-radius:8px;padding:6px 10px;background:var(--paper);color:var(--ink-3)}.pa2-noaum summary{cursor:pointer;font-size:11px;font-weight:600;color:var(--ink-2)}'
    + '.pa2-noaum ul{margin:6px 0;padding-left:18px;font-size:11px;columns:2 220px;color:var(--ink-2)}.pa2-noaum li{margin:2px 0;break-inside:avoid}'
    + '.pa2-foot{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;font-size:11px;color:var(--ink-2)}'
    + '@media (max-width:900px){.pa2-two{grid-template-columns:1fr}}@media (max-width:420px){.pa2-ctl{gap:6px 10px}.pa2-seg button{padding:4px 8px}.pa2-noaum ul{columns:1}}';
  function injectCss() {
    if (typeof document === 'undefined' || document.getElementById('pa2-css')) return;
    const s = document.createElement('style'); s.id = 'pa2-css'; s.textContent = CSS; document.head.appendChild(s);
  }
  const SOURCES = [['all', 'All'], ['TMS', 'TMS'], ['WI', 'With Intelligence']];
  const matches = (r, q) => { const t = q.toLowerCase(); return [r.name, r.manager, Y().shortName ? Y().shortName(r.name) : ''].some(s => s && String(s).toLowerCase().includes(t)); };

  /* renderAumCard(host, A): host is an element in the Overview grid (e.g. a <section class="card pz-sec">); A = PeersPage.api.
     Choices live in ST, so a redraw keeps them. */
  // list (16 Dec 2026, optional): the funds in view on the Overview (de-duplicated, narrowed by the selection); default: every stored fund
  // the AUM description, in the words approved on 16 Dec 2026
  const AUM_NOTE = 'Share of funds with fund-level AUM. Uses With Intelligence fund AUM, or TMS AUM explicitly identified as fund-level. '
    + 'Firm-level and flagship AUM are excluded. Figures in USD millions (reported). Bands include the lower boundary and exclude the upper boundary.';
  function renderAumCard(host, A, list) {
    injectCss();
    const redraw = () => renderAumCard(host, A, list);
    clear(host); host.classList.add('pa2-card');
    const D = A.data() || {}, peers = list || D.peers || [], T = A.taranis() || {}, tv = T.values || {}, tb = T.b || {};
    const refDate = (D.bench && D.bench.period) || new Date().toISOString().slice(0, 10);
    const res = aumRows(peers, { buckets: ST.buckets, sources: ST.source, aumOf: A.aumOf, refDate });
    const rows = res.rows, bc = bandCounts(rows);
    if (ST.band && !BAND[ST.band]) ST.band = null;
    const tAum = isNum(tv.aum) ? Number(tv.aum) : null, tBand = bandOf(tAum);
    const taranisT = tBand ? { aum: tAum, aumAsOf: tb.aum_as_of || null, source: 'Taranis (stated)' } : null;
    const tl = taranisLine(tAum, rows);
    const viewRows = () => (ST.band ? rows.filter(r => r.band === ST.band) : rows);

    const focusKey = (k) => ({ 'data-pa2-focus': k });
    const seg = (label, opts) => el('span', null, el('span', { class: 'pa2-ctl-l' }, label),
      el('span', { class: 'pa2-seg', role: 'group', 'aria-label': label }, opts.map(([v, l]) => el('button', Object.assign({ type: 'button', 'aria-pressed': String(ST.source === v),
        onclick: () => { ST.source = v; ST.focus = 'src-' + v; redraw(); } }, focusKey('src-' + v)), l))));
    const chips = el('span', { class: 'pa2-chips', role: 'group', 'aria-label': 'TMS bucket' }, [['High', 'High'], ['Medium', 'Medium'], ['Low', 'Low'], ['n/a', 'Not classified']].map(([k, l]) =>
      el('button', Object.assign({ type: 'button', class: 'pa2-chip', 'aria-pressed': String(ST.buckets.includes(k)),
        title: (ST.buckets.includes(k) ? 'Remove ' : 'Show only ') + l + (ST.buckets.length ? '' : ' (none chosen: all buckets shown)'),
        onclick: () => { ST.buckets = ST.buckets.includes(k) ? ST.buckets.filter(x => x !== k) : ST.buckets.concat(k); ST.focus = 'bk-' + k; redraw(); } }, focusKey('bk-' + k)),
      A.bucketChip(k === 'n/a' ? null : k))));
    const filters = el('div', { class: 'pa2-ctl' }, el('span', null, el('span', { class: 'pa2-ctl-l' }, 'TMS bucket'), chips), seg('AUM source', SOURCES));

    // the card (it is the legend)
    const bandBtn = (b) => {
      const btn = el('button', Object.assign({ type: 'button', class: 'pa2-band', 'aria-pressed': String(ST.band === b.key),
        title: ST.band === b.key ? 'Show every band again' : 'Show only ' + b.label + ' in the heatmap',
        onclick: () => { ST.band = ST.band === b.key ? null : b.key; ST.hover = null; ST.focus = 'band-' + b.key; redraw(); } }, focusKey('band-' + b.key)),
      el('span', { class: 'pa2-sw', style: 'background:' + b.colour, 'aria-hidden': 'true' }),
      el('span', null, b.label, b.key === tBand ? el('span', { class: 'pa2-t', title: 'Taranis sits in this band (gold outline in the heatmap)' }, '+ Taranis') : null),
      el('span', { class: 'pa2-n' }, String(b.n)), el('span', { class: 'pa2-sh' }, bc.n ? Math.round(b.share * 100) + '%' : '–'));
      const on = () => { if (!ST.band && ST.hover !== b.key) { ST.hover = b.key; drawChart(); } };
      const off = () => { if (ST.hover === b.key) { ST.hover = null; drawChart(); } };
      btn.addEventListener('mouseenter', on); btn.addEventListener('mouseleave', off); btn.addEventListener('focus', on); btn.addEventListener('blur', off);
      return el('li', null, btn);
    };
    const card = el('div', null,
      el('ul', { class: 'pa2-bands', 'aria-label': 'AUM bands: click one to show only it in the heatmap' }, bc.bands.map(bandBtn),
        el('li', null, el('button', { type: 'button', class: 'pa2-band', title: 'No AUM figure: listed under the heatmap, never counted as 0',
          onclick: () => { noAum.open = true; ST.noAumOpen = true; noAum.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } },
          el('span', { class: 'pa2-sw na', 'aria-hidden': 'true' }), el('span', null, 'Not available'), el('span', { class: 'pa2-n' }, String(res.noAum.length)), el('span', { class: 'pa2-sh' }, '')))),
      el('p', { class: 'pa2-sum' }, 'Median ', el('b', null, bc.median === null ? 'n/a' : '$' + fmtAum(bc.median)), ', n = ', el('b', null, String(bc.n)),
        ' fund' + (bc.n === 1 ? '' : 's') + ' with an AUM' + (ST.source !== 'all' ? ' from ' + (ST.source === 'TMS' ? 'TMS' : 'With Intelligence') : '') + '.'),
      el('p', { class: 'pa2-note' }, AUM_NOTE));

    // the heatmap
    const status = el('span', { class: 'pa2-note', 'aria-live': 'polite' });
    const search = el('input', { type: 'search', placeholder: 'Find a fund or manager', 'aria-label': 'Find a fund in the heatmap', value: ST.q });
    const chartHost = el('div');
    function drawChart() {
      const q = ST.q.trim();
      let hl = null, msg = '';
      if (q) {
        const hit = viewRows().filter(r => matches(r, q)).map(r => r.id);
        if (taranisT && matches({ name: 'Taranis' }, q) && (!ST.band || ST.band === tBand)) hit.push('taranis');
        const inNo = res.noAum.filter(r => matches(r, q)).length;
        hl = hit;
        msg = hit.length ? plural(hit.length, 'match', 'matches') + ' highlighted.' : 'No tile matches "' + q + '".';
        if (inNo) msg += ' ' + plural(inNo, 'match', 'matches') + ' under No AUM.';
      } else if (ST.hover && !ST.band) hl = rows.filter(r => r.band === ST.hover).map(r => r.id).concat(tBand === ST.hover ? ['taranis'] : []);
      status.textContent = msg;
      const chart = aumTiles({ rows: viewRows(), taranis: taranisT, band: ST.band, highlight: hl, refDate,
        title: 'AUM by fund' + (ST.band ? ', ' + BAND[ST.band].label : ''), asOf: D.bench && D.bench.period ? D.bench.period : null, dropped: res.noAum.length });
      const box = A.chartBox('AUM heatmap', chart, 'Click a tile to open the fund. * = AUM dated more than 12 months before ' + (D.bench && D.bench.period ? D.bench.period : 'today') + '.');
      clear(chartHost); chartHost.appendChild(box);
    }
    search.addEventListener('input', () => { ST.q = search.value; drawChart(); });

    const noAum = el('details', { class: 'pa2-noaum' }, el('summary', null, 'No AUM (' + res.noAum.length + ')'),
      res.noAum.length ? el('ul', null, res.noAum.map(p => el('li', null, el('button', { class: 'pz-open', type: 'button', onclick: () => A.openDrawer(p.id) }, p.name), ' ', A.bucketChip(p.bucket),
        /below 0|firm|level/i.test(p.why) ? ' ' + p.why : ''))) : el('p', { class: 'pa2-note' }, 'Every fund in this selection has an AUM.'),
      el('p', { class: 'pa2-note' }, 'Not drawn and not counted as 0. ' + (res.noAum.some(p => p.firmOnly) ? res.noAum.filter(p => p.firmOnly).length + (res.noAum.filter(p => p.firmOnly).length === 1 ? ' fund shows' : ' funds show') + ' only firm AUM and ' + (res.noAum.filter(p => p.firmOnly).length === 1 ? 'is' : 'are') + ' left out: firm assets are not the fund\'s size. ' : ''), el('button', { class: 'btn btn-sm btn-quiet', type: 'button',
        onclick: () => A.openTab('quality', { issue: ['aum_missing'] }) }, 'Open in Data quality (No AuM)')));
    if (ST.noAumOpen) noAum.setAttribute('open', '');
    noAum.addEventListener('toggle', () => { ST.noAumOpen = noAum.open; });

    const exportBtn = el('button', { class: 'btn btn-sm', type: 'button', onclick: () => {
      const tIn = taranisT && (!ST.band || ST.band === tBand);
      const out = (tIn ? [{ name: 'Taranis', taranis: true, manager: null, aum: tAum, aumAsOf: taranisT.aumAsOf, source: taranisT.source, band: tBand }] : []).concat(viewRows());
      const a = el('a', { href: URL.createObjectURL(new Blob(['﻿' + Y().toCsv(out, CSV_COLUMNS)], { type: 'text/csv;charset=utf-8' })), download: 'peers-aum' + (ST.band ? '-' + ST.band : '') + '.csv' });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } }, 'Export CSV');

    const heat = el('div', { class: 'pa2-heat' }, el('h4', { class: 'pa2-h4' }, 'AUM heatmap'),
      el('label', { class: 'pa2-search' }, 'Find', search, status), chartHost, noAum,
      el('div', { class: 'pa2-foot' }, exportBtn, el('span', { class: 'pa2-note' }, 'The funds in this view' + (taranisT ? ' and Taranis' : '') + ': fund, manager, TMS bucket, AUM, date, source, band.')));
    host.append(el('h3', { class: 'pz-h3 pz-h3-0' }, 'AuM'), filters, el('p', { class: 'pa2-taranis' }, taranisText(tAum, tl)), el('div', { class: 'pa2-two' }, card, heat));
    drawChart();
    if (ST.focus) { const f = host.querySelector('[data-pa2-focus="' + ST.focus + '"]'); if (f) f.focus(); ST.focus = null; }
    return host;
  }

  // ================================================================================================================================
  // 17 Dec 2026 (AUM -> YTD): the YTD bands card replaces the AuM card on the Overview. Same layout (the bands are the legend, a
  // tile per fund grouped by band, a list of funds without the figure), on the fund's YTD instead of its AUM. The AUM functions
  // above stay (Universe and the tests use them); renderAumCard is no longer drawn.
  // Rules: a fund's YTD as the page shows it elsewhere (PeersYtd.ytdRows: reported, R, with its month); like for like, only YTDs
  // to Taranis's month are placed in a band, the others are listed with their month; a missing YTD is never 0% and never drawn.
  // Bands include the lower boundary and exclude the upper one (exactly 0% is in "0% to +10%"). Colours: gold below 0, teal above.
  const YTD_BANDS = [
    { key: 'y1', label: 'Below −10%', lo: -Infinity, hi: -0.10, colour: 'var(--pa2-y1, #936400)', text: 'var(--pa2-yt1, #F6FBFC)' },
    { key: 'y2', label: '−10% to 0%', lo: -0.10, hi: 0, colour: 'var(--pa2-y2, #DAB360)', text: 'var(--pa2-yt2, #14131B)' },
    { key: 'y3', label: '0% to +10%', lo: 0, hi: 0.10, colour: 'var(--pa2-y3, #9FDCE9)', text: 'var(--pa2-yt3, #14131B)' },
    { key: 'y4', label: '+10% to +25%', lo: 0.10, hi: 0.25, colour: 'var(--pa2-y4, #00A1C4)', text: 'var(--pa2-yt4, #14131B)' },
    { key: 'y5', label: '+25% and more', lo: 0.25, hi: Infinity, colour: 'var(--pa2-y5, #00657B)', text: 'var(--pa2-yt5, #F6FBFC)' }];
  const YBAND = Object.fromEntries(YTD_BANDS.map(b => [b.key, b]));
  function ytdBandOf(ytd) {
    if (!isNum(ytd)) return null;
    const v = Number(ytd), b = YTD_BANDS.find(x => v >= x.lo - 1e-12 && v < x.hi - 1e-12);
    return b ? b.key : null;
  }
  function ytdBandCounts(rows) {
    const list = (rows || []).filter(r => r && ytdBandOf(r.ytd));
    const counts = Object.fromEntries(YTD_BANDS.map(b => [b.key, 0]));
    for (const r of list) counts[ytdBandOf(r.ytd)]++;
    const n = list.length;
    return { bands: YTD_BANDS.map(b => ({ key: b.key, label: b.label, colour: b.colour, n: counts[b.key], share: n ? counts[b.key] / n : 0 })), counts, median: median(list.map(r => r.ytd)), n };
  }
  const fmtYtd = (v) => (Y().fmtPct ? Y().fmtPct(v, 1) : String(v));
  function ytdBandTiles(o) {
    o = o || {};
    const items = (o.rows || []).filter(r => r && ytdBandOf(r.ytd)).map(r => Object.assign({}, r, { label: Y().shortName ? Y().shortName(r.name) : r.name, band: ytdBandOf(r.ytd) }));
    const t = o.taranis, tBand = t ? ytdBandOf(t.ytd) : null;
    if (tBand) items.push({ id: 'taranis', taranis: true, name: 'Taranis', label: 'Taranis', manager: null, bucket: null, ytd: Number(t.ytd), month: t.month || null, source: t.source || 'Taranis (stated)', band: tBand });
    const groups = YTD_BANDS.map(b => ({ key: b.key, label: b.label + (b.key === tBand ? ', incl. Taranis' : ''), colour: b.colour }));
    return Y().tiles({
      items, title: o.title || 'YTD by fund', asOf: o.asOf, dropped: o.dropped,
      order: (a, b) => b.ytd - a.ytd || String(a.name).localeCompare(String(b.name)),
      groups, groupOf: (it) => it.band, filterGroup: o.band || null, sizeBy: 'equal', tileW: o.tileW || 62, tileH: o.tileH || 32,
      colourOf: (it) => ({ fill: YBAND[it.band].colour, text: YBAND[it.band].text }),
      valueText: (it) => fmtYtd(it.ytd), tipOf: (it) => (Y().ytdTip ? Y().ytdTip(it, {}) : it.name), highlight: o.highlight,
      legend: [], legendNote: 'Colour: YTD band (the card is the legend). Equal tiles, best YTD first. Printed: YTD (R, reported).',
      emptyText: 'No fund with a YTD in this selection'
    });
  }
  const YTD_CSV = [['Fund', r => r.name], ['Manager', r => r.manager], ['TMS bucket', r => (r.taranis ? null : bucketLabel(r.bucket))],
    ['YTD (%)', r => (isNum(r.ytd) ? Number((r.ytd * 100).toFixed(2)) : null)], ['YTD month', r => r.month], ['Source', r => r.source], ['Band', r => (r.band ? YBAND[r.band].label : null)]];
  const STY = { buckets: [], band: null, hover: null, q: '', noOpen: false, focus: null };
  const YTD_NOTE = 'Each fund\'s YTD as reported (R), to Taranis\'s month only, so the bands compare like with like; YTDs to another month and funds '
    + 'without a YTD are listed apart, never counted as 0%. Bands include the lower boundary and exclude the upper boundary.';
  function renderYtdBandsCard(host, A, list) {
    injectCss();
    const redraw = () => renderYtdBandsCard(host, A, list);
    clear(host); host.classList.add('pa2-card');
    const D = A.data() || {}, peers = list || D.peers || [], T = A.taranis() || {}, tv = T.values || {}, tb = T.b || {};
    const tMonth = (S().toMonth ? S().toMonth(D.bench && D.bench.period) : null) || null;
    const res = Y().ytdRows(peers, { buckets: STY.buckets, sameMonth: tMonth || undefined });
    const rows = res.rows.map(r => Object.assign(r, { band: ytdBandOf(r.ytd) })).filter(r => r.band), bc = ytdBandCounts(rows);
    const apart = res.leftOut.map(r => Object.assign({}, r, { why: r.why })).concat(res.noYtd);
    if (STY.band && !YBAND[STY.band]) STY.band = null;
    const tYtd = isNum(tv.ytd) ? Number(tv.ytd) : null, tBand = ytdBandOf(tYtd);
    const taranisT = tBand ? { ytd: tYtd, month: tMonth, source: tb.ytd_basis ? 'Taranis, ' + tb.ytd_basis : 'Taranis (stated)' } : null;
    const st = Y().taranisStanding ? Y().taranisStanding(tYtd, rows) : null;
    const tText = st ? 'Taranis: YTD ' + fmtYtd(tYtd) + (tMonth ? ' to ' + (S().monthLabel ? S().monthLabel(tMonth) : tMonth) : '') + ', in ' + YBAND[tBand].label + '; ' + st.rank + ' of ' + st.of + ' (' + plural(st.n, 'fund') + ' with a YTD, and Taranis), ' + ordinal(st.percentile) + ' percentile (100th = best).'
      : 'Taranis: not placed. ' + (Y().standingWhy ? Y().standingWhy(tYtd, rows) || '' : '');
    const viewRows = () => (STY.band ? rows.filter(r => r.band === STY.band) : rows);
    const focusKey = (k) => ({ 'data-pa2-focus': k });
    const chips = el('span', { class: 'pa2-chips', role: 'group', 'aria-label': 'TMS bucket' }, [['High', 'High'], ['Medium', 'Medium'], ['Low', 'Low'], ['n/a', 'Not classified']].map(([k, l]) =>
      el('button', Object.assign({ type: 'button', class: 'pa2-chip', 'aria-pressed': String(STY.buckets.includes(k)),
        title: (STY.buckets.includes(k) ? 'Remove ' : 'Show only ') + l + (STY.buckets.length ? '' : ' (none chosen: all buckets shown)'),
        onclick: () => { STY.buckets = STY.buckets.includes(k) ? STY.buckets.filter(x => x !== k) : STY.buckets.concat(k); STY.focus = 'bk-' + k; redraw(); } }, focusKey('bk-' + k)),
      A.bucketChip(k === 'n/a' ? null : k))));
    const filters = el('div', { class: 'pa2-ctl' }, el('span', null, el('span', { class: 'pa2-ctl-l' }, 'TMS bucket'), chips));
    const bandBtn = (b) => {
      const btn = el('button', Object.assign({ type: 'button', class: 'pa2-band', 'aria-pressed': String(STY.band === b.key),
        title: STY.band === b.key ? 'Show every band again' : 'Show only ' + b.label + ' in the heatmap',
        onclick: () => { STY.band = STY.band === b.key ? null : b.key; STY.hover = null; STY.focus = 'band-' + b.key; redraw(); } }, focusKey('band-' + b.key)),
      el('span', { class: 'pa2-sw', style: 'background:' + b.colour, 'aria-hidden': 'true' }),
      el('span', null, b.label, b.key === tBand ? el('span', { class: 'pa2-t', title: 'Taranis sits in this band (outlined in the heatmap)' }, '+ Taranis') : null),
      el('span', { class: 'pa2-n' }, String(b.n)), el('span', { class: 'pa2-sh' }, bc.n ? Math.round(b.share * 100) + '%' : '–'));
      const on = () => { if (!STY.band && STY.hover !== b.key) { STY.hover = b.key; drawChart(); } };
      const off = () => { if (STY.hover === b.key) { STY.hover = null; drawChart(); } };
      btn.addEventListener('mouseenter', on); btn.addEventListener('mouseleave', off); btn.addEventListener('focus', on); btn.addEventListener('blur', off);
      return el('li', null, btn);
    };
    const card = el('div', null,
      el('ul', { class: 'pa2-bands', 'aria-label': 'YTD bands: click one to show only it in the heatmap' }, bc.bands.map(bandBtn),
        el('li', null, el('button', { type: 'button', class: 'pa2-band', title: 'No YTD, or a YTD to another month: listed under the heatmap, never counted as 0%',
          onclick: () => { noBox.open = true; STY.noOpen = true; noBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } },
          el('span', { class: 'pa2-sw na', 'aria-hidden': 'true' }), el('span', null, 'Not in a band'), el('span', { class: 'pa2-n' }, String(apart.length)), el('span', { class: 'pa2-sh' }, '')))),
      el('p', { class: 'pa2-sum' }, 'Median YTD ', el('b', null, bc.median === null ? 'n/a' : fmtYtd(bc.median)), ', n = ', el('b', null, String(bc.n)), ' fund' + (bc.n === 1 ? '' : 's') + ' with a YTD' + (tMonth && S().monthLabel ? ' to ' + S().monthLabel(tMonth) : '') + '.'),
      el('p', { class: 'pa2-note' }, YTD_NOTE));
    const status = el('span', { class: 'pa2-note', 'aria-live': 'polite' });
    const search = el('input', { type: 'search', placeholder: 'Find a fund or manager', 'aria-label': 'Find a fund in the heatmap', value: STY.q });
    const chartHost = el('div');
    function drawChart() {
      const q = STY.q.trim();
      let hl = null, msg = '';
      if (q) {
        const hit = viewRows().filter(r => matches(r, q)).map(r => r.id);
        if (taranisT && matches({ name: 'Taranis' }, q) && (!STY.band || STY.band === tBand)) hit.push('taranis');
        const inNo = apart.filter(r => matches(r, q)).length;
        hl = hit; msg = hit.length ? plural(hit.length, 'match', 'matches') + ' highlighted.' : 'No tile matches "' + q + '".';
        if (inNo) msg += ' ' + plural(inNo, 'match', 'matches') + ' under Not in a band.';
      } else if (STY.hover && !STY.band) hl = rows.filter(r => r.band === STY.hover).map(r => r.id).concat(tBand === STY.hover ? ['taranis'] : []);
      status.textContent = msg;
      const chart = ytdBandTiles({ rows: viewRows(), taranis: taranisT, band: STY.band, highlight: hl,
        title: 'YTD by fund' + (STY.band ? ', ' + YBAND[STY.band].label : ''), asOf: tMonth && S().monthLabel ? S().monthLabel(tMonth) : null, dropped: apart.length });
      clear(chartHost); chartHost.appendChild(A.chartBox('YTD bands heatmap', chart, 'Click a tile to open the fund.'));
    }
    search.addEventListener('input', () => { STY.q = search.value; drawChart(); });
    const noBox = el('details', { class: 'pa2-noaum' }, el('summary', null, 'Not in a band (' + apart.length + ')'),
      apart.length ? el('ul', null, apart.map(p => el('li', null, el('button', { class: 'pz-open', type: 'button', onclick: () => A.openDrawer(p.id) }, p.name), ' ', A.bucketChip(p.bucket), ' ',
        isNum(p.ytd) ? fmtYtd(p.ytd) + ' (' + p.why + ')' : p.why || 'No YTD reported'))) : el('p', { class: 'pa2-note' }, 'Every fund in this selection has a YTD to Taranis\'s month.'),
      el('p', { class: 'pa2-note' }, 'Not drawn and not counted as 0%.'));
    if (STY.noOpen) noBox.setAttribute('open', '');
    noBox.addEventListener('toggle', () => { STY.noOpen = noBox.open; });
    const exportBtn = el('button', { class: 'btn btn-sm', type: 'button', onclick: () => {
      const tIn = taranisT && (!STY.band || STY.band === tBand);
      const out = (tIn ? [{ name: 'Taranis', taranis: true, manager: null, ytd: tYtd, month: tMonth, source: taranisT.source, band: tBand }] : []).concat(viewRows());
      const a = el('a', { href: URL.createObjectURL(new Blob(['﻿' + Y().toCsv(out, YTD_CSV)], { type: 'text/csv;charset=utf-8' })), download: 'peers-ytd-bands' + (STY.band ? '-' + STY.band : '') + '.csv' });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } }, 'Export CSV');
    const heat = el('div', { class: 'pa2-heat' }, el('h4', { class: 'pa2-h4' }, 'YTD bands heatmap'),
      el('label', { class: 'pa2-search' }, 'Find', search, status), chartHost, noBox,
      el('div', { class: 'pa2-foot' }, exportBtn, el('span', { class: 'pa2-note' }, 'The funds in this view' + (taranisT ? ' and Taranis' : '') + ': fund, manager, TMS bucket, YTD, month, source, band.')));
    host.append(el('h3', { class: 'pz-h3 pz-h3-0' }, 'YTD bands'), filters, el('p', { class: 'pa2-taranis' }, tText), el('div', { class: 'pa2-two' }, card, heat));
    drawChart();
    if (STY.focus) { const f = host.querySelector('[data-pa2-focus="' + STY.focus + '"]'); if (f) f.focus(); STY.focus = null; }
    return host;
  }

  return { BANDS, bandOf, aumSource, isDated, aumRows, bandCounts, median, taranisLine, taranisText, aumTiles, aumTip, CSV_COLUMNS, renderAumCard, state: ST, CSS,
    YTD_BANDS, ytdBandOf, ytdBandCounts, ytdBandTiles, renderYtdBandsCard, ytdState: STY };
});
