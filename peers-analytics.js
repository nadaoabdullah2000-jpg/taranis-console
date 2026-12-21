/* Taranis's Peers: Analytics (15 Dec 2026). The Peers page's "Analytics" tab and the calculated half of "Compare with Taranis".
   It uses the page's own data, filters, fund profiles and comparison list (window.PeersPage.api): nothing here is a separate
   dashboard, and nothing here writes to the database.
   Sections: Distribution (percentiles and quartiles), Risk and return, Drawdowns, Monthly returns (heatmap), Leaderboard,
   Peer universe (characteristics and YTD). Every figure is marked R (reported by the source, with its date and basis) or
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
  const AV = { rf: 0, sameYtd: true, sort: { k: 'ptot', dir: 'desc' }, leadAll: false, heatAll: false, distKey: 'ptot', riskMode: null };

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
  // The Analytics universe (16 Dec 2026): the funds in the chosen categories (and any Funds-table filters), minus the funds the
  // user left out (F().ax). Taranis is the benchmark: it is not a row of D().peers, and a record named like it is kept out too.
  const isTaranisRec = (p) => /^taranis( sa| fund| capital)?$/i.test(String((p && p.name) || '').trim());
  const excluded = () => new Set(F().ax || []);
  // 18 Dec 2026 (Peers integration): A.inUniverse = the Funds filters, each fund once (as the Overview counts it) and the
  // Geography / Strategy groups; the same definition as Compare with Taranis
  const inU = (p) => (A.inUniverse ? A.inUniverse(p) : A.passes(p));
  const inScope = () => D().peers.filter(p => !isTaranisRec(p) && inU(p));
  function universe() {
    const ax = excluded();
    let rows = inScope().filter(p => !ax.has(p.id));
    if ((F().sel || []).includes('1')) { const ids = new Set(F().cmp || []); rows = rows.filter(p => ids.has(p.id)); }
    return rows;
  }
  function bucketCounts() {
    const f = F(), keep = f.bucket, out = { all: 0, High: 0, Medium: 0, Low: 0, 'n/a': 0 };
    f.bucket = [];
    try { for (const p of D().peers) { if (isTaranisRec(p) || !inU(p)) continue; out.all++; const b = p.bucket || 'n/a'; out[b] = (out[b] || 0) + 1; } }
    finally { f.bucket = keep; }
    return out;
  }
  const bucketWords = () => { const b = F().bucket || []; return b.length ? b.map(x => (x === 'n/a' ? 'Not classified' : x)).join(' + ') : 'All peers'; };
  const OTHER_F = [['src', 'source'], ['grp', 'WI group'], ['style', 'style'], ['veh', 'vehicle'], ['geo', 'geography'], ['liq', 'liquidity'], ['badge', 'data quality'], ['issue', 'data issue']];
  function otherFilters() {
    const f = F(), out = OTHER_F.filter(([k]) => (f[k] || []).length).map(([k, w]) => w + ': ' + f[k].join(', '));
    if (f.ytd && (S.isNum(f.ytd.min) || S.isNum(f.ytd.max))) out.push('YTD range');
    return out;
  }
  function periodOf(key, fallback) {
    const latest = latestMonth(), earliest = earliestMonth(), v = F()[key] || [];
    const want = v[0] || fallback || 'ytd';
    if (want === 'custom') { const c = S.customPeriod({ from: v[1], to: v[2] }, latest); return c.period || S.resolvePeriod('ytd', latest, earliest); }
    return S.resolvePeriod(want, latest, earliest) || S.resolvePeriod('ytd', latest, earliest) || S.presets(latest, earliest)[0] || null;
  }
  const spanOf = (w) => (w ? monthName(w.from) + (w.from === w.to ? '' : ' to ' + monthName(w.to)) : NA);
  const pLabel = (p) => (p.key === 'si' ? 'Since the first stored month' : p.label);
  // One fund's figure for the chosen window (16 Dec 2026): calculated from its months when it has every one (C); otherwise a
  // reported figure that covers exactly this window (R): November for 1 month and Sep–Nov for 3 months when the window ends in
  // November, YTD to the same month, a 1-year or 3-year figure to the same month. 'ann' asks for the annualised figure: a 3-year
  // reported figure is annualised, so it is never used as a 3-year total, and a total is never used as an annualised figure.
  function periodFigure(id, win, what) {
    what = what || 'total';
    const st = statsOver(id, win, AV.rf);
    if (!win) return { v: null, st, why: 'No period chosen.' };
    const cv = what === 'ann' ? st.annReturn : st.total;
    // 16 Dec 2026: for YTD to its own month, Taranis's figure is the official YTD (R), as in Compare with Taranis; the
    // compounded months (C) are given in the hover text and never adjusted
    if (id === 'taranis' && what === 'total' && win.key === 'ytd') { const o = official(), ref = S.toMonth(o.period);
      if (win.to === ref && S.isNum(o.ytd)) return { v: Number(o.ytd), kind: 'r', st, title: 'Official YTD to ' + monthName(ref) + (S.isNum(cv) ? '; compounded from the ' + st.months + ' monthly returns: ' + fp(cv) + ' (C)' : '') }; }
    if (S.isNum(cv)) return { v: cv, kind: 'c', st, title: 'Calculated from ' + st.months + ' months, ' + spanOf(win) };
    const annWin = win.months >= 12, why0 = st.why.all || (what === 'ann' ? st.why.annReturn : null) || 'Not enough months.';
    if (what === 'ann' && !annWin) return { v: null, st, why: 'Shorter than 12 months: not annualised.' };
    if (id === 'taranis') {
      const o = official(), ref = S.toMonth(o.period), tv = T().values;
      if (win.to === ref && what === 'total') {
        if (win.key === 'ytd' && S.isNum(o.ytd)) return { v: Number(o.ytd), kind: 'r', st, title: 'Official YTD to ' + monthName(ref) };
        if (/-11$/.test(ref) && win.key === '1m' && S.isNum(tv.nov)) return { v: Number(tv.nov), kind: 'r', st, title: 'Reported November' };
        if (/-11$/.test(ref) && win.key === '3m' && S.isNum(tv.sep_nov)) return { v: Number(tv.sep_nov), kind: 'r', st, title: 'Reported Sep–Nov' };
      }
      return { v: null, st, why: why0 };
    }
    const spec = S.reportedFor(win.key, win.to);
    if (spec && (what === 'ann' ? (spec.annualised || win.key === '1y') : !spec.annualised)) {
      const rv = S.reportedValue(D().byId.get(id), win.key, win.to);
      if (rv && S.isNum(rv.value)) {
        if ((win.key === '1y' || win.key === '3y') && rv.period !== win.to) return { v: null, st, why: 'Reported to ' + (rv.period ? monthName(rv.period) : 'an unknown month') + ', not ' + monthName(win.to) + '.' };
        return { v: Number(rv.value), kind: 'r', st, title: rv.note || 'Reported' };
      }
      return { v: null, st, why: why0 + (rv && rv.why ? ' ' + rv.why + '.' : '') };
    }
    return { v: null, st, why: why0 };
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
  const ord = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th');
  const toneOf = (v) => (S.isNum(v) ? (Number(v) < 0 ? 'neg' : 'pos') : '');
  function select(label, opts, value, on, id) {
    const s = el('select', { class: 'search', id: id || null, 'aria-label': label });
    for (const [v, t] of opts) s.appendChild(el('option', { value: v }, t));
    s.value = value; s.addEventListener('change', () => on(s.value));
    return el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, label), s);
  }
  function setF(k, v) { A.setFilter(k, v); }

  /* Geography and Strategy (18 Dec 2026): the Overview's display groups (PeersOverview.geoGroup / strategyOf), one choice each,
     kept in the URL as ageo / astrat and shared with Compare with Taranis. Each option shows how many funds of the universe
     (every other filter applied) it holds. The stored text is never changed. */
  function groupSelects(redraw, pre) {
    const OV = window.PeersOverview; if (!OV || !A.inUniverse) return [];
    const f = F(), out = [];
    for (const [k, kind, label, all] of [['astrat', 'strat', 'Strategy group', 'All strategies'], ['ageo', 'geo', 'Geography', 'All geographies']]) {
      const keep = f[k]; f[k] = [];
      let pool; try { pool = D().peers.filter(p => !isTaranisRec(p) && A.inUniverse(p)); } finally { f[k] = keep; }
      const opts = OV.facetOptions(pool, kind, keep || []);
      out.push(select(label, [['', all + ' (' + pool.length + ')']].concat(opts.map(o => [o.key, (o.key === OV.NONE ? 'Not stated' : o.label + (o.kind === 'wi' ? ' (WI)' : '')) + ' (' + o.n + ')'])),
        (keep || [])[0] || '', (v) => { setF(k, v ? [v] : []); redraw(); }, pre + '-' + k));
    }
    return out;
  }
  // a fund stored twice is counted once (the Overview's rule): say how many records that leaves out
  function twinsNote() {
    const n = A.twinsLeft ? A.twinsLeft().length : 0;
    return n ? ' (' + cnt(n, 'second record') + ' of the same fund counted once, as in the Overview)' : '';
  }

  // shared filters: classification, style (the peers' "style" field; Stage 4: it was labelled "Strategy"), AUM range, period, selected funds only (the same filters as the Funds table)
  // 17 Dec 2026 (AUM -> YTD): the "Fund AUM" range is replaced by a YTD range, in percent (the Funds tab's YTD range, key "ytd")
  const YTD_RANGES = [['', 'Any YTD'], ['..-10', 'Below −10%'], ['-10..0', '−10% to 0%'], ['0..10', '0% to +10%'], ['10..25', '+10% to +25%'], ['25..', '+25% and more']];
  const AUM_BANDS = YTD_RANGES;   // old name kept for anything reading it
  function filterBar(redraw, o) {
    o = o || {};
    const f = F(), cnts = bucketCounts(), cur = f.bucket || [];
    const bar = el('section', { class: 'card pa-filters', 'aria-label': 'Peer universe' });
    const chips = el('div', { class: 'pa-chips', role: 'group', 'aria-label': 'Peer categories' });
    const chip = (label, n, on, onclick, title) => el('button', { type: 'button', class: 'chip' + (on ? ' on' : ''), 'aria-pressed': String(on), title: title || null, onclick }, label + ' ', el('span', { class: 'pz-n' }, String(n)));
    chips.appendChild(chip('All peers', cnts.all, !cur.length, () => { setF('bucket', []); redraw(); }, 'Every classification'));
    for (const b of ['High', 'Medium', 'Low', 'n/a']) {
      const on = cur.includes(b);
      chips.appendChild(chip(b === 'n/a' ? 'Not classified' : b, cnts[b] || 0, on, () => { const x = new Set(F().bucket || []); on ? x.delete(b) : x.add(b); setF('bucket', [...x]); redraw(); },
        on ? 'Remove ' + b + ' from the universe' : 'Add ' + b + ' to the universe (combine as many as you like)'));
    }
    const styles = [...new Set(D().peers.map(p => p.style).filter(Boolean))].sort();
    const aumNow = f.ytd && (S.isNum(f.ytd.min) || S.isNum(f.ytd.max)) ? (S.isNum(f.ytd.min) ? f.ytd.min : '') + '..' + (S.isNum(f.ytd.max) ? f.ytd.max : '') : '';
    const row2 = el('div', { class: 'pa-frow' },
      select('Style', [['', 'All styles']].concat(styles.map(x => [x, x])), (f.style || [])[0] || '', (v) => { setF('style', v ? [v] : []); redraw(); }, 'pa-style'),
      select('YTD', YTD_RANGES.some(b => b[0] === aumNow) ? YTD_RANGES : YTD_RANGES.concat([[aumNow, 'Custom range (Funds tab)']]), aumNow, (v) => { const [a, b] = v.split('..'); setF('ytd', v ? { min: a ? Number(a) : null, max: b ? Number(b) : null } : { min: null, max: null }); redraw(); }, 'pa-ytd'),
      ...groupSelects(redraw, 'pa'));
    if (o.period !== false && o.periodControl) row2.appendChild(o.periodControl);
    const nSel = (f.cmp || []).length, selOn = (f.sel || []).includes('1');
    const cb = el('input', { type: 'checkbox', id: 'pa-sel' }); cb.checked = selOn; if (!nSel) cb.disabled = true;
    cb.addEventListener('change', () => { setF('sel', cb.checked ? ['1'] : []); redraw(); });
    row2.appendChild(el('label', { class: 'pa-check', for: 'pa-sel' }, cb, ' Only the funds in the comparison (' + nSel + ')'));
    bar.append(el('div', { class: 'pa-fhead' }, el('h3', { class: 'pz-h3 pz-h3-0' }, 'Peer universe'), el('span', { class: 'pz-muted' }, 'Choose the categories, then include or leave out single funds. Every section below uses this universe.')),
      el('div', { class: 'pa-fgroup' }, el('span', { class: 'find-lab' }, 'Categories (combine any)'), chips), row2, picker(redraw));
    const n = universe().length, pool = inScope(), ax = excluded(), nx = pool.filter(p => ax.has(p.id)).length, other = otherFilters();
    const dirty = cur.length || (f.style || []).length || aumNow || selOn || (f.ax || []).length || (f.ageo || []).length || (f.astrat || []).length;
    bar.appendChild(el('p', { class: 'pa-count', role: 'status' }, el('span', null, 'Analysing ', el('b', null, bucketWords()), ': ', el('b', null, cnt(n, 'fund')),
      nx ? ' (' + nx + ' left out by you)' : '', twinsNote(), other.length ? '. Also filtered in the Funds table by ' + other.join('; ') : '', '. Taranis is the benchmark and is never counted as a peer.'),
      dirty ? el('button', { type: 'button', class: 'btn btn-sm btn-quiet', onclick: () => { setF('bucket', []); setF('style', []); setF('ytd', { min: null, max: null }); setF('sel', []); setF('ax', []); setF('ageo', []); setF('astrat', []); redraw(); } }, 'Reset the universe') : null));
    return bar;
  }
  // the fund picker: every fund in the chosen categories, ticked when included (16 Dec 2026)
  function picker(redraw) {
    const ax = excluded(), pool = inScope().slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const inN = pool.filter(p => !ax.has(p.id)).length;
    const d = el('details', { class: 'pa-pick' }); d.open = !!AV.pickOpen; d.addEventListener('toggle', () => { AV.pickOpen = d.open; });
    const q = el('input', { class: 'search', type: 'search', id: 'pa-pick-q', placeholder: 'Search a fund or manager', 'aria-label': 'Search the funds in these categories' }); q.value = AV.pickQ || '';
    const list = el('ul', { class: 'pa-pick-list', id: 'pa-pick-list' }), shownN = el('span', { class: 'pz-muted' });
    const shown = () => { const t = (AV.pickQ || '').toLowerCase(); return t ? pool.filter(p => (p.name + ' ' + (p.manager || '')).toLowerCase().includes(t)) : pool; };
    const fill = () => {
      clear(list); const rows = shown();
      shownN.textContent = rows.length === pool.length ? '' : rows.length + ' shown';
      if (!rows.length) list.appendChild(el('li', { class: 'pz-muted' }, 'No fund matches.'));
      for (const p of rows) {
        const box = el('input', { type: 'checkbox', id: 'pa-x-' + p.id, value: p.id }); box.checked = !ax.has(p.id);
        box.addEventListener('change', () => { const x = excluded(); box.checked ? x.delete(p.id) : x.add(p.id); setF('ax', [...x]); AV.pickScroll = list.scrollTop; redraw(); });
        const has = [S.isNum(p.nov) && 'Nov', S.isNum(p.sep_nov) && 'Sep–Nov', S.isNum(p.ytd) && 'YTD', S.isNum(p.ann3y) && '3Y', S.isNum(p.max_dd) && 'Max DD', D().months && D().months.has(p.id) && 'Monthly'].filter(Boolean);
        list.appendChild(el('li', null, el('label', { for: box.id }, box, el('span', { class: 'pa-pick-n' }, p.name, p.manager ? el('small', null, p.manager) : null), A.bucketChip(p.bucket),
          el('span', { class: 'pa-pick-h', title: 'Figures stored for this fund' }, has.join(' · ') || 'No figures'))));
      }
    };
    q.addEventListener('input', () => { AV.pickQ = q.value; fill(); });
    const setAll = (include) => { const x = excluded(); for (const p of shown()) include ? x.delete(p.id) : x.add(p.id); setF('ax', [...x]); redraw(); };
    d.append(el('summary', null, 'Choose funds: ', el('b', null, inN + ' of ' + pool.length), ' included', pool.length - inN ? ' · ' + (pool.length - inN) + ' left out' : ''),
      el('div', { class: 'pa-pick-bar' }, q, el('button', { type: 'button', class: 'btn btn-sm', onclick: () => setAll(true) }, 'Select all shown'),
        el('button', { type: 'button', class: 'btn btn-sm btn-quiet', onclick: () => setAll(false) }, 'Deselect all shown'), shownN), list);
    fill();
    if (AV.pickScroll) setTimeout(() => { list.scrollTop = AV.pickScroll; }, 0);
    return d;
  }
  // The measurement period, shown at the top of each section; one shared choice (F().per), so switching sections keeps it.
  function periodControl(fallback) {
    const latest = latestMonth(), earliest = earliestMonth(), list = S.presets(latest, earliest), cur = periodOf('per', fallback), raw = F().per || [];
    if (!list.length) return el('p', { class: 'pz-muted' }, 'No month to measure from yet.');
    const isCustom = raw[0] === 'custom';
    const opts = list.map(p => [p.key, pLabel(p) + ' (' + spanOf(p) + ')']).concat([['custom', 'Custom period']]);
    const box = el('div', { class: 'pa-period', role: 'group', 'aria-label': 'Measurement period' },
      select('Measurement period', opts, isCustom ? 'custom' : (cur || {}).key, (v) => { setF('per', v === 'custom' ? ['custom', (cur || list[0]).from, latest] : [v]); redraw(); }, 'pa-per'));
    if (isCustom) {
      const c = S.customPeriod({ from: raw[1], to: raw[2] }, latest);
      const mk = (id, lab, v) => { const i = el('input', { class: 'search', type: 'month', id, value: v || '', min: earliest || '', max: latest || '' }); i.addEventListener('change', () => { const a = document.getElementById('pa-cf').value, b = document.getElementById('pa-ct').value; setF('per', ['custom', a, b]); redraw(); }); return el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, lab), i); };
      box.append(mk('pa-cf', 'From', raw[1]), mk('pa-ct', 'To', raw[2]));
      if (!c.period) box.appendChild(el('p', { class: 'pa-warn', role: 'alert' }, c.why + ' Showing YTD instead.'));
      else if (c.period.clamped) box.appendChild(el('p', { class: 'pz-muted' }, 'The end was moved to ' + monthName(latest) + ', the latest month with returns.'));
    }
    if (cur) {
      const av = S.periodAvailability(universe().map(p => monthsOf(p.id)), cur), tc = S.periodCoverage(monthsOf('taranis'), cur);
      // 18 Dec 2026: the shared coverage note (Compare's): names incomplete histories and offers the window they do cover
      if (window.PeersCompare && window.PeersCompare.coverageNote && S.coverageDetail) {
        box.appendChild(window.PeersCompare.coverageNote({ win: cur, tc, word: 'universe funds', cls: 'pa-pcov', detail: S.coverageDetail(universe().map(p => monthsOf(p.id)), cur),
          onShorter: (to) => { setF('per', ['custom', cur.from, to]); redraw(); } }));
        return box;
      }
      box.appendChild(el('p', { class: 'pa-pcov', role: 'status' }, el('b', null, spanOf(cur)), ' (' + cnt(cur.months, 'month') + '). Monthly data: Taranis ' + tc.have + ' of ' + tc.need
        + ' · universe funds with every month ' + av.complete + ', some ' + av.partial + ', none ' + av.none + '. Funds without every month use a reported figure only when it covers exactly this period; otherwise N/A with the reason.'));
    }
    return box;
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
    // 18 Dec 2026: counted over the analysis universe (the same funds as every section), not over every stored record
    const all = inScope(), allIds = new Set(all.map(p => p.id)), wm = withMonths().filter(p => allIds.has(p.id)), Tm = monthsOf('taranis'), o = official();
    const n = (k) => all.filter(p => S.isNum(p[k])).length;
    const ytdPeriods = new Map(); for (const p of all) if (S.isNum(p.ytd)) { const m = S.figurePeriod(p, 'ytd') || 'no date'; ytdPeriods.set(m, (ytdPeriods.get(m) || 0) + 1); }
    const cover = el('div', { class: 'pa-cover' },
      el('div', null, el('b', null, 'Taranis'), ': ', Tm.length ? cnt(Tm.length, 'monthly return') + ' stored (' + monthName(Tm[0].period) + ' to ' + monthName(Tm[Tm.length - 1].period) + ')' : 'no monthly returns stored yet', '; official YTD ', el('b', null, fp(o.ytd)), o.basis ? ' (' + o.basis + ')' : ''),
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
        el('li', null, 'Taranis\'s official YTD (' + fp(o.ytd) + ') is the stated figure. The monthly returns are shown as given and are never adjusted to match it; their compounded total can differ by rounding.'),
        el('li', null, 'Gross / net of fees: not stored for the peers (the "Gross / net" field describes exposure). Treat reported returns as the source states them.')));
    // 16 Dec 2026: collapsed by default; the one-line summary says what is stored
    return el('details', { class: 'card pa-meta pa-meta-fold' }, el('summary', null, el('b', null, 'Data coverage and method'),
      el('span', { class: 'pz-muted' }, ' · Taranis ' + cnt(Tm.length, 'month') + ', peers with monthly returns ' + wm.length + ' of ' + all.length + ', YTD ' + n('ytd') + ' of ' + all.length)), cover, how);
  }

  /* ---- Buckets compared (21 Dec 2026) ---------------------------------------------------------------------------------------
     November and YTD come first for every row (buckets: the median of their funds; Taranis: reported November and official
     YTD; With Intelligence indices: their reported November and YTD), then Sep–Nov, 2025 and 3Y annualised (medians, R), then
     the figures calculated over the chosen period (C). A row's name is a button that SHOWS that bucket only (every chart and
     table below follows); clicking it again, or "All eligible funds", shows every fund again. Each median shows n under it and
     needs 3 funds. Nothing is estimated. */
  function bucketTable(win) {
    const f = F(), keep = f.bucket, o = official(), ref = S.toMonth(o.period), tv = T().values;
    let pool; f.bucket = []; try { pool = universe(); } finally { f.bucket = keep; }
    const cur = keep || [], ts = win ? statsOver('taranis', win, AV.rf) : null;
    const st = new Map(pool.map(p => [p.id, win ? statsOver(p.id, win, AV.rf) : null]));
    const medOf = (xs) => { const v = xs.filter(S.isNum).map(Number); return { v: v.length >= 3 ? P.median(v) : null, n: v.length }; };
    const groups = [['all', 'All eligible funds', pool]].concat(['High', 'Medium', 'Low', 'n/a'].map(b => [b, b === 'n/a' ? 'Not classified' : b, pool.filter(p => (p.bucket || 'n/a') === b)]));
    const tb = el('tbody');
    const fpOr = (v, d) => (S.isNum(v) ? fp(v, d) : NA);
    const dash = () => el('td', { class: 'num' }, '—');
    const sameYtd = (p) => S.isNum(p.ytd) && (!ref || S.figurePeriod(p, 'ytd') === ref);
    // a reported median cell: value (R), "n = x" under it; fewer than 3 funds: N/A with the count in the hover
    const medCell = (list, k, label, dec) => {
      const m = medOf(list.filter(p => k !== 'ytd' || sameYtd(p)).map(p => p[k]));
      return el('td', { class: 'num ' + toneOf(m.v) }, val(fpOr(m.v, dec), S.isNum(m.v) ? 'r' : null,
        S.isNum(m.v) ? 'Median ' + label + ' of the ' + m.n + ' funds reporting it' : (m.n ? 'Only ' + m.n + ' fund' + (m.n === 1 ? '' : 's') + ' report' + (m.n === 1 ? 's' : '') + ' it: a median needs 3' : 'No fund reports it')),
        el('div', { class: 'pz-muted pa-small' }, 'n = ' + m.n));
    };
    const repCell = (v, title, dec) => el('td', { class: 'num ' + toneOf(v) }, val(fpOr(v, dec), S.isNum(v) ? 'r' : null, S.isNum(v) ? title : 'Not reported'));
    const showOnly = (key) => { const only = cur.length === 1 && cur[0] === key; setF('bucket', key === 'all' || only ? [] : [key]); redraw(); };
    for (const [key, label, list] of groups) {
      const full = list.filter(p => { const x = st.get(p.id); return x && S.isNum(x.total); });
      const tot = full.map(p => st.get(p.id).total);
      const rank = ts && S.isNum(ts.total) && tot.length ? 1 + tot.filter(v => v > ts.total).length : null;
      const on = key === 'all' ? !cur.length : cur.includes(key);
      const tip = key === 'all'
        ? (on ? 'Showing every eligible fund: every filter on this tab except the TMS bucket' : 'Show every eligible fund again (every filter except the TMS bucket)')
        : (on && cur.length === 1 ? 'Showing ' + label + ' only: click again to show every fund' : 'Show ' + label + ' only: every chart and table below follows');
      const name = el('button', { type: 'button', class: 'pa-bk-btn' + (key === 'all' ? ' pa-bk-all' : ''), 'aria-pressed': String(on), title: tip, onclick: () => showOnly(key) },
        key === 'all' ? el('b', null, label) : A.bucketChip(key === 'n/a' ? null : key));
      const mc = (xs) => medOf(xs);
      const mt = mc(tot), mv = mc(full.map(p => st.get(p.id).vol)), md = mc(full.map(p => st.get(p.id).maxDD));
      tb.appendChild(el('tr', { class: on ? 'pa-bk-on' : null },
        el('th', { scope: 'row' }, name), el('td', { class: 'num' }, String(list.length)),
        medCell(list, 'nov', 'November', 2), medCell(list, 'ytd', 'YTD' + (ref ? ' to ' + monthName(ref) : ''), 1),
        medCell(list, 'sep_nov', 'Sep–Nov', 2), medCell(list, 'r2025', '2025 return', 2), medCell(list, 'ann3y', '3Y annualised return', 2),
        el('td', { class: 'num', title: 'Funds with every month of ' + spanOf(win) }, full.length + (list.length ? ' (' + Math.round(100 * full.length / list.length) + '%)' : '')),
        el('td', { class: 'num ' + toneOf(mt.v) }, val(fpOr(mt.v), S.isNum(mt.v) ? 'c' : null, 'Median return over ' + spanOf(win) + ' of the ' + full.length + ' funds with every month')),
        el('td', { class: 'num' }, val(S.isNum(mv.v) ? fu(mv.v) : NA, S.isNum(mv.v) ? 'c' : null)),
        el('td', { class: 'num' }, val(fpOr(md.v), S.isNum(md.v) ? 'c' : null)),
        el('td', { class: 'num' }, rank ? ord(rank) + ' of ' + (tot.length + 1) : NA)));
    }
    tb.appendChild(el('tr', { class: 'pa-row-t' }, el('th', { scope: 'row' }, el('i', { class: 'pz-dot', style: 'background:var(--pc-taranis, #C48500)' }), 'Taranis'), dash(),
      repCell(tv.nov, 'Reported November', 2), repCell(o.ytd, 'Official YTD' + (o.basis ? ': ' + o.basis : ''), 1),
      repCell(tv.sep_nov, 'Reported Sep–Nov', 2), repCell(tv.r2025, 'Reported 2025', 2), repCell(tv.ann3y, 'Reported 3Y annualised', 2), dash(),
      el('td', { class: 'num ' + toneOf(ts && ts.total) }, val(fpOr(ts && ts.total), ts && S.isNum(ts.total) ? 'c' : null)), el('td', { class: 'num' }, val(ts && S.isNum(ts.vol) ? fu(ts.vol) : NA, ts && S.isNum(ts.vol) ? 'c' : null)),
      el('td', { class: 'num' }, val(fpOr(ts && ts.maxDD), ts && S.isNum(ts.maxDD) ? 'c' : null)), dash()));
    const idx = (D().indices || []).filter(x => S.isNum(x.ytd) || S.isNum(x.nov));
    if (idx.length) tb.appendChild(el('tr', { class: 'pa-band' }, el('th', { scope: 'rowgroup', colspan: '12' }, 'With Intelligence indices: reported November and YTD' + (idx[0].as_of ? ', as of ' + monthName(String(idx[0].as_of).slice(0, 7)) : ''))));
    for (const x of idx) {
      const asOf = x.as_of ? monthName(String(x.as_of).slice(0, 7)) : (x.period || '');
      tb.appendChild(el('tr', { class: 'pa-row-idx' }, el('th', { scope: 'row' }, el('i', { class: 'pz-dot', style: 'background:var(--pc-index, #00657B)' }), x.name.replace(/^With Intelligence /, ''), el('small', { class: 'pz-muted' }, ' index')),
        dash(), repCell(x.nov, 'Reported index November' + (asOf ? ' (' + asOf + ')' : ''), 2), repCell(x.ytd, 'Reported index YTD' + (asOf ? ' to ' + asOf : ''), 1),
        dash(), dash(), dash(), dash(), el('td', { class: 'num' }, val(NA, null, 'Indices have no stored monthly returns')), dash(), dash(), dash()));
    }
    const heads = ['TMS bucket', 'Funds', 'November', 'YTD' + (ref ? ' to ' + monthName(ref) : ''), 'Sep–Nov', '2025', '3Y annualised', 'Every month', 'Median return, period', 'Median volatility', 'Median max DD, period', 'Taranis rank, period'];
    const showing = cur.length ? cur.map(b => (b === 'n/a' ? 'Not classified' : b)).join(' and ') + ' only' : 'all eligible funds';
    return el('section', { class: 'card pa-card pa-bk-card' }, el('h3', { class: 'pz-h3 pz-h3-0' }, 'Buckets compared: ' + spanOf(win)),
      el('p', { class: 'pz-muted' }, el('b', null, 'Showing ' + showing + '. '), 'Click High, Medium, Low or Not classified to show that bucket only: every chart and table below follows. Click it again, or "All eligible funds", to show every fund. "All eligible funds" is every fund that passes the other filters on this tab, whatever its bucket.'),
      el('p', { class: 'pz-muted pa-small' }, 'November and YTD come first. Bucket figures are medians of the funds that report them (R, n under each; a median needs 3 funds); YTD counts only figures to Taranis\'s month. Return, volatility and drawdown over the period are calculated (C) from funds with every month. Indices are With Intelligence\'s reported figures.'),
      A.scrollTable(el('table', { class: 'pz-table pa-table pa-bk-table pz-sticky1' }, el('thead', null, el('tr', null, heads.map((h, i) => el('th', { scope: 'col', class: i ? 'num' : null }, h)))), tb)));
  }

  // ---- 0. Taranis vs the selected peers (16 Dec 2026) --------------------------------------------------------------------
  const REP_ROWS = [['nov', 'November'], ['sep_nov', 'Sep–Nov'], ['ytd', 'YTD'], ['r2025', '2025'], ['ann3y', '3Y annualised'], ['max_dd', 'Max drawdown (own period)']];
  function mainView(host) {
    const rows = universe(), win = periodOf('per'), tv = T().values, o = official(), ref = S.toMonth(o.period);
    const chosen = (F().cmp || []).map(id => D().byId.get(id)).filter(Boolean), mode = AV.mode || 'both';
    host.appendChild(periodControl());
    const add = el('input', { class: 'search', type: 'search', id: 'pa-add', placeholder: 'Type a fund name', 'aria-label': 'Add a fund from the universe to the comparison', list: 'pa-add-list' });
    const dl = el('datalist', { id: 'pa-add-list' }, rows.filter(p => !(F().cmp || []).includes(p.id)).map(p => el('option', { value: p.name })));
    add.addEventListener('change', () => { const p = rows.find(x => x.name === add.value); if (p) { addToCompare(p.id); redraw(); } });
    host.appendChild(el('div', { class: 'pa-ctl' },
      select('Compare Taranis with', [['both', 'The chosen funds and the peer median'], ['funds', 'The chosen funds only'], ['median', 'The peer median only']], mode, (v) => { AV.mode = v; redraw(); }),
      el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, 'Add a fund (' + rows.length + ' in the universe)'), add, dl)));
    host.appendChild(selection());
    // calculated from monthly returns, over the same months for every fund
    const periods = win ? S.monthsBetween(win.from, win.to) : [];
    const calc = (id) => { const st = statsOver(id, win, AV.rf); if (win && S.isNum(st.total)) st.cum = S.cumulative(S.window(monthsOf(id), win.from, win.to).months); return st; };
    const ts = calc('taranis'), peerCalc = rows.map(p => ({ p, s: calc(p.id) })).filter(x => S.isNum(x.s.total));
    const med = win && peerCalc.length >= 3 ? S.medianPath(peerCalc.map(x => x.s.cum), periods, 3) : [];
    const chosenCalc = chosen.map((p, i) => ({ p, s: calc(p.id), colour: C.SERIES[i % C.SERIES.length] }));
    const series = [];
    if (ts.cum) series.push({ id: 'taranis', label: 'Taranis', taranis: true, points: ts.cum });
    if (mode !== 'median') chosenCalc.filter(x => x.s.cum).forEach(x => series.push({ id: x.p.id, label: x.p.name, colour: x.colour, points: x.s.cum }));
    if (mode !== 'funds' && med.length) series.push({ id: 'peer-median', label: 'Peer median (' + peerCalc.length + ' funds)', median: true, points: med });
    const tHave = win ? S.window(monthsOf('taranis'), win.from, win.to).months.length : 0;
    const span = win ? monthName(win.from) + (win.from === win.to ? '' : ' to ' + monthName(win.to)) : '';
    host.appendChild(el('div', { class: 'card pa-cover pa-cov2', role: 'note' },
      el('div', null, el('b', null, 'Monthly data, ' + (span || 'no period')), ': Taranis ' + tHave + ' of ' + periods.length + ' months · peers in the universe with every month: ' + peerCalc.length + ' of ' + rows.length
        + (mode !== 'funds' && peerCalc.length < 3 ? ' (the peer median needs at least 3)' : '') + '.'),
      chosenCalc.some(x => !x.s.cum) ? el('div', null, el('b', null, 'Not drawn'), ': ' + chosenCalc.filter(x => !x.s.cum).map(x => x.p.name + ' (' + (x.s.why.all || 'no monthly returns') + ')').join('; ') + '.') : null));
    // 18 Dec 2026 (Peers integration): every universe fund with every month of the period is drawn (thin grey), with the peer
    // median (dashed grey), Taranis (orange) and the funds in the comparison (colours): PeersCompare.manyLinesChart, the chart
    // of Compare with Taranis, so both tabs draw the same lines from the same universe.
    const PCm = window.PeersCompare;
    if (PCm && PCm.manyLinesData && PCm.manyLinesChart && win) {
      const data = PCm.manyLinesData({ from: win.from, to: win.to, ids: mode === 'median' ? [] : chosen.map(p => p.id), universeIds: rows.map(p => p.id),
        getSeries: (id) => (id === 'taranis' ? T().months : (D().months && D().months.get(id)) || []), nameOf: (id) => (D().byId.get(id) || {}).name || id });
      const res = PCm.manyLinesChart({ periods: data.periods, peers: mode === 'funds' ? [] : data.peers, highlight: data.highlight, median: mode === 'funds' ? null : data.median,
        taranis: data.taranis, title: 'Cumulative return, ' + (span || 'no period') + ': Taranis and ' + bucketWords(), asOf: monthName(win.to),
        emptyText: 'Nothing to draw for ' + (span || 'this period') + ': no fund in ' + bucketWords() + ' has every month of the period.' });
      const notDrawn = rows.length - data.peers.length - data.highlight.filter(h => rows.some(p => p.id === h.id)).length;
      host.appendChild(A.chartBox('Cumulative performance', res,
        'Compounded month by month (C). Thin teal: each of the ' + data.peers.length + ' universe funds with every month of ' + span + (mode === 'funds' ? ' (hidden: "chosen funds only")' : '')
        + '; dashed dark line: the peer median; gold: Taranis; colours: the funds in the comparison. ' + (notDrawn > 0 ? notDrawn + ' of the ' + rows.length + ' universe funds are not drawn: a missing month or no monthly returns (see the coverage line above). ' : '')
        + 'Missing months are never filled. Hover a line for the fund and its return; click it to open the fund.'
        + (data.left.length ? ' Not drawn: ' + data.left.map(([n, w]) => n + ' (' + w + ')').slice(0, 6).join('; ') + '.' : '')));
    } else host.appendChild(A.chartBox('Cumulative performance', C.lines({ periods, series, asOf: win ? monthName(win.to) : '', yLabel: 'Cumulative return (%)',
      title: 'Cumulative return: Taranis vs ' + bucketWords() + (span ? ', ' + span : ''), emptyText: 'Not enough monthly returns stored to draw cumulative lines for ' + (span || 'this period') }),
      'Compounded month by month from the start of the period. A line is drawn only for a fund with every month of the period; missing months are never filled. Taranis is gold; the dashed neutral line is the median of the universe funds with every month. Hover a point for the fund, month and return.'));
    host.appendChild(bucketTable(win));
    // the comparison table: reported figures, then figures calculated over the period
    const cols = [{ key: 'taranis', name: 'Taranis', taranis: true, s: ts }, { key: 'median', name: 'Peer median', median: true }].concat(chosenCalc.map(x => ({ key: x.p.id, name: x.p.name, p: x.p, s: x.s, colour: x.colour })));
    const repSame = (p, k) => k !== 'ytd' || !ref || S.figurePeriod(p, 'ytd') === ref;
    const repOf = (c, k) => {
      if (c.taranis) { const v = k === 'max_dd' ? null : k === 'ytd' ? o.ytd : tv[k]; return S.isNum(v) ? { v: Number(v), title: k === 'ytd' ? 'Official YTD' + (o.basis ? ': ' + o.basis : '') : 'Reported' } : null; }
      if (c.median) { const sm = S.summary(rows.filter(p => repSame(p, k)).map(p => p[k])); return sm ? { v: sm.p50, title: 'Median of the ' + sm.n + ' of ' + rows.length + ' universe funds with this figure' + (k === 'ytd' && ref ? ' to ' + monthName(ref) : ''), n: sm.n } : null; }
      if (!S.isNum(c.p[k])) return null;
      const same = repSame(c.p, k);
      return { v: Number(c.p[k]), title: k === 'ytd' ? 'YTD to ' + (S.figurePeriod(c.p, 'ytd') ? monthName(S.figurePeriod(c.p, 'ytd')) : 'an unknown month') : k === 'max_dd' ? 'Reported for the fund\'s own period' : 'Reported', other: !same };
    };
    const calcOf = (c, k) => {
      if (c.median) { const sm = S.summary(peerCalc.map(x => x.s[k])); return sm ? { v: sm.p50, title: 'Median of ' + sm.n + ' funds with every month of ' + span, n: sm.n } : null; }
      return c.s && S.isNum(c.s[k]) ? { v: c.s[k], title: 'From ' + c.s.months + ' months' } : null;
    };
    const tb = el('tbody'), tRep = {}, tCalc = {};
    const cell = (c, x, kind, fmt, base, diff, why, dec) => {   // dec: decimals of a return (2; the YTD row 1, 20 Dec 2026)
      if (!x) return el('td', { class: 'num' + (c.taranis ? ' pa-t' : '') }, val(NA, null, why || 'Not available'));
      const text = fmt === 'u' ? fu(x.v) : fmt === 'ratio' ? fr(x.v) : fp(x.v, dec === undefined ? 2 : dec);
      const d = diff && !c.taranis && base && !x.other ? (x.v - base.v) * 100 : null;
      return el('td', { class: 'num' + (c.taranis ? ' pa-t' : '') }, val(text, kind, x.title, fmt ? '' : toneOf(x.v)), x.n ? el('div', { class: 'pz-muted pa-small' }, 'n = ' + x.n) : null,
        x.other ? el('div', { class: 'pa-small pa-warn' }, 'other period: no difference shown') : null,
        d === null ? null : el('div', { class: 'pz-diff ' + ((fmt === 'u' ? -d : d) < 0 ? 'neg' : 'pos') }, (Math.abs(d) < 0.05 ? '0.0' : (d > 0 ? '+' : '') + d.toFixed(1)) + ' pts vs Taranis'));
    };
    const band = (text) => tb.appendChild(el('tr', { class: 'pa-band' }, el('th', { scope: 'rowgroup', colspan: String(cols.length + 1) }, text)));
    band('Reported by the source (R)');
    for (const [k, label] of REP_ROWS) {
      const base = repOf(cols[0], k);
      tb.appendChild(el('tr', null, el('th', { scope: 'row' }, label, ' ', tag('r')), cols.map(c => cell(c, repOf(c, k), 'r', null, base, k !== 'max_dd', c.taranis && k === 'max_dd' ? 'Taranis\'s drawdown is calculated from its months (below)' : 'Not reported', k === 'ytd' ? 1 : 2))));
    }
    band('Calculated from monthly returns (C), ' + (span || 'no period'));
    for (const [k, label, fmt] of [['total', 'Return over the period'], ['annReturn', 'Annualised return'], ['vol', 'Volatility (annualised)', 'u'], ['maxDD', 'Max drawdown'], ['currentDD', 'Current drawdown'], ['sharpe', 'Sharpe ratio', 'ratio']]) {
      const base = calcOf(cols[0], k);
      tb.appendChild(el('tr', null, el('th', { scope: 'row' }, label, ' ', tag('c')), cols.map(c => cell(c, calcOf(c, k), 'c', fmt, base, k !== 'sharpe', c.median ? 'Fewer than one fund with every month' : (c.s && (c.s.why[k === 'annReturn' ? 'annReturn' : k] || c.s.why.all)) || 'Not available'))));
    }
    host.appendChild(A.scrollTable(el('table', { class: 'pz-table pa-table pa-main' }, el('thead', null, el('tr', null, el('th', { scope: 'col' }, 'Figure'),
      cols.map(c => el('th', { scope: 'col', class: 'num' + (c.taranis ? ' pz-col-t' : '') }, c.colour ? el('i', { class: 'pz-dot', style: 'background:' + c.colour }) : null, c.median ? 'Peer median (' + bucketWords() + ')' : c.name,
        c.p ? el('button', { type: 'button', class: 'pz-x', 'aria-label': 'Remove ' + c.name + ' from the comparison', onclick: () => { setF('cmp', (F().cmp || []).filter(x => x !== c.key)); redraw(); } }, '×') : null)))), tb)));
    host.appendChild(el('p', { class: 'pz-muted' }, 'Differences are in percentage points against Taranis, and only between figures for the same period. Hover a figure for its basis and date.'));
    // reported returns now: Taranis, the chosen funds (or the universe) and the median
    const rk = AV.mainKey || 'nov', pool = chosen.length ? chosen : rows, items = pool.filter(p => S.isNum(p[rk]) && repSame(p, rk));
    const medV = S.summary(rows.filter(p => repSame(p, rk)).map(p => p[rk])), tVal = rk === 'ytd' ? o.ytd : tv[rk], lab = { nov: 'November', sep_nov: 'Sep–Nov', ytd: 'YTD to ' + (ref ? monthName(ref) : NA), r2025: '2025' }[rk];
    host.append(el('h3', { class: 'pz-h3' }, 'Reported returns'), el('p', { class: 'pa-note-fixed' }, 'Each fund\'s reported figure as the source gives it: this chart follows the categories and funds chosen, not the measurement period.'), el('div', { class: 'pa-ctl' }, select('Figure', [['nov', 'November'], ['sep_nov', 'Sep–Nov'], ['ytd', 'YTD (same month as Taranis)'], ['r2025', '2025']], rk, (v) => { AV.mainKey = v; redraw(); })),
      A.chartBox('Reported returns', C.rankedBars({ rows: items, valueKey: rk, labelKey: 'name', idKey: 'id', limit: chosen.length ? 0 : 10, median: medV ? medV.p50 : null,
        taranis: S.isNum(tVal) ? { label: 'Taranis', value: tVal } : null, title: lab + ': Taranis, ' + (chosen.length ? 'the chosen funds' : 'the best and worst of ' + bucketWords()) + ' and the median', xLabel: lab + ' (%)' }),
        items.length + ' of ' + pool.length + (chosen.length ? ' chosen funds' : ' universe funds') + ' report this figure' + (rk === 'ytd' ? ' to the same month as Taranis' : '') + '. Dashed line: median of the ' + (medV ? medV.n : 0) + ' universe funds with it.'));
  }

  // ---- 1. Distribution (17 Dec 2026) -----------------------------------------------------------------------------------
  // One row per measure: "n of N peers", and why the others are left out (no figure / reported to another month / different
  // period). Box and whiskers and percentiles only from MIN_BOX peers up; below that each peer is a labelled dot and Taranis
  // gets its rank. A "Return, <period>" row that has no calculated figure only repeats the reported YTD (or November,
  // Sep–Nov) row, so it is not shown twice. Measures with no peer figure are folded into one line under the chart.
  const MEASURES = [['nov', 'November', true], ['sep_nov', 'Sep–Nov', true], ['ytd', 'YTD', true], ['r2025', '2025', true], ['ann3y', '3Y annualised', true], ['max_dd', 'Max drawdown', true]];
  const MIN_BOX = C.MIN_BOX || 10;
  const REASONS = [['none', 'no figure'], ['month', 'reported to another month'], ['period', 'different period']];
  const shortOf = (p) => (C.shortName ? C.shortName(p.name) : p.name);
  // which of the three reasons a "why" text from periodFigure / statsOver is
  const whyKind = (why) => (/(YTD|Reported) to |month unknown|not [A-Z][a-z]{2} \d{4}/.test(String(why || '')) ? 'month' : /Missing|missing|Shorter than|not annualised/.test(String(why || '')) ? 'period' : 'none');
  const leftOutWords = (lo) => REASONS.filter(([k]) => lo[k].length).map(([k, w]) => lo[k].length + ' ' + w);
  function leftOutTip(m) {
    const parts = REASONS.filter(([k]) => m.leftOut[k].length).map(([k, w]) => m.leftOut[k].length + ' ' + w + ': ' + m.leftOut[k].slice(0, 8).join(', ') + (m.leftOut[k].length > 8 ? ' and ' + (m.leftOut[k].length - 8) + ' more' : ''));
    return m.n + ' of ' + m.N + ' peers have this figure.' + (parts.length ? '\nLeft out: ' + parts.join('\n') : '');
  }
  function ytdMonths(rows) {
    const m = new Map(); for (const p of rows) if (S.isNum(p.ytd)) { const k = S.figurePeriod(p, 'ytd') || 'no date'; m.set(k, (m.get(k) || 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1] || String(b[0]).localeCompare(String(a[0]))).map(([k, c]) => (k === 'no date' ? 'month not stated' : monthName(k)) + ' ' + c);
  }
  function distribution(host) {
    const rows = universe(), N = rows.length, t = T(), tv = t.values, o = official(), refMonth = S.toMonth(o.period);
    const win = periodOf('per'), asAt = latestMonth() ? monthName(latestMonth()) : null;
    const defs = [], marks = [], mark = (text) => { let i = marks.indexOf(text); if (i < 0) { marks.push(text); i = marks.length - 1; } return '*' + (i + 1); };
    const lo0 = () => ({ none: [], month: [], period: [] });
    const add = (d) => { d.n = d.items.length; d.N = N; defs.push(d); };
    host.appendChild(periodControl());
    if (win) {
      const figsOf = (what) => { const lo = lo0(), items = [];
        for (const p of rows) { const f = periodFigure(p.id, win, what); if (S.isNum(f.v)) items.push({ id: p.id, label: p.name, short: shortOf(p), v: f.v, kind: f.kind }); else lo[whyKind(f.why)].push(p.name); }
        return { items, lo }; };
      const basisOf = (xs) => { const c = xs.filter(x => x.kind === 'c').length; return { text: !xs.length ? '' : c === xs.length ? 'calculated' : c ? c + ' calculated, ' + (xs.length - c) + ' reported' : 'reported, same period', calc: c }; };
      const spec = S.reportedFor(win.key, win.to), tot = figsOf('total'), tt = periodFigure('taranis', win, 'total'), bt = basisOf(tot.items);
      // "Return, <period>" with no calculated figure is the reported YTD / November / Sep–Nov again: show that row only
      const repeats = bt.calc === 0 && spec && ['nov', 'sep_nov', 'ytd'].includes(spec.field);
      if (!repeats) add({ key: 'ptot', label: 'Return, ' + spanOf(win), items: tot.items, leftOut: tot.lo, taranis: tt.v, kind: bt.calc ? 'c' : 'r', basis: bt.text + ' ' + mark('C = calculated here from monthly returns over exactly this period; R = a reported figure for exactly this period.'), taranisNote: tt.why, hib: true });
      if (win.months >= 12) { const an = figsOf('ann'), ta = periodFigure('taranis', win, 'ann'), ba = basisOf(an.items);
        add({ key: 'pann', label: 'Annualised return', items: an.items, leftOut: an.lo, taranis: ta.v, kind: ba.calc ? 'c' : 'r', basis: ba.text, taranisNote: ta.why, hib: true }); }
      const ts = statsOver('taranis', win), calc = (k, key, label, basis, fmt, hib, tWhy) => { const lo = lo0(), items = [];
        for (const p of rows) { const st = statsOver(p.id, win); if (S.isNum(st[k])) items.push({ id: p.id, label: p.name, short: shortOf(p), v: st[k] }); else lo[st.why.all && /Missing/.test(st.why.all) ? 'period' : 'none'].push(p.name); }
        add({ key, label, items, leftOut: lo, taranis: ts[k], kind: 'c', basis, fmt, hib, taranisNote: tWhy }); };
      calc('vol', 'vol', 'Volatility, ' + spanOf(win), 'lower is better ' + mark('Volatility needs 6 months or more of monthly returns; lower is better.'), 'u', false, ts.why.vol || ts.why.all);
      calc('maxDD', 'pmdd', 'Max drawdown, ' + spanOf(win), 'from monthly returns', null, true, ts.why.all);
    }
    const months = ytdMonths(rows);
    for (const [k, label] of MEASURES) {
      const lo = lo0(), items = []; let basis = 'reported';
      for (const p of rows) {
        if (!S.isNum(p[k])) { lo.none.push(p.name); continue; }
        if (k === 'ytd' && AV.sameYtd && refMonth && S.figurePeriod(p, 'ytd') !== refMonth) { lo.month.push(p.name); continue; }
        items.push({ id: p.id, label: p.name, short: shortOf(p), v: Number(p[k]) });
      }
      if (k === 'ytd') basis = AV.sameYtd && refMonth ? 'to ' + monthName(refMonth) : 'months differ ' + mark('YTD figures run to different months: ' + months.join(' · ') + '.');
      if (k === 'ann3y') basis = 'to each fund\'s date ' + mark('3-year annualised figures run to each fund\'s own reporting date.');
      if (k === 'max_dd') basis = 'own period, not ranked ' + mark('Each fund\'s reported maximum drawdown covers its own period, so Taranis is not ranked on it.');
      add({ key: k, label: label + (k === 'max_dd' ? ' (reported)' : ''), items, leftOut: lo, taranis: k === 'max_dd' ? null : (k === 'ytd' ? o.ytd : tv[k]), kind: 'r', basis,
        taranisNote: k === 'max_dd' ? 'Not ranked: other periods' : 'Taranis has no ' + label + ' figure', hib: true });
    }
    for (const d of defs) { d.summary = S.summary(d.items.map(x => x.v)); d.standing = S.standing(d.taranis, d.items.map(x => x.v), d.hib); }
    const withData = defs.filter(d => d.n > 0), noData = defs.filter(d => !d.n);

    // the "same reporting month" choice, with what it does
    const ytdHave = rows.filter(p => S.isNum(p.ytd)), ytdSame = refMonth ? ytdHave.filter(p => S.figurePeriod(p, 'ytd') === refMonth).length : 0;
    const same = el('input', { type: 'checkbox', id: 'pa-same' }); same.checked = AV.sameYtd; same.addEventListener('change', () => { AV.sameYtd = same.checked; redraw(); });
    const effect = AV.sameYtd && refMonth
      ? cnt(ytdSame, 'peer') + ' with YTD to ' + monthName(refMonth) + ' · ' + (N - ytdSame) + ' left out (' + (N - ytdHave.length) + ' no YTD, ' + (ytdHave.length - ytdSame) + ' to other months)'
      : 'All ' + ytdHave.length + ' YTD figures used, to different months · ' + (N - ytdHave.length) + ' without YTD';
    host.appendChild(el('div', { class: 'pa-ctl' }, el('label', { class: 'pa-check', for: 'pa-same' }, same, ' YTD: same reporting month as Taranis only (' + (refMonth ? monthName(refMonth) : NA) + ')'),
      el('span', { class: 'pa-effect', id: 'pa-same-effect', role: 'status' }, effect)));

    // the chart
    const chartNotes = [];
    if (!(AV.sameYtd && refMonth) && ytdHave.length) chartNotes.push('YTD figures run to different months (' + months.join(' · ') + ').');
    if (defs.some(d => d.key === 'max_dd' && d.n)) chartNotes.push('Max drawdown (reported): each fund\'s own period; Taranis not ranked.');
    const chart = C.boxWhisker({ minBox: MIN_BOX, rows: withData.map(d => ({ key: d.key, label: d.label, summary: d.summary, points: d.items, taranis: d.taranis, standing: d.standing, of: d.N, leftOut: leftOutTip(d), taranisNote: d.taranisNote, fmt: d.fmt })),
      title: 'Where Taranis stands in ' + bucketWords() + ' (' + cnt(N, 'fund') + ')', asOf: asAt || '' });
    const box = A.chartBox('Distribution', chart, null, { asAt, notes: chartNotes, source: 'With Intelligence; TMS; Taranis SA' });
    const cap = box.querySelector('figcaption');
    if (noData.length) box.insertBefore(el('p', { class: 'pa-nodata' }, el('b', null, 'No peer data yet: '), noData.map(d => d.label).join(', ') + '.'), cap);
    const lost = withData.filter(d => d.n < d.N);
    if (lost.length) box.insertBefore(el('details', { class: 'pa-left' }, el('summary', null, 'Funds left out, by measure'),
      el('ul', null, lost.map(d => el('li', null, el('b', null, d.label), ': ' + d.n + ' of ' + d.N + ' peers. Left out: ' + leftOutWords(d.leftOut).join(', ') + '.',
        el('ul', null, REASONS.filter(([k]) => d.leftOut[k].length).map(([k, w]) => el('li', null, el('i', null, w[0].toUpperCase() + w.slice(1)), ': ' + d.leftOut[k].join(', ')))))))), cap);
    host.appendChild(box);

    // the table: rows with figures first, the others greyed at the bottom
    const table = el('tbody'), pctCols = ['p5', 'p25', 'p50', 'p75', 'p95'];
    const fmtV = (d, v) => (d.fmt === 'u' ? fu(v) : fp(v));
    for (const d of withData.concat(noData)) {
      const big = d.n >= MIN_BOX, sm = d.summary, st = d.standing, few = 'Fewer than ' + MIN_BOX + ' peers: percentiles not shown';
      table.appendChild(el('tr', { class: d.n ? null : 'pa-nodata-row', 'data-key': d.key }, el('th', { scope: 'row' }, d.label, ' ', tag(d.kind)),
        el('td', { class: 'num' }, d.n + ' of ' + d.N),
        el('td', { class: 'num pz-muted', title: leftOutWords(d.leftOut).join(', ') || null }, String(d.N - d.n)),
        ...pctCols.map(k => el('td', { class: 'num ' + (d.fmt === 'u' ? '' : toneOf(sm && sm[k])) }, !sm ? NA : (big || k === 'p50') ? fmtV(d, sm[k]) : el('span', { class: 'pa-na', title: few }, '—'))),
        el('td', { class: 'num pa-t' }, S.isNum(d.taranis) ? (d.fmt === 'u' ? fu(d.taranis) : fp(d.taranis, d.key === 'ytd' ? 1 : 2)) : el('span', { class: 'pa-na', title: d.taranisNote || '' }, NA)),
        el('td', { class: 'num pa-pctl' }, !st ? NA : big ? ord(st.percentile) : el('span', { title: few + '; Taranis\'s rank among the peers and Taranis' }, ord(st.rank) + ' of ' + st.of)),
        el('td', { class: 'num' }, !st ? NA : big ? 'Q' + st.quartile : el('span', { class: 'pa-na', title: few }, '—')),
        el('td', { class: 'pa-basis' }, d.basis || '')));
    }
    const tbl = el('table', { class: 'pz-table pa-table pa-dist' }, el('thead', null, el('tr', null, ['Measure', 'Peers', 'Left out', '5th', '25th', 'Median', '75th', '95th', 'Taranis', 'Percentile', 'Quartile', 'Basis']
      .map((hd, i) => el('th', { scope: 'col', class: i && i < 11 ? 'num' : null, title: hd === 'Left out' ? 'Universe funds without a comparable figure: none, reported to another month, or a different period' : hd === 'Percentile' ? 'From ' + MIN_BOX + ' peers up; below that, Taranis\'s rank' : null }, hd)))), table);
    host.appendChild(el('div', { class: 'card pa-card pa-tcard' }, A.scrollTable(tbl),
      A.footnote({ asAt, notes: marks.map((m, i) => '*' + (i + 1) + ' ' + m).concat(withData.some(d => d.n < MIN_BOX) ? ['Fewer than ' + MIN_BOX + ' peers: percentiles not shown; Taranis\'s rank instead.'] : []), source: 'With Intelligence; TMS', taranis: true })));

    // what it says, in words
    const qWord = (q) => ({ 1: 'top quartile', 2: 'second quartile (above the median)', 3: 'third quartile (below the median)', 4: 'bottom quartile' })[q];
    const reads = withData.filter(b => b.standing && b.summary).map(b => {
      const lower = b.fmt === 'u', d = (b.taranis - b.summary.p50) * 100, better = lower ? d < 0 : d > 0, f2 = (v) => (lower ? fu(v) : fp(v, b.key === 'ytd' ? 1 : 2));
      return el('li', null, el('b', null, b.label), ': Taranis ' + f2(b.taranis) + ' against a median of ' + f2(b.summary.p50) + ' (' + (d >= 0 ? '+' : '') + d.toFixed(1) + ' pts, '
        + (Math.abs(d) < 0.05 ? 'level with' : better ? 'better than' : 'worse than') + ' the median) · '
        + (b.n >= MIN_BOX ? ord(b.standing.percentile) + ' percentile · ' + qWord(b.standing.quartile) + ' · among ' + b.summary.n + ' funds' : ord(b.standing.rank) + ' of ' + b.standing.of + ' (only ' + b.summary.n + ' peers: no percentile)'));
    });
    host.appendChild(el('div', { class: 'card pa-card' }, el('h3', { class: 'pz-h3 pz-h3-0' }, 'Where Taranis stands in ' + bucketWords()),
      reads.length ? el('ul', { class: 'pa-read' }, reads) : el('p', { class: 'pz-muted' }, 'Taranis cannot be placed on any measure: no comparable peer figures in this universe.'),
      el('details', { class: 'pa-how' }, el('summary', null, 'What the percentiles mean'), el('ul', null,
        el('li', null, '5th percentile: only 5% of the peers have a lower figure: the weak end of the group.'),
        el('li', null, '25th percentile: a quarter of the peers are below it. 75th: three quarters are below it. The box in the chart spans the middle half of the peers.'),
        el('li', null, 'Median (50th): half the peers are above it, half below.'),
        el('li', null, '95th percentile: only 5% of the peers have a higher figure: the strong end.'),
        el('li', null, 'Taranis\'s percentile: the share of peers it does better than (100 = best; for volatility and drawdown, lower is better). Top quartile = better than 75% of the peers; bottom quartile = worse than 75%.'),
        el('li', null, 'Percentiles and boxes need ' + MIN_BOX + ' peers or more. With fewer, each peer is shown by name and Taranis\'s rank is given instead ("2nd of 4": second among the peers and Taranis).'),
        el('li', null, 'Only funds with a figure for the same period count. "Left out" is the number of universe funds without one; hover it for the reasons.')))));
    // ranking for one measure (the earlier Charts tab's ranking, kept)
    const k = MEASURES.some(m => m[0] === AV.distKey) ? AV.distKey : 'ptot';
    let items, tVal, label;
    if (k === 'ptot') {
      items = win ? rows.map(p => ({ id: p.id, name: p.name, _v: periodFigure(p.id, win, 'total').v })).filter(x => S.isNum(x._v)) : [];
      tVal = win ? periodFigure('taranis', win, 'total').v : null; label = 'Return, ' + spanOf(win);
    } else {
      items = rows.filter(p => S.isNum(p[k]) && (k !== 'ytd' || !AV.sameYtd || !refMonth || S.figurePeriod(p, 'ytd') === refMonth)).map(p => ({ id: p.id, name: p.name, _v: Number(p[k]) }));
      tVal = k === 'max_dd' ? null : k === 'ytd' ? o.ytd : tv[k]; label = MEASURES.find(m => m[0] === k)[1] + ' (reported)';
    }
    const r = P.rankAmong(tVal, items.map(x => x._v));
    host.append(el('h3', { class: 'pz-h3' }, 'Ranking'), el('div', { class: 'pa-ctl' }, select('Measure', [['ptot', 'Return over the chosen period (' + spanOf(win) + ')']].concat(MEASURES.map(m => [m[0], m[1] + ' (reported)'])), k, (v) => { AV.distKey = v; redraw(); })),
      el('div', { class: 'pz-charts' },
        A.chartBox('Ranking', C.rankedBars({ rows: items, valueKey: '_v', labelKey: 'name', idKey: 'id', limit: 12, taranis: S.isNum(tVal) ? { label: 'Taranis', value: tVal } : null,
          median: P.median(items.map(x => x._v)), title: label + ': best and worst of ' + bucketWords(), xLabel: label + ' (%)' }),
          null, { asAt, notes: [(r ? 'Taranis ranks ' + r.rank + ' of ' + r.of + '.' : 'Taranis is not ranked on this measure.') + ' ' + items.length + ' of ' + N + ' universe funds have the figure.'] }),
        A.chartBox('Histogram', C.histogram({ values: items.map(x => x._v), taranis: tVal, title: label + ': how the peers spread', xLabel: label + ' (%)' }), null, { asAt })));
  }

  // ---- 2. Risk and return ------------------------------------------------------------------------------------------------
  // 17 Dec 2026: the reported view has a measure picker for each axis (YTD, 2025, 3Y annualised, max drawdown, AUM on a log
  // scale); by default YTD against max drawdown, so Taranis (official YTD, drawdown calculated from its months) is plotted.
  // Max drawdown is negative with 0 at the right: better is up and to the right. Dashed lines at the peer medians split the
  // chart into four labelled areas. The calculated view (volatility vs return from monthly returns) is unchanged.
  // 17 Dec 2026 (AUM -> YTD): AUM is no longer an axis choice (YTD is one already); the AUM branches below are kept but unreachable
  const RR = [['ytd', 'YTD'], ['r2025', '2025 return'], ['ann3y', '3Y annualised return'], ['max_dd', 'Max drawdown']];
  const RR_WORDS = { ytd: ['higher YTD', 'lower YTD'], r2025: ['higher 2025 return', 'lower 2025 return'], ann3y: ['higher 3Y return', 'lower 3Y return'], max_dd: ['smaller drawdown', 'deeper drawdown'], aum: ['larger AUM', 'smaller AUM'] };
  const cap1 = (x) => x.charAt(0).toUpperCase() + x.slice(1);
  function rrValues() {
    const o = official(), ref = S.toMonth(o.period), tv = T().values;
    const peer = (p, k) => { if (k === 'aum') return A.aumOf(p); if (k === 'ytd' && AV.sameYtd && ref && S.isNum(p.ytd) && S.figurePeriod(p, 'ytd') !== ref) return null; return S.isNum(p[k]) ? Number(p[k]) : null; };
    const tar = { ytd: o.ytd, r2025: tv.r2025, ann3y: tv.ann3y, max_dd: tv.max_dd, aum: tv.aum };
    const tNote = { ytd: 'official YTD' + (ref ? ' to ' + monthName(ref) : ''), r2025: 'reported', ann3y: 'reported', max_dd: 'calculated from its monthly returns' + (T().bases.max_dd ? ', ' + T().bases.max_dd : ''), aum: 'as of ' + (T().b.aum_as_of || NA) };
    return { peer, tar, tNote, ref };
  }
  function riskReturn(host) {
    const rows = universe(), win = periodOf('per');
    const calc = win ? rows.map(p => ({ p, s: statsOver(p.id, win) })).filter(x => S.isNum(x.s.vol) && S.isNum(x.s.total)) : [];
    const ts = win ? statsOver('taranis', win) : S.stats([]);
    const asAt = latestMonth() ? monthName(latestMonth()) : null;
    host.appendChild(periodControl());
    const annual = win && S.monthsBetween(win.from, win.to).length >= S.MIN_ANN;
    const mode = AV.riskMode || (calc.length >= 2 ? 'calc' : 'reported');
    host.appendChild(el('div', { class: 'pa-ctl' }, select('Show', [['calc', 'Volatility vs return (calculated, same period)'], ['reported', 'Reported figures: choose both axes']], mode, (v) => { AV.riskMode = v; redraw(); }, 'pa-rmode')));
    if (mode === 'calc') {
      if (calc.length < 2) host.appendChild(el('div', { class: 'card pa-empty', role: 'note' }, el('b', null, 'Not enough monthly returns for this chart. '),
        'It needs at least two funds with every month of ' + (win ? win.label.toLowerCase() + ' (' + monthName(win.from) + ' to ' + monthName(win.to) + ')' : 'the period') + ' stored. Now: ' + calc.length + ' of ' + rows.length + ' filtered peers'
        + (S.isNum(ts.vol) ? ', and Taranis' : '') + '. No peer has a reported volatility either (0 of ' + D().peers.length + '). Import monthly returns in the Import tab, or show the reported view above.'));
      const tipOf = (name, bucket, st, rep) => [name, 'TMS bucket: ' + (bucket || 'Not classified'), (annual ? 'Annualised return: ' + fp(st.annReturn) : 'Return over the period: ' + fp(st.total)), 'Annualised volatility: ' + fu(st.vol),
        'Max drawdown: ' + (S.isNum(st.maxDD) ? fp(st.maxDD) + ' (calculated)' : S.isNum(rep) ? fp(rep) + ' (reported, own period)' : NA)].join('\n');
      const pts = calc.map(x => ({ id: x.p.id, name: x.p.name, bucket: x.p.bucket, x: x.s.vol, y: annual ? x.s.annReturn : x.s.total, rr: x.s.vol > 0 ? (annual ? x.s.annReturn / x.s.vol : x.s.total / (x.s.vol * Math.sqrt(x.s.months / 12))) : null, tip: tipOf(x.p.name, x.p.bucket, x.s, x.p.max_dd) }));
      host.appendChild(A.chartBox('Risk and return', C.scatter({ rows: pts, xKey: 'x', yKey: 'y', idKey: 'id', labelKey: 'name', colorKey: 'bucket', xFmt: 'u', tipKey: 'tip',
        taranis: S.isNum(ts.vol) ? { label: 'Taranis', x: ts.vol, y: annual ? ts.annReturn : ts.total, tip: tipOf('Taranis (benchmark)', 'benchmark', ts, null).replace('TMS bucket: benchmark\n', '') } : null,
        title: 'Volatility vs ' + (annual ? 'annualised return' : 'return') + ', ' + (win ? monthName(win.from) + ' to ' + monthName(win.to) : ''), xLabel: 'Annualised volatility (%)', yLabel: (annual ? 'Annualised return' : 'Return over the period') + ' (%)' }),
        null, { asAt, notes: ['Calculated from monthly returns over the same months for every fund. Up and to the left is better.', S.isNum(ts.vol) ? (ts.shortHistory ? 'Taranis: from ' + ts.months + ' months, a short history.' : null) : 'Taranis: ' + (ts.why.vol || ts.why.all || 'no figure')] }));
      const best = pts.filter(x => S.isNum(x.rr)).sort((a, b) => b.rr - a.rr).slice(0, 8);
      if (best.length) host.appendChild(el('div', { class: 'card pa-card' }, el('h3', { class: 'pz-h3 pz-h3-0' }, 'Most return per unit of volatility'),
        A.scrollTable(el('table', { class: 'pz-table pz-mini' }, el('thead', null, el('tr', null, ['Fund', annual ? 'Annualised return' : 'Return', 'Volatility', annual ? 'Return ÷ volatility' : 'Return ÷ volatility over the same months', ''].map((h, i) => el('th', { scope: 'col', class: i && i < 4 ? 'num' : null }, h)))),
          el('tbody', null, best.map(x => el('tr', null, el('th', { scope: 'row' }, el('button', { class: 'pz-open', type: 'button', onclick: () => A.openDrawer(x.id) }, x.name)),
            el('td', { class: 'num ' + toneOf(x.y) }, fp(x.y)), el('td', { class: 'num' }, fu(x.x)), el('td', { class: 'num' }, fr(x.rr)),
            el('td', null, el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => { addToCompare(x.id); redraw(); } }, '+ Compare')))))))));
      return;
    }
    // reported view: both axes chosen from the reported measures
    host.appendChild(el('p', { class: 'pa-note-fixed' }, 'Reported figures, each to its own date: this view follows the categories and funds chosen, not the measurement period. Choose "Volatility vs return" for the period.'));
    const keys = RR.map(r => r[0]), rx = keys.includes(AV.rx) ? AV.rx : 'max_dd', ry = keys.includes(AV.ry) ? AV.ry : 'ytd', lab = (k) => RR.find(r => r[0] === k)[1];
    const V = rrValues(), fmtK = (k, v) => (k === 'aum' ? P.fmtAumM(v) : fp(v)), unit = (k) => (k === 'aum' ? ' (USD m, log scale)' : ' (%)');
    const same = el('input', { type: 'checkbox', id: 'pa-same-r' }); same.checked = AV.sameYtd; same.addEventListener('change', () => { AV.sameYtd = same.checked; redraw(); });
    host.appendChild(el('div', { class: 'pa-ctl' },
      select('Vertical axis', RR.map(([k, l]) => [k, l + (k === 'aum' ? ' (log)' : '')]), ry, (v) => { AV.ry = v; redraw(); }, 'pa-ry'),
      select('Horizontal axis', RR.map(([k, l]) => [k, l + (k === 'aum' ? ' (log)' : '')]), rx, (v) => { AV.rx = v; redraw(); }, 'pa-rx'),
      rx === 'ytd' || ry === 'ytd' ? el('label', { class: 'pa-check', for: 'pa-same-r' }, same, ' YTD: same reporting month as Taranis only' + (V.ref ? ' (' + monthName(V.ref) + ')' : '')) : null));
    const tipOf = (name, bucket, xv, yv, isT) => [name, isT ? null : 'TMS bucket: ' + (bucket || 'Not classified'),
      lab(ry) + ': ' + fmtK(ry, yv) + (isT ? ' (' + V.tNote[ry] + ')' : ry === 'max_dd' ? ' (reported, own period)' : ' (reported)'),
      lab(rx) + ': ' + fmtK(rx, xv) + (isT ? ' (' + V.tNote[rx] + ')' : rx === 'max_dd' ? ' (reported, own period)' : ' (reported)')].filter(Boolean).join('\n');
    const pts = rows.map(p => ({ id: p.id, name: p.name, bucket: p.bucket, x: V.peer(p, rx), y: V.peer(p, ry) })).filter(q => S.isNum(q.x) && S.isNum(q.y) && (rx !== 'aum' || q.x > 0) && (ry !== 'aum' || q.y > 0))
      .map(q => Object.assign(q, { tip: tipOf(q.name, q.bucket, q.x, q.y) }));
    const tx = V.tar[rx], ty = V.tar[ry], tHas = S.isNum(tx) && S.isNum(ty);
    const mx = pts.length >= 3 ? S.summary(pts.map(q => q.x)).p50 : null, my = pts.length >= 3 ? S.summary(pts.map(q => q.y)).p50 : null;
    const wx = RR_WORDS[rx], wy = RR_WORDS[ry], both = S.isNum(mx) && S.isNum(my);
    const notes = [];
    if (pts.length < 5) notes.push('Only ' + cnt(pts.length, 'peer') + ' report' + (pts.length === 1 ? 's' : '') + ' both measures.');
    if (!tHas) { const missing = [rx, ry].filter(k => !S.isNum(V.tar[k])), has = keys.filter(k => S.isNum(V.tar[k]) && ![rx, ry].includes(k));
      notes.push('Taranis has no ' + missing.map(k => lab(k)).join(' or ') + ' figure, so it is not plotted' + (has.length ? '. Choose ' + has.map(k => lab(k)).join(', ') + ' on the ' + (S.isNum(V.tar[rx]) ? 'vertical' : 'horizontal') + ' axis to see it.' : '.')); }
    else notes.push('Taranis: ' + lab(ry) + ' ' + V.tNote[ry] + '; ' + lab(rx) + ' ' + V.tNote[rx] + '.');
    if (rx === 'max_dd' || ry === 'max_dd') notes.push('Max drawdown is negative, 0 at the ' + (rx === 'max_dd' ? 'right' : 'top') + '; each peer\'s reported figure covers its own period, so compare with care.');
    if (rx === 'ytd' || ry === 'ytd') notes.push(AV.sameYtd && V.ref ? 'YTD: only figures to ' + monthName(V.ref) + ', the same month as Taranis.' : 'YTD figures run to different months (' + ytdMonths(rows).join(' · ') + ').');
    if (rx === 'ann3y' || ry === 'ann3y') notes.push('3Y annualised: to each fund\'s own reporting date.');
    if (rx === 'aum' || ry === 'aum') notes.push('AUM: one dated figure per fund, log scale.');
    if (both) notes.push('Dashed lines: the peer medians (' + lab(rx) + ' ' + fmtK(rx, mx) + ', ' + lab(ry) + ' ' + fmtK(ry, my) + ').');
    const res = C.scatter({ rows: pts, xKey: 'x', yKey: 'y', idKey: 'id', labelKey: 'name', colorKey: 'bucket', tipKey: 'tip', labels: 'auto',
      logX: rx === 'aum', logY: ry === 'aum', xFmt: rx === 'aum' ? 'm' : 'pct', yFmt: ry === 'aum' ? 'm' : 'pct',
      refX: both ? mx : null, refY: both ? my : null, refXLabel: 'Peer median ' + lab(rx), refYLabel: 'Peer median ' + lab(ry),
      quadrants: both ? { tr: cap1(wy[0]) + ', ' + wx[0], tl: cap1(wy[0]) + ', ' + wx[1], br: cap1(wy[1]) + ', ' + wx[0], bl: cap1(wy[1]) + ', ' + wx[1] } : null,
      better: rx !== 'aum' && ry !== 'aum' ? 'Better ↗' : null,
      taranis: tHas ? { label: 'Taranis', x: tx, y: ty, tip: tipOf('Taranis (benchmark)', null, tx, ty, true) } : null,
      title: lab(ry) + ' vs ' + lab(rx).toLowerCase() + ' (reported), ' + bucketWords(), xLabel: lab(rx) + unit(rx), yLabel: lab(ry) + unit(ry) });
    res.dropped = 0;                                                            // said in words below instead
    host.appendChild(A.chartBox('Risk and return, reported', res, null, { asAt, notes: [pts.length + ' of ' + rows.length + ' universe funds report both measures.'].concat(notes), source: 'With Intelligence; TMS; Taranis SA' }));
    if (pts.length && pts.length < 5) {
      const list = pts.slice().sort((a, b) => b.y - a.y).concat(tHas ? [{ id: 'taranis', name: 'Taranis', x: tx, y: ty, t: true }] : []);
      host.appendChild(el('div', { class: 'card pa-card pa-rr-few' }, el('h3', { class: 'pz-h3 pz-h3-0' }, 'The ' + cnt(pts.length, 'peer') + ' on the chart' + (tHas ? ', and Taranis' : '')),
        A.scrollTable(el('table', { class: 'pz-table pz-mini pa-table' }, el('thead', null, el('tr', null, ['Fund', 'TMS bucket', lab(ry), lab(rx)].map((h, i) => el('th', { scope: 'col', class: i > 1 ? 'num' : null }, h)))),
          el('tbody', null, list.map(q => el('tr', { class: q.t ? 'pa-row-t' : null }, el('th', { scope: 'row' }, q.t ? el('b', null, 'Taranis') : el('button', { class: 'pz-open', type: 'button', onclick: () => A.openDrawer(q.id) }, q.name)),
            el('td', null, q.t ? '—' : A.bucketChip(q.bucket)), el('td', { class: 'num ' + (ry === 'aum' ? '' : toneOf(q.y)) }, fmtK(ry, q.y)), el('td', { class: 'num ' + (rx === 'aum' ? '' : toneOf(q.x)) }, fmtK(rx, q.x))))))),
        A.footnote({ asAt, notes: ['Only ' + cnt(pts.length, 'peer') + ' report' + (pts.length === 1 ? 's' : '') + ' both measures.'], source: 'With Intelligence; TMS', taranis: tHas })));
    }
  }

  // ---- 3. Drawdowns ------------------------------------------------------------------------------------------------------
  function drawdownView(host) {
    const win = periodOf('per'), chosen = (F().cmp || []).map(id => D().byId.get(id)).filter(Boolean);
    host.appendChild(periodControl());
    let funds = chosen.length ? chosen : universe().filter(p => statsOver(p.id, win).total !== null).slice(0, 6);
    const list = [{ id: 'taranis', name: 'Taranis', taranis: true }].concat(funds.map(p => ({ id: p.id, name: p.name, p })));
    const st = list.map(f => Object.assign(f, { s: statsOver(f.id, win) }));
    host.appendChild(el('details', { class: 'card pa-card pa-how', open: true }, el('summary', null, 'How to read drawdowns'), el('ul', null,
      el('li', null, 'A drawdown is the fall from the highest value reached so far to a later low, in %. 0% means the fund is at a new high.'),
      el('li', null, 'The deeper a line goes, the bigger the loss from the peak. The time it stays below 0% is how long the fund was "under water".'),
      el('li', null, 'Duration: months from the peak to the lowest point. Recovery: months from the lowest point back to the previous peak. Current: where the fund stands now against its peak.'),
      el('li', null, 'A path is drawn only from actual monthly returns. A single reported maximum drawdown is shown in the table, never turned into a path.'))));
    host.appendChild(el('p', { class: 'pz-muted' }, chosen.length ? 'Taranis and the ' + cnt(chosen.length, 'fund') + ' in the comparison.' : 'The table below: Taranis and the first six universe funds with every month of the period. Choose funds for the comparison to see those instead.'));
    const periods = win ? S.monthsBetween(win.from, win.to) : [];
    // 16 Dec 2026: every universe fund with every month of the period, ranked by its maximum drawdown (calculated, same months)
    const uni = universe().map(p => ({ id: p.id, name: p.name, md: statsOver(p.id, win).maxDD })).filter(r => S.isNum(r.md)), tMd = statsOver('taranis', win).maxDD;
    const mdMed = uni.length >= 3 ? S.summary(uni.map(r => r.md)).p50 : null;
    host.appendChild(A.chartBox('Maximum drawdown', C.rankedBars({ rows: uni, valueKey: 'md', labelKey: 'name', idKey: 'id', limit: 10, median: mdMed,
      taranis: S.isNum(tMd) ? { label: 'Taranis', value: tMd } : null, xLabel: 'Maximum drawdown (%)',
      title: 'Maximum drawdown, ' + (win ? monthName(win.from) + ' to ' + monthName(win.to) : '') + ': smallest fall at the top' }),
      uni.length + ' of ' + universe().length + ' universe funds have every month of the period, so the same months are compared. ' + (S.isNum(mdMed) ? 'Dashed line: their median. ' : '')
      + 'A reported maximum drawdown covers each fund\'s own period and is not mixed in (see the table).'));
    // Stage 4: the drawdown paths follow the universe: Taranis, the funds in the comparison, the peer median path (dashed
    // neutral) and, without chosen funds, the median path of each bucket in its colour (only buckets with 3 funds or more)
    const ddUni = universe().map(p => ({ p, s: statsOver(p.id, win) })).filter(x => x.s.ddPath);
    const ddSeries = st.filter(f => f.s.ddPath && (f.taranis || chosen.length)).map(f => ({ id: f.id, label: f.name, taranis: f.taranis, points: f.s.ddPath }));
    if (ddUni.length >= 3) ddSeries.push({ id: 'peer-median', label: 'Peer median (' + ddUni.length + ' funds)', median: true, points: S.medianPath(ddUni.map(x => x.s.ddPath), periods, 3) });
    if (!chosen.length) { const bk = ['High', 'Medium', 'Low'].map(b => [b, ddUni.filter(x => x.p.bucket === b)]).filter(([, xs]) => xs.length >= 3);
      if (bk.length > 1) bk.forEach(([b, xs]) => ddSeries.push({ id: 'bucket-' + b, label: b + ' median (' + xs.length + ')', colour: C.BUCKET_COLOURS[b], points: S.medianPath(xs.map(x => x.s.ddPath), periods, 3) })); }
    host.appendChild(A.chartBox('Drawdowns', C.lines({ periods, area: true, cap0: true, series: ddSeries,
      title: 'Drawdown from the previous high, ' + (win ? monthName(win.from) + ' to ' + monthName(win.to) : ''), yLabel: 'Drawdown (%)',
      emptyText: 'No fund has every month of this period stored' }), 'Calculated from monthly returns: the compounded value\'s fall from its highest point so far in the period. 0% = at a new high. '
      + (chosen.length ? 'Lines: Taranis, the funds in the comparison and the peer median.' : 'Lines: Taranis, the peer median and, when the universe spans several buckets, each bucket\'s median. Add funds to the comparison to draw them.')));
    const tb = el('tbody');
    for (const f of st) {
      const s = f.s, why = s.why.all || '';
      const rep = f.p && S.isNum(f.p.max_dd) ? val(fp(f.p.max_dd), 'r', 'Reported' + (f.p.ytd_basis ? ': ' + f.p.ytd_basis : '') + (f.p.as_of ? ', as of ' + f.p.as_of : ''), 'neg') : val(NA, null, f.taranis ? 'See the calculated figure' : 'Not reported');
      tb.appendChild(el('tr', { class: f.taranis ? 'pa-row-t' : null },
        el('th', { scope: 'row' }, f.taranis ? el('b', null, 'Taranis') : el('button', { class: 'pz-open', type: 'button', onclick: () => A.openDrawer(f.id) }, f.name)),
        el('td', { class: 'num' }, S.isNum(s.maxDD) ? val(fp(s.maxDD), 'c', null, 'neg') : val(NA, null, why)),
        el('td', null, s.ddTrough ? monthName(s.ddPeak) + ' → ' + monthName(s.ddTrough) : (S.isNum(s.maxDD) ? 'No fall' : NA)),
        el('td', { class: 'num' }, S.isNum(s.ddDuration) ? cnt(s.ddDuration, 'month') : NA),
        el('td', { class: 'num' }, s.ddRecovered ? cnt(s.ddRecovery, 'month') + ' (' + monthName(s.ddRecovered) + ')' : s.ddTrough ? el('span', { class: 'pa-warn', title: 'Still below its previous peak at the end of the period' }, 'No · ' + cnt(s.ddUnderwater, 'month') + ' under water') : NA),
        el('td', { class: 'num ' + toneOf(s.currentDD) }, S.isNum(s.currentDD) ? fp(s.currentDD) : NA),
        el('td', { class: 'num' }, rep),
        el('td', { class: 'num' }, s.months ? String(s.months) : (s.partial ? s.partial + ' (gaps)' : '0'))));
    }
    host.appendChild(A.scrollTable(el('table', { class: 'pz-table pa-table' }, el('thead', null, el('tr', null,
      ['Fund', 'Max drawdown', 'Peak → low', 'Duration', 'Recovered', 'Current', 'Reported max DD', 'Months'].map((h, i) => el('th', { scope: 'col', class: i && i !== 2 ? 'num' : null }, h)))), tb)));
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
    const latest = latestMonth(), stored = new Set();
    for (const m of monthsOf('taranis')) stored.add(m.period.slice(0, 4));
    for (const p of universe()) for (const m of monthsOf(p.id)) stored.add(m.period.slice(0, 4));
    const years = [...stored].sort().reverse(), yr = years.includes(AV.heatYear) ? AV.heatYear : '';
    const pwin = periodOf('per', 'ytd');
    const win = yr ? { key: 'year', from: yr + '-01', to: latest && latest.slice(0, 4) === yr ? latest : yr + '-12' } : pwin;
    host.appendChild(periodControl('ytd'));
    // 16 Dec 2026: "Growth and monthly returns" first (peers-perf.js), then the funds x months heatmap
    if (window.PeersPerf) {
      // Stage 4: single fund lines only for the funds in the comparison; without them, the bucket medians (bucket colours)
      const win0 = periodOf('per', 'ytd'), uIds = universe().map(p => p.id), ids0 = (F().cmp || []).filter(id => uIds.includes(id)).slice(0, 6);
      const g = el('section', { class: 'pa-growth' }); host.appendChild(g);
      try { window.PeersPerf.renderGrowth(g, { api: A, ids: ids0, chosenIds: F().cmp || [], win: win0 ? { from: win0.from, to: win0.to, label: spanOf(win0) } : null, showMedian: true, universeIds: uIds, rescale: false, onChange: () => {},
        bucketOf: (id) => (D().byId.get(id) || {}).bucket || null, selection: bucketWords() }); }
      catch (e) { g.appendChild(el('p', { class: 'pz-muted' }, 'The growth view could not be drawn: ' + e.message)); }
      host.appendChild(el('h3', { class: 'pa-h3' }, 'Every fund, month by month'));
    }
    const q = el('input', { class: 'search', type: 'search', id: 'pa-heat-q', placeholder: 'Search a fund', 'aria-label': 'Search a fund in the heatmap' }); q.value = AV.heatQ || '';
    let tmr = null; q.addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(() => { AV.heatQ = q.value; redraw(); }, 300); });
    host.appendChild(el('div', { class: 'pa-ctl' },
      select('Months shown', [['', 'The measurement period (' + spanOf(pwin) + ')']].concat(years.map(y => [y, 'Calendar year ' + y])), yr, (v) => { AV.heatYear = v; redraw(); }),
      select('Sort', [['desc', 'Return over the months shown, highest first'], ['asc', 'Return over the months shown, lowest first'], ['name', 'Fund name']], AV.heatSort || 'desc', (v) => { AV.heatSort = v; redraw(); }),
      el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, 'Fund'), q)));
    if (!win) return host.appendChild(empty('No monthly returns stored', 'Import monthly returns in the Import tab.'));
    const pool = universe(), sel = new Set(F().cmp || []), t = (AV.heatQ || '').toLowerCase();
    const withM = pool.filter(p => D().months && D().months.has(p.id));
    const ids = ['taranis'].concat(withM.filter(p => !t || (p.name + ' ' + (p.manager || '')).toLowerCase().includes(t)).map(p => p.id));
    let rows = heatRows(ids, win);
    const tRow = rows.find(r => r.taranis) || heatRows(['taranis'], win)[0];
    const val0 = (r) => (S.isNum(r.total) ? r.total : null), srt = AV.heatSort || 'desc';
    const others = rows.filter(r => !r.taranis).sort((a2, b2) => (sel.has(b2.id) - sel.has(a2.id)) || (srt === 'name' ? String(a2.label).localeCompare(String(b2.label))
      : (val0(a2) === null) - (val0(b2) === null) || (srt === 'asc' ? val0(a2) - val0(b2) : val0(b2) - val0(a2))));
    const cap = 30, shown = AV.heatAll ? others : others.slice(0, cap);
    rows = [tRow].concat(shown);
    const periods = S.monthsBetween(win.from, win.to), yrs = yr ? [yr] : [...new Set(rows.flatMap(r => r.years.map(y => y.year)))].sort().slice(-3);
    host.appendChild(A.chartBox('Monthly returns', C.heatmap({ rows, periods, years: yrs, title: 'Monthly returns, ' + spanOf(win) + ' · ' + bucketWords(), asOf: monthName(win.to) }),
      'One row per fund, one column per month: the actual monthly return (hover a cell for the exact figure). Hatched = no figure stored, never 0. Taranis is outlined in gold. '
      + 'Sorted by the return over the months shown (funds in the comparison first; funds without every month last). Year columns: compounded from the months; * = partial year; a reported 2025 figure is used when its months are not stored. '
      + (pool.length - withM.length ? (pool.length - withM.length) + ' of the ' + pool.length + ' universe funds have no monthly returns stored and are not listed.' : '')));
    if (others.length > cap) host.appendChild(el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => { AV.heatAll = !AV.heatAll; redraw(); } }, AV.heatAll ? 'Show the first ' + cap : 'Show all ' + others.length + ' funds'));
  }

  // ---- 5. Leaderboard (16 Dec 2026: ranked over the chosen period) -----------------------------------------------------
  // Period columns are calculated over the chosen window from monthly returns (C), or, when a fund has no months, taken from a
  // reported figure that covers exactly that window (R). Reported-only columns keep each fund's own date. A column is ranked
  // only among figures for the same period (its "per" key); a figure for another or unknown period is listed, unranked.
  const LCOLS = [
    // 17 Dec 2026 (AUM -> YTD): no AUM column (the YTD column below is the figure kept)
    { k: 'ptot', label: 'Return', hib: true, grp: 'Chosen period' }, { k: 'pann', label: 'Annualised', hib: true, grp: 'Chosen period' },
    { k: 'pvol', label: 'Volatility', hib: false, u: true, grp: 'Chosen period' }, { k: 'pmdd', label: 'Max DD', hib: true, grp: 'Chosen period' },
    { k: 'psh', label: 'Sharpe', hib: true, ratio: true, grp: 'Chosen period' },
    { k: 'ytd', label: 'YTD', hib: true, grp: 'Reported' }, { k: 'r1y', label: '1 year', hib: true, grp: 'Reported' }, { k: 'ann3y', label: '3Y ann.', hib: true, grp: 'Reported' },
    { k: 'si', label: 'Since inception', hib: true, grp: 'Reported' }];
  const winKey = (w) => (w ? w.from + '..' + w.to : null);
  function perLabel(per) {
    if (!per) return 'Own or unknown period';
    if (per === 'snapshot') return 'Latest figure';
    if (/^\d{4}-\d{2}\.\.\d{4}-\d{2}$/.test(per)) { const [x, y] = per.split('..'); return x === y ? monthName(x) : monthName(x) + ' to ' + monthName(y); }
    if (/^\d{4}-\d{2}$/.test(per)) return 'To ' + monthName(per);
    return per;
  }
  function lrow(p, isT, win) {
    const id = isT ? 'taranis' : p.id, st = statsOver(id, win, AV.rf), out = {}, wk = winKey(win), o = official();
    const R = (v, title, per) => (S.isNum(v) ? { v: Number(v), kind: 'r', title, per: per === undefined ? null : per } : null);
    const Cc = (v, title) => (S.isNum(v) ? { v: Number(v), kind: 'c', title, per: wk } : null);
    const from = 'From ' + st.months + ' months, ' + perLabel(wk);
    const ft = periodFigure(id, win, 'total'), fa = periodFigure(id, win, 'ann');
    out.ptot = S.isNum(ft.v) ? { v: ft.v, kind: ft.kind, title: ft.title + (ft.kind === 'c' ? ', compounded' : ''), per: wk } : null;
    out.pann = S.isNum(fa.v) ? { v: fa.v, kind: fa.kind, title: fa.title, per: wk } : null; out.pvol = Cc(st.vol, from + (st.shortHistory ? ': a short history' : ''));
    out.pmdd = Cc(st.maxDD, from); out.psh = Cc(st.sharpe, from + ', risk-free ' + (AV.rf * 100).toFixed(1) + '%');
    const why = st.why.all || 'Not enough months';
    out._why = { ptot: ft.why || why, pann: fa.why || st.why.annReturn || why, pvol: st.why.vol || why, pmdd: why, psh: st.why.sharpe || why };
    if (isT) {
      const b = T().b;
      out.ytd = R(o.ytd, 'Official YTD' + (o.basis ? ': ' + o.basis : ''), S.toMonth(o.period));
      out.r1y = R(b.return_1y, 'Reported 1-year', S.toMonth(b.as_of)); out.ann3y = R(b.ann3y, 'Reported 3-year annualised', S.toMonth(b.as_of));
      out.si = R(b.since_inception, 'Reported since inception (each fund\'s own start)', null);
      out.aum = R(T().values.aum, 'AUM as of ' + (b.aum_as_of || NA), 'snapshot');
      out._asof = { aum: b.aum_as_of || NA };
      return out;
    }
    const yp = S.figurePeriod(p, 'ytd');
    out.ytd = R(p.ytd, 'YTD to ' + (yp ? monthName(yp) : 'an unknown month') + (p.ytd_basis ? '. Basis: ' + p.ytd_basis : ''), yp);
    out.r1y = R(p.return_1y, 'Reported 1-year return', S.toMonth(p.as_of));
    out.ann3y = R(p.ann3y, 'Reported 3-year annualised' + (p.as_of ? ', as of ' + p.as_of : ''), S.toMonth(p.as_of));
    out.si = R(p.since_inception, 'Reported since inception' + (p.inception ? ' (' + p.inception + ')' : ''), null);
    const fAum = P.fundAum(p);
    out.aum = R(fAum.value, 'Fund AUM (' + (fAum.source || 'none') + '), as of ' + (fAum.date || 'an unstated date'), 'snapshot');
    out._asof = { aum: fAum.date || NA };
    Object.assign(out._why, { ytd: 'Not reported', r1y: 'Not reported', ann3y: 'Not reported', si: 'Not reported', aum: fAum.why || 'No AUM stored' });
    return out;
  }
  function leaderboard(host) {
    const win = periodOf('per');
    host.appendChild(periodControl());
    const rows = universe().map(p => ({ p, v: lrow(p, false, win) })), tRow = { p: null, v: lrow(null, true, win), taranis: true };
    const col = LCOLS.find(c => c.k === AV.sort.k) || LCOLS[0], dir = AV.sort.dir;
    const x = (r) => r.v[col.k] || null, key = (r) => (x(r) ? x(r).v : null);
    const all = rows.concat([tRow]), withV = all.filter(r => S.isNum(key(r)));
    // the reference period: Taranis's when it has the figure, else the most common one; si and reported drawdowns have none
    let ref = x(tRow) ? x(tRow).per : null;
    if (!ref) { const m = new Map(); for (const r of withV) { const pr = x(r).per; if (pr) m.set(pr, (m.get(pr) || 0) + 1); } ref = [...m.entries()].sort((a, b) => b[1] - a[1])[0]; ref = ref ? ref[0] : null; }
    const cmp = (a, b) => (col.hib ? key(b) - key(a) : key(a) - key(b));
    const ranked = ref ? withV.filter(r => x(r).per === ref).sort(cmp) : [];
    const rankOf = new Map(ranked.map((r, i) => [r, i + 1]));
    const unranked = withV.filter(r => !rankOf.has(r)).sort(cmp);
    const ord = (l) => (dir === 'asc' ? l.slice().reverse() : l);
    const rest = all.filter(r => !S.isNum(key(r))).sort((a, b) => (a.taranis ? -1 : b.taranis ? 1 : 0) || String(a.p.name).localeCompare(String(b.p.name)));
    const list = ord(ranked).concat(ord(unranked), rest), limit = 50;
    const shown = AV.leadAll ? list : list.slice(0, limit).concat(list.slice(limit).filter(r => r.taranis));
    const tr0 = rankOf.get(tRow);
    host.appendChild(el('div', { class: 'card pa-card', role: 'status' },
      el('p', { class: 'pa-lead-sum' }, tr0 ? el('span', null, el('b', null, 'Taranis ranks ' + tr0 + ' of ' + ranked.length), ' by ' + col.label.toLowerCase() + (col.grp === 'Chosen period' ? ' over ' + perLabel(winKey(win)) : '') + ' (' + (col.hib ? 'higher' : 'lower') + ' is better) in ' + bucketWords() + '.')
        : el('span', null, el('b', null, 'Taranis is not ranked'), ' by ' + col.label.toLowerCase() + ': ' + String((tRow.v._why || {})[col.k] || (x(tRow) ? 'its figure covers another period' : 'no figure')).replace(/\.+$/, '') + '.')),
      el('p', { class: 'pz-muted' }, ref ? ranked.length + ' funds with ' + col.label.toLowerCase() + ' for ' + perLabel(ref) + ' are ranked. ' : 'This figure covers each fund\'s own period, so no ranking is made; values are sorted only. ',
        unranked.length && ref ? unranked.length + ' have it for another or unknown period and are listed after them without a rank. ' : '',
        (all.length - withV.length) + ' have no figure.')));
    const sortBtn = (c) => { const on = c.k === col.k;
      return el('th', { scope: 'col', class: 'num', 'aria-sort': on ? (dir === 'desc' ? 'descending' : 'ascending') : 'none' },
        el('button', { type: 'button', class: 'pa-sort' + (on ? ' on' : ''), title: (c.grp === 'Chosen period' ? 'Over ' + perLabel(winKey(win)) + '. ' : '') + 'Sort by ' + c.label.toLowerCase(), onclick: () => { AV.sort = { k: c.k, dir: on && dir === 'desc' ? 'asc' : 'desc' }; redraw(); } }, c.label, on ? (dir === 'desc' ? ' ▼' : ' ▲') : '')); };
    const groups = el('tr', { class: 'pa-grp' }, el('th', { colspan: '3' }, ''), el('th', { class: 'num' }, 'Size'), el('th', { colspan: '5', class: 'pa-grp-c' }, 'Chosen period: ' + perLabel(winKey(win))), el('th', { colspan: '4', class: 'pa-grp-c' }, 'Reported, each to its own date'), el('th', { colspan: '2' }, ''));
    const head = el('tr', null, el('th', { scope: 'col', class: 'num' }, '#'), el('th', { scope: 'col' }, 'Fund and manager'), el('th', { scope: 'col' }, 'TMS bucket'),
      LCOLS.map(sortBtn), el('th', { scope: 'col' }, 'As of (' + col.label + ')'), el('th', { scope: 'col' }, ''));
    const tb = el('tbody'), inCmp = new Set(F().cmp || []);
    let divided = false;
    for (const r of shown) {
      if (!divided && ref && !rankOf.has(r) && S.isNum(key(r))) { divided = true; tb.appendChild(el('tr', { class: 'pa-band' }, el('th', { colspan: String(LCOLS.length + 5) }, 'Not ranked: ' + col.label.toLowerCase() + ' for another or unknown period'))); }
      const cells = LCOLS.map(c => { const v = r.v[c.k];
        if (!v) return el('td', { class: 'num' }, val(NA, null, (r.v._why || {})[c.k] || 'Not reported'));
        const text = c.money ? P.fmtAumM(v.v) : c.ratio ? fr(v.v) : c.u ? fu(v.v) : fp(v.v);
        return el('td', { class: 'num' + (c.k === col.k ? ' pa-sorted' : '') }, val(text, v.kind, v.title + (v.per ? '' : ' (not ranked: own or unknown period)'), c.money || c.ratio || c.u ? '' : toneOf(v.v))); });
      const xv = x(r);
      tb.appendChild(el('tr', { class: r.taranis ? 'pa-row-t' : null },
        el('td', { class: 'num' }, rankOf.has(r) ? String(rankOf.get(r)) : el('span', { class: 'pz-muted', title: S.isNum(key(r)) ? 'Another or unknown period: not ranked' : 'No figure' }, '–')),
        el('th', { scope: 'row', class: 'pa-fundcell' }, r.taranis ? el('b', null, 'Taranis (benchmark)') : el('button', { class: 'pz-open', type: 'button', onclick: () => A.openDrawer(r.p.id) }, r.p.name),
          r.taranis ? null : el('span', { class: 'pa-mgr', title: r.p.manager || '' }, r.p.manager || 'Manager not stored')),
        el('td', null, r.taranis ? '—' : A.bucketChip(r.p.bucket)), cells,
        el('td', { class: 'pz-muted' }, xv ? (col.k === 'aum' ? (r.v._asof || {}).aum || NA : perLabel(xv.per)) : '—'),
        el('td', null, r.taranis ? null : inCmp.has(r.p.id) ? el('span', { class: 'pz-muted' }, 'In comparison')
          : el('button', { class: 'btn btn-sm btn-quiet', type: 'button', 'aria-label': 'Add ' + r.p.name + ' to the Taranis comparison', onclick: () => { addToCompare(r.p.id); redraw(); } }, '+ Compare'))));
    }
    host.appendChild(A.scrollTable(el('table', { class: 'pz-table pa-table pa-lead' }, el('thead', null, groups, head), tb)));
    if (list.length > limit) host.appendChild(el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => { AV.leadAll = !AV.leadAll; redraw(); } }, AV.leadAll ? 'Show the first ' + limit : 'Show all ' + list.length + ' funds'));
    host.appendChild(el('p', { class: 'pz-muted' }, 'C = calculated here over the chosen period from monthly returns, only for funds with every month of it. R = reported by the source; hover for the date and basis. Sorting a column ranks only the figures for the same period as Taranis (or, without a Taranis figure, the most common period).'));
  }

  // ---- 6. Peer universe --------------------------------------------------------------------------------------------------
  function universeView(host) {
    // 16 Dec 2026: peers-universe.js draws the cards, each with its own View switch
    const o = official(), ref = S.toMonth(o.period);
    if (!window.PeersUniverse) { host.appendChild(el('p', { class: 'pz-muted' }, 'The peer-universe charts did not load.')); return; }
    window.PeersUniverse.renderUniverse(host, {
      A, rows: universe(), aumOf: A.aumOf, bucketWords: bucketWords(),
      asAt: latestMonth() ? monthName(latestMonth()) : null,
      taranis: { ytd: o.ytd, month: ref || null },
      cmpIds: F().cmp || [],
      hasMonths: (p) => !!(D().months && D().months.has(p.id)),
      fmtPct: fp
    });
  }

  // ---- the tab -----------------------------------------------------------------------------------------------------------
  const SECTIONS = [['main', 'Taranis vs peers'], ['dist', 'Distribution'], ['risk', 'Risk & return'], ['dd', 'Drawdowns'], ['heat', 'Monthly returns'], ['lead', 'Leaderboard'], ['univ', 'Peer universe']];
  function draw(host) {
    host.classList.add('pa-root');
    const sec = SECTIONS.some(x => x[0] === (F().an || [])[0]) ? F().an[0] : 'main';
    redraw = () => { const y = window.scrollY, fid = document.activeElement && document.activeElement.id; clear(host); draw(host); window.scrollTo(0, y);
      if (fid) { const e = document.getElementById(fid); if (e) e.focus({ preventScroll: true }); } };
    host.appendChild(el('div', { class: 'pa-head' }, el('p', { class: 'pz-muted' }, 'Taranis against the peer universe you choose: where it stands, how it moves, how deep it falls, over the period you choose.'),
      el('button', { class: 'btn btn-sm', type: 'button', onclick: () => A.openTab('compare') }, 'Compare Taranis with chosen funds')));
    host.appendChild(methodology());
    host.appendChild(filterBar(redraw, { period: false }));
    const nav = el('div', { class: 'pa-nav', role: 'tablist', 'aria-label': 'Analytics sections' });
    SECTIONS.forEach(([k, label]) => nav.appendChild(el('button', { type: 'button', role: 'tab', class: 'chip' + (k === sec ? ' on' : ''), 'aria-selected': String(k === sec), tabindex: k === sec ? '0' : '-1', 'data-sec': k,
      onclick: () => { setF('an', [k]); redraw(); } }, label)));
    nav.addEventListener('keydown', (e) => { if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return; const i = SECTIONS.findIndex(s => s[0] === sec), j = (i + (e.key === 'ArrowRight' ? 1 : SECTIONS.length - 1)) % SECTIONS.length;
      setF('an', [SECTIONS[j][0]]); redraw(); const b = host.querySelector('.pa-nav [data-sec="' + SECTIONS[j][0] + '"]'); if (b) b.focus(); });
    host.appendChild(nav);
    const body = el('section', { class: 'pa-body', role: 'tabpanel', 'aria-label': SECTIONS.find(s => s[0] === sec)[1] });
    host.appendChild(body);
    try {
      if (!universe().length) body.appendChild(el('div', { class: 'card pa-empty', role: 'note' }, el('b', null, 'No fund in the universe. '), 'Choose at least one category above, or include funds with "Choose funds".'));
      else ({ main: mainView, dist: distribution, risk: riskReturn, dd: drawdownView, heat: heatmapView, lead: leaderboard, univ: universeView })[sec](body);
    } catch (e) {
      body.appendChild(el('p', { class: 'pz-warn', role: 'alert' }, 'This view could not be drawn: ' + String((e && e.message) || e)));
    }
  }

  // ---- Compare with Taranis: the calculated part (below the reported table and charts) --------------------------------
  function compareExtras(host, chosen) {
    // 16 Dec 2026: performance heatmap (years x months or quarters; Taranis, a fund, or Taranis minus a fund / the peer median)
    if (window.PeersPerf) { const hm = el('section', { class: 'pa-perfheat' }); host.appendChild(hm);
      try { window.PeersPerf.renderPerfHeatmap(hm, { api: A, chosenIds: chosen.map(p => p.id), universeIds: universe().map(p => p.id), tipAll: true }); }
      catch (e) { hm.appendChild(el('p', { class: 'pz-muted' }, 'The performance heatmap could not be drawn: ' + e.message)); } }
    const latest = latestMonth(), list = S.presets(latest, earliestMonth());
    const ids = ['taranis'].concat(chosen.map(p => p.id));
    const common = S.commonWindow(ids.map(monthsOf));
    const want = ((F().cper || [])[0]) || 'common';
    const win = want === 'common' ? (common ? { key: 'common', label: 'Common period', from: common.from, to: common.to } : null) : S.resolvePeriod(want, latest, earliestMonth());
    const sec = el('section', { class: 'card pa-cmp' });
    host.appendChild(sec);
    const opts = [['common', common ? 'Common period of all (' + monthName(common.from) + ' to ' + monthName(common.to) + ')' : 'Common period (none: not every fund has monthly returns)']].concat(list.map(p => [p.key, pLabel(p) + ' (' + spanOf(p) + ')']));
    const rf = el('input', { class: 'search pa-rf', type: 'number', step: '0.1', min: '-5', max: '20', value: String(AV.rf * 100), 'aria-label': 'Risk-free rate for the Sharpe ratio, % a year' });
    rf.addEventListener('change', () => { const v = Number(rf.value); if (Number.isFinite(v)) { AV.rf = v / 100; repaint(); } });
    const out = el('div');
    sec.append(el('h3', { class: 'pz-h3 pz-h3-0' }, 'Calculated from monthly returns'),
      el('p', { class: 'pz-muted' }, 'Compounded over the same months for every fund. The table above shows the reported figures; this part only uses stored monthly returns, so a fund without them shows N/A with the reason.'),
      el('div', { class: 'pa-ctl' }, select('Period', opts, want, (v) => { setF('cper', [v]); repaint(); }),
        el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, 'Risk-free rate (% a year, for Sharpe)'), rf)), out);
    function repaint() {
      clear(out);
      const w2 = ((F().cper || [])[0]) || 'common', wn = w2 === 'common' ? (common ? { from: common.from, to: common.to, label: 'Common period' } : null) : S.resolvePeriod(w2, latest, earliestMonth());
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
      out.appendChild(A.scrollTable(el('table', { class: 'pz-table pz-cmp' }, el('thead', null, el('tr', null, el('th', { scope: 'col' }, monthName(wn.from) + ' to ' + monthName(wn.to)),
        cols.map(c => el('th', { scope: 'col', class: c.taranis ? 'pz-col-t' : null }, el('i', { class: 'pz-dot', style: 'background:' + (c.taranis ? 'var(--pc-taranis, #C48500)' : c.colour) }), c.name)))), tb)));
      const series = (key) => cols.filter(c => c.s[key]).map(c => ({ id: c.id, label: c.name, taranis: c.taranis, colour: c.colour, points: c.s[key] }));
      cols.forEach(c => { if (S.isNum(c.s.total)) c.s.cum = S.cumulative(S.window(monthsOf(c.id), wn.from, wn.to).months); });
      out.appendChild(el('div', { class: 'pz-charts pz-wide' },
        A.chartBox('Cumulative performance', C.lines({ periods, series: series('cum'), title: 'Cumulative return, ' + monthName(wn.from) + ' to ' + monthName(wn.to), yLabel: 'Cumulative return (%)', emptyText: 'No fund has every month of this period stored' }),
          'Compounded month by month from the start of the period. Taranis in gold.', { tipAll: true }),
        A.chartBox('Drawdowns', C.lines({ periods, area: true, series: series('ddPath'), title: 'Drawdown from the previous high', yLabel: 'Drawdown (%)', emptyText: 'No fund has every month of this period stored' }), null, { tipAll: true }),
        A.chartBox('Monthly returns', C.heatmap({ rows: heatRows(cols.map(c => c.id), wn), periods, years: [...new Set(periods.map(p => p.slice(0, 4)))], title: 'Monthly returns', asOf: monthName(wn.to) }), null, { tipAll: true })));
    }
    repaint();
  }

  // ---- styles ------------------------------------------------------------------------------------------------------------
  if (!document.getElementById('pa-css')) document.head.appendChild(el('style', { id: 'pa-css' },
    '.pa-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:6px}.pa-head p{margin:0}'
    + '.pa-meta{padding:10px 14px;margin-bottom:10px;font-size:11px}.pa-meta-fold>summary{cursor:pointer;font-size:11.5px}.pa-meta-fold[open]>summary{margin-bottom:6px}.pa-cover{display:grid;gap:3px}.pa-how summary{cursor:pointer;margin-top:6px;font-weight:600}.pa-how ul{margin:6px 0 0;padding-left:18px}.pa-how li{margin:3px 0}'
    + '.pa-filters{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:flex-end;margin:6px 0}.pa-fgroup{display:flex;flex-direction:column;gap:4px}.pa-chips{display:flex;gap:4px;flex-wrap:wrap}'
    + '.pa-check{display:inline-flex;align-items:center;gap:6px;font-size:11px;min-height:32px}.pa-count{margin-left:auto;font-size:11px;color:var(--ink-3,#00657B);display:flex;gap:8px;align-items:center}'
    + '.pa-selection{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0 10px;font-size:11px}'
    + '.pa-nav{display:flex;flex-wrap:wrap;gap:6px;border-bottom:1px solid var(--rule,#9FDCE9);padding-bottom:8px;margin-bottom:10px}'
    + '.pa-ctl{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin:6px 0}.pa-tag{font-size:8px;font-weight:700;margin-left:3px;padding:0 3px;border-radius:3px;text-decoration:none;vertical-align:1px;border:1px solid currentColor}'
    + '.pa-r{color:var(--ink-3,#00657B)}.pa-c{color:var(--accent,#00657B)}.pa-na{color:var(--ink-3,#00657B);font-style:italic;cursor:help;border-bottom:1px dotted currentColor}'
    + '.pa-table td,.pa-table th{white-space:nowrap}.pa-table .pa-t{font-weight:700;color:var(--pc-taranis-text, #936400)}.pa-row-t{background:rgba(196,133,0,.09)}.pa-row-t th,.pa-row-t td{font-weight:600}'
    + '.pa-sort{background:none;border:0;padding:0;font:inherit;font-weight:600;color:inherit;cursor:pointer;white-space:nowrap}.pa-sort.on{color:var(--accent,#00657B)}'
    // 18 Dec 2026: one quieter scale for Analytics: smaller chart titles, axis text and table text; method and footnotes muted
    + '.pz-pane .pz-chart svg text[font-size="13"]{font-size:11px}.pz-pane .pz-chart svg text[font-size="10"],.pz-pane .pz-chart svg text[font-size="9.5"]{font-size:9.5px}.pz-pane .pz-chart{box-shadow:none}'
    + '.pa-body .pz-h3{font-size:13px}.pa-table{font-size:10.5px}.pa-meta,.pa-meta .pa-cover,.pa-how{font-size:10.5px;color:var(--ink-3)}.pa-how li{margin:2px 0;line-height:1.5}.pa-note-fixed{font-size:10.5px;color:var(--ink-3)}'
    // 18 Dec 2026: Buckets compared (a bucket row is a toggle button; the chosen buckets are tinted)
    + '.pa-bk-btn{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;border-radius:999px}.pa-bk-btn:focus-visible{outline:2px solid var(--accent,#00657B);outline-offset:2px}.pa-bk-btn[aria-pressed="true"] .pz-bk{box-shadow:0 0 0 2px var(--ink-2,#14131B)}.pa-bk-on>*{background:color-mix(in srgb,var(--ink-2,#14131B) 7%,var(--card,#F6FBFC))}.pa-row-idx th{font-weight:500}.pa-row-idx .pz-muted{font-weight:400}'
    + '.pa-empty{padding:12px 14px;margin:8px 0;font-size:11.5px}.pa-card{padding:10px 14px;margin-top:10px}.pa-warn{color:var(--bad,#936400)}.pa-cmp{padding:12px 14px;margin-top:12px}.pa-rf{width:110px}'
    + '.pa-kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin-bottom:10px}'
    + '.pa-v.neg{color:var(--bad,#936400)}.pa-v.pos{color:var(--good,#00657B)}'
    + '.pa-filters{padding:12px 14px;margin:8px 0 10px;display:flex;flex-direction:column;align-items:stretch;gap:10px}.pa-filters>*{text-align:left}.pa-main th[scope=row],.pa-main td{vertical-align:top}.pa-main th[scope=row]{white-space:nowrap;width:1%}.pa-fhead{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline}.pa-frow{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:flex-end}'
    + '.pa-chips .chip .pz-n{margin-left:2px}.pa-count{margin:0;justify-content:space-between;flex-wrap:wrap;color:var(--ink)}'
    + '.pa-pick{border:1px solid var(--rule);border-radius:10px;padding:8px 10px;background:var(--card)}.pa-pick summary{cursor:pointer;font-size:11.5px}.pa-pick-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}.pa-pick-bar .search{flex:1 1 220px}'
    + '.pa-pick-list{list-style:none;margin:0;padding:0;max-height:280px;overflow:auto;border-top:1px solid var(--rule)}.pa-pick-list li{border-bottom:1px solid color-mix(in srgb,var(--rule) 70%,var(--card))}'
    + '.pa-pick-list label{display:grid;grid-template-columns:auto minmax(0,1fr) auto minmax(90px,auto);gap:8px;align-items:center;padding:5px 4px;font-size:11px;cursor:pointer}.pa-pick-n small{display:block;color:var(--ink-3);font-size:10px}.pa-pick-h{font-size:10px;color:var(--ink-3);text-align:right}'
    + '.pa-period{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:flex-end;padding:10px 12px;margin:0 0 10px;border:1px solid color-mix(in srgb,var(--ink-2) 30%,var(--card));border-radius:10px;background:color-mix(in srgb,var(--ink-2) 5%,var(--card))}.pa-pcov{flex:1 1 100%;margin:0;font-size:11px;color:var(--ink)}'
    + '.pa-band th{background:color-mix(in srgb,var(--ink-2) 7%,var(--card));font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;color:var(--ink-2);text-align:left}.pa-small{font-size:10px}.pa-main td{vertical-align:top}'
    + '.pa-grp th{font-size:10px;color:var(--ink-3);font-weight:600;border-bottom:0}.pa-grp-c{text-align:center;border-left:1px solid var(--rule)}.pa-sorted{background:color-mix(in srgb,var(--ink-2) 6%,var(--card))}.pa-mgr{font-size:10.5px;color:var(--ink-2);max-width:200px}'
    + '.pa-read{margin:6px 0;padding-left:18px;font-size:11.5px;line-height:1.6}.pa-lead-sum{margin:0 0 4px;font-size:12px}.pa-lead td,.pa-lead th,.pa-lead tbody th.pa-fundcell{vertical-align:top!important}.pa-table tbody th[scope=row],.pa-table tbody td{vertical-align:middle}.pa-fundcell .pz-open{display:block;text-align:left}.pa-lead .pa-fundcell .pa-mgr{display:block;white-space:nowrap!important;font-size:10.5px;font-weight:400;color:var(--ink-3,#00657B);max-width:300px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pa-lead{font-size:11px}.pa-lead td,.pa-lead th{padding:6px 7px}.pa-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:12px;align-items:start}.pa-h3{font-size:14px;margin:18px 0 8px}.pa-table td:last-child{max-width:240px;white-space:normal}.pa-intro2{font-size:11px;color:var(--ink-2);margin:0 0 8px}.pa-cov2{padding:8px 12px;margin:8px 0;font-size:11px}'
    // 17 Dec 2026: Distribution and Risk & return
    + '.pa-effect{font-size:11px;color:var(--ink-2,#14131B);min-height:32px;display:inline-flex;align-items:center}.pa-nodata{margin:6px 0 0;font-size:11px;color:var(--ink-3,#00657B)}'
    + '.pa-left{margin:6px 0 0;font-size:11px}.pa-left summary{cursor:pointer;font-weight:600;color:var(--ink-2,#14131B)}.pa-left ul{margin:4px 0;padding-left:18px}.pa-left li{margin:2px 0;overflow-wrap:anywhere}'
    + '.pa-nodata-row th,.pa-nodata-row td{color:var(--ink-3,#00657B)!important}.pa-tcard{padding:10px 12px}.pa-tcard .pz-foot,.pa-card>.pz-foot{margin-top:8px}.pa-table td.pa-basis{white-space:nowrap;color:var(--ink-2,#14131B);font-size:10.5px}'
    // Stage 4 (17 Dec 2026): colour roles for every Analytics and performance chart (peers-charts.js, peers-perf.js): Taranis
    // orange (--pc-taranis, peers.js); chosen funds --pc-s1..6 (no orange, no bucket hue, not the index blue); the peer median a
    // dashed neutral (--pc-median); indices blue (--pc-index); falls in --pc-neg (a red, not the salmon --bad of the dark theme)
    + ':root{--pc-s1:#00A1C4;--pc-s2:#00657B;--pc-s3:#DAB360;--pc-s4:#9FDCE9;--pc-s5:#936400;--pc-s6:#14131B;--pc-median:#14131B;--pc-index:#00657B;--pc-neg:#936400}'
    + '@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--pc-s1:#00A1C4;--pc-s2:#00657B;--pc-s3:#DAB360;--pc-s4:#9FDCE9;--pc-s5:#936400;--pc-s6:#F6FBFC;--pc-median:#F6FBFC;--pc-index:#9FDCE9;--pc-neg:#DAB360}}'
    + ':root[data-theme="dark"]{--pc-s1:#00A1C4;--pc-s2:#00657B;--pc-s3:#DAB360;--pc-s4:#9FDCE9;--pc-s5:#936400;--pc-s6:#F6FBFC;--pc-median:#F6FBFC;--pc-index:#9FDCE9;--pc-neg:#DAB360}'
    // flat, institutional: no shadow, glow or halo anywhere in Analytics (cards, tiles, chart boxes, buttons, chips, SVG marks)
    + '.pa-root .card,.pa-root .pz-chart,.pa-root .btn,.pa-root .btn:hover,.pa-root .chip,.pa-root .pz-scroll,.pa-root details,.pa-root .pz-pcard,.pa-root .pz-tip,.pa-root .pz-navtab.on{box-shadow:none!important;text-shadow:none!important}'
    + '.pa-root svg [stroke^="var(--card"],.pa-root svg text[paint-order]{stroke:none}.pa-root .src-ic{box-shadow:none!important}'
    // type, sizing and tables: charts use the card's width (up to 1040px) so the 10px SVG text reads at about 12px; tables
    // keep their natural width instead of spreading two columns over the whole page
    + '.pa-root .pz-chart{border:1px solid var(--rule);border-radius:10px;padding:10px 12px}.pa-root .pz-svg-holder svg{max-width:1040px}.pa-root .pz-charts{grid-template-columns:minmax(0,1040px)}'
    + '.pa-body{font-size:11.5px}.pa-body .pz-h3,.pa-body .pa-h3{font-size:14px;font-weight:650;margin:18px 0 8px}.pa-root .pz-table.pa-main{width:max-content;min-width:min(100%,560px);max-width:100%}.pa-root .pa-main td.num{min-width:110px}.pa-root .pa-main td.num{text-align:right}'
    + '.pa-root .pa-period select,.pa-root .pa-ctl select,.pa-root .pa-frow select{max-width:100%}.pa-root .field.find-field{min-width:0;max-width:100%}'
    + '.pa-root .pa-nav .chip.on{background:var(--ink);color:var(--card);border-color:var(--ink)}.pa-note-fixed{font-size:10.5px;color:var(--ink-3);margin:2px 0 6px}'
    + '@media (max-width:640px){.pa-count{margin-left:0}.pa-head .btn{width:100%}.pa-pick-list label{grid-template-columns:auto minmax(0,1fr) auto}.pa-pick-h{display:none}'
    + '.pa-root .pz-chart{padding:8px}.pa-root .pa-period{padding:8px}.pa-root .pa-period .field,.pa-root .pa-ctl .field,.pa-root .pa-frow .field{flex:1 1 100%}.pa-root .pa-period select,.pa-root .pa-ctl select,.pa-root .pa-frow select{width:100%}'
    + '.pa-root .pa-nav{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:thin}.pa-root .pa-nav .chip{flex:none}.pa-body{font-size:11px}}'));

  window.PeersAnalytics = { draw, compareExtras, latestMonth };
})();
