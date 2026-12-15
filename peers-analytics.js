/* Taranis's Peers: Analytics (15 Dec 2026). The Peers page's "Analytics" tab and the calculated half of "Compare with Taranis".
   It uses the page's own data, filters, fund profiles and comparison list (window.PeersPage.api): nothing here is a separate
   dashboard, and nothing here writes to the database.
   Sections: Distribution (percentiles and quartiles), Risk and return, Drawdowns, Monthly returns (heatmap), Leaderboard,
   Peer universe (AUM and characteristics). Every figure is marked R (reported by the source, with its date and basis) or
   C (calculated here from stored monthly returns, peers-stats.js). A figure that cannot be had is "N/A" with the reason;
   a missing month is never read as 0, and periods are only compared when they are the same (or the difference is said). */
(function () {
  'use strict';
  const P = window.PeersCore, C = window.PeersCharts, S = window.PeersStats;
  if (!window.PeersPage || !P || !C || !S) return;
  const A = window.PeersPage.api;
  const D = () => A.data(), F = () => A.filters();
  const NA = 'N/A';
  const fp = (v, d) => (S.isNum(v) ? P.fmtPct(Number(v), d === undefined ? 1 : d) : NA);
  const fu = (v) => (S.isNum(v) ? (Number(v) * 100).toFixed(1) + '%' : NA);                       // unsigned (volatility)
  const fr = (v) => (S.isNum(v) ? Number(v).toFixed(2) : NA);                                      // ratio (Sharpe)
  const monthName = (p) => A.monthName(p);
  const cnt = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));
  const AV = { rf: 0, sameYtd: true, sort: { k: 'ytd', dir: 'desc' }, leadAll: false, heatAll: false, distKey: 'ytd', univKey: 'ytd', riskMode: null };

  // ---- data -------------------------------------------------------------------------------------------------------------
  const monthsOf = (id) => (id === 'taranis' ? S.series(A.taranis().months) : S.series(D().months && D().months.get(id)));
  function latestMonth() {
    let best = null;
    const T = monthsOf('taranis'); if (T.length) best = T[T.length - 1].period;
    if (D().months) for (const m of D().months.values()) for (const p of m.keys()) if (/^\d{4}-\d{2}$/.test(p) && (!best || p > best)) best = p;
    return best || S.toMonth(D().latest) || (D().bench && D().bench.period) || null;
  }
  function earliestMonth() {
    let e = null;
    const T = monthsOf('taranis'); if (T.length) e = T[0].period;
    if (D().months) for (const m of D().months.values()) for (const p of m.keys()) if (!e || p < e) e = p;
    return e;
  }
  const withMonths = () => D().peers.filter(p => D().months && D().months.has(p.id) && D().months.get(p.id).size);
  function universe() {
    let rows = D().peers.filter(A.passes);
    if ((F().sel || []).includes('1')) { const ids = new Set(F().cmp || []); rows = rows.filter(p => ids.has(p.id)); }
    return rows;
  }
  function periodOf(key, fallback) {
    const latest = latestMonth(), list = S.presets(latest, earliestMonth());
    const want = ((F()[key] || [])[0]) || fallback || 'ytd';
    return list.find(x => x.key === want) || list[0] || null;
  }
  // a fund's statistics over a window (complete windows only)
  function statsOver(id, win, rf) {
    const s = monthsOf(id);
    if (!win) return S.stats([]);
    const w = S.window(s, win.from, win.to);
    if (!w.months.length) return Object.assign(S.stats([]), { missing: w.missing });
    if (!w.complete) { const o = S.stats([]); o.why.all = 'Missing ' + cnt(w.missing.length, 'month') + ' (' + w.missing.slice(0, 3).map(monthName).join(', ') + (w.missing.length > 3 ? '…' : '') + ').'; o.partial = w.months.length; return o; }
    return S.stats(w.months, { rf });
  }
  const T = () => A.taranis();
  const official = () => { const t = T(); return { ytd: t.values.ytd, basis: t.bases.ytd, period: D().bench && D().bench.period }; };

  // ---- small UI parts ----------------------------------------------------------------------------------------------------
  function tag(kind, title) { return el('abbr', { class: 'pa-tag pa-' + kind, title: title || (kind === 'r' ? 'Reported by the source' : 'Calculated here from stored monthly returns') }, kind === 'r' ? 'R' : 'C'); }
  function val(text, kind, title, tone) {
    if (text === NA) return el('span', { class: 'pa-na', title: title || 'Not available' }, NA);
    return el('span', { class: 'pa-v ' + (tone || ''), title: title || null }, text, kind ? tag(kind) : null);
  }
  const toneOf = (v) => (S.isNum(v) ? (Number(v) < 0 ? 'neg' : 'pos') : '');
  function select(label, opts, value, on, id) {
    const s = el('select', { class: 'search', id: id || null, 'aria-label': label });
    for (const [v, t] of opts) s.appendChild(el('option', { value: v }, t));
    s.value = value; s.addEventListener('change', () => on(s.value));
    return el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, label), s);
  }
  function setF(k, v) { A.setFilter(k, v); }

  // shared filters: classification, strategy, AUM range, period, selected funds only (the same filters as the Funds table)
  const AUM_BANDS = [['', 'Any size'], ['0..100', 'Under 100m'], ['100..500', '100m to 500m'], ['500..1000', '500m to 1bn'], ['1000..5000', '1bn to 5bn'], ['5000..', '5bn and more']];
  function filterBar(redraw, o) {
    o = o || {};
    const f = F(), bar = el('div', { class: 'pa-filters', role: 'group', 'aria-label': 'Analytics filters' });
    const chips = el('div', { class: 'pa-chips', role: 'group', 'aria-label': 'Classification' });
    for (const b of ['High', 'Medium', 'Low', 'n/a']) {
      const on = (f.bucket || []).includes(b);
      chips.appendChild(el('button', { type: 'button', class: 'chip' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: () => {
        const cur = new Set(F().bucket || []); on ? cur.delete(b) : cur.add(b); setF('bucket', [...cur]); redraw(); } }, b === 'n/a' ? 'Not classified' : b));
    }
    const styles = [...new Set(D().peers.map(p => p.style).filter(Boolean))].sort();
    const aumNow = f.aum && (S.isNum(f.aum.min) || S.isNum(f.aum.max)) ? (S.isNum(f.aum.min) ? f.aum.min : '') + '..' + (S.isNum(f.aum.max) ? f.aum.max : '') : '';
    bar.append(el('div', { class: 'pa-fgroup' }, el('span', { class: 'find-lab' }, 'Classification'), chips),
      select('Strategy', [['', 'All strategies']].concat(styles.map(s => [s, s])), (f.style || [])[0] || '', (v) => { setF('style', v ? [v] : []); redraw(); }),
      select('AUM', AUM_BANDS, AUM_BANDS.some(b => b[0] === aumNow) ? aumNow : '', (v) => { const [a, b] = v.split('..'); setF('aum', v ? { min: a ? Number(a) : null, max: b ? Number(b) : null } : { min: null, max: null }); redraw(); }));
    if (o.period !== false) {
      const list = S.presets(latestMonth(), earliestMonth());
      if (list.length) bar.appendChild(select('Period', list.map(p => [p.key, p.label + ' (' + monthName(p.from) + ' to ' + monthName(p.to) + ')']), (periodOf('per') || {}).key, (v) => { setF('per', [v]); redraw(); }));
    }
    const nSel = (f.cmp || []).length, selOn = (f.sel || []).includes('1');
    const cb = el('input', { type: 'checkbox', id: 'pa-sel' }); cb.checked = selOn; if (!nSel) cb.disabled = true;
    cb.addEventListener('change', () => { setF('sel', cb.checked ? ['1'] : []); redraw(); });
    bar.appendChild(el('label', { class: 'pa-check', for: 'pa-sel' }, cb, ' Selected funds only (' + nSel + ')'));
    const n = universe().length;
    bar.appendChild(el('div', { class: 'pa-count', role: 'status' }, cnt(n, 'fund') + ' of ' + D().peers.length,
      (f.bucket || []).length || (f.style || []).length || aumNow || selOn ? el('button', { type: 'button', class: 'btn btn-sm btn-quiet', onclick: () => { setF('bucket', []); setF('style', []); setF('aum', { min: null, max: null }); setF('sel', []); redraw(); } }, 'Clear filters') : null));
    return bar;
  }
  // the comparison list, shown wherever funds can be added to it
  function selection() {
    const ids = F().cmp || [];
    const box = el('div', { class: 'pa-selection' }, el('span', { class: 'find-lab' }, 'In the Taranis comparison: '));
    if (!ids.length) box.appendChild(el('span', { class: 'pz-muted' }, 'none yet. Add funds with "+ Compare" in the leaderboard, or from a fund profile.'));
    ids.forEach((id) => { const p = D().byId.get(id); if (p) box.appendChild(el('span', { class: 'pz-cmp-chip' }, p.name, el('button', { type: 'button', class: 'pz-x', 'aria-label': 'Remove ' + p.name + ' from the comparison', onclick: () => { setF('cmp', ids.filter(x => x !== id)); redraw(); } }, '×'))); });
    if (ids.length) box.appendChild(el('button', { type: 'button', class: 'btn btn-sm', onclick: () => A.openTab('compare') }, 'Open the comparison'));
    return box;
  }
  function addToCompare(id) {
    const ids = F().cmp || [];
    if (ids.includes(id)) return;
    if (ids.length >= A.CMP_MAX()) { toast('The comparison holds ' + A.CMP_MAX() + ' funds: remove one first.'); return; }
    setF('cmp', ids.concat(id)); toast('Added to the Taranis comparison.');
  }
  let redraw = () => {};

  // ---- methodology and coverage ------------------------------------------------------------------------------------------
  function methodology() {
    const all = D().peers, wm = withMonths(), Tm = monthsOf('taranis'), o = official();
    const n = (k) => all.filter(p => S.isNum(p[k])).length;
    const ytdPeriods = new Map(); for (const p of all) if (S.isNum(p.ytd)) { const m = S.figurePeriod(p, 'ytd') || 'no date'; ytdPeriods.set(m, (ytdPeriods.get(m) || 0) + 1); }
    const cover = el('div', { class: 'pa-cover' },
      el('div', null, el('b', null, 'Taranis'), ': ', Tm.length ? cnt(Tm.length, 'monthly return') + ' stored (' + monthName(Tm[0].period) + ' to ' + monthName(Tm[Tm.length - 1].period) + ')' : 'no monthly returns stored yet', '; official YTD ', el('b', null, fp(o.ytd, 2)), o.basis ? ' (' + o.basis + ')' : ''),
      el('div', null, el('b', null, 'Peers with monthly returns'), ': ' + wm.length + ' of ' + all.length + (wm.length ? '' : '. Cumulative curves, volatility, Sharpe, drawdown paths and the heatmap fill in as monthly returns are imported (Import tab).')),
      el('div', null, el('b', null, 'Reported figures'), ': November ' + n('nov') + ', Sep–Nov ' + n('sep_nov') + ', YTD ' + n('ytd') + ', 2025 ' + n('r2025') + ', 3Y annualised ' + n('ann3y') + ', max drawdown ' + n('max_dd') + ', 1 year ' + n('return_1y') + ', since inception ' + n('since_inception') + ', volatility ' + n('vol_ann') + ' of ' + all.length + '.'),
      el('div', null, el('b', null, 'YTD reporting dates'), ': ' + [...ytdPeriods.entries()].sort((a, b) => String(b[0]).localeCompare(String(a[0]))).map(([m, c]) => (m === 'no date' ? 'no date' : monthName(m)) + ' ' + c).join(' · ') + '. Latest data: ' + (latestMonth() ? monthName(latestMonth()) : NA) + '.'));
    const how = el('details', { class: 'pa-how' }, el('summary', null, 'How figures are calculated'),
      el('ul', null,
        el('li', null, tag('r'), ' Reported: the figure as the source gives it (With Intelligence, the fund\'s own documents), with its date and basis. ', tag('c'), ' Calculated here, only from stored monthly returns.'),
        el('li', null, 'Cumulative returns compound the months: (1 + r₁)(1 + r₂)… − 1. Returns are never added up. A missing month is never read as 0: a fund with a gap in the period shows N/A for it.'),
        el('li', null, 'Annualised return: (1 + total)^(12 / months) − 1, from 12 months on. Shorter periods are shown as the return over the period, never annualised.'),
        el('li', null, 'Volatility: standard deviation of monthly returns × √12, from 6 months on (6 to 11 months flagged "short history"). Sharpe ratio: (annualised mean monthly return − risk-free rate) ÷ volatility, from 12 months on; the risk-free rate is the one set in the comparison (0% unless changed).'),
        el('li', null, 'Drawdown: the fall of the compounded value from its highest point so far. Duration: months from the peak to the lowest point; recovery: months from the lowest point back to the peak.'),
        el('li', null, 'Percentiles interpolate between ranked values. The percentile of 100 is the best: highest return, smallest drawdown, lowest volatility. Quartile 1 is the top quarter.'),
        el('li', null, 'Same period: funds are compared over the same months. Reported YTD figures run to different months; "Same reporting month as Taranis" keeps only those to the same month. Reported drawdowns and 3-year figures cover each fund\'s own period: compare them with care.'),
        el('li', null, 'Taranis\'s official YTD (' + fp(o.ytd, 2) + ') is the stated figure. The monthly returns are shown as given and are never adjusted to match it; their compounded total can differ by rounding.'),
        el('li', null, 'Gross / net of fees: not stored for the peers (the "Gross / net" field describes exposure). Treat reported returns as the source states them.')));
    return el('section', { class: 'card pa-meta' }, cover, how);
  }

  // ---- 1. Distribution ---------------------------------------------------------------------------------------------------
  const MEASURES = [['nov', 'November', true], ['sep_nov', 'Sep–Nov', true], ['ytd', 'YTD', true], ['r2025', '2025', true], ['ann3y', '3Y annualised', true], ['max_dd', 'Max drawdown', true]];
  function distribution(host) {
    const rows = universe(), t = T(), tv = t.values, o = official(), refMonth = S.toMonth(o.period);
    const win = periodOf('per');
    const box = [], table = el('tbody');
    const addRow = (key, label, items, taranisV, kind, tagText, taranisNote, fmt, hib) => {
      const summary = S.summary(items.map(x => x.v));
      const st = S.standing(taranisV, items.map(x => x.v), hib);
      box.push({ key, label, summary, points: items, taranis: taranisV, standing: st, tag: tagText, taranisNote, fmt });
      table.appendChild(el('tr', null, el('th', { scope: 'row' }, label, ' ', tag(kind)),
        el('td', { class: 'num' }, summary ? String(summary.n) : '0'),
        ...['p5', 'p25', 'p50', 'p75', 'p95'].map(k => el('td', { class: 'num ' + (fmt === 'u' ? '' : toneOf(summary && summary[k])) }, summary ? (fmt === 'u' ? fu(summary[k]) : fp(summary[k])) : NA)),
        el('td', { class: 'num pa-t' }, S.isNum(taranisV) ? (fmt === 'u' ? fu(taranisV) : fp(taranisV, 2)) : el('span', { class: 'pa-na', title: taranisNote || '' }, NA)),
        el('td', { class: 'num' }, st ? st.percentile + 'th' : NA), el('td', { class: 'num' }, st ? 'Q' + st.quartile : NA),
        el('td', { class: 'pz-muted' }, tagText || '')));
    };
    for (const [k, label] of MEASURES) {
      let items = rows.filter(p => S.isNum(p[k])), note = '';
      if (k === 'ytd' && AV.sameYtd && refMonth) { const before = items.length; items = items.filter(p => S.figurePeriod(p, 'ytd') === refMonth); note = 'to ' + monthName(refMonth) + (before - items.length ? '; ' + (before - items.length) + ' other months left out' : ''); }
      if (k === 'max_dd') note = 'each fund\'s own period';
      if (k === 'ann3y') note = 'to each fund\'s date';
      const tvK = k === 'max_dd' ? null : tv[k];
      addRow(k, label, items.map(p => ({ id: p.id, label: p.name, v: Number(p[k]) })), tvK, 'r', note,
        k === 'max_dd' ? 'Not ranked: other periods' : 'Taranis has no ' + label + ' figure.', null, true);
    }
    // calculated over the chosen period, from monthly returns
    if (win) {
      const items = rows.map(p => ({ p, s: statsOver(p.id, win) })).filter(x => S.isNum(x.s.total)).map(x => ({ id: x.p.id, label: x.p.name, v: x.s.total }));
      const ts = statsOver('taranis', win);
      addRow('per', 'Period return', items, ts.total, 'c', monthName(win.from) + ' to ' + monthName(win.to) + ', compounded', ts.why.all || 'No Taranis months for this period.', null, true);
      const vols = rows.map(p => ({ p, s: statsOver(p.id, win) })).filter(x => S.isNum(x.s.vol)).map(x => ({ id: x.p.id, label: x.p.name, v: x.s.vol }));
      addRow('vol', 'Volatility', vols, ts.vol, 'c', monthName(win.from) + ' to ' + monthName(win.to) + '; lower is better', ts.why.vol || ts.why.all, 'u', false);
    }
    const ctl = el('div', { class: 'pa-ctl' });
    const same = el('input', { type: 'checkbox', id: 'pa-same' }); same.checked = AV.sameYtd; same.addEventListener('change', () => { AV.sameYtd = same.checked; redraw(); });
    ctl.appendChild(el('label', { class: 'pa-check', for: 'pa-same' }, same, ' YTD: same reporting month as Taranis only (' + (refMonth ? monthName(refMonth) : NA) + ')'));
    host.append(ctl, A.chartBox('Distribution', C.boxWhisker({ rows: box, title: 'Where Taranis stands in the ' + rows.length + ' filtered peers', asOf: latestMonth() ? monthName(latestMonth()) : '' }),
      'Whiskers: 5th to 95th percentile; box: 25th to 75th; line: median. Rows with no peer figure are left out. Click a dot to open the fund.'),
      el('div', { class: 'pz-scroll' }, el('table', { class: 'pz-table pa-table' }, el('thead', null, el('tr', null, ['Measure', 'Peers', '5th', '25th', 'Median', '75th', '95th', 'Taranis', 'Percentile', 'Quartile', 'Basis'].map((h, i) => el('th', { scope: 'col', class: i && i < 10 ? 'num' : null }, h)))), table)));
    // ranking for one measure (the earlier Charts tab's ranking, kept)
    const k = AV.distKey, items = rows.filter(p => S.isNum(p[k]) && (k !== 'ytd' || !AV.sameYtd || !refMonth || S.figurePeriod(p, 'ytd') === refMonth));
    const r = P.rankAmong(k === 'max_dd' ? null : tv[k], items.map(p => p[k]));
    host.append(el('h3', { class: 'pz-h3' }, 'Ranking'), el('div', { class: 'pa-ctl' }, select('Measure', MEASURES.map(m => [m[0], m[1]]), k, (v) => { AV.distKey = v; redraw(); })),
      el('div', { class: 'pz-charts' },
        A.chartBox('Ranking', C.rankedBars({ rows: items, valueKey: k, labelKey: 'name', idKey: 'id', limit: 12, taranis: k !== 'max_dd' && S.isNum(tv[k]) ? { label: 'Taranis', value: tv[k] } : null,
          median: P.median(items.map(p => p[k])), title: MEASURES.find(m => m[0] === k)[1] + ': best and worst of the filtered peers', xLabel: 'Return (%)' }),
          r ? 'Taranis ranks ' + r.rank + ' of ' + r.of + '.' : 'Taranis is not ranked on this measure.'),
        A.chartBox('Histogram', C.histogram({ values: items.map(p => p[k]), taranis: k === 'max_dd' ? null : tv[k], title: MEASURES.find(m => m[0] === k)[1] + ': how the peers spread', xLabel: 'Return (%)' }))));
  }

  // ---- 2. Risk and return ------------------------------------------------------------------------------------------------
  function riskReturn(host) {
    const rows = universe(), win = periodOf('per');
    const calc = win ? rows.map(p => ({ p, s: statsOver(p.id, win) })).filter(x => S.isNum(x.s.vol) && S.isNum(x.s.total)) : [];
    const ts = win ? statsOver('taranis', win) : S.stats([]);
    const annual = win && S.monthsBetween(win.from, win.to).length >= S.MIN_ANN;
    const mode = AV.riskMode || (calc.length >= 2 ? 'calc' : 'reported');
    host.appendChild(el('div', { class: 'pa-ctl' }, select('Show', [['calc', 'Volatility vs return (calculated, same period)'], ['reported', 'Max drawdown vs 3Y annualised return (reported)']], mode, (v) => { AV.riskMode = v; redraw(); })));
    if (mode === 'calc') {
      if (calc.length < 2) host.appendChild(el('div', { class: 'card pa-empty', role: 'note' }, el('b', null, 'Not enough monthly returns for this chart. '),
        'It needs at least two funds with every month of ' + (win ? win.label.toLowerCase() + ' (' + monthName(win.from) + ' to ' + monthName(win.to) + ')' : 'the period') + ' stored. Now: ' + calc.length + ' of ' + rows.length + ' filtered peers'
        + (S.isNum(ts.vol) ? ', and Taranis' : '') + '. No peer has a reported volatility either (0 of ' + D().peers.length + '). Import monthly returns in the Import tab, or show the reported view above.'));
      const pts = calc.map(x => ({ id: x.p.id, name: x.p.name, bucket: x.p.bucket, x: x.s.vol, y: annual ? x.s.annReturn : x.s.total, rr: x.s.vol > 0 ? (annual ? x.s.annReturn : x.s.total) / x.s.vol : null }));
      host.appendChild(A.chartBox('Risk and return', C.scatter({ rows: pts, xKey: 'x', yKey: 'y', idKey: 'id', labelKey: 'name', colorKey: 'bucket', xFmt: 'u',
        taranis: S.isNum(ts.vol) ? { label: 'Taranis', x: ts.vol, y: annual ? ts.annReturn : ts.total } : null,
        title: 'Volatility vs ' + (annual ? 'annualised return' : 'return') + ', ' + (win ? monthName(win.from) + ' to ' + monthName(win.to) : ''), xLabel: 'Annualised volatility (%)', yLabel: (annual ? 'Annualised return' : 'Return over the period') + ' (%)' }),
        'Calculated from monthly returns over the same months for every fund. ' + (S.isNum(ts.vol) ? (ts.shortHistory ? 'Taranis: from ' + ts.months + ' months, a short history. ' : '') : 'Taranis: ' + (ts.why.vol || ts.why.all || 'no figure') + ' ') + 'Up and to the left is better. Click a point to open the fund.'));
      const best = pts.filter(x => S.isNum(x.rr)).sort((a, b) => b.rr - a.rr).slice(0, 8);
      if (best.length) host.appendChild(el('div', { class: 'card pa-card' }, el('h3', { class: 'pz-h3 pz-h3-0' }, 'Most return per unit of volatility'),
        el('table', { class: 'pz-table pz-mini' }, el('thead', null, el('tr', null, ['Fund', annual ? 'Annualised return' : 'Return', 'Volatility', 'Return ÷ volatility', ''].map((h, i) => el('th', { scope: 'col', class: i && i < 4 ? 'num' : null }, h)))),
          el('tbody', null, best.map(x => el('tr', null, el('th', { scope: 'row' }, el('button', { class: 'pz-open', type: 'button', onclick: () => A.openDrawer(x.id) }, x.name)),
            el('td', { class: 'num ' + toneOf(x.y) }, fp(x.y)), el('td', { class: 'num' }, fu(x.x)), el('td', { class: 'num' }, fr(x.rr)),
            el('td', null, el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => { addToCompare(x.id); redraw(); } }, '+ Compare'))))))));
    } else {
      const pts = rows.filter(p => S.isNum(p.ann3y) && S.isNum(p.max_dd)).map(p => ({ id: p.id, name: p.name, bucket: p.bucket, x: Math.abs(Number(p.max_dd)), y: Number(p.ann3y) }));
      host.appendChild(A.chartBox('Drawdown and return', C.scatter({ rows: pts, xKey: 'x', yKey: 'y', idKey: 'id', labelKey: 'name', colorKey: 'bucket', xFmt: 'u',
        title: 'Max drawdown vs 3Y annualised return (reported)', xLabel: 'Max drawdown, depth (%)', yLabel: '3Y annualised return (%)' }),
        pts.length + ' of ' + rows.length + ' filtered peers report both. Reported figures: each fund\'s drawdown covers its own period (see its basis), so this is indicative. Taranis has no 3-year figure, so it is not plotted. Up and to the left is better.'));
    }
  }

  // ---- 3. Drawdowns ------------------------------------------------------------------------------------------------------
  function drawdownView(host) {
    const win = periodOf('per'), chosen = (F().cmp || []).map(id => D().byId.get(id)).filter(Boolean);
    let funds = chosen.length ? chosen : universe().filter(p => statsOver(p.id, win).total !== null).slice(0, 6);
    const list = [{ id: 'taranis', name: 'Taranis', taranis: true }].concat(funds.map(p => ({ id: p.id, name: p.name, p })));
    const st = list.map(f => Object.assign(f, { s: statsOver(f.id, win) }));
    host.appendChild(el('p', { class: 'pz-muted' }, chosen.length ? 'Taranis and the ' + cnt(chosen.length, 'fund') + ' in the comparison.' : 'Taranis and up to six filtered peers with monthly returns for the period. Choose funds for the comparison to see those instead.'));
    const periods = win ? S.monthsBetween(win.from, win.to) : [];
    host.appendChild(A.chartBox('Drawdowns', C.lines({ periods, area: true, series: st.filter(f => f.s.ddPath).map(f => ({ id: f.id, label: f.name, taranis: f.taranis, points: f.s.ddPath })),
      title: 'Drawdown from the previous high, ' + (win ? monthName(win.from) + ' to ' + monthName(win.to) : ''), yLabel: 'Drawdown (%)',
      emptyText: 'No fund has every month of this period stored' }), 'Calculated from monthly returns: the compounded value\'s fall from its highest point so far in the period. 0% = at a new high.'));
    const tb = el('tbody');
    for (const f of st) {
      const s = f.s, why = s.why.all || '';
      const rep = f.p && S.isNum(f.p.max_dd) ? val(fp(f.p.max_dd), 'r', 'Reported' + (f.p.ytd_basis ? ': ' + f.p.ytd_basis : '') + (f.p.as_of ? ', as of ' + f.p.as_of : ''), 'neg') : val(NA, null, f.taranis ? 'See the calculated figure' : 'Not reported');
      tb.appendChild(el('tr', { class: f.taranis ? 'pa-row-t' : null },
        el('th', { scope: 'row' }, f.taranis ? el('b', null, 'Taranis') : el('button', { class: 'pz-open', type: 'button', onclick: () => A.openDrawer(f.id) }, f.name)),
        el('td', { class: 'num' }, S.isNum(s.maxDD) ? val(fp(s.maxDD), 'c', null, 'neg') : val(NA, null, why)),
        el('td', null, s.ddTrough ? monthName(s.ddPeak) + ' → ' + monthName(s.ddTrough) : (S.isNum(s.maxDD) ? 'No fall' : NA)),
        el('td', { class: 'num' }, S.isNum(s.ddDuration) ? cnt(s.ddDuration, 'month') : NA),
        el('td', { class: 'num' }, s.ddRecovered ? cnt(s.ddRecovery, 'month') + ' (' + monthName(s.ddRecovered) + ')' : s.ddTrough ? el('span', { class: 'pa-warn' }, 'Not recovered (' + cnt(s.ddUnderwater, 'month') + ' under water)') : NA),
        el('td', { class: 'num ' + toneOf(s.currentDD) }, S.isNum(s.currentDD) ? fp(s.currentDD) : NA),
        el('td', { class: 'num' }, rep),
        el('td', { class: 'num' }, s.months ? String(s.months) : (s.partial ? s.partial + ' (gaps)' : '0'))));
    }
    host.appendChild(el('div', { class: 'pz-scroll' }, el('table', { class: 'pz-table pa-table' }, el('thead', null, el('tr', null,
      ['Fund', 'Max drawdown', 'Peak → low', 'Duration', 'Recovery', 'Current', 'Reported max DD', 'Months'].map((h, i) => el('th', { scope: 'col', class: i && i !== 2 ? 'num' : null }, h)))), tb)));
  }

  // ---- 4. Monthly heatmap ------------------------------------------------------------------------------------------------
  function heatRows(ids, win) {
    const periods = S.monthsBetween(win.from, win.to), years = [...new Set(periods.map(p => p.slice(0, 4)))];
    return ids.map(id => {
      const s = monthsOf(id), p = id === 'taranis' ? null : D().byId.get(id);
      const cal = S.calendarYears(s).map(y => {
        if (!y.complete && p && y.year === '2025' && S.isNum(p.r2025)) return { year: y.year, value: Number(p.r2025), reported: true, complete: true, months: y.months };
        return y;
      });
      if (p && S.isNum(p.r2025) && !cal.some(y => y.year === '2025')) cal.push({ year: '2025', value: Number(p.r2025), reported: true, complete: true, months: 0 });
      const w = S.window(s, win.from, win.to), tot = w.complete ? S.compound(w.months.map(m => m.value)) : null;
      return { id, label: id === 'taranis' ? 'Taranis' : (p ? p.name : id), taranis: id === 'taranis', cells: new Map(s.map(m => [m.period, m.value])), years: cal, total: tot, have: w.months.length };
    }).filter(r => r.taranis || r.have).map(r => r);
  }
  function heatmapView(host) {
    const win = periodOf('per', '12m');
    if (!win) return host.appendChild(empty('No monthly returns stored', 'Import monthly returns in the Import tab.'));
    const pool = universe(), sel = new Set(F().cmp || []);
    const ids = ['taranis'].concat(pool.filter(p => D().months && D().months.has(p.id)).map(p => p.id));
    let rows = heatRows(ids, win);
    const tRow = rows.find(r => r.taranis), others = rows.filter(r => !r.taranis).sort((a, b) => (sel.has(b.id) - sel.has(a.id)) || ((S.isNum(b.total) ? b.total : -9) - (S.isNum(a.total) ? a.total : -9)));
    const cap = 30, shown = AV.heatAll ? others : others.slice(0, cap);
    rows = [tRow].concat(shown);
    const periods = S.monthsBetween(win.from, win.to), years = [...new Set(rows.flatMap(r => r.years.map(y => y.year)))].sort().slice(-3);
    const noMonths = pool.length - others.length;
    host.appendChild(A.chartBox('Monthly returns', C.heatmap({ rows, periods, years, title: 'Monthly returns, ' + monthName(win.from) + ' to ' + monthName(win.to), asOf: monthName(win.to) }),
      'Sorted by the return over the period (funds in the comparison first). ' + (noMonths ? noMonths + ' of the ' + pool.length + ' filtered peers have no monthly returns stored and are not shown. ' : '')
      + 'Year columns: compounded from the months when the year is complete; * = partial year; a reported 2025 figure is used when the months are not stored.'));
    if (others.length > cap) host.appendChild(el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => { AV.heatAll = !AV.heatAll; redraw(); } }, AV.heatAll ? 'Show the first ' + cap : 'Show all ' + others.length + ' funds'));
  }

  // ---- 5. Leaderboard ----------------------------------------------------------------------------------------------------
  // trailing figures for the leaderboard: the latest run of consecutive months, up to 36
  function trailing(id) {
    const run = S.latestRun(monthsOf(id)), last36 = run.slice(-36), last12 = run.slice(-12);
    return { s36: S.stats(last36, { rf: AV.rf }), r12: last12.length === 12 ? S.compound(last12.map(m => m.value)) : null, run };
  }
  const LCOLS = [
    { k: 'ytd', label: 'YTD', hib: true }, { k: 'r1y', label: '1 year', hib: true }, { k: 'r2025', label: '2025', hib: true }, { k: 'ann3y', label: '3Y ann.', hib: true },
    { k: 'si', label: 'Since inception', hib: true }, { k: 'vol', label: 'Volatility', hib: false, u: true }, { k: 'mdd', label: 'Max DD', hib: true }, { k: 'sharpe', label: 'Sharpe', hib: true, ratio: true },
    { k: 'aum', label: 'AUM', hib: true, money: true }];
  function lrow(p, isT) {
    const tr = trailing(isT ? 'taranis' : p.id), s = tr.s36, out = {};
    const b = isT ? T().b : null, o = official();
    const R = (v, title) => (S.isNum(v) ? { v: Number(v), kind: 'r', title } : null), Cc = (v, title) => (S.isNum(v) ? { v: Number(v), kind: 'c', title } : null);
    if (isT) {
      out.ytd = R(o.ytd, 'Official YTD' + (o.basis ? ': ' + o.basis : ''));
      out.r1y = Cc(tr.r12, 'Last 12 months compounded'); out.r2025 = R(b.r2025); out.ann3y = R(b.ann3y);
      out.si = R(b.since_inception, 'Reported since inception');
      out.vol = Cc(s.vol, s.shortHistory ? 'From ' + s.months + ' months: a short history' : 'From ' + s.months + ' months');
      out.mdd = Cc(s.maxDD, s.ddTrough ? monthName(s.ddPeak) + ' to ' + monthName(s.ddTrough) + ', from ' + s.months + ' months' : null);
      out.sharpe = Cc(s.sharpe, 'From ' + s.months + ' months, risk-free ' + (AV.rf * 100).toFixed(1) + '%');
      out.aum = R(T().values.aum, 'As of ' + (b.aum_as_of || NA));
      out._why = { vol: s.why.vol || s.why.all, sharpe: s.why.sharpe || s.why.all, r1y: tr.run.length < 12 ? 'Needs 12 consecutive months (' + tr.run.length + ' stored).' : null };
      return out;
    }
    const asof = (k) => [p.ytd_basis ? 'Basis: ' + p.ytd_basis : null, p.as_of ? 'as of ' + p.as_of : null, p.source_name ? 'source: ' + p.source_name : null].filter(Boolean).join(', ');
    out.ytd = R(p.ytd, 'YTD' + (p.ytd_as_of ? ' to ' + p.ytd_as_of : '') + (asof() ? '. ' + asof() : ''));
    out.r1y = R(p.return_1y, 'Reported 1-year return') || Cc(tr.r12, 'Last 12 months compounded');
    out.r2025 = R(p.r2025, 'Reported 2025 return'); out.ann3y = R(p.ann3y, 'Reported 3-year annualised' + (p.as_of ? ', as of ' + p.as_of : ''));
    out.si = R(p.since_inception, 'Reported since inception' + (p.inception ? ' (' + p.inception + ')' : ''));
    out.vol = R(p.vol_ann, 'Reported annualised volatility') || Cc(s.vol, 'From ' + s.months + ' months');
    out.mdd = R(p.max_dd, 'Reported' + (p.ytd_basis ? ': ' + p.ytd_basis : '')) || Cc(s.maxDD, 'From ' + s.months + ' months');
    out.sharpe = Cc(s.sharpe, 'From ' + s.months + ' months, risk-free ' + (AV.rf * 100).toFixed(1) + '%');
    out.aum = R(A.aumOf(p), A.levelOf(p) ? A.levelOf(p) + '-level AUM' : 'AUM');
    out._why = { vol: s.why.vol || 'No reported volatility and ' + (s.why.all || 'not enough months'), sharpe: s.why.sharpe || s.why.all || 'Needs 12 months', r1y: 'Not reported; needs 12 consecutive months' };
    return out;
  }
  function leaderboard(host) {
    const rows = universe().map(p => ({ p, v: lrow(p, false) })), tRow = { p: null, v: lrow(null, true), taranis: true };
    const col = LCOLS.find(c => c.k === AV.sort.k) || LCOLS[0], dir = AV.sort.dir;
    const key = (r) => (r.v[col.k] ? r.v[col.k].v : null);
    const all = rows.concat([tRow]);
    const ranked = all.filter(r => S.isNum(key(r))).sort((a, b) => (col.hib ? key(b) - key(a) : key(a) - key(b)));
    const rankOf = new Map(ranked.map((r, i) => [r, i + 1]));
    const ordered = ranked.slice(); if (dir === 'asc') ordered.reverse();
    const rest = all.filter(r => !S.isNum(key(r))).sort((a, b) => (a.taranis ? -1 : b.taranis ? 1 : 0) || String(a.p.name).localeCompare(String(b.p.name)));
    const list = ordered.concat(rest), limit = 50;
    const shown = AV.leadAll ? list : list.slice(0, limit).concat(list.slice(limit).filter(r => r.taranis));
    const tr0 = rankOf.get(tRow);
    host.appendChild(el('p', { role: 'status' }, tr0 ? el('span', null, el('b', null, 'Taranis ranks ' + tr0 + ' of ' + ranked.length), ' by ' + col.label + ' (' + (col.hib ? 'higher' : 'lower') + ' is better) among the filtered funds with a figure.')
      : el('span', null, 'Taranis has no ' + col.label + ' figure: ' + ((tRow.v._why || {})[col.k] || 'not reported') + '.')));
    const head = el('tr', null, el('th', { scope: 'col', class: 'num' }, '#'), el('th', { scope: 'col' }, 'Fund'), el('th', { scope: 'col' }, 'Class'),
      LCOLS.map(c => { const on = c.k === col.k;
        return el('th', { scope: 'col', class: 'num', 'aria-sort': on ? (dir === 'desc' ? 'descending' : 'ascending') : 'none' },
          el('button', { type: 'button', class: 'pa-sort' + (on ? ' on' : ''), onclick: () => { AV.sort = { k: c.k, dir: on && dir === 'desc' ? 'asc' : 'desc' }; redraw(); } }, c.label, on ? (dir === 'desc' ? ' ▼' : ' ▲') : '')); }),
      el('th', { scope: 'col' }, ''));
    const tb = el('tbody');
    const inCmp = new Set(F().cmp || []);
    for (const r of shown) {
      const cells = LCOLS.map(c => { const x = r.v[c.k];
        if (!x) return el('td', { class: 'num' }, val(NA, null, (r.v._why || {})[c.k] || 'Not reported'));
        const text = c.money ? P.fmtAumM(x.v) : c.ratio ? fr(x.v) : c.u ? fu(x.v) : fp(x.v);
        return el('td', { class: 'num' }, val(text, x.kind, x.title, c.money || c.ratio || c.u ? '' : toneOf(x.v))); });
      tb.appendChild(el('tr', { class: r.taranis ? 'pa-row-t' : null },
        el('td', { class: 'num' }, rankOf.has(r) ? String(rankOf.get(r)) : '–'),
        el('th', { scope: 'row' }, r.taranis ? el('b', null, 'Taranis') : el('button', { class: 'pz-open', type: 'button', onclick: () => A.openDrawer(r.p.id) }, r.p.name)),
        el('td', null, r.taranis ? '—' : A.bucketChip(r.p.bucket)), cells,
        el('td', null, r.taranis ? null : inCmp.has(r.p.id) ? el('span', { class: 'pz-muted' }, 'In comparison')
          : el('button', { class: 'btn btn-sm btn-quiet', type: 'button', 'aria-label': 'Add ' + r.p.name + ' to the Taranis comparison', onclick: () => { addToCompare(r.p.id); redraw(); } }, '+ Compare'))));
    }
    host.appendChild(el('div', { class: 'pz-scroll' }, el('table', { class: 'pz-table pa-table pa-lead' }, el('thead', null, head), tb)));
    if (list.length > limit) host.appendChild(el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => { AV.leadAll = !AV.leadAll; redraw(); } }, AV.leadAll ? 'Show the first ' + limit : 'Show all ' + list.length + ' funds'));
    host.appendChild(el('p', { class: 'pz-muted' }, 'R = reported by the source (hover for the date and basis); C = calculated here from the latest consecutive monthly returns (up to 36 months). Funds without the figure are listed after the ranked ones. Reported figures run to each fund\'s own date: see Distribution for same-period YTD.'));
  }

  // ---- 6. Peer universe --------------------------------------------------------------------------------------------------
  const sizeOf = (v) => (!S.isNum(v) ? null : v < 100 ? 'Under 100m' : v < 500 ? '100m–500m' : v < 1000 ? '500m–1bn' : v < 5000 ? '1bn–5bn' : '5bn and more');
  function universeView(host) {
    const rows = universe().map(p => Object.assign({}, p, { _aum: A.aumOf(p), _size: sizeOf(A.aumOf(p)) }));
    const tv = T().values, aums = rows.map(p => p._aum).filter(S.isNum), s = S.summary(aums), st = S.standing(tv.aum, aums, true);
    host.appendChild(el('div', { class: 'pa-kpis' },
      [['Funds', String(rows.length)], ['With AUM', aums.length + ' of ' + rows.length], ['Median AUM', s ? P.fmtAumM(s.p50) : NA], ['25th–75th', s ? P.fmtAumM(s.p25) + ' – ' + P.fmtAumM(s.p75) : NA],
        ['Taranis AUM', S.isNum(tv.aum) ? P.fmtAumM(tv.aum) + (T().b.aum_as_of ? ' (' + T().b.aum_as_of + ')' : '') : NA], ['Taranis size', st ? 'larger than ' + st.percentile + '% of peers' : NA]]
        .map(([k, v]) => el('div', { class: 'pz-tile' }, el('div', { class: 'pz-tile-k' }, k), el('div', { class: 'pz-tile-v' }, v)))));
    const k = AV.univKey, label = { ytd: 'YTD', ann3y: '3Y annualised', nov: 'November', r2025: '2025' }[k];
    const chosen = (F().cmp || []).map(id => rows.find(p => p.id === id) || D().byId.get(id)).filter(Boolean).map(p => Object.assign({}, p, { _aum: A.aumOf(p) }));
    const sizeRows = chosen.length ? chosen : rows.filter(p => S.isNum(p._aum)).sort((a, b) => b._aum - a._aum).slice(0, 12);
    host.appendChild(el('div', { class: 'pz-charts' },
      A.chartBox('Size and classification', C.composition({ rows, dimensions: [{ key: '_size', label: 'Size' }, { key: 'bucket', label: 'Class' }, { key: 'style', label: 'Strategy' }, { key: 'peer_model', label: 'Peer model' }, { key: 'veh', label: 'Vehicle' }],
        title: 'The filtered peers by size, classification and strategy' }), 'Hover a segment for its count. n/a = not stored.'),
      A.chartBox('AUM: Taranis and peers', C.rankedBars({ rows: sizeRows, valueKey: '_aum', labelKey: 'name', idKey: 'id', fmt: 'm', taranis: S.isNum(tv.aum) ? { label: 'Taranis', value: tv.aum } : null,
        median: s ? s.p50 : null, title: chosen.length ? 'AUM: Taranis and the funds in the comparison' : 'AUM: Taranis and the 12 largest filtered peers', xLabel: 'AUM (USD m)' }), 'Dashed line: median AUM of the filtered peers. TMS figure where there is one, else With Intelligence.')));
    host.appendChild(el('div', { class: 'pa-ctl' }, select('Performance measure', [['ytd', 'YTD'], ['ann3y', '3Y annualised'], ['nov', 'November'], ['r2025', '2025']], k, (v) => { AV.univKey = v; redraw(); })));
    host.appendChild(el('div', { class: 'pz-charts' },
      A.chartBox('AUM vs performance', C.scatter({ rows, xKey: '_aum', yKey: k, idKey: 'id', labelKey: 'name', colorKey: 'bucket', logX: true, xFmt: 'm',
        taranis: { label: 'Taranis', x: tv.aum, y: tv[k] }, title: 'AUM vs ' + label + ' (log scale)', xLabel: 'AUM (USD m, log scale)', yLabel: label + ' (%)' }), 'Reported figures, each to its own date. Click a point to open the fund.'),
      A.chartBox('Data coverage', C.coverage({ rows, fields: [{ key: 'nov', label: 'November' }, { key: 'ytd', label: 'YTD' }, { key: 'r2025', label: '2025' }, { key: 'ann3y', label: '3Y annualised' },
        { key: 'max_dd', label: 'Max drawdown' }, { key: 'vol_ann', label: 'Volatility' }, { key: '_aum', label: 'AUM' }, { label: 'Monthly returns', test: (p) => !!(D().months && D().months.has(p.id)) }], title: 'What is stored for the filtered peers' }))));
  }

  // ---- the tab -----------------------------------------------------------------------------------------------------------
  const SECTIONS = [['dist', 'Distribution'], ['risk', 'Risk & return'], ['dd', 'Drawdowns'], ['heat', 'Monthly returns'], ['lead', 'Leaderboard'], ['univ', 'Peer universe']];
  function draw(host) {
    const sec = ((F().an || [])[0]) || 'dist';
    redraw = () => { const y = window.scrollY; clear(host); draw(host); window.scrollTo(0, y); };
    host.appendChild(el('div', { class: 'pa-head' }, el('p', { class: 'pz-muted' }, 'Taranis against the peers: where it stands, how it moves, how deep it falls. The filters below are the same as in the Funds table.'),
      el('button', { class: 'btn btn-sm', type: 'button', onclick: () => A.openTab('compare') }, 'Compare Taranis with chosen funds')));
    host.appendChild(methodology());
    host.appendChild(filterBar(redraw, { period: sec !== 'univ' && sec !== 'lead' }));
    host.appendChild(selection());
    const nav = el('div', { class: 'pa-nav', role: 'tablist', 'aria-label': 'Analytics sections' });
    SECTIONS.forEach(([k, label]) => nav.appendChild(el('button', { type: 'button', role: 'tab', class: 'chip' + (k === sec ? ' on' : ''), 'aria-selected': String(k === sec), tabindex: k === sec ? '0' : '-1', 'data-sec': k,
      onclick: () => { setF('an', [k]); redraw(); } }, label)));
    nav.addEventListener('keydown', (e) => { if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return; const i = SECTIONS.findIndex(s => s[0] === sec), j = (i + (e.key === 'ArrowRight' ? 1 : SECTIONS.length - 1)) % SECTIONS.length;
      setF('an', [SECTIONS[j][0]]); redraw(); const b = host.querySelector('.pa-nav [data-sec="' + SECTIONS[j][0] + '"]'); if (b) b.focus(); });
    host.appendChild(nav);
    const body = el('section', { class: 'pa-body', role: 'tabpanel', 'aria-label': SECTIONS.find(s => s[0] === sec)[1] });
    host.appendChild(body);
    try {
      ({ dist: distribution, risk: riskReturn, dd: drawdownView, heat: heatmapView, lead: leaderboard, univ: universeView })[sec](body);
    } catch (e) {
      body.appendChild(el('p', { class: 'pz-warn', role: 'alert' }, 'This view could not be drawn: ' + String((e && e.message) || e)));
    }
  }

  // ---- Compare with Taranis: the calculated part (below the reported table and charts) --------------------------------
  function compareExtras(host, chosen) {
    const latest = latestMonth(), list = S.presets(latest, earliestMonth());
    const ids = ['taranis'].concat(chosen.map(p => p.id));
    const common = S.commonWindow(ids.map(monthsOf));
    const want = ((F().cper || [])[0]) || 'common';
    const win = want === 'common' ? (common ? { key: 'common', label: 'Common period', from: common.from, to: common.to } : null) : list.find(x => x.key === want) || null;
    const sec = el('section', { class: 'card pa-cmp' });
    host.appendChild(sec);
    const opts = [['common', common ? 'Common period of all (' + monthName(common.from) + ' to ' + monthName(common.to) + ')' : 'Common period (none: not every fund has monthly returns)']].concat(list.map(p => [p.key, p.label + ' (' + monthName(p.from) + ' to ' + monthName(p.to) + ')']));
    const rf = el('input', { class: 'search pa-rf', type: 'number', step: '0.1', min: '-5', max: '20', value: String(AV.rf * 100), 'aria-label': 'Risk-free rate for the Sharpe ratio, % a year' });
    rf.addEventListener('change', () => { const v = Number(rf.value); if (Number.isFinite(v)) { AV.rf = v / 100; repaint(); } });
    const out = el('div');
    sec.append(el('h3', { class: 'pz-h3 pz-h3-0' }, 'Calculated from monthly returns'),
      el('p', { class: 'pz-muted' }, 'Compounded over the same months for every fund. The table above shows the reported figures; this part only uses stored monthly returns, so a fund without them shows N/A with the reason.'),
      el('div', { class: 'pa-ctl' }, select('Period', opts, want, (v) => { setF('cper', [v]); repaint(); }),
        el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, 'Risk-free rate (% a year, for Sharpe)'), rf)), out);
    function repaint() {
      clear(out);
      const w2 = ((F().cper || [])[0]) || 'common', wn = w2 === 'common' ? (common ? { from: common.from, to: common.to, label: 'Common period' } : null) : list.find(x => x.key === w2);
      if (!wn) { out.appendChild(empty('No common period', 'Not every fund chosen has monthly returns stored. Choose a fixed period, or import monthly returns for the chosen funds.')); return; }
      const cols = [{ id: 'taranis', name: 'Taranis', taranis: true }].concat(chosen.map((p, i) => ({ id: p.id, name: p.name, colour: C.SERIES[i % C.SERIES.length] })));
      cols.forEach(c => { c.s = statsOver(c.id, wn, AV.rf); });
      const ts = cols[0].s, periods = S.monthsBetween(wn.from, wn.to);
      const lacking = cols.filter(c => !S.isNum(c.s.total));
      if (lacking.length) out.appendChild(el('p', { class: 'pa-warn', role: 'note' }, cnt(lacking.length, 'fund') + ' without every month of ' + monthName(wn.from) + ' to ' + monthName(wn.to) + ': ' + lacking.map(c => c.name + ' (' + (c.s.why.all || 'no months') + ')').join('; ') + '.'));
      const tb = el('tbody');
      const ROWS = [
        ['Months used', (s) => (s.months ? String(s.months) : NA)],
        ['Return over the period', (s) => s.total, 'pct', true], ['Annualised return', (s) => s.annReturn, 'pct', true, 'annReturn'], ['Volatility (annualised)', (s) => s.vol, 'u', false, 'vol'],
        ['Sharpe ratio', (s) => s.sharpe, 'ratio', false, 'sharpe'], ['Max drawdown', (s) => s.maxDD, 'pct', true], ['Drawdown peak → low', (s) => (s.ddTrough ? monthName(s.ddPeak) + ' → ' + monthName(s.ddTrough) : S.isNum(s.maxDD) ? 'No fall' : NA)],
        ['Drawdown duration', (s) => (S.isNum(s.ddDuration) ? cnt(s.ddDuration, 'month') : NA)], ['Recovery', (s) => (s.ddRecovered ? cnt(s.ddRecovery, 'month') : s.ddTrough ? 'Not recovered' : NA)],
        ['Current drawdown', (s) => s.currentDD, 'pct'], ['Best month', (s) => s.best, 'pct'], ['Worst month', (s) => s.worst, 'pct'], ['Positive months', (s) => (S.isNum(s.positive) ? Math.round(s.positive * 100) + '%' : NA)]];
      for (const [label, get, kind, diff, whyKey] of ROWS) {
        tb.appendChild(el('tr', null, el('th', { scope: 'row' }, label), cols.map(c => {
          const v = get(c.s);
          if (!kind) return el('td', { class: 'num' + (c.taranis ? ' pa-t' : '') }, v);
          if (!S.isNum(v)) return el('td', { class: 'num' + (c.taranis ? ' pa-t' : '') }, val(NA, null, c.s.why.all || (whyKey && c.s.why[whyKey]) || 'Not available'));
          const text = kind === 'u' ? fu(v) : kind === 'ratio' ? fr(v) : fp(v, 2);
          const d = diff && !c.taranis && S.isNum(get(ts)) ? (Number(v) - Number(get(ts))) * 100 : null;
          return el('td', { class: 'num' + (c.taranis ? ' pa-t' : '') }, val(text, 'c', whyKey === 'vol' && c.s.shortHistory ? 'From ' + c.s.months + ' months: a short history' : null, kind === 'pct' ? toneOf(v) : ''),
            d === null ? null : el('div', { class: 'pz-diff ' + (d < 0 ? 'neg' : 'pos') }, (Math.abs(d) < 0.05 ? '0.0' : (d > 0 ? '+' : '') + d.toFixed(1)) + ' pts vs Taranis'));
        })));
      }
      out.appendChild(el('div', { class: 'pz-scroll' }, el('table', { class: 'pz-table pz-cmp' }, el('thead', null, el('tr', null, el('th', { scope: 'col' }, monthName(wn.from) + ' to ' + monthName(wn.to)),
        cols.map(c => el('th', { scope: 'col', class: c.taranis ? 'pz-col-t' : null }, el('i', { class: 'pz-dot', style: 'background:' + (c.taranis ? 'var(--pc-taranis,#D97706)' : c.colour) }), c.name)))), tb)));
      const series = (key) => cols.filter(c => c.s[key]).map(c => ({ id: c.id, label: c.name, taranis: c.taranis, colour: c.colour, points: c.s[key] }));
      cols.forEach(c => { if (S.isNum(c.s.total)) c.s.cum = S.cumulative(S.window(monthsOf(c.id), wn.from, wn.to).months); });
      out.appendChild(el('div', { class: 'pz-charts pz-wide' },
        A.chartBox('Cumulative performance', C.lines({ periods, series: series('cum'), title: 'Cumulative return, ' + monthName(wn.from) + ' to ' + monthName(wn.to), yLabel: 'Cumulative return (%)', emptyText: 'No fund has every month of this period stored' }),
          'Compounded month by month from the start of the period. Taranis in amber.'),
        A.chartBox('Drawdowns', C.lines({ periods, area: true, series: series('ddPath'), title: 'Drawdown from the previous high', yLabel: 'Drawdown (%)', emptyText: 'No fund has every month of this period stored' })),
        A.chartBox('Monthly returns', C.heatmap({ rows: heatRows(cols.map(c => c.id), wn), periods, years: [...new Set(periods.map(p => p.slice(0, 4)))], title: 'Monthly returns', asOf: monthName(wn.to) }))));
    }
    repaint();
  }

  // ---- styles ------------------------------------------------------------------------------------------------------------
  if (!document.getElementById('pa-css')) document.head.appendChild(el('style', { id: 'pa-css' },
    '.pa-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:6px}.pa-head p{margin:0}'
    + '.pa-meta{padding:10px 14px;margin-bottom:10px;font-size:12.5px}.pa-cover{display:grid;gap:3px}.pa-how summary{cursor:pointer;margin-top:6px;font-weight:600}.pa-how ul{margin:6px 0 0;padding-left:18px}.pa-how li{margin:3px 0}'
    + '.pa-filters{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:flex-end;margin:6px 0}.pa-fgroup{display:flex;flex-direction:column;gap:4px}.pa-chips{display:flex;gap:4px;flex-wrap:wrap}'
    + '.pa-check{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;min-height:32px}.pa-count{margin-left:auto;font-size:12.5px;color:var(--ink-3,#64748b);display:flex;gap:8px;align-items:center}'
    + '.pa-selection{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0 10px;font-size:12.5px}'
    + '.pa-nav{display:flex;flex-wrap:wrap;gap:6px;border-bottom:1px solid var(--rule,#e2e8f0);padding-bottom:8px;margin-bottom:10px}'
    + '.pa-ctl{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin:6px 0}.pa-tag{font-size:8.5px;font-weight:700;margin-left:3px;padding:0 3px;border-radius:3px;text-decoration:none;vertical-align:1px;border:1px solid currentColor;opacity:.75}'
    + '.pa-r{color:var(--ink-3,#64748b)}.pa-c{color:var(--accent,#0e7490)}.pa-na{color:var(--ink-3,#64748b);font-style:italic;cursor:help;border-bottom:1px dotted currentColor}'
    + '.pa-table td,.pa-table th{white-space:nowrap}.pa-table .pa-t{font-weight:700;color:var(--pc-taranis,#B45309)}.pa-row-t{background:rgba(217,119,6,.09)}.pa-row-t th,.pa-row-t td{font-weight:600}'
    + '.pa-sort{background:none;border:0;padding:0;font:inherit;font-weight:600;color:inherit;cursor:pointer;white-space:nowrap}.pa-sort.on{color:var(--accent,#0e7490)}'
    + '.pa-empty{padding:12px 14px;margin:8px 0;font-size:13px}.pa-card{padding:10px 14px;margin-top:10px}.pa-warn{color:var(--warn,#B45309)}.pa-cmp{padding:12px 14px;margin-top:12px}.pa-rf{width:110px}'
    + '.pa-kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin-bottom:10px}'
    + '.pa-v.neg{color:var(--bad,#b91c1c)}.pa-v.pos{color:var(--good,#15803d)}'
    + '@media (max-width:640px){.pa-count{margin-left:0}.pa-head .btn{width:100%}}'));

  window.PeersAnalytics = { draw, compareExtras, latestMonth };
})();
