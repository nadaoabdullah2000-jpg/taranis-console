/* Taranis's Peers: the Overview card "Taranis among the peers" (17 Dec 2026). Presentation only.
   The values are the card's own, unchanged: Taranis's figure (PeersPage.api.taranis().values), the peer median
   (PeersCore.median) and the rank (PeersCore.rankAmong) over the same peer values as before. What this file adds is drawn
   from those same values: the gap to the median in percentage points, the quartiles of the same set for the position bar
   (type-7 interpolation, as PeersCore.quartiles), the percentile (100 = best) and the quartile chip (Q1 = top quarter).
   Rules from the Peers guide: R = reported (stated), C = calculated from the monthly returns, N/A with its reason on hover;
   funds without a figure are left out; rank 1 = best (for drawdown, the smallest fall); Taranis's YTD is the stated figure.
   Pure functions run in node for the tests; renderAmongCard draws the card in the browser. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(() => require('./peers-core.js'));
  else root.PeersAmong = factory(() => root.PeersCore);
})(typeof self !== 'undefined' ? self : this, function (getCore) {
  'use strict';
  const isNum = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  const MINUS = '−';
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MON = MONTHS.map(m => m.slice(0, 3));
  const MIN_RANGE = 4;   // fewer peers than this: no quartile band, the dot is placed by rank

  // ---- number formatting: 2 decimals (YTD: 1, 20 Dec 2026), a true minus, a leading + on positive values ---------------------------------------------
  function signed(n, d) {
    const s = Math.abs(n).toFixed(d === undefined ? 2 : d), zero = Number(s) === 0;
    return (zero ? '' : n < 0 ? MINUS : '+') + s;
  }
  const fmtPct = (v, d) => (isNum(v) ? signed(Number(v) * 100, d) + '%' : null);
  const fmtPp = (pp, d) => (isNum(pp) ? signed(Number(pp), d) + ' pp' : null);

  // ---- the measures: label from the reporting month, R / C by source -----------------------------------------------------------
  const toMonth = (p) => { const m = /^(\d{4})-(\d{2})/.exec(String(p || '')); return m ? m[1] + '-' + m[2] : null; };
  function measures(period) {
    const m = toMonth(period), y = m ? m.slice(0, 4) : '', mi = m ? Number(m.slice(5)) - 1 : -1;
    const span = mi >= 2 ? MON[mi - 2] + '–' + MON[mi] + ' ' + y : 'Sep–Nov' + (y ? ' ' + y : '');
    return [
      { key: 'nov', label: (y ? 'November ' + y : 'November') },
      { key: 'sep_nov', label: m && mi === 10 ? span : 'Sep–Nov' + (y ? ' ' + y : '') },
      { key: 'ytd', label: m ? 'YTD to ' + MON[mi] + ' ' + y : 'YTD' },
      { key: 'max_dd', label: 'Max drawdown', drawdown: true }];
  }
  // R when the benchmark row states the figure, C when it follows from the monthly returns; max drawdown is always C
  function kindOf(key, bench, value) {
    if (!isNum(value)) return null;
    if (key === 'max_dd') return 'c';
    return bench && isNum(bench[key]) ? 'r' : 'c';
  }

  // ---- gap, standing and position ------------------------------------------------------------------------------------------------
  // gap in percentage points, signed so that + is better for Taranis; for drawdown a smaller fall is better
  function gap(t, med, drawdown) {
    if (!isNum(t) || !isNum(med)) return null;
    const a = drawdown ? -Math.abs(Number(t)) : Number(t), b = drawdown ? -Math.abs(Number(med)) : Number(med);
    const pp = (a - b) * 100, r = Number(Math.abs(pp).toFixed(2));
    return { pp, verdict: r === 0 ? 'equal' : pp > 0 ? 'better' : 'worse' };
  }
  function quartiles(values) {
    const ns = values.filter(isNum).map(Number).sort((a, b) => a - b);
    if (!ns.length) return null;
    const at = (q) => { const i = (ns.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return ns[lo] + (ns[hi] - ns[lo]) * (i - lo); };
    return { min: ns[0], q1: at(0.25), median: at(0.5), q3: at(0.75), max: ns[ns.length - 1], n: ns.length };
  }
  // percentile (100 = best, ties counted half) and quartile (Q1 = top quarter) of t among the peer values; higher is better
  // (drawdowns are negative, so a smaller fall is higher), as the rank
  function standing(t, values) {
    const ns = values.filter(isNum).map(Number);
    if (!isNum(t) || !ns.length) return null;
    const v = Number(t), worse = ns.filter(x => x < v).length, ties = ns.filter(x => x === v).length;
    const percentile = Math.round(((worse + ties / 2) / ns.length) * 100);
    return { percentile, quartile: percentile >= 75 ? 1 : percentile >= 50 ? 2 : percentile >= 25 ? 3 : 4 };
  }
  // where the bar's marks sit (0..1, left = lowest value). With MIN_RANGE peers or more: the peer range, the 25th-75th band,
  // the median tick and Taranis's dot on one scale; with fewer: the dot by rank (rank 1 at the right), mode 'rank'
  function position(t, values, rank) {
    const q = quartiles(values);
    if (!isNum(t) || !q) return null;
    if (q.n >= MIN_RANGE && q.max > q.min) {
      const lo = Math.min(q.min, Number(t)), hi = Math.max(q.max, Number(t)), x = (v) => (v - lo) / (hi - lo);
      return { mode: 'range', track: [x(q.min), x(q.max)], band: [x(q.q1), x(q.q3)], median: x(q.median), dot: x(Number(t)), q };
    }
    if (!rank || !(rank.of > 1)) return null;
    return { mode: 'rank', dot: 1 - (rank.rank - 1) / (rank.of - 1), q: null };
  }

  // ---- the rows: every value as before, plus the gap, the rank caption, the standing and the position ------------------------
  // o: { tv (Taranis's values), bench (benchmark row data), period (benchmark period), peers, bases (Taranis's bases) }
  function rows(o) {
    const P = getCore() || {}, peers = o.peers || [], tv = o.tv || {}, bench = o.bench || {}, bases = o.bases || {};
    const month = toMonth(o.period);
    return measures(o.period).map(m => {
      // same period (16 Dec 2026): with o.periodOf, a peer's YTD counts only when it runs to Taranis's reporting month
      const same = m.key === 'ytd' && o.periodOf && month ? peers.filter(p => !isNum(p.ytd) || o.periodOf(p, 'ytd') === month) : peers;
      const otherMonth = peers.length - same.length;
      const vals = same.map(p => p[m.key]), have = vals.filter(isNum).length;
      const t = isNum(tv[m.key]) ? Number(tv[m.key]) : null;
      const med = P.median ? P.median(vals) : null, rank = P.rankAmong ? P.rankAmong(t, vals) : null;
      const kind = kindOf(m.key, bench, t), g = gap(t, med, m.drawdown), st = standing(t, vals), pos = position(t, vals, rank);
      const why = {
        t: t === null ? (m.key === 'max_dd' ? 'Not available: Taranis\'s drawdown needs every monthly return of the year.' : 'Not available: no stated figure for Taranis and the monthly returns do not cover this period.') : null,
        med: med === null ? 'Not available: no peer has this figure.' : null,
        rank: !rank ? (t === null ? 'Not available: Taranis has no figure.' : 'Not available: no peer has this figure.') : null };
      const tTitle = t === null ? why.t : kind === 'r' ? (m.key === 'ytd' ? 'Stated YTD' + (bases.ytd ? ' (' + bases.ytd + ')' : '') : 'Reported (stated) figure')
        : m.key === 'max_dd' ? 'Calculated from the monthly returns' + (bases.max_dd ? ': ' + bases.max_dd : '') : 'Calculated from the monthly returns';
      const dec = m.key === 'ytd' ? 1 : 2;   // the YTD row prints one decimal, its difference too
      return { key: m.key, label: m.label, drawdown: !!m.drawdown, t, kind, tText: fmtPct(t, dec), tTitle, med, medText: fmtPct(med, dec), gap: g, gapText: g ? fmtPp(g.pp, dec) : null, otherMonth,
        missing: same.length - have,
        rank, rankText: rank ? rank.rank + ' / ' + rank.of : null, have, standing: st, position: pos, why,
        tip: t === null ? null : 'Taranis: ' + fmtPct(t, dec) + ' · Median: ' + (fmtPct(med, dec) || 'N/A') + ' · Percentile: ' + (st ? st.percentile : 'N/A') };
    });
  }
  const FOOT = ['Rank 1 = best (for drawdown, the smallest fall).', 'Funds without a figure are left out of the rank, the median and the position.',
    'Taranis\'s YTD is the stated figure.', 'Taranis\'s drawdown is calculated from its monthly returns; the peers\' drawdowns are as reported, each over its own period.',
    'Percentile 100 = best; Q1 = top quarter … Q4 = bottom quarter. Gap = Taranis minus the peer median, in percentage points: + is better for Taranis.'];

  // ---- the card (browser) -------------------------------------------------------------------------------------------------------
  // 16 Dec 2026 (Peers redesign): five plain columns (Taranis, peer median, difference, rank, position); the R / C source, the
  // percentile and who was left out are in each cell's tooltip. YTD compares only funds whose YTD runs to the same month.
  // peers: the funds in view on the Overview (de-duplicated, narrowed by the selection).
  function renderAmongCard(host, A, peers) {
    const T = A.taranis(), d = A.data() || {}, bench = (d.bench && d.bench.data) || {}, S = (typeof self !== 'undefined' && self.PeersStats) || null;
    const periodOf = S && S.figurePeriod ? (p, k) => S.figurePeriod(p, k) : null;
    const rs = rows({ tv: T.values, bench, period: d.bench && d.bench.period, peers, bases: T.bases, periodOf });
    const NA = (why) => el('abbr', { class: 'pz-am-na', title: why, tabindex: '0' }, 'N/A');
    const srcWord = (r) => (r.kind === 'r' ? 'Reported figure' : r.kind === 'c' ? 'Calculated from the monthly returns' : '');
    const tbody = el('tbody', null, rs.map(r => {
      const left = [r.missing ? r.missing + ' without a figure' : null, r.otherMonth ? r.otherMonth + ' with a YTD to another month' : null].filter(Boolean);
      const v = r.gap && r.gap.verdict;
      const posText = !r.gap ? null : v === 'equal' ? 'At the median' : v === 'better' ? 'Ahead of median' : 'Behind median';
      // 18 Dec 2026: five columns that fit the card at 390 px and at 1400 px; the position (ahead / behind the median) sits
      // under the difference, the rank reads "232 of 247" with "funds with a figure" in its tooltip
      return el('tr', null,
        el('th', { scope: 'row' }, r.label),
        el('td', { class: 'num pz-am-t' }, r.tText ? el('span', { title: r.tTitle + (r.kind ? ' (' + srcWord(r) + ')' : '') }, r.tText) : NA(r.why.t)),
        el('td', { class: 'num' }, r.medText ? el('span', { title: 'Median of the ' + r.have + ' funds with a figure' + (left.length ? '; left out: ' + left.join(', ') : '') }, r.medText) : NA(r.why.med)),
        el('td', { class: 'num pz-am-gap' + (v ? ' pz-am-' + v : '') }, r.gapText ? [el('span', { class: 'pz-am-gv', title: 'Taranis minus the peer median, in percentage points' + (r.drawdown ? ' (for drawdown, + = a smaller fall)' : '') }, r.gapText),
          el('span', { class: 'pz-am-verdict pz-am-' + v }, (v === 'better' ? '▲ ' : v === 'worse' ? '▼ ' : '= ') + posText)] : NA(r.why.t || r.why.med)),
        el('td', { class: 'num pz-am-rank' }, r.rank ? el('span', { title: 'Rank ' + r.rank.rank + ' of ' + r.rank.of + ' funds with a figure. ' + (r.standing ? 'Percentile ' + r.standing.percentile + ' (100 = best). ' : '') + 'Rank 1 = best' + (r.drawdown ? ' (the smallest fall)' : '') + '. Taranis is counted in the total.' },
          el('b', null, String(r.rank.rank)), el('span', { class: 'pz-am-cap' }, ' of ' + r.rank.of)) : NA(r.why.rank)));
    }));
    const wrapT = (t) => (A.scrollTable ? A.scrollTable(t) : t);   // narrow screens: the table scrolls, the measure column stays
    const info = (window.PeersOverview && window.PeersOverview.infoTip) ? window.PeersOverview.infoTip('How to read this table', FOOT2) : null;
    host.append(
      el('h3', { class: 'pz-h3 pz-h3-0 pz-am-h' }, 'Taranis among the peers', info),
      wrapT(el('table', { class: 'pz-table pz-mini pz-am' },
        el('caption', { class: 'pz-am-cap0' }, 'Taranis against the peer median, with its rank among the funds with a figure'),
        el('thead', null, el('tr', null, [['Measure'], ['Taranis', 'num'], ['Peer median', 'num'], ['Difference', 'num'], ['Rank', 'num']]
          .map(([h, c]) => el('th', { scope: 'col', class: c || null }, h)))), tbody)),
      el('div', { class: 'pz-rv-actions pz-am-act' }, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => A.openTab('compare') }, 'Compare with Taranis')));
    if (!document.getElementById('pz-am-css')) {
      const css = el('style', { id: 'pz-am-css' });
      css.textContent = '.pz-am-h{display:flex;align-items:center;gap:6px}'
        + '.pz-am{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;font-size:11.5px}.pz-am-cap0{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}'
        + '.pz-am thead th{font-size:9.5px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;color:var(--ink-3,#00657B);background:none;border-bottom:1px solid var(--rule,#9FDCE9);padding:6px 6px;line-height:1.2;text-align:left}.pz-am thead th.num{text-align:right}'
        + '.pz-am tbody th,.pz-am tbody td{padding:8px 6px;border-bottom:1px solid var(--rule,#9FDCE9);vertical-align:middle;background:none}.pz-table.pz-am tbody tr:nth-child(n)>td,.pz-table.pz-am tbody tr:nth-child(n)>th{background:none;border-bottom:1px solid var(--rule,#9FDCE9)}'
        + '.pz-am .num{text-align:right;white-space:nowrap}.pz-am-t>span{font-weight:700;color:var(--pc-taranis-text, #936400)}.pz-am tbody th[scope=row]{font-weight:600;white-space:nowrap}'
        + '.pz-am-better{color:var(--good,#00657B)}.pz-am-worse{color:var(--bad,#936400)}.pz-am-equal{color:var(--ink-3,#00657B)}.pz-am-gv{display:block;font-weight:600}.pz-am-verdict{display:block;font-size:9.5px;font-weight:600;white-space:nowrap;margin-top:1px}.pz-am thead th{white-space:normal;vertical-align:bottom}'
        + '.pz-am-rank{white-space:nowrap}.pz-am-rank b{font-weight:650}.pz-am-cap{color:var(--ink-3,#00657B);font-size:10px}.pz-am [title]{cursor:help}'
        + '.pz-am-na{text-decoration:none;border-bottom:1px dotted currentColor;color:var(--ink-3,#00657B);cursor:help}.pz-am-act{justify-content:flex-end;margin-top:8px}'
        + '@media (max-width:640px){.pz-am{font-size:10.5px}.pz-am tbody th,.pz-am tbody td{padding:7px 3px}.pz-am thead th{padding:6px 3px;font-size:9px}.pz-am tbody th[scope=row]{white-space:normal;min-width:76px}.pz-am-verdict{font-size:9px}}';
      document.head.appendChild(css);
    }
  }
  const FOOT2 = ['Same period: every row compares Taranis with the peers for the same months. YTD uses only funds whose YTD runs to Taranis\'s reporting month.',
    'Funds without a figure are left out of the median and the rank; a missing figure is never read as zero.',
    'Rank 1 = best; for drawdown, the smallest fall. "of N" counts Taranis and the funds with a figure.',
    'Taranis\'s drawdown is calculated from its monthly returns for the year; the peers\' drawdowns are as reported.',
    'Hover a value for its source (reported or calculated) and who was left out.'];

  return { MINUS, MIN_RANGE, signed, fmtPct, fmtPp, measures, kindOf, gap, quartiles, standing, position, rows, FOOT, FOOT2, renderAmongCard };
});
