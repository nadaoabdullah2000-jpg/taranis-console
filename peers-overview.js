/* Taranis's Peers: the Overview's peer universe, its selection, Taranis's performance line and the index benchmarking card
   (16 Dec 2026, Peers redesign stage 2).
   Rules:
   - The universe is the active fund records only (no deleted, merged or inactive rows), the same set as the Funds tab and Analytics.
   - Each underlying fund is counted once: records with the same fund name (ignoring case, spacing and punctuation only; a UCITS or onshore twin
     with its own name is a separate vehicle and stays separate)
     form one group, represented by the record with the most figures. Nothing is merged or changed in the database; the
     groups are listed so a person can decide.
   - A selection (a TMS bucket, several buckets, or chosen funds) narrows the Overview in place; it never opens another tab.
   - Missing figures stay missing: never zero, never estimated.
   - Index figures (With Intelligence indices) come only from the peer_indices table; nothing is invented when it is empty.
   Pure functions run in node for the tests; the render functions need the browser (el() from app.js). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(() => require('./peers-core.js'), () => require('./peers-stats.js'));
  else root.PeersOverview = factory(() => root.PeersCore, () => root.PeersStats);
})(typeof self !== 'undefined' ? self : this, function (getCore, getStats) {
  'use strict';
  const isNum = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  const BUCKETS = ['High', 'Medium', 'Low'];
  const NONE = 'n/a';                     // the selection key for "Not classified"
  const FIG_KEYS = ['nov', 'sep_nov', 'ytd', 'max_dd', 'r2025', 'ann3y'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthLabel = (m) => (m && /^\d{4}-\d{2}/.test(m) ? MON[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4) : 'month unknown');

  // ---- the universe ---------------------------------------------------------------------------------------------------------
  function eligible(p) {
    return !!p && !p.deleted_at && !p.merged_into && String(p.status || 'active').toLowerCase() === 'active';
  }
  // the fund-name key that identifies the same fund stored twice (exact name, ignoring case, spacing and punctuation)
  function fundKey(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }
  function figureCount(p, aumOf) {
    return FIG_KEYS.filter(k => isNum(p[k])).length + (aumOf && isNum(aumOf(p)) ? 1 : 0);
  }
  /* dedupe(list, aumOf) -> { funds, groups, alias }
     funds: one record per fund (the representative); groups: [{ key, rep, members, buckets, conflict }] for funds stored more
     than once; alias: Map(record id -> representative id), so a choice of either record selects the fund. */
  function dedupe(list, aumOf) {
    const by = new Map();
    for (const p of list) { const k = fundKey(p.name) || 'id:' + p.id; if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
    const funds = [], groups = [], alias = new Map();
    for (const [key, ms] of by) {
      const sorted = ms.slice().sort((a, b) => figureCount(b, aumOf) - figureCount(a, aumOf) || (b.wi_id ? 1 : 0) - (a.wi_id ? 1 : 0) || String(a.id).localeCompare(String(b.id)));
      const rep = sorted[0];
      funds.push(rep);
      for (const m of ms) alias.set(m.id, rep.id);
      if (ms.length > 1) {
        const buckets = [...new Set(ms.map(m => m.bucket || null))];
        groups.push({ key, rep, members: sorted, buckets, conflict: buckets.length > 1 });
      }
    }
    return { funds, groups, alias };
  }
  // the selection kept in the URL (FIL.ov): bucket names, 'n/a' for not classified, 'fund:<id>' for chosen funds
  function parseSel(ov) {
    const xs = [].concat(ov || []).map(String).filter(Boolean);
    return { buckets: xs.filter(x => !x.startsWith('fund:')), funds: xs.filter(x => x.startsWith('fund:')).map(x => x.slice(5)) };
  }
  function selWords(sel, byId) {
    if (sel.funds.length) return sel.funds.length === 1 ? ((byId && byId.get(sel.funds[0]) || {}).name || '1 fund') : sel.funds.length + ' chosen funds';
    if (sel.buckets.length) return sel.buckets.map(b => (b === NONE ? 'Not classified' : b)).join(' + ');
    return 'All funds';
  }
  /* universe(all, ov, aumOf) -> { base, list, sel, groups, alias, left }
     base: the de-duplicated active funds (before the selection); list: after the selection; left: records not counted, by reason. */
  function universe(all, ov, aumOf) {
    const rows = all || [], act = rows.filter(eligible);
    const left = { merged: rows.filter(p => p && p.merged_into).length,
      inactive: rows.filter(p => p && !p.merged_into && !p.deleted_at && String(p.status || 'active').toLowerCase() !== 'active').length };
    const d = dedupe(act, aumOf);
    left.duplicate = act.length - d.funds.length;
    const sel = parseSel(ov);
    let list = d.funds;
    if (sel.funds.length) { const want = new Set(sel.funds.map(id => d.alias.get(id) || id)); list = d.funds.filter(p => want.has(p.id)); }
    else if (sel.buckets.length) list = d.funds.filter(p => sel.buckets.includes(p.bucket || NONE));
    return { base: d.funds, list, sel, groups: d.groups, alias: d.alias, left, records: act.length };
  }
  function bucketCounts(funds) {
    const c = { High: 0, Medium: 0, Low: 0 }; c[NONE] = 0;
    for (const p of funds) c[p.bucket && c[p.bucket] !== undefined ? p.bucket : NONE]++;
    return c;
  }
  /* coverage(list, month, periodOf): what the funds in view have, for the audit tiles
     month: Taranis's reporting month 'YYYY-MM'; periodOf(p, 'ytd') -> 'YYYY-MM' */
  function coverage(list, month, periodOf) {
    const out = { funds: list.length, nov: 0, ytd: 0, ytdSame: 0, ytdOther: 0, ytdUnknown: 0, dd: 0, none: 0, otherMonths: new Map() };
    for (const p of list) {
      if (isNum(p.nov)) out.nov++;
      if (isNum(p.max_dd)) out.dd++;
      if (isNum(p.ytd)) {
        out.ytd++;
        const m = periodOf ? periodOf(p, 'ytd') : null;
        if (!m) out.ytdUnknown++;
        else if (month && m === month) out.ytdSame++;
        else { out.ytdOther++; out.otherMonths.set(m, (out.otherMonths.get(m) || 0) + 1); }
      }
      if (!['nov', 'sep_nov', 'ytd', 'r2025'].some(k => isNum(p[k]))) out.none++;
    }
    return out;
  }

  // ---- Taranis's performance line ------------------------------------------------------------------------------------------
  // growth of 1 over the stored monthly returns; a gap restarts nothing silently: the line breaks there (segments)
  function growthPath(months) {
    const segs = []; let cur = null, w = 1, prev = null;
    const apart = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
    for (const m of months || []) {
      if (!isNum(m.value)) continue;
      if (!cur || (prev && apart(prev, m.period) !== 1)) { cur = []; segs.push(cur); w = 1; }
      w *= 1 + Number(m.value); prev = m.period;
      cur.push({ period: m.period, value: w - 1, month: Number(m.value) });
    }
    return segs;
  }

  // ---- index benchmarking -------------------------------------------------------------------------------------------------
  /* indexRows(rows): the stored index figures, latest period first per index: [{ key, name, provider, period, as_of, nov, ytd, ytd_period, source, notes }] */
  function indexList(rows) {
    const by = new Map();
    for (const r of rows || []) {
      if (!r || !r.name) continue;
      const k = String(r.name);
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(r);
    }
    return [...by.entries()].map(([name, rs]) => {
      const s = rs.slice().sort((a, b) => String(b.period || '').localeCompare(String(a.period || '')));
      return { name, provider: s[0].provider || 'With Intelligence', periods: s };
    }).sort((a, b) => lsFirst(a.name) - lsFirst(b.name) || a.name.localeCompare(b.name));
  }
  // the broad Long/Short Equity index is Taranis's own comparison (WI profile card): it comes first and is shown by default
  const lsFirst = (n) => (/long\s*\/\s*short equity hedge fund index/i.test(n) ? 0 : 1);
  /* vsIndex(list, idx, opts): each fund's November and YTD against the index, in percentage points (+ = ahead of the index)
     opts: { month (the index period 'YYYY-MM'), periodOf } ; YTD is compared only when the fund's YTD runs to the index's month */
  function vsIndex(list, idx, opts) {
    const o = opts || {}, month = o.month || (idx && idx.period) || null;
    const rows = [], noNov = [], ytdOther = [];
    for (const p of list) {
      const nov = isNum(p.nov) ? Number(p.nov) : null;
      const ym = isNum(p.ytd) && o.periodOf ? o.periodOf(p, 'ytd') : null;
      const ytd = isNum(p.ytd) && month && ym === month ? Number(p.ytd) : null;
      if (isNum(p.ytd) && ytd === null) ytdOther.push({ p, month: ym });
      if (nov === null && ytd === null) { noNov.push(p); continue; }
      rows.push({ p, nov, ytd, dNov: nov !== null && isNum(idx && idx.nov) ? (nov - Number(idx.nov)) * 100 : null,
        dYtd: ytd !== null && isNum(idx && idx.ytd) ? (ytd - Number(idx.ytd)) * 100 : null });
    }
    const beat = (k) => { const xs = rows.filter(r => isNum(r[k])); return { n: xs.length, ahead: xs.filter(r => r[k] > 0).length }; };
    return { rows, noFigure: noNov, ytdOther, nov: beat('dNov'), ytd: beat('dYtd') };
  }

  // ===================================================================================================== browser rendering
  const svgEsc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (v, d) => { const P = getCore(); return P && P.fmtPct ? P.fmtPct(v, d === undefined ? 2 : d) : (isNum(v) ? (Number(v) * 100).toFixed(d === undefined ? 2 : d) + '%' : 'n/a'); };
  const fmtPp = (pp) => (isNum(pp) ? (pp > 0 ? '+' : pp < 0 ? '−' : '') + Math.abs(pp).toFixed(2) + ' pp' : 'n/a');
  function infoTip(label, lines, cls) {
    const id = 'pov-tip-' + Math.random().toString(36).slice(2, 9);
    return el('span', { class: 'pov-info ' + (cls || '') },
      el('button', { class: 'pov-ib', type: 'button', 'aria-label': label, 'aria-describedby': id }, 'i'),
      el('span', { class: 'pov-tip', role: 'tooltip', id }, [].concat(lines).filter(Boolean).map(t => el('span', { class: 'pov-tl' }, t))));
  }
  const tagRC = (k, title) => el('abbr', { class: 'pov-rc pov-' + k, title: title || (k === 'r' ? 'Reported figure' : 'Calculated from the monthly returns') }, k === 'r' ? 'R' : 'C');

  /* Taranis's cumulative performance: a blue line of the compounded monthly returns, with the year's maximum drawdown shaded */
  function stripChart(T) {
    const segs = growthPath(T.months || []);
    const pts = segs.flat();
    if (pts.length < 2) return null;
    const W = 420, H = 150, L = 40, R = 52, Tp = 12, B = 22;
    const vals = pts.map(p => p.value).concat([0]);
    let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * 0.12 || 0.01; lo -= pad; hi += pad;
    const n = pts.length, x = (i) => L + (n === 1 ? 0 : (i / (n - 1)) * (W - L - R)), y = (v) => Tp + (1 - (v - lo) / (hi - lo)) * (H - Tp - B);
    const idx = new Map(pts.map((p, i) => [p.period, i]));
    const ticks = [], step = niceStep((hi - lo) / 3);
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-12; v += step) ticks.push(v);
    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="pov-line" role="img" aria-labelledby="pov-line-t" preserveAspectRatio="xMidYMid meet">'
      + '<title id="pov-line-t">Taranis cumulative performance, ' + svgEsc(monthLabel(pts[0].period)) + ' to ' + svgEsc(monthLabel(pts[n - 1].period)) + ': ' + svgEsc(fmt(pts[n - 1].value)) + '</title>';
    if (T.dd && T.dd.from !== undefined && idx.has(T.dd.to)) {
      const a = T.dd.from && idx.has(T.dd.from) ? x(idx.get(T.dd.from)) : x(Math.max(0, idx.get(T.dd.to) - 1)), b = x(idx.get(T.dd.to));
      svg += '<rect class="pov-dd" x="' + a.toFixed(1) + '" y="' + Tp + '" width="' + Math.max(2, b - a).toFixed(1) + '" height="' + (H - Tp - B) + '"><title>Maximum drawdown ' + svgEsc(fmt(T.dd.value)) + ': peak ' + svgEsc(T.dd.from ? 'end of ' + monthLabel(T.dd.from) : 'start of the year') + ', trough end of ' + svgEsc(monthLabel(T.dd.to)) + '</title></rect>';
    }
    for (const t of ticks) svg += '<line class="pov-grid' + (Math.abs(t) < 1e-12 ? ' pov-zero' : '') + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(t).toFixed(1) + '" y2="' + y(t).toFixed(1) + '"/>'
      + '<text class="pov-ax" x="' + (L - 5) + '" y="' + (y(t) + 3.5).toFixed(1) + '" text-anchor="end">' + svgEsc(fmt(t, Math.abs(step) < 0.01 ? 1 : 0)) + '</text>';
    const every = n > 12 ? 3 : n > 6 ? 2 : 1;
    pts.forEach((p, i) => { if (i % every === 0 || i === n - 1) svg += '<text class="pov-ax" x="' + x(i).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + svgEsc(MON[Number(p.period.slice(5, 7)) - 1] + (p.period.slice(5, 7) === '01' || i === 0 ? ' ' + p.period.slice(2, 4) : '')) + '</text>'; });
    for (const s of segs) {
      const d = s.map((p, j) => (j ? 'L' : 'M') + x(idx.get(p.period)).toFixed(1) + ' ' + y(p.value).toFixed(1)).join(' ');
      const area = d + ' L' + x(idx.get(s[s.length - 1].period)).toFixed(1) + ' ' + y(0).toFixed(1) + ' L' + x(idx.get(s[0].period)).toFixed(1) + ' ' + y(0).toFixed(1) + ' Z';
      svg += '<path class="pov-area" d="' + area + '"/><path class="pov-path" d="' + d + '"/>';
    }
    pts.forEach((p, i) => { svg += '<circle class="pov-pt" tabindex="0" cx="' + x(i).toFixed(1) + '" cy="' + y(p.value).toFixed(1) + '" r="3"><title>' + svgEsc(monthLabel(p.period) + ': month ' + fmt(p.month) + ' (R), cumulative ' + fmt(p.value) + ' (C)') + '</title></circle>'; });
    const last = pts[n - 1];
    svg += '<text class="pov-last" x="' + (x(n - 1) + 6).toFixed(1) + '" y="' + (y(last.value) + 4).toFixed(1) + '">' + svgEsc(fmt(last.value, 1)) + '</text></svg>';
    const holder = el('div', { class: 'pov-line-box' }); holder.innerHTML = svg;
    return el('figure', { class: 'pov-chart' },
      el('figcaption', { class: 'pov-cap' }, el('span', { class: 'pov-key' }, el('i', { class: 'pov-sw' }), 'Taranis cumulative'), ' ', tagRC('c', 'Calculated: the reported monthly returns compounded'),
        T.dd ? el('span', { class: 'pov-key pov-key-dd' }, el('i', { class: 'pov-sw-dd' }), 'Max drawdown period') : null),
      holder);
  }
  function niceStep(raw) {
    if (!(raw > 0)) return 0.01;
    const p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
  }
  function ddInfo(T) {
    const dd = T.dd;
    return infoTip('What maximum drawdown means', [
      'Maximum drawdown: the largest fall from a peak in cumulative value to a later low, before a new peak.',
      'How it is calculated: start at 1, compound each monthly return (value × (1 + return)), keep the highest value reached so far, and take the lowest of (value ÷ highest so far − 1).',
      dd ? 'Taranis ' + (T.year || '') + ': ' + fmt(dd.value) + ', from the peak ' + (dd.from ? 'at the end of ' + monthLabel(dd.from) : 'at the start of the year') + ' to the low at the end of ' + monthLabel(dd.to) + '. Calculated (C) from the reported monthly returns.' : 'Not available: it needs every monthly return of the year.',
      'Month-end data only: a fall and recovery within a month is not seen.']);
  }

  /* the selection bar: All funds / High / Medium / Low / Not classified, a fund picker, and Reset */
  function renderSelectionBar(host, A, U, onChange) {
    const c = bucketCounts(U.base), sel = U.sel, d = A.data() || {};
    const set = (ov) => { onChange(ov); };
    const isAll = !sel.funds.length && !sel.buckets.length;
    const btn = (key, label, n, cls) => {
      const on = key === null ? isAll : !sel.funds.length && sel.buckets.includes(key);
      return el('button', { class: 'pov-seg ' + (cls || '') + (on ? ' on' : ''), type: 'button', 'aria-pressed': String(on),
        onclick: () => set(key === null ? [] : on ? sel.buckets.filter(b => b !== key) : sel.buckets.concat([key])) },
        el('span', { class: 'pov-seg-l' }, label), el('span', { class: 'pov-seg-n' }, String(n)));
    };
    const input = el('input', { type: 'search', class: 'pov-pick', placeholder: 'Choose a fund…', 'aria-label': 'Choose a fund to compare', autocomplete: 'off' });
    const list = el('div', { class: 'pov-hits', role: 'listbox', hidden: '' });
    const pick = (p) => { const cur = sel.funds.slice(); if (!cur.includes(p.id)) cur.push(p.id); input.value = ''; list.hidden = true; set(cur.map(id => 'fund:' + id)); };
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase(); while (list.firstChild) list.removeChild(list.firstChild);
      if (q.length < 2) { list.hidden = true; return; }
      const hits = U.base.filter(p => (p.name + ' ' + (p.manager || '')).toLowerCase().includes(q)).slice(0, 8);
      for (const p of hits) list.appendChild(el('button', { class: 'pov-hit', role: 'option', type: 'button', onclick: () => pick(p) },
        el('span', null, p.name), el('span', { class: 'pov-hit-m' }, [p.bucket || 'Not classified', p.manager].filter(Boolean).join(' · '))));
      if (!hits.length) list.appendChild(el('span', { class: 'pov-hit-none' }, 'No fund matches'));
      list.hidden = false;
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { list.hidden = true; input.value = ''; } });
    const chosen = sel.funds.map(id => d.byId && d.byId.get(id)).filter(Boolean);
    host.appendChild(el('div', { class: 'pov-sel', role: 'group', 'aria-label': 'Peer universe shown on the Overview' },
      el('div', { class: 'pov-segs' }, btn(null, 'All funds', U.base.length, 'pov-all'),
        ...BUCKETS.map(b => btn(b, b, c[b], 'pov-' + b.toLowerCase())), btn(NONE, 'Not classified', c[NONE], 'pov-none')),
      el('div', { class: 'pov-pickwrap' }, input, list),
      chosen.length ? el('div', { class: 'pov-chips' }, chosen.map(p => el('span', { class: 'pov-chip' }, p.name,
        el('button', { type: 'button', class: 'pov-chip-x', 'aria-label': 'Remove ' + p.name, onclick: () => set(sel.funds.filter(id => id !== p.id).map(id => 'fund:' + id)) }, '×')))) : null,
      isAll ? null : el('button', { class: 'btn btn-sm pov-reset', type: 'button', onclick: () => set([]) }, 'Reset to all funds')));
    host.appendChild(el('p', { class: 'pov-showing', role: 'status' }, 'Showing ', el('b', null, selWords(sel, d.byId)), ': ' + U.list.length + ' fund' + (U.list.length === 1 ? '' : 's'),
      U.left.duplicate ? ' · ' + U.left.duplicate + ' duplicate record' + (U.left.duplicate === 1 ? '' : 's') + ' counted once' : '',
      U.left.merged || U.left.inactive ? ' · ' + (U.left.merged + U.left.inactive) + ' merged or inactive left out' : ''));
  }

  /* the duplicate groups (counted once), for the person to decide; nothing is merged here */
  function renderDuplicates(host, A, U) {
    if (!U.groups.length) return;
    const conflicts = U.groups.filter(g => g.conflict).length;
    host.appendChild(el('details', { class: 'pov-dups' },
      el('summary', null, U.groups.length + ' fund' + (U.groups.length === 1 ? ' is' : 's are') + ' stored twice and counted once',
        conflicts ? el('span', { class: 'pov-warn' }, ' · ' + conflicts + ' with different buckets') : null),
      el('p', { class: 'pov-muted' }, 'Same fund name in two records. The record with more figures is used in the statistics; nothing is merged. Decide in Match review.'),
      el('ul', { class: 'pov-dup-list' }, U.groups.map(g => el('li', null, el('b', null, g.rep.name), ': ',
        g.members.map((m, i) => [i ? ', ' : '', el('button', { class: 'pz-open', type: 'button', onclick: () => A.openDrawer(m.id) }, m.id), ' (' + (m.bucket || 'Not classified') + (m === g.rep ? ', used' : '') + ')']).flat())))));
  }

  /* the index benchmarking card: Taranis, the funds in view and a With Intelligence index, November and YTD */
  function renderIndexCard(host, A, list, opts) {
    const o = opts || {}, d = A.data() || {}, T = A.taranis(), S = getStats();
    const periodOf = (p, k) => (S && S.figurePeriod ? S.figurePeriod(p, k) : null);
    const idxs = indexList(d.indices || []);
    host.appendChild(el('h3', { class: 'pz-h3 pz-h3-0 pov-h' }, 'Index benchmarking',
      infoTip('About index benchmarking', ['Compares Taranis and the funds in view with a With Intelligence index, for November and YTD.',
        'YTD is compared only with funds whose YTD runs to the same month as the index.', 'Index figures are shown only as stored; none are estimated.',
        'Differences are in percentage points (pp): + means ahead of the index.'])));
    if (!d.indicesReady) {
      host.appendChild(el('div', { class: 'pov-empty' }, el('span', { class: 'pov-await' }, 'Awaiting setup'),
        el('p', null, 'The index table is not set up yet. Once it is, each With Intelligence index (name, reporting month, as-at date, November and YTD) can be added, and this section compares it with Taranis and every fund in view.')));
      return;
    }
    if (!idxs.length) {
      host.appendChild(el('div', { class: 'pov-empty' }, el('span', { class: 'pov-await' }, 'Awaiting setup'),
        el('p', null, 'The index table is ready, but no With Intelligence index figures have been provided yet. Once the actual figures are added (November and YTD, with the reporting month and as-at date), they appear here against Taranis and the funds in view.')));
      return;
    }
    const pickKey = o.index && idxs.find(x => x.name === o.index) ? o.index : idxs[0].name;
    const I = idxs.find(x => x.name === pickKey), cur = I.periods[0];
    const month = String(cur.period || '').slice(0, 7);
    const sel = el('select', { class: 'pov-isel', 'aria-label': 'Index' }, idxs.map(x => { const op = el('option', { value: x.name }, x.name); if (x.name === pickKey) op.selected = true; return op; }));
    sel.addEventListener('change', () => o.onIndex && o.onIndex(sel.value));
    const tv = T.values || {}, tMonth = String((d.bench && d.bench.period) || '').slice(0, 7);
    const res = vsIndex(list, cur, { month, periodOf });
    const P = getCore();
    const medNov = P.median(res.rows.map(r => r.nov)), medYtd = P.median(res.rows.map(r => r.ytd));
    const tYtd = tMonth === month ? tv.ytd : null;
    host.appendChild(el('div', { class: 'pov-ihead' }, el('label', { class: 'pov-ilab' }, 'Index ', sel),
      el('span', { class: 'pov-meta' }, 'Reporting month ' + monthLabel(month) + (cur.as_of ? ' · as at ' + cur.as_of : '') + ' · ' + (cur.provider || 'With Intelligence'))));
    // the bars: index (blue), Taranis (orange), peer median (grey), for November and YTD
    const series = [['Index', 'idx', cur.nov, cur.ytd], ['Taranis', 'tar', tv.nov, tYtd], ['Peer median', 'med', medNov, medYtd]];
    host.appendChild(barsSvg(series, ['November', 'YTD to ' + monthLabel(month)]));
    const d1 = (a, b) => (isNum(a) && isNum(b) ? (Number(a) - Number(b)) * 100 : null);
    const ahead = (pp) => (pp === null ? el('span', { class: 'pov-na' }, 'n/a') : el('span', { class: 'pov-delta ' + (pp > 0 ? 'up' : pp < 0 ? 'down' : '') }, (pp > 0 ? '▲ ' : pp < 0 ? '▼ ' : '') + fmtPp(pp)));
    host.appendChild(el('div', { class: 'pov-ivs' },
      el('div', null, el('span', { class: 'pov-k' }, 'Taranis vs index, November'), ahead(d1(tv.nov, cur.nov))),
      el('div', null, el('span', { class: 'pov-k' }, 'Taranis vs index, YTD'), tMonth === month ? ahead(d1(tv.ytd, cur.ytd)) : el('span', { class: 'pov-na', title: 'Taranis\'s YTD runs to ' + monthLabel(tMonth) }, 'different month')),
      el('div', null, el('span', { class: 'pov-k' }, 'Funds ahead of the index, November'), el('b', null, res.nov.ahead + ' of ' + res.nov.n)),
      el('div', null, el('span', { class: 'pov-k' }, 'Funds ahead of the index, YTD'), el('b', null, res.ytd.ahead + ' of ' + res.ytd.n))));
    // every fund against the index
    // 18 Dec 2026: ordered by TMS bucket and completeness (High with November and a same-month YTD first, ... Not classified
    // last), then by YTD, then November, best first; a group heading row names each group. Missing stays n/a, never 0.
    const ord = P.tmsOrder ? P.tmsOrder(res.rows, { bucketOf: (r) => r.p.bucket, values: (r) => [r.nov, r.ytd], perf: (r) => [r.ytd, r.nov], nameOf: (r) => r.p.name })
      : { rows: res.rows, groups: [{ label: '', rows: res.rows }] };
    const rows = ord.rows;
    const naWhy = (r, k) => el('span', { class: 'pov-na', title: k === 'ytd' ? (isNum(r.p.ytd) ? 'YTD runs to another month than the index' : 'No YTD reported') : 'No November figure' }, 'n/a');
    const tbl = el('table', { class: 'pz-table pov-itable' },
      el('thead', null, el('tr', null, ['Fund', 'Bucket', 'November', 'vs index', 'YTD', 'vs index'].map((h, i) => el('th', { scope: 'col', class: i > 1 ? 'num' : null }, h)))),
      el('tbody', null, ord.groups.map(g => [g.label ? el('tr', { class: 'pz-sec pov-igrp' }, el('th', { scope: 'rowgroup', colspan: '6' }, g.label + ' (' + g.rows.length + ')')) : null].concat(g.rows.map(r => el('tr', null,
        el('td', null, el('button', { class: 'pz-open', type: 'button', onclick: () => A.openDrawer(r.p.id) }, r.p.name)),
        el('td', null, A.bucketChip(r.p.bucket)),
        el('td', { class: 'num' }, isNum(r.nov) ? fmt(r.nov) : naWhy(r, 'nov')), el('td', { class: 'num' }, ahead(r.dNov)),
        el('td', { class: 'num' }, isNum(r.ytd) ? fmt(r.ytd) : naWhy(r, 'ytd')), el('td', { class: 'num' }, ahead(r.dYtd)))))).flat()));
    host.appendChild(el('details', { class: 'pov-idet' }, el('summary', null, 'Each fund against the index (' + rows.length + ')'), A.scrollTable ? A.scrollTable(tbl) : tbl,
      el('p', { class: 'pov-muted' }, res.noFigure.length + ' without a November or same-month YTD figure; ' + res.ytdOther.length + ' with a YTD to another month (not compared on YTD).')));
    host.appendChild(el('p', { class: 'pov-src' }, 'Source: ' + (cur.source || cur.provider || 'With Intelligence') + (cur.notes ? ' · ' + cur.notes : '')));
  }
  // grouped horizontal bars, one block per measure; series: [[label, cls, v1, v2]]
  function barsSvg(series, measures) {
    const W = 560, rowH = 18, gap = 10, L = 96, R = 70;
    const vals = series.flatMap(s => [s[2], s[3]]).filter(isNum).map(Number).concat([0]);
    const lo = Math.min(...vals), hi = Math.max(...vals), span = (hi - lo) || 0.01;
    const H = measures.length * (series.length * rowH + gap + 16) + 6;
    const x = (v) => L + ((v - lo) / span) * (W - L - R);
    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="pov-bars" role="img" aria-label="' + svgEsc(series.map(s => s[0] + ': November ' + fmt(s[2]) + ', YTD ' + fmt(s[3])).join('; ')) + '">';
    let yy = 4;
    measures.forEach((mName, mi) => {
      svg += '<text class="pov-bm" x="0" y="' + (yy + 11) + '">' + svgEsc(mName) + '</text>'; yy += 16;
      const top = yy;
      series.forEach((s) => {
        const v = s[2 + mi];
        svg += '<text class="pov-bl" x="' + (L - 6) + '" y="' + (yy + 12.5) + '" text-anchor="end">' + svgEsc(s[0]) + '</text>';
        if (isNum(v)) {
          const a = x(Math.min(0, v)), b = x(Math.max(0, v));
          svg += '<rect class="pov-b pov-b-' + s[1] + '" x="' + a.toFixed(1) + '" y="' + (yy + 3) + '" width="' + Math.max(1.5, b - a).toFixed(1) + '" height="' + (rowH - 5) + '" rx="2"><title>' + svgEsc(s[0] + ', ' + mName + ': ' + fmt(v)) + '</title></rect>'
            + '<text class="pov-bv" x="' + (x(Math.max(0, v)) + 5).toFixed(1) + '" y="' + (yy + 12.5) + '">' + svgEsc(fmt(v)) + '</text>';
        } else svg += '<text class="pov-bv pov-bna" x="' + (x(0) + 5).toFixed(1) + '" y="' + (yy + 12.5) + '">n/a</text>';
        yy += rowH;
      });
      svg += '<line class="pov-b0" x1="' + x(0).toFixed(1) + '" x2="' + x(0).toFixed(1) + '" y1="' + top + '" y2="' + yy + '"/>';
      yy += gap;
    });
    svg += '</svg>';
    const box = el('div', { class: 'pov-bars-box' }); box.innerHTML = svg;
    return el('figure', { class: 'pov-fig' }, box, el('figcaption', { class: 'pov-legend' },
      [['idx', 'With Intelligence index'], ['tar', 'Taranis'], ['med', 'Peer median (funds in view)']].map(([c, t]) => el('span', { class: 'pov-key' }, el('i', { class: 'pov-sw-b pov-b-' + c }), t))));
  }

  const CSS = ''
    + '.pov-sel{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin:0 0 4px}.pov-segs{display:flex;flex-wrap:wrap;gap:4px}'
    + '.pov-seg{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--rule,#cbd5e1);background:var(--card,#fff);color:var(--ink,#0f172a);border-radius:999px;padding:4px 6px 4px 11px;font:inherit;font-size:12.5px;cursor:pointer}'
    + '.pov-seg-n{font-size:11px;min-width:20px;text-align:center;padding:0 6px;border-radius:999px;background:var(--paper,#eef2f6);font-variant-numeric:tabular-nums}'
    + '.pov-seg:hover{border-color:var(--ink-3,#64748b)}.pov-seg.on{border-color:var(--ink,#0f172a);box-shadow:inset 0 0 0 1px var(--ink,#0f172a);font-weight:600}'
    + '.pov-high .pov-seg-l::before,.pov-medium .pov-seg-l::before,.pov-low .pov-seg-l::before,.pov-none .pov-seg-l::before{content:"";display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px;vertical-align:0}'
    + '.pov-high .pov-seg-l::before{background:var(--bk-high)}.pov-medium .pov-seg-l::before{background:var(--bk-medium)}.pov-low .pov-seg-l::before{background:var(--bk-low)}.pov-none .pov-seg-l::before{background:transparent;border:1px dashed var(--ink-3,#64748b)}'
    + '.pov-pickwrap{position:relative}.pov-pick{font:inherit;font-size:12.5px;padding:5px 10px;border:1px solid var(--rule,#cbd5e1);border-radius:999px;background:var(--card);color:var(--ink);width:200px}'
    + '.pov-hits{position:absolute;z-index:40;top:calc(100% + 4px);left:0;min-width:300px;max-width:90vw;background:var(--card,#fff);border:1px solid var(--rule,#cbd5e1);border-radius:8px;padding:4px;display:flex;flex-direction:column}'
    + '.pov-hits[hidden]{display:none}.pov-hit{display:flex;flex-direction:column;align-items:flex-start;text-align:left;border:0;background:none;padding:5px 8px;border-radius:6px;font:inherit;font-size:12.5px;color:var(--ink);cursor:pointer}.pov-hit:hover,.pov-hit:focus-visible{background:var(--paper)}'
    + '.pov-hit-m,.pov-hit-none{font-size:11px;color:var(--ink-3,#64748b)}.pov-hit-none{padding:5px 8px}'
    + '.pov-chips{display:flex;flex-wrap:wrap;gap:4px}.pov-chip{display:inline-flex;align-items:center;gap:4px;font-size:12px;padding:2px 4px 2px 9px;border-radius:999px;border:1px solid var(--ink-3,#64748b);background:var(--paper)}'
    + '.pov-chip-x{border:0;background:none;font:inherit;font-size:14px;line-height:1;cursor:pointer;color:var(--ink-3);padding:0 3px}.pov-reset{margin-left:auto}'
    + '.pov-showing{font-size:12px;color:var(--ink-3,#64748b);margin:2px 0 10px}.pov-showing b{color:var(--ink,#0f172a)}'
    + '.pov-dups{font-size:12px;margin:0 0 10px;color:var(--ink-2)}.pov-dups summary{cursor:pointer}.pov-warn{color:var(--signal,#946500)}.pov-dup-list{margin:4px 0;padding-left:18px;line-height:1.6}'
    + '.pov-muted{font-size:11.5px;color:var(--ink-3,#64748b);margin:4px 0}.pov-info{position:relative;display:inline-flex;vertical-align:middle;margin-left:4px}'
    + '.pov-ib{width:16px;height:16px;border-radius:50%;border:1px solid var(--ink-3,#64748b);background:none;color:var(--ink-3,#64748b);font:600 10px/14px Georgia,serif;font-style:italic;padding:0;cursor:help;text-align:center}'
    + '.pov-tip{display:none;position:absolute;z-index:50;top:calc(100% + 6px);left:-8px;width:min(330px,80vw);background:var(--ink,#0f172a);color:var(--card,#fff);font-size:11.5px;font-weight:400;font-style:normal;line-height:1.45;padding:8px 10px;border-radius:6px;text-transform:none;letter-spacing:0;text-align:left}'
    + '.pov-info.right .pov-tip{left:auto;right:-8px}.pov-info:hover .pov-tip,.pov-ib:focus+.pov-tip{display:block}.pov-tl{display:block;margin:2px 0}'
    + '.pov-rc{display:inline-block;text-decoration:none;font-size:9px;font-weight:700;line-height:13px;padding:0 3px;border-radius:3px;margin-left:3px;vertical-align:1px;cursor:help;border:1px solid currentColor;opacity:.8}'
    + '.pov-r{color:var(--ink-2,#334155)}.pov-c{color:var(--accent,#0e7490)}'
    // the strip chart
    + '.pov-chart{margin:0;min-width:0}.pov-cap{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;font-size:11px;color:var(--ink-3)}.pov-key{display:inline-flex;align-items:center;gap:5px}'
    + '.pov-sw{display:inline-block;width:14px;height:3px;border-radius:2px;background:var(--pov-blue)}.pov-sw-dd{display:inline-block;width:10px;height:10px;background:var(--pov-dd);border-radius:2px}'
    + '.pov-line-box svg{display:block;width:100%;height:auto;max-height:170px}.pov-grid{stroke:var(--rule,#e2e8f0);stroke-width:1}.pov-zero{stroke:var(--ink-3,#94a3b8);stroke-dasharray:3 3}'
    + '.pov-ax{font-size:9.5px;fill:var(--ink-3,#64748b);font-variant-numeric:tabular-nums}.pov-path{fill:none;stroke:var(--pov-blue);stroke-width:2.2;stroke-linejoin:round;stroke-linecap:round}'
    + '.pov-area{fill:var(--pov-blue);opacity:.08}.pov-pt{fill:var(--card,#fff);stroke:var(--pov-blue);stroke-width:1.6;cursor:help}.pov-pt:hover,.pov-pt:focus{r:4.5;fill:var(--pov-blue);outline:none}'
    + '.pov-last{font-size:11px;font-weight:700;fill:var(--pov-blue);font-variant-numeric:tabular-nums}.pov-dd{fill:var(--pov-dd)}'
    + ':root{--pov-blue:#2563EB;--pov-dd:rgba(185,28,28,.10);--pov-idx:#2563EB;--pov-med:#94A3B8}'
    + '@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--pov-blue:#60A5FA;--pov-dd:rgba(248,113,113,.16);--pov-idx:#60A5FA;--pov-med:#64748B}}'
    + ':root[data-theme="dark"]{--pov-blue:#60A5FA;--pov-dd:rgba(248,113,113,.16);--pov-idx:#60A5FA;--pov-med:#64748B}'
    // the index card
    + '.pov-h{display:flex;align-items:center;gap:4px}.pov-empty{border:1px dashed var(--rule,#cbd5e1);border-radius:8px;padding:12px 14px;font-size:12.5px;color:var(--ink-2)}.pov-empty p{margin:6px 0 0}'
    + '.pov-await{display:inline-block;font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;padding:1px 7px;border-radius:999px;background:var(--paper);color:var(--ink-3);border:1px solid var(--rule)}'
    + '.pov-ihead{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;margin:4px 0 8px}.pov-ilab{font-size:12.5px}.pov-isel{font:inherit;font-size:12.5px;padding:3px 6px;border:1px solid var(--rule);border-radius:6px;background:var(--card);color:var(--ink)}'
    + '.pov-meta{font-size:11px;color:var(--ink-3)}.pov-fig{margin:0}.pov-bars-box svg{display:block;width:100%;height:auto;max-width:680px}'
    + '.pov-bm{font-size:11px;font-weight:700;fill:var(--ink-2,#334155)}.pov-bl{font-size:10.5px;fill:var(--ink-2,#334155)}.pov-bv{font-size:10.5px;fill:var(--ink,#0f172a);font-variant-numeric:tabular-nums}.pov-bna{fill:var(--ink-3)}'
    + '.pov-b0{stroke:var(--ink-3,#94a3b8);stroke-width:1}.pov-b-idx{fill:var(--pov-idx);background:var(--pov-idx)}.pov-b-tar{fill:var(--pc-taranis,#D97706);background:var(--pc-taranis,#D97706)}.pov-b-med{fill:var(--pov-med);background:var(--pov-med)}'
    + '.pov-legend{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:11px;color:var(--ink-3);margin-top:4px}.pov-sw-b{display:inline-block;width:10px;height:10px;border-radius:2px}'
    + '.pov-ivs{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin:10px 0}.pov-ivs>div{display:flex;flex-direction:column;gap:2px;padding:7px 10px;border:1px solid var(--rule);border-radius:8px}'
    + '.pov-k{font-size:11px;color:var(--ink-3)}.pov-delta{font-weight:700;font-variant-numeric:tabular-nums}.pov-delta.up{color:var(--good,#15803d)}.pov-delta.down{color:var(--bad,#b91c1c)}.pov-na{color:var(--ink-3)}'
    + '.pov-idet summary{cursor:pointer;font-size:12.5px;margin:4px 0}.pov-itable{font-size:12px}.pov-itable .pov-igrp>th{position:static;text-align:left;font-size:10.5px;font-weight:650;text-transform:uppercase;letter-spacing:.04em;color:var(--ink-3);background:color-mix(in srgb,var(--ink-2) 6%,var(--card));padding:6px 8px}.pov-src{font-size:10.5px;color:var(--ink-3);margin:6px 0 0;text-align:right}'
    + '@media (max-width:640px){.pov-pick{width:100%}.pov-pickwrap{flex:1 1 100%}.pov-reset{margin-left:0}.pov-hits{min-width:0;width:100%}}';
  function ensureCss() {
    if (typeof document === 'undefined' || document.getElementById('pov-css')) return;
    const s = document.createElement('style'); s.id = 'pov-css'; s.textContent = CSS; document.head.appendChild(s);
  }

  return { BUCKETS, NONE, eligible, fundKey, figureCount, dedupe, parseSel, selWords, universe, bucketCounts, coverage, growthPath, indexList, vsIndex,
    niceStep, monthLabel, stripChart, ddInfo, infoTip, tagRC, renderSelectionBar, renderDuplicates, renderIndexCard, barsSvg, ensureCss };
});
