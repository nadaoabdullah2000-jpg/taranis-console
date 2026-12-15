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

  // ---- number formatting: 2 decimals, a true minus, a leading + on positive values ---------------------------------------------
  function signed(n, d) {
    const s = Math.abs(n).toFixed(d === undefined ? 2 : d), zero = Number(s) === 0;
    return (zero ? '' : n < 0 ? MINUS : '+') + s;
  }
  const fmtPct = (v) => (isNum(v) ? signed(Number(v) * 100) + '%' : null);
  const fmtPp = (pp) => (isNum(pp) ? signed(Number(pp)) + ' pp' : null);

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
    return measures(o.period).map(m => {
      const vals = peers.map(p => p[m.key]), have = vals.filter(isNum).length;
      const t = isNum(tv[m.key]) ? Number(tv[m.key]) : null;
      const med = P.median ? P.median(vals) : null, rank = P.rankAmong ? P.rankAmong(t, vals) : null;
      const kind = kindOf(m.key, bench, t), g = gap(t, med, m.drawdown), st = standing(t, vals), pos = position(t, vals, rank);
      const why = {
        t: t === null ? (m.key === 'max_dd' ? 'Not available: Taranis\'s drawdown needs every monthly return of the year.' : 'Not available: no stated figure for Taranis and the monthly returns do not cover this period.') : null,
        med: med === null ? 'Not available: no peer has this figure.' : null,
        rank: !rank ? (t === null ? 'Not available: Taranis has no figure.' : 'Not available: no peer has this figure.') : null };
      const tTitle = t === null ? why.t : kind === 'r' ? (m.key === 'ytd' ? 'Stated YTD' + (bases.ytd ? ' (' + bases.ytd + ')' : '') : 'Reported (stated) figure')
        : m.key === 'max_dd' ? 'Calculated from the monthly returns' + (bases.max_dd ? ': ' + bases.max_dd : '') : 'Calculated from the monthly returns';
      return { key: m.key, label: m.label, drawdown: !!m.drawdown, t, kind, tText: fmtPct(t), tTitle, med, medText: fmtPct(med), gap: g, gapText: g ? fmtPp(g.pp) : null,
        rank, rankText: rank ? rank.rank + ' / ' + rank.of : null, have, standing: st, position: pos, why,
        tip: t === null ? null : 'Taranis: ' + fmtPct(t) + ' · Median: ' + (fmtPct(med) || 'N/A') + ' · Percentile: ' + (st ? st.percentile : 'N/A') };
    });
  }
  const FOOT = ['Rank 1 = best (for drawdown, the smallest fall).', 'Funds without a figure are left out of the rank, the median and the position.',
    'Taranis\'s YTD is the stated figure.', 'Taranis\'s drawdown is calculated from its monthly returns; the peers\' drawdowns are as reported, each over its own period.',
    'Percentile 100 = best; Q1 = top quarter … Q4 = bottom quarter. Gap = Taranis minus the peer median, in percentage points: + is better for Taranis.'];

  // ---- the card (browser) -------------------------------------------------------------------------------------------------------
  function renderAmongCard(host, A, peers) {
    const T = A.taranis(), d = A.data() || {}, bench = (d.bench && d.bench.data) || {};
    const rs = rows({ tv: T.values, bench, period: d.bench && d.bench.period, peers, bases: T.bases });
    const NA = (why) => el('abbr', { class: 'pz-am-na', title: why, tabindex: '0' }, 'N/A');
    const tag = (k) => (k ? el('abbr', { class: 'pa-tag pa-' + k, title: k === 'r' ? 'Reported (stated figure)' : 'Calculated from the monthly returns' }, k === 'r' ? 'R' : 'C') : null);
    const chip = (st) => (st ? el('span', { class: 'pz-am-q pz-am-q' + st.quartile, title: 'Quartile ' + st.quartile + ' of 4 (Q1 = top quarter), percentile ' + st.percentile + ' (100 = best)' }, 'Q' + st.quartile) : null);
    const pct = (x) => (Math.max(0, Math.min(1, x)) * 100).toFixed(1) + '%';
    const bar = (r) => {
      const p = r.position;
      if (!p) return NA(r.why.t || r.why.med || 'Not available: no peer has this figure.');
      const label = r.label + ': Taranis ' + r.tText + (p.mode === 'range' ? ', peer median ' + r.medText + ', peer range ' + fmtPct(p.q.min) + ' to ' + fmtPct(p.q.max) + ', middle half ' + fmtPct(p.q.q1) + ' to ' + fmtPct(p.q.q3)
        : ', placed by rank ' + r.rankText) + (r.standing ? ', percentile ' + r.standing.percentile + ', quartile ' + r.standing.quartile : '');
      const kids = p.mode === 'range'
        ? [el('span', { class: 'pz-am-track', style: 'left:' + pct(p.track[0]) + ';width:' + pct(p.track[1] - p.track[0]) }),
          el('span', { class: 'pz-am-band', style: 'left:' + pct(p.band[0]) + ';width:' + pct(p.band[1] - p.band[0]) }),
          el('span', { class: 'pz-am-med', style: 'left:' + pct(p.median) })]
        : [el('span', { class: 'pz-am-track', style: 'left:0;width:100%' })];
      kids.push(el('span', { class: 'pz-am-dot', style: 'left:' + pct(p.dot) }));
      return el('div', { class: 'pz-am-pos' },
        el('span', { class: 'pz-am-bar', role: 'img', tabindex: '0', 'aria-label': label }, kids, el('span', { class: 'pz-am-tip', role: 'tooltip' }, r.tip)),
        p.mode === 'rank' ? el('span', { class: 'pz-am-byrank' }, 'by rank') : null);
    };
    const gapCell = (r) => {
      if (!r.gap) return el('td', { class: 'num' }, NA(r.why.t || r.why.med));
      const v = r.gap.verdict, arrow = v === 'better' ? '▲' : v === 'worse' ? '▼' : '=';
      return el('td', { class: 'num pz-am-gap pz-am-' + v }, el('span', { class: 'pz-am-pp' }, r.gapText), el('span', { class: 'pz-am-verdict' }, arrow + ' ' + v));
    };
    const tbody = el('tbody', null, rs.map(r => el('tr', null,
      el('th', { scope: 'row' }, r.label),
      el('td', { class: 'num pz-am-t' }, r.tText ? [el('span', { title: r.tTitle }, r.tText), tag(r.kind)] : NA(r.why.t)),
      el('td', { class: 'num' }, r.medText ? el('span', { title: 'Median of the ' + r.have + ' peers with a figure' }, r.medText) : NA(r.why.med)),
      gapCell(r),
      el('td', { class: 'num pz-am-rank' }, r.rankText ? [el('span', null, r.rankText), el('span', { class: 'pz-am-cap' }, 'of funds with a figure'), el('span', { class: 'pz-am-qm' }, chip(r.standing))] : NA(r.why.rank)),
      el('td', { class: 'pz-am-pcol' }, bar(r)))));
    const info = el('span', { class: 'pz-am-info' }, el('button', { class: 'pz-am-ib', type: 'button', 'aria-label': 'How to read this table', 'aria-describedby': 'pz-am-foot' }, 'ⓘ'),
      el('span', { class: 'pz-am-tip pz-am-foot', role: 'tooltip', id: 'pz-am-foot' }, FOOT.map(t => el('span', { class: 'pz-am-fl' }, t))));
    host.append(
      el('h3', { class: 'pz-h3 pz-h3-0 pz-am-h' }, 'Taranis among the peers', info),
      el('p', { class: 'pz-muted pz-am-sub' }, 'Taranis vs the peer set · rank 1 = best'),
      el('table', { class: 'pz-table pz-mini pz-am' },
        el('caption', { class: 'pz-am-cap0' }, 'Taranis against the peer median, with its rank and position among the peers with a figure'),
        el('thead', null, el('tr', null, [['Measure'], ['Taranis', 'num'], ['Peer median', 'num'], ['Gap vs median', 'num'], ['Rank', 'num'], ['Position', 'pz-am-pcol']]
          .map(([h, c]) => el('th', { scope: 'col', class: c || null }, h)))), tbody),
      el('div', { class: 'pz-rv-actions pz-am-act' }, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => A.openTab('compare') }, 'Compare with Taranis'),
        el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => A.openTab('charts') }, 'Open charts')));
    if (!document.getElementById('pz-am-css')) {
      const css = el('style', { id: 'pz-am-css' });
      css.textContent = '.pz-am-h{display:flex;align-items:center;gap:6px}.pz-am-sub{margin:2px 0 8px;font-size:12.5px}'
        + '.pz-am{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}.pz-am-cap0{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}'
        + '.pz-am thead th{font-size:10.5px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;color:var(--ink-3,#64748b);background:none;border-bottom:1px solid var(--rule,#e2e8f0);padding:6px 5px;line-height:1.2}'
        + '.pz-am{table-layout:auto}.pz-am tbody th,.pz-am tbody td{padding:9px 5px;border-bottom:1px solid var(--rule,#e2e8f0);vertical-align:middle;background:none}.pz-table.pz-am tbody tr:nth-child(n)>td,.pz-table.pz-am tbody tr:nth-child(n)>th{background:none;border-bottom:1px solid var(--rule,#e2e8f0)}.pz-table.pz-am tbody tr:nth-child(n):hover>td,.pz-table.pz-am tbody tr:nth-child(n):hover>th{background:color-mix(in srgb,var(--ink-2,#334155) 5%,var(--card,#fff))}'
        + '.pz-am .num{text-align:right;white-space:nowrap}.pz-am-t>span:first-child{font-weight:700}'
        + '.pz-am-gap{line-height:1.25}.pz-am-pp{display:block}.pz-am-verdict{display:block;font-size:11px}.pz-am-better{color:var(--good,#15803d)}.pz-am-worse{color:var(--bad,#b91c1c)}.pz-am-equal{color:var(--ink-3,#64748b)}'
        + '.pz-am-rank{line-height:1.25}.pz-am-cap{display:block;font-size:10px;color:var(--ink-3,#64748b);white-space:nowrap}.pz-am-qm{display:block;margin-top:3px}.pz-am tbody th[scope=row]{min-width:0;white-space:normal}'
        + '.pz-am-na{text-decoration:none;border-bottom:1px dotted currentColor;color:var(--ink-3,#64748b);cursor:help}'
        + '.pz-am-pcol{width:30%;min-width:90px}.pz-am-pos{display:flex;align-items:center;gap:8px}'
        + '.pz-am-bar{position:relative;flex:1;height:18px;min-width:70px;outline-offset:2px}.pz-am-bar>span:not(.pz-am-tip){position:absolute;top:50%;transform:translateY(-50%)}'
        + '.pz-am-track{height:6px;border-radius:3px;background:var(--rule,#e2e8f0)}.pz-am-band{height:6px;border-radius:3px;background:var(--ink-3,#64748b);opacity:.55}'
        + '.pz-am-med{width:2px;height:14px;margin-left:-1px;background:var(--ink,#0f172a)}'
        + '.pz-am-dot{width:11px;height:11px;margin-left:-5.5px;border-radius:50%;background:var(--pc-taranis,#D97706);border:2px solid var(--card,#fff);box-shadow:0 0 0 1px var(--pc-taranis,#D97706)}'
        + '.pz-am-byrank{font-size:10.5px;color:var(--ink-3,#64748b);white-space:nowrap}'
        + '.pz-am-q{display:inline-block;font-size:10.5px;font-weight:700;padding:1px 6px;border-radius:9px;border:1px solid currentColor;white-space:nowrap}'
        + '.pz-am-q1{color:var(--good,#15803d)}.pz-am-q2{color:var(--accent,#0e7490)}.pz-am-q3{color:var(--ink-3,#64748b)}.pz-am-q4{color:var(--bad,#b91c1c)}'
        + '.pz-am-info{position:relative;display:inline-flex}.pz-am-ib{border:0;background:none;padding:0 2px;font:inherit;font-size:15px;line-height:1;color:var(--ink-3,#64748b);cursor:help}'
        + '.pz-am-tip{display:none;position:absolute;z-index:30;left:50%;bottom:calc(100% + 6px);transform:translateX(-50%);background:var(--ink,#0f172a);color:var(--card,#fff);font-size:11.5px;font-weight:400;line-height:1.4;padding:6px 8px;border-radius:6px;white-space:nowrap;pointer-events:none;text-transform:none;letter-spacing:0}'
        + '.pz-am-bar .pz-am-tip{left:auto;right:0;transform:none;white-space:normal;width:max-content;max-width:230px}.pz-am-bar:hover .pz-am-tip,.pz-am-bar:focus .pz-am-tip{display:block}.pz-am-info:hover .pz-am-tip,.pz-am-ib:focus+.pz-am-tip{display:block}'
        + '.pz-am-foot{left:0;transform:none;top:calc(100% + 6px);bottom:auto;white-space:normal;width:min(340px,80vw)}.pz-am-fl{display:block;margin:2px 0}'
        + '.pz-am-act{justify-content:flex-end}'
        + '@media (max-width:640px){.pz-am .pz-am-pcol{display:none}.pz-am tbody th,.pz-am tbody td{padding:8px 3px}.pz-am thead th{padding:6px 3px}.pz-am-cap{white-space:normal}.pz-am-verdict{font-size:10.5px}}';
      document.head.appendChild(css);
    }
  }

  return { MINUS, MIN_RANGE, signed, fmtPct, fmtPp, measures, kindOf, gap, quartiles, standing, position, rows, FOOT, renderAmongCard };
});
