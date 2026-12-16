/* Taranis's Peers: "Compare with Taranis", one fund against Taranis (18 Dec 2026). An analysis workspace at the top of the
   Detailed comparison view: choose any eligible fund (a YTD to Taranis's month, or at least 3 stored months in the
   measurement period), and the overview, the figures (with the peer median and both ranks), the cumulative line, the months
   side by side, the characteristics and the full comparison table follow that choice.
   Rules (the Peers guide):
   - Every figure is the stored one or calculated from the stored monthly returns (C) only with every month of the period;
     reported figures (R) only for exactly that period (PeersCompare.allPeersRows / periodFigure). Nothing is estimated.
   - A missing figure is N/A with its reason, never 0; it is left out of medians and ranks.
   - Medians and ranks use the whole eligible universe (the bucket buttons and the Funds filters), never only the chosen
     fund: the choice drives the individual comparison only.
   - Taranis orange, the peer median grey, the chosen fund in a series colour (never orange).
   Pure parts (eligibility, the figures, the ranks) run in node for the tests; render() runs in the browser with
   window.PeersPage.api. The choice is the filter key "cf" (in the page address); the pool "cb" and the period "per" are shared
   with the rest of Compare and Analytics. */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? () => require('./peers-compare.js') : () => root.PeersCompare, node ? () => require('./peers-stats.js') : () => root.PeersStats,
    node ? () => require('./peers-core.js') : () => root.PeersCore);
  if (node) module.exports = api; else root.PeersWorkspace = api;
})(typeof self !== 'undefined' ? self : this, function (getPC, getS, getCore) {
  'use strict';
  const isNum = (v) => v !== null && v !== undefined && v !== '' && typeof v !== 'boolean' && Number.isFinite(Number(v));
  const MIN_MONTHS = 3;

  // ---- pure ---------------------------------------------------------------------------------------------------------------
  // months of a stored series inside the window
  function monthsIn(series, win) {
    const S = getS(); if (!S || !win) return 0;
    return S.window(S.series(series), win.from, win.to).months.length;
  }
  /* eligible(rows, o) -> [{ row, ytdSame, months, complete, why }] for the peer rows of PeersCompare.allPeersRows.
     o: { tMonth ('YYYY-MM' of Taranis's YTD), win, getSeries(id) }. A fund is eligible with a YTD to Taranis's month or at
     least MIN_MONTHS stored months in the window. */
  function eligible(rows, o) {
    const out = [];
    for (const r of rows || []) {
      if (!r || r.taranis) continue;
      const ytdSame = isNum(r.ytd) && !!o.tMonth && r.ytdMonth === o.tMonth;
      const months = o.win && o.getSeries ? monthsIn(o.getSeries(r.id), o.win) : 0;
      const complete = !!(o.win && months === o.win.months);
      if (ytdSame || months >= MIN_MONTHS) out.push({ row: r, ytdSame, months, complete });
    }
    return out;
  }
  // the figures compared, in order: key, label, lower-is-better, reported (R) / calculated (C) / either
  function kpiSpecs(win, tMonth) {
    const PC = getPC(), span = win ? PC.spanOf(win) : 'the period';
    return [
      { key: 'ytd', label: 'YTD' + (tMonth ? ' to ' + PC.monthLabel(tMonth) : ''), src: 'R', sameMonth: true },
      { key: 'ptot', label: 'Return, ' + span, src: 'C/R', period: true },
      { key: 'pvol', label: 'Volatility, ' + span, src: 'C', period: true, lower: true, plain: true },
      { key: 'pmdd', label: 'Max drawdown, ' + span, src: 'C', period: true },
      { key: 'nov', label: 'November', src: 'R' },
      { key: 'sep_nov', label: 'Sep–Nov', src: 'R' },
      { key: 'r2025', label: '2025', src: 'R' },
      { key: 'aum', label: 'Fund AUM', src: 'R', money: true }];
  }
  /* figures(T, fund, peers, specs, tMonth) -> [{ spec, t, f, diff, med, n, tRank, fRank, why }]
     peers: every eligible peer row (the fund included). Medians and ranks are over those peers with the figure (YTD: only
     YTDs to Taranis's month); a rank is { rank, of } with 1 = best (lowest volatility, smallest fall, largest AUM). */
  function figures(T, fund, peers, specs, tMonth) {
    const P = getCore(), out = [];
    for (const s of specs) {
      const val = (r) => (s.sameMonth && r && r.ytdMonth !== tMonth ? null : r && isNum(r[s.key]) ? Number(r[s.key]) : null);
      const sign = s.lower ? -1 : 1;
      const tv = T && isNum(T[s.key]) ? Number(T[s.key]) : null, fv = fund ? val(fund) : null;
      const pv = peers.map(val).filter(isNum);
      const others = peers.filter(r => !fund || r.id !== fund.id).map(val).filter(isNum);
      const med = P.median(pv);
      const tRank = isNum(tv) && pv.length ? P.rankAmong(sign * tv, pv.map(v => sign * v)) : null;
      const fRank = isNum(fv) ? P.rankAmong(sign * fv, others.map(v => sign * v).concat(isNum(tv) ? [sign * tv] : [])) : null;
      const diff = isNum(fv) && isNum(tv) ? (s.money ? fv - tv : (fv - tv) * 100) : null;
      const why = !fund ? null : isNum(fv) ? null : (fund.why && fund.why[s.key]) || (s.sameMonth && isNum(fund.ytd) ? 'YTD runs to ' + getPC().monthLabel(fund.ytdMonth) + ', not ' + getPC().monthLabel(tMonth) : 'Not stored');
      out.push({ spec: s, t: tv, f: fv, diff, med: isNum(med) ? med : null, n: pv.length, tRank, fRank, why, kind: fund && fund.pkind ? fund.pkind[s.key] || null : null });
    }
    return out;
  }
  /* monthsTable(tSeries, fSeries, win) -> [{ period, t, f, diff }] for every month of the window; a missing month is null */
  function monthsTable(tSeries, fSeries, win) {
    const S = getS(); if (!S || !win) return [];
    const ta = new Map(S.series(tSeries).map(m => [m.period, m.value])), fa = new Map(S.series(fSeries).map(m => [m.period, m.value]));
    return S.monthsBetween(win.from, win.to).map(p => { const t = ta.has(p) ? ta.get(p) : null, f = fa.has(p) ? fa.get(p) : null;
      return { period: p, t, f, diff: isNum(t) && isNum(f) ? (f - t) * 100 : null }; });
  }

  // ---- browser ------------------------------------------------------------------------------------------------------------
  const ST = { sort: { key: 'ptot', dir: -1 }, all: false, q: '' };
  function h(tag, attrs) {
    const n = document.createElement(tag);
    if (attrs) for (const k in attrs) { const v = attrs[k]; if (v === null || v === undefined || v === false) continue;
      if (k === 'class') n.className = v; else if (/^on[a-z]+$/.test(k) && typeof v === 'function') n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v); }
    for (let i = 2; i < arguments.length; i++) add(n, arguments[i]);
    return n;
  }
  function add(n, c) { if (c === null || c === undefined || c === false || c === '') return; if (Array.isArray(c)) { c.forEach(x => add(n, x)); return; } n.appendChild(typeof c === 'object' && c.nodeType ? c : document.createTextNode(String(c))); }
  const empty = (n) => { while (n.firstChild) n.removeChild(n.firstChild); };
  const CSS = '.pws{display:flex;flex-direction:column;gap:10px;margin-bottom:12px;color:var(--ink)}.pws .card{padding:12px 14px;box-shadow:none}'
    + '.pws-h{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;margin:0}.pws-h h3{margin:0;font-size:15px}.pws-sub{font-size:12px;color:var(--ink-3)}'
    + '.pws-ctl{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:flex-end}.pws-ctl .field{margin:0}.pws-ctl select,.pws-ctl input{max-width:100%}.pws-pick{flex:1 1 300px;min-width:0}.pws-pick select{width:100%}'
    + '.pws-segs{display:flex;flex-wrap:wrap;gap:6px}.pws-meta{font-size:11.5px;color:var(--ink-3);margin:0}'
    + '.pws-name{font-size:17px;font-weight:700;color:var(--ink);margin:0;line-height:1.3;overflow-wrap:anywhere}.pws-tags{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12px;color:var(--ink-2)}'
    + '.pws-tags .pws-t{border:1px solid var(--rule);border-radius:999px;padding:1px 8px;background:var(--card)}'
    + '.pws-kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,210px),1fr));gap:8px}'
    + '.pws-k{border:1px solid var(--rule);border-radius:10px;padding:9px 11px;background:var(--card);display:flex;flex-direction:column;gap:3px;min-width:0}'
    + '.pws-kl{font-size:11px;color:var(--ink-3);font-weight:600}.pws-kv{display:flex;justify-content:space-between;gap:8px;font-variant-numeric:tabular-nums;font-size:13px}'
    + '.pws-kv .pws-tv{color:var(--pc-taranis,#D97706);font-weight:700}.pws-kv .pws-fv{font-weight:700;color:var(--ink)}.pws-kn{font-size:11px;color:var(--ink-3);display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap}'
    + '.pws-d{font-size:11.5px;font-weight:650}.pws-d.ahead{color:var(--good,#15803D)}.pws-d.behind{color:var(--bad,#B91C1C)}.pws-na{color:var(--ink-3);font-style:italic;font-weight:400;cursor:help;border-bottom:1px dotted currentColor}'
    + '.pws-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:10px;align-items:start}'
    + '.pws-tbl{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}.pws-tbl th,.pws-tbl td{padding:5px 7px;border-bottom:1px solid color-mix(in srgb,var(--rule) 80%,var(--card));text-align:right;white-space:nowrap}'
    + '.pws-tbl th:first-child,.pws-tbl td:first-child{text-align:left}.pws-tbl thead th{font-size:10.5px;font-weight:650;text-transform:uppercase;letter-spacing:.03em;color:var(--ink-3);background:color-mix(in srgb,var(--ink-2) 7%,var(--card))}'
    + '.pws-tbl .pws-row-t>*{background:color-mix(in srgb,var(--pc-taranis,#D97706) 9%,var(--card));font-weight:650}.pws-tbl .pws-row-m>*{color:var(--ink-2);font-style:italic}.pws-tbl .pws-row-on>*{background:color-mix(in srgb,var(--ink-2) 10%,var(--card))}'
    + '.pws-tbl .neg{color:var(--bad,#B91C1C)}.pws-tbl td.pws-txt{white-space:normal;text-align:left;min-width:120px;max-width:280px;overflow-wrap:anywhere}'
    + '.pws-sort{all:unset;cursor:pointer}.pws-sort:focus-visible{outline:2px solid var(--accent,#00657B)}.pws-open{all:unset;cursor:pointer;font-weight:600;color:var(--ink);white-space:normal;overflow-wrap:anywhere}.pws-open:hover{text-decoration:underline}'
    + '.pws-tbl td.pws-fund{white-space:normal;min-width:180px;max-width:320px}.pws-note{font-size:11px;color:var(--ink-3);margin:6px 0 0;line-height:1.5}.pws-empty{font-size:13px;color:var(--ink-2);margin:0}'
    + '.pws-sugg{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}'
    + '@media (max-width:640px){.pws-name{font-size:15.5px}.pws-kpis{grid-template-columns:1fr 1fr}.pws-k{padding:7px 8px}.pws-kv{font-size:12px;flex-direction:column;gap:0}}';
  function injectCss() { if (document.getElementById('pws-css')) return; const s = document.createElement('style'); s.id = 'pws-css'; s.textContent = CSS; document.head.appendChild(s); }

  /* render(host, A, ctx): the workspace. ctx: { pool(p) (the pool test, default the Funds filters), onChange() (redraw) } */
  function render(host, A, ctx) {
    ctx = ctx || {};
    injectCss();
    const PC = getPC(), S = getS(), P = getCore();
    const D = A.data() || {}, f = A.filters() || {}, T = A.taranis ? A.taranis() : {};
    const tMonth = PC.toMonth(D.bench && D.bench.period) || null;
    const bounds = PC.monthBounds({ taranisMonths: T.months, months: D.months, latest: D.latest, benchPeriod: D.bench && D.bench.period });
    const win = PC.periodFrom(f.per, bounds.latest, bounds.earliest, 'ytd');
    const getSeries = (id) => (id === 'taranis' ? T.months || [] : (D.months && D.months.get(id)) || []);
    const redraw = () => { if (ctx.onChange) ctx.onChange(); else { empty(host); render(host, A, ctx); } };
    const setF = (k, v) => A.setFilter(k, v);
    const all = PC.allPeersRows(D.peers, T, { taranisMonth: tMonth, aumOf: A.aumOf, passes: ctx.pool || A.inUniverse || A.passes, buckets: f.cb || [], win, getSeries });
    const Trow = all[0], el0 = eligible(all.slice(1), { tMonth, win, getSeries });
    const peers = el0.map(x => x.row), byId = new Map(peers.map(r => [r.id, r]));
    const cf = (f.cf || [])[0] || null, fund = cf && byId.has(cf) ? byId.get(cf) : null, rec = fund && D.byId ? D.byId.get(fund.id) : null;
    const box = h('section', { class: 'pws', 'aria-label': 'One fund compared with Taranis' });
    host.appendChild(box);

    // controls: the fund, the period, clear
    const opts = [h('option', { value: '' }, peers.length ? 'Choose a fund (' + peers.length + ' eligible)' : 'No eligible fund in this group')];
    for (const g of [['High', 'High'], ['Medium', 'Medium'], ['Low', 'Low'], [null, 'Not classified']]) {
      const list = peers.filter(r => (g[0] ? r.bucket === g[0] : !['High', 'Medium', 'Low'].includes(r.bucket))).sort((a, b) => String(a.name).localeCompare(String(b.name)));
      if (!list.length) continue;
      opts.push(h('optgroup', { label: g[1] + ' (' + list.length + ')' }, list.map(r => { const x = el0.find(e => e.row === r);
        const o = h('option', { value: r.id }, r.name + (x.ytdSame ? ' · YTD ' + PC.fmtPct(r.ytd, 1) : '') + (x.months ? ' · ' + x.months + (win ? ' of ' + win.months : '') + ' months' : ''));
        if (r.id === cf) o.selected = true; return o; })));
    }
    const pick = h('select', { class: 'search', id: 'pws-fund', 'aria-label': 'Fund to compare with Taranis' }, opts);
    pick.addEventListener('change', () => { setF('cf', pick.value ? [pick.value] : []); redraw(); const p = document.getElementById('pws-fund'); if (p) p.focus(); });
    const list = S && bounds.latest ? S.presets(bounds.latest, bounds.earliest) : [];
    const per = h('select', { class: 'search', id: 'pws-per', 'aria-label': 'Measurement period' }, list.map(p => { const o = h('option', { value: p.key }, (p.key === 'si' ? 'Since the first stored month' : p.label) + ' (' + PC.spanOf(p) + ')'); if (win && p.key === win.key) o.selected = true; return o; }));
    if (win && win.key === 'custom') per.appendChild(h('option', { value: 'custom', selected: true }, 'Custom: ' + PC.spanOf(win)));
    per.addEventListener('change', () => { setF('per', per.value === 'custom' ? f.per : [per.value]); redraw(); });
    const clearBtn = h('button', { type: 'button', class: 'btn btn-sm btn-quiet', id: 'pws-clear', onclick: () => { setF('cf', []); setF('cb', []); setF('per', []); redraw(); } }, 'Clear the fund, group and period');
    const elig = el0.filter(x => x.ytdSame).length, full = el0.filter(x => x.complete).length;
    box.appendChild(h('div', { class: 'card' },
      h('div', { class: 'pws-h' }, h('h3', null, 'One fund against Taranis'), h('span', { class: 'pws-sub' }, 'Choose any eligible fund; the figures, charts and tables below follow it. Medians and ranks use all ' + peers.length + ' eligible funds of the group.')),
      h('div', { class: 'pws-ctl' }, h('label', { class: 'field find-field pws-pick', for: 'pws-fund' }, h('span', { class: 'find-lab' }, 'Fund'), pick),
        list.length ? h('label', { class: 'field find-field', for: 'pws-per' }, h('span', { class: 'find-lab' }, 'Measurement period'), per) : null, clearBtn),
      h('p', { class: 'pws-meta' }, 'Eligible: a YTD to ' + (tMonth ? PC.monthLabel(tMonth) : 'Taranis\'s month') + ' (' + elig + ') or at least ' + MIN_MONTHS + ' stored months in ' + (win ? PC.spanOf(win) : 'the period')
        + ' (' + el0.filter(x => x.months >= MIN_MONTHS).length + ', of which ' + full + ' with every month). ' + (all.length - 1 - peers.length) + ' funds of the group have neither and are left out here.')));

    if (!fund) {
      const sugg = peers.filter(r => r.ytdMonth === tMonth && isNum(r.ytd) && isNum(Trow.ytd)).sort((a, b) => Math.abs(a.ytd - Trow.ytd) - Math.abs(b.ytd - Trow.ytd)).slice(0, 5);
      box.appendChild(h('div', { class: 'card' }, h('p', { class: 'pws-empty' }, 'No fund chosen yet. Choose one above, or start with the funds whose YTD is closest to Taranis\'s:'),
        h('div', { class: 'pws-sugg' }, sugg.map(r => h('button', { type: 'button', class: 'btn btn-sm', onclick: () => { setF('cf', [r.id]); redraw(); } }, r.name + ' (' + PC.fmtPct(r.ytd, 1) + ')')))));
    } else {
      drawFund(box, { A, PC, S, P, D, T, Trow, fund, rec, peers, win, tMonth, getSeries });
    }
    drawTable(box, { A, PC, Trow, peers, fund, win, tMonth, setF, redraw, specs: kpiSpecs(win, tMonth) });
    return box;
  }

  function fmtVal(PC, spec, v) {
    if (!isNum(v)) return null;
    if (spec.money) return '$' + PC.fmtAum(v);
    if (spec.plain) return (Number(v) * 100).toFixed(1) + '%';
    return PC.fmtPct(v, 1);
  }
  function na(why) { return h('abbr', { class: 'pws-na', title: why || 'Not available', tabindex: '0' }, 'N/A'); }

  function drawFund(box, c) {
    const { A, PC, P, T, Trow, fund, rec, peers, win, tMonth, getSeries } = c;
    const r = rec || {}, b = (T && T.b) || {};
    // overview
    const sg = P.strategyGroup ? P.strategyGroup(r) : { group: r.style || 'Not stated' };
    const tag = (label, v) => h('span', { class: 'pws-t', title: label }, label + ': ' + (v || 'Not stored'));
    box.appendChild(h('div', { class: 'card' },
      h('p', { class: 'pws-name' }, fund.name),
      h('div', { class: 'pws-tags' }, A.bucketChip ? A.bucketChip(fund.bucket) : fund.bucket, tag('Strategy', sg.group), tag('Style', r.style), tag('Region', r.geo), tag('Vehicle', r.veh),
        h('button', { type: 'button', class: 'btn btn-sm btn-quiet', onclick: () => A.openDrawer && A.openDrawer(fund.id) }, 'Open the fund profile')),
      fund.manager ? h('p', { class: 'pws-meta' }, 'Manager: ' + fund.manager) : null));
    // the figures
    const specs = kpiSpecs(win, tMonth), figs = figures(Trow, fund, peers, specs, tMonth);
    const tiles = h('div', { class: 'pws-kpis', role: 'list', 'aria-label': 'Figures: Taranis and ' + fund.name });
    for (const x of figs) {
      const s = x.spec, tTxt = fmtVal(PC, s, x.t), fTxt = fmtVal(PC, s, x.f);
      const better = isNum(x.diff) && !s.money ? (s.lower ? x.diff < 0 : x.diff > 0) : null;
      const dTxt = isNum(x.diff) ? (s.money ? (x.diff > 0 ? '+' : x.diff < 0 ? '−' : '') + '$' + PC.fmtAum(Math.abs(x.diff)) : PC.fmtDiff(s.key, x.diff).slice(1, -1)) : null;
      const kindTag = s.period ? (x.kind === 'c' ? ' (C)' : x.kind === 'r' ? ' (R)' : '') : s.src === 'R' && !s.money ? ' (R)' : '';
      tiles.appendChild(h('div', { class: 'pws-k', role: 'listitem' },
        h('span', { class: 'pws-kl' }, s.label + kindTag),
        h('div', { class: 'pws-kv' }, h('span', null, 'Taranis ', tTxt ? h('span', { class: 'pws-tv' }, tTxt) : na(s.period && Trow.why && Trow.why[s.key] ? Trow.why[s.key] : 'Taranis has no figure for this')),
          h('span', null, 'Fund ', fTxt ? h('span', { class: 'pws-fv' }, fTxt) : na(x.why))),
        h('div', { class: 'pws-kn' }, dTxt ? h('span', { class: 'pws-d' + (better === null ? '' : better ? ' behind' : ' ahead'), title: 'The fund minus Taranis' + (better === null ? '' : better ? ': Taranis behind' : ': Taranis ahead') }, dTxt + ' vs Taranis') : h('span', null, 'No difference (a figure is missing)'),
          h('span', { title: 'Median of the ' + x.n + ' eligible funds with this figure' + (s.sameMonth ? ' (YTD to the same month)' : '') }, 'Median ' + (isNum(x.med) ? fmtVal(PC, s, x.med) : 'N/A') + ' (' + x.n + ')')),
        h('div', { class: 'pws-kn' }, h('span', null, 'Rank: Taranis ' + (x.tRank ? x.tRank.rank + ' of ' + x.tRank.of : 'N/A')), h('span', null, 'fund ' + (x.fRank ? x.fRank.rank + ' of ' + x.fRank.of : 'N/A')))));
    }
    box.appendChild(h('div', { class: 'card' }, h('div', { class: 'pws-h' }, h('h3', null, 'Figures'), h('span', { class: 'pws-sub' }, 'Orange: Taranis. Rank 1 = best (lowest volatility, smallest fall, largest AUM); ranks and medians over the eligible funds with the figure.')), tiles,
      h('p', { class: 'pws-note' }, 'C = calculated from the stored monthly returns, only with every month of ' + (win ? PC.spanOf(win) : 'the period') + '. R = reported by the source; the YTD is compared only when it runs to ' + (tMonth ? PC.monthLabel(tMonth) : 'Taranis\'s month') + '. N/A: hover for the reason; a missing figure is never 0.')));

    // the cumulative line and the months side by side
    const grid = h('div', { class: 'pws-grid' });
    if (win) {
      const ld = PC.manyLinesData({ from: win.from, to: win.to, ids: [fund.id], universeIds: peers.map(p => p.id), getSeries, nameOf: (id) => (id === fund.id ? fund.name : id) });
      const res = PC.manyLinesChart({ periods: ld.periods, peers: [], highlight: ld.highlight, median: ld.median, taranis: ld.taranis, title: 'Cumulative return, ' + PC.spanOf(win), asOf: PC.monthLabel(win.to),
        emptyText: 'No line to draw for ' + PC.spanOf(win) + '.' });
      const miss = ld.left.filter(x => x[0] === fund.name).map(x => fund.name + ': ' + x[1]);
      const note = 'Compounded from the stored months (C). Dashed grey: the median of the eligible funds with every month. ' + (miss.length ? 'Not drawn: ' + miss.join('; ') + ' Missing months are never filled.' : '');
      if (A.chartBox) box.appendChild(A.chartBox('Cumulative return', res, note, { asAt: PC.monthLabel(win.to), source: 'Stored monthly returns', taranis: true }));   // full width
      const mt = monthsTable(getSeries('taranis'), getSeries(fund.id), win);
      const pct = (v) => (isNum(v) ? h('span', { class: v < 0 ? 'neg' : null }, PC.fmtPct(v, 2)) : na('No figure stored for this month'));
      const tbl = h('table', { class: 'pws-tbl' }, h('caption', { class: 'pcm-sr' }, 'Monthly returns, Taranis and ' + fund.name),
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Month'), h('th', { scope: 'col' }, 'Taranis'), h('th', { scope: 'col' }, 'Fund'), h('th', { scope: 'col' }, 'Difference'))),
        h('tbody', null, mt.map(m => h('tr', null, h('th', { scope: 'row' }, PC.monthLabel(m.period)), h('td', null, pct(m.t)), h('td', null, pct(m.f)),
          h('td', null, isNum(m.diff) ? h('span', { class: m.diff > 0 ? 'pws-d behind' : m.diff < 0 ? 'pws-d ahead' : 'pws-d' }, PC.fmtDiff('nov', m.diff).slice(1, -1)) : na('A month is missing'))))));
      const have = mt.filter(m => isNum(m.f)).length;
      grid.appendChild(h('div', { class: 'card' }, h('div', { class: 'pws-h' }, h('h3', null, 'Monthly returns'), h('span', { class: 'pws-sub' }, 'Fund: ' + have + ' of ' + mt.length + ' months stored')),
        A.scrollTable ? A.scrollTable(tbl) : tbl, h('p', { class: 'pws-note' }, 'As stored, each month on its own; differences in percentage points (the fund minus Taranis). A missing month stays N/A.')));
    }
    // characteristics
    const fa = P.fundAum ? P.fundAum(r) : { value: null };
    const rowsC = [['TMS bucket', '—', fund.bucket || 'Not classified'], ['Strategy', b.approach || b.strategy, sg.raw || sg.group], ['Style', b.style, r.style], ['Geography / region', b.geo, r.geo],
      ['Vehicle', b.veh, r.veh], ['Liquidity', b.liquidity, r.liquidity], ['Manager', b.manager, r.manager], ['Domicile', b.domicile, r.domicile], ['Location', b.location, r.location],
      ['Inception', b.inception, r.inception], ['Gross / net exposure', b.gross_net, r.gross_net], ['Industries', b.industries, r.industries],
      ['Fund AUM', isNum(Trow.aum) ? '$' + PC.fmtAum(Trow.aum) : null, isNum(fa.value) ? '$' + PC.fmtAum(fa.value) + (fa.source ? ' (' + fa.source + ')' : '') : (fa.why || null)],
      ['YTD as of', tMonth ? PC.monthLabel(tMonth) : null, r.ytd_as_of], ['Data as of', b.as_of || (c.D && c.D.bench ? c.D.bench.period : null), r.as_of]];
    const txt = (v) => (v === null || v === undefined || v === '' ? h('span', { class: 'pws-na', title: 'Not stored in the database' }, 'Not stored') : String(v));
    const ct = h('table', { class: 'pws-tbl' }, h('thead', null, h('tr', null, h('th', { scope: 'col' }, ''), h('th', { scope: 'col' }, 'Taranis'), h('th', { scope: 'col' }, 'Fund'))),
      h('tbody', null, rowsC.map(([k, t, v]) => h('tr', null, h('th', { scope: 'row' }, k), h('td', { class: 'pws-txt' }, txt(t)), h('td', { class: 'pws-txt' }, txt(v))))));
    grid.appendChild(h('div', { class: 'card' }, h('div', { class: 'pws-h' }, h('h3', null, 'Characteristics'), h('span', { class: 'pws-sub' }, 'As stored; nothing filled in')), A.scrollTable ? A.scrollTable(ct) : ct));
    box.appendChild(grid);
  }

  // the detailed comparison table: every eligible fund, Taranis and the median pinned, sortable, the chosen fund marked
  function drawTable(box, c) {
    const { A, PC, Trow, peers, fund, win, tMonth, setF, redraw, specs } = c;
    const P = getCore();
    const cols = specs.filter(s => s.key !== 'sep_nov');
    const val = (r, s) => (s.sameMonth && r.ytdMonth !== tMonth ? null : isNum(r[s.key]) ? Number(r[s.key]) : null);
    const sorted = peers.slice().sort((a, b) => {
      if (ST.sort.key === 'name') return ST.sort.dir * String(a.name).localeCompare(String(b.name));
      const s = cols.find(x => x.key === ST.sort.key) || cols[1], x = val(a, s), y = val(b, s);
      if (x === null || y === null) return x === null && y === null ? String(a.name).localeCompare(String(b.name)) : x === null ? 1 : -1;
      return ST.sort.dir * (x - y) || String(a.name).localeCompare(String(b.name));
    });
    const shown = ST.all ? sorted : sorted.slice(0, 40);
    if (fund && !shown.includes(fund)) shown.unshift(fund);
    const cell = (r, s) => { const v = val(r, s); if (!isNum(v)) return h('td', null, na((r.why && r.why[s.key]) || (s.sameMonth && isNum(r.ytd) ? 'YTD to ' + PC.monthLabel(r.ytdMonth) : 'Not stored')));
      const k = s.period && r.pkind ? r.pkind[s.key] : null;
      return h('td', null, h('span', { class: !s.money && !s.plain && v < 0 ? 'neg' : null }, fmtVal(PC, s, v)), k ? h('small', { class: 'pcm-k' }, k === 'c' ? ' C' : ' R') : null); };
    const head = h('tr', null, h('th', { scope: 'col' }, h('button', { type: 'button', class: 'pws-sort', onclick: () => { ST.sort = { key: 'name', dir: ST.sort.key === 'name' ? -ST.sort.dir : 1 }; redraw(); } }, 'Fund' + (ST.sort.key === 'name' ? (ST.sort.dir > 0 ? ' ▲' : ' ▼') : ''))),
      h('th', { scope: 'col' }, 'Bucket'),
      cols.map(s => h('th', { scope: 'col', 'aria-sort': ST.sort.key === s.key ? (ST.sort.dir > 0 ? 'ascending' : 'descending') : 'none' }, h('button', { type: 'button', class: 'pws-sort', title: 'Sort by ' + s.label,
        onclick: () => { ST.sort = { key: s.key, dir: ST.sort.key === s.key ? -ST.sort.dir : -1 }; redraw(); } }, s.label + (ST.sort.key === s.key ? (ST.sort.dir > 0 ? ' ▲' : ' ▼') : '')))));
    const medRow = h('tr', { class: 'pws-row-m' }, h('td', null, 'Median of the ' + peers.length + ' eligible funds'), h('td', null, ''), cols.map(s => { const m = P.median(peers.map(r => val(r, s))); return h('td', null, isNum(m) ? fmtVal(PC, s, m) : 'N/A'); }));
    const tRow = h('tr', { class: 'pws-row-t' }, h('td', null, 'Taranis'), h('td', null, '—'), cols.map(s => cell(Trow, s)));
    const body = h('tbody', null, tRow, medRow, shown.map(r => h('tr', { class: fund && r.id === fund.id ? 'pws-row-on' : null },
      h('td', { class: 'pws-fund' }, h('button', { type: 'button', class: 'pws-open', title: 'Compare ' + r.name + ' with Taranis', onclick: () => { setF('cf', [r.id]); redraw(); window.scrollTo({ top: 0 }); } }, r.name)),
      h('td', null, A.bucketChip ? A.bucketChip(r.bucket) : r.bucket || 'Not classified'), cols.map(s => cell(r, s)))));
    const tbl = h('table', { class: 'pws-tbl pws-full' }, h('caption', { class: 'pcm-sr' }, 'Every eligible fund with its figures, Taranis and the median first'), h('thead', null, head), body);
    box.appendChild(h('div', { class: 'card' }, h('div', { class: 'pws-h' }, h('h3', null, 'Detailed comparison: every eligible fund'),
      h('span', { class: 'pws-sub' }, shown.length + ' of ' + peers.length + ' shown' + (win ? ' · period ' + PC.spanOf(win) : ''))),
      A.scrollTable ? A.scrollTable(tbl) : tbl,
      peers.length > 40 ? h('button', { type: 'button', class: 'btn btn-sm btn-quiet', id: 'pws-all', onclick: () => { ST.all = !ST.all; redraw(); } }, ST.all ? 'Show the first 40' : 'Show all ' + peers.length) : null,
      h('p', { class: 'pws-note' }, 'From the peers database. Click a fund to compare it with Taranis. Sorting puts missing figures last in both directions; YTD only when it runs to ' + (tMonth ? PC.monthLabel(tMonth) : 'Taranis\'s month') + '.')));
  }

  return { MIN_MONTHS, eligible, kpiSpecs, figures, monthsTable, render, state: ST, CSS };
});
