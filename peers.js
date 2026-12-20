/* Taranis's Peers page (14 Dec 2026). Replaces the empty-state page in app.js (RENDER.peers). Loaded after app.js; uses its
   el / clear / fill / readAllRows / readRows / supaPatch / fmtDate / toast and the shared modules peers-core.js (PeersCore) and
   peers-charts.js (PeersCharts). Data: the peers tables of schema-46, read through RLS (console users only). No sample or
   placeholder data: with no rows the page says so. Kept apart from the hedge-fund alerts (it never reads wi_mandates). */
(function () {
  'use strict';
  const P = window.PeersCore, C = window.PeersCharts;
  if (!P || !C || typeof RENDER === 'undefined') return;
  const F = P.F;

  // ---------------------------------------------------------------------------------------------------- state
  // 20 Dec 2026: the Funds tab opens on "Closest to Taranis's strategy" (P.strategyOrder): High, Medium, Low, Not classified, and
  // inside each bucket the fund whose shown strategy is closest to Taranis's first. The other sorts are unchanged.
  const PV = { tab: 'overview', sort: { key: 'fit', dir: 1 }, hidden: new Set(), prof: { q: '', style: '', exposure: '', ret: '', gross: '', bucket: '' } };
  try { (JSON.parse(localStorage.getItem('peers.hiddenCols') || '[]') || []).forEach(k => PV.hidden.add(k)); } catch (_) { /* per-viewer convenience only */ }
  // 16 Dec 2026: where each figure comes from is hidden until the viewer asks for it ("Show sources"), remembered per browser.
  // Off: no Source column, no source line under each figure, the profile's Sources section folded. Nothing is removed.
  const SRC = { on: false };
  try { SRC.on = localStorage.getItem('peers.showSources') === '1'; } catch (_) { /* optional */ }
  const setShowSources = (v) => { SRC.on = !!v; try { localStorage.setItem('peers.showSources', SRC.on ? '1' : '0'); } catch (_) { /* optional */ } };
  const colHidden = (k) => PV.hidden.has(k) || (k === 'src' && !SRC.on);
  let DATA = null, POLL = null, LAST_RUN = null;
  // 15 Dec 2026: the main tabs first (what is done every day), the records after them in a quieter row. peers-admin.js adds
  // Overview, Classification, Data quality and Import through PeersPage.registerTab.
  // 16 Dec 2026: seven main tabs; the records and tools in a "More" menu, each with what it holds. Import history lives inside
  // Import (#peers?tab=runs still opens it there).
  const TABS = [['table', 'Funds'], ['compare', 'Compare with Taranis'], ['charts', 'Analytics'],
    ['profiles', 'Research profiles', 2], ['review', 'Match review', 2], ['links', 'Link check', 2], ['excluded', 'Left out', 2],
    ['shortlist', 'Seed shortlist', 2], ['sources', 'Sources', 2], ['tms', 'TMS strategy', 2]];
  const EXTRA_TABS = [];   // [key, label, draw, { row, before, count }]

  // Filters live in the URL (#peers?…), so a filtered view can be shared or bookmarked.
  function readUrl() {
    const h = location.hash || '';
    const f = P.queryToFilters(h.startsWith('#peers?') ? h.slice(7) : '');
    if (!h.startsWith('#peers?')) f.status = ['active'];          // default view: active peers
    if (f.tab) PV.tab = f.tab === 'runs' ? 'import' : f.tab;
    return f;
  }
  let FIL = readUrl();
  function writeUrl() {
    FIL.tab = PV.tab;
    const qs = P.filtersToQuery(FIL);
    try { history.replaceState(null, '', location.pathname + location.search + '#peers' + (qs ? '?' + qs : '')); } catch (_) { /* file:// or sandbox */ }
  }

  // ---------------------------------------------------------------------------------------------------- data
  const PERIOD_RE = /^\d{4}-\d{2}/;
  async function loadAll() {
    const q = (t, sel, ord) => readAllRows(t, 'select=' + sel + '&order=' + ord, 'peers.' + t, {}).catch(e => {
      if (/PGRST205|could not find the table|does not exist/i.test(String(e && e.message))) return null; throw e; });
    const opt = (t, query, key) => readAllRows(t, query, key, {}).catch(() => null);   // tables of later schemas: absent until applied
    // 18 Dec 2026 (Peers integration): every paged read has a unique tiebreaker (name, then id; kind, then key), so a page boundary
    // can never drop or repeat a row once a table passes 1,000 rows (the same fault that once lost monthly returns, below).
    const [peers, bench, profiles, review, excluded, sources, runs, settings, tms, groups, links, suggestions, months, indices, classWi, isinRows, distinctRows] = await Promise.all([
      q('peers', '*', 'name.asc,id.asc'), q('peer_benchmark', '*', 'period.desc'), q('peer_flagship_profiles', '*', 'name.asc'),
      q('peer_review_queue', '*', 'id.desc'), q('peer_excluded', '*', 'id.asc'), q('peer_sources', '*', 'id.asc'),
      q('peer_import_runs', 'id,source,run_name,file_name,started_at,finished_at,inserted,updated,unchanged,skipped,queued,flagged_conflicts,status', 'id.desc'),
      q('peer_settings', '*', 'key.asc'), q('tms_profile', '*', 'id.asc'), q('peer_groups', '*', 'kind.asc,key.asc'),
      q('peer_link_checks', 'url,status,http_code,final_url,note,checked_at,fail_count', 'url.asc'),
      opt('peer_bucket_suggestions', 'select=*&order=id.desc', 'peers.suggestions'),
      // 18 Dec 2026: ordered by period AND id. Ordered by period alone, the 1,000-row pages were not stable: rows sharing a
      // period at a page boundary came back twice or not at all (10 May 2026 returns of 2,084 were lost, so 7 funds lost a
      // complete Jan–Nov history). The id also lets readAllRows drop a row read twice.
      opt('peer_metrics_history', 'select=id,peer_id,period,value,basis,source,ingested_at&metric=eq.month&order=period.asc,id.asc', 'peers.months'),
      opt('peer_indices', 'select=*&order=period.desc', 'peers.indices'),   // 16 Dec 2026: With Intelligence index figures (absent until set up)
      // 16 Dec 2026, Match review guard: share classes' WI IDs and the stored ISINs, read only, so "Add as a new peer" is switched
      // off for a row that is already a stored fund. Paged 1,000 rows at a time in a stable order (id; peer_id + value).
      opt('peer_share_classes', 'select=id,peer_id,wi_id,name&wi_id=not.is.null&order=id.asc', 'peers.classWi'),
      opt('peer_identifiers', 'select=peer_id,id_type,id_value&id_type=eq.ISIN&order=peer_id.asc,id_value.asc', 'peers.isins'),
      // v3: pairs a person ruled different funds (proposed table peer_distinct_pairs). Until it exists (or when it cannot be
      // read) the check uses the list in peers-core.js (KNOWN_DIFFERENT), so nothing changes before the table is created.
      opt('peer_distinct_pairs', 'select=a,b,reason&order=a.asc,b.asc', 'peers.distinct')]);
    const live = (peers || []).filter(p => p && p.name && !p.deleted_at);
    const byId = new Map(live.map(p => [p.id, p]));
    const set = Object.fromEntries((settings || []).map(s => [s.key, s.value]));
    const latest = live.map(p => p.as_of).filter(Boolean).sort().pop() || null;
    return { missing: peers === null, peers: live, byId, bench: (bench || [])[0] || null, profiles: profiles || [], review: review || [],
      excluded: excluded || [], sources: sources || [], runs: (runs || []).filter(r => r.status === 'done'), set, tms: (tms || [])[0] || null,
      groups: groups || [], latest, links: new Map((links || []).map(l => [String(l.url).trim(), l])),
      benchUpdated: (bench || [])[0] ? bench[0].updated_at : null,
      suggestions: suggestions || [], suggestionsReady: suggestions !== null,
      openSuggestion: new Map((suggestions || []).filter(x => ['requested', 'suggested', 'uncertain'].includes(x.status)).map(x => [x.peer_id, x])),
      months: monthsByPeer(months || []), monthsReady: months !== null, indices: indices || [], indicesReady: indices !== null,
      classWi: classWi || [], classWiReady: classWi !== null, isinRows: isinRows || [], isinReady: isinRows !== null,
      // an empty read is treated like a missing table (row-level security returns no rows rather than an error): the in-code list
      distinctRows: distinctRows && distinctRows.length ? distinctRows : null, distinctFrom: distinctRows && distinctRows.length ? 'table' : 'code' };
  }
  // stored monthly returns of peers (peer_metrics_history, metric 'month'): the latest figure for each month
  function monthsByPeer(rows) {
    const m = new Map();
    for (const r of rows) { if (!r.peer_id || !PERIOD_RE.test(String(r.period || '')) || !P.isNum(r.value) || r.basis === 'replaced') continue;
      if (!m.has(r.peer_id)) m.set(r.peer_id, new Map()); m.get(r.peer_id).set(String(r.period).slice(0, 7), Number(r.value)); }
    return m;
  }

  // ---------------------------------------------------------------------------------------------------- helpers
  const pct = (v) => P.fmtPct(v, 2);
  // 20 Dec 2026: a YTD is printed with one decimal everywhere on this page (display only: the stored value, sorting and the
  // exports keep theirs); every other figure keeps its decimals
  const pctYtd = (v) => P.fmtPct(v, 1);
  const pctOf = (k, v) => (k === 'ytd' ? pctYtd(v) : pct(v));
  // 16 Dec 2026: the fund's own AUM only (PeersCore.fundAum): With Intelligence fund AUM, else TMS AUM stated at fund level.
  // Firm AUM never drives sorting, ranks or charts; it is read in Import, Data coverage and Match review only (20 Dec 2026).
  const aumOf = (p) => P.fundAum(p).value;
  const levelOf = (p) => P.fundAum(p).level;
  const srcLabel = (s) => (s === 'both' ? 'With Intelligence + TMS' : s === 'WI' ? 'With Intelligence' : s || 'n/a');
  // Every outside link carries its site's icon (siteLink in app.js: With Intelligence, iConnections, LinkedIn, SEC, a document
  // or a website), 14 Dec 2026.
  function ext(href, label) {
    if (typeof siteLink === 'function') { const a = siteLink(href, label === href ? shortUrl(href) : label, { cls: 'pz-link' }); if (a) return a; }
    return el('a', { class: 'pz-link', href, target: '_blank', rel: 'noopener noreferrer' }, label, el('span', { class: 'pz-ext', 'aria-hidden': 'true' }, ' ↗'));
  }
  const shortUrl = (u) => String(u || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '').slice(0, 60);
  function linkNodes(p) {
    const LABEL = { wi: 'With Intelligence profile', iconnections: 'iConnections profile', website: 'Website', linkedin: 'LinkedIn page', crd: null, source: null };
    return P.links(p).map(l => l.copy
      ? el('button', { class: 'pz-copy', type: 'button', title: 'Copy the With Intelligence ID', onclick: (e) => {
          e.stopPropagation(); try { navigator.clipboard.writeText(l.copy); toast('WI ID ' + l.copy + ' copied'); } catch (_) { toast('Copy failed'); } } }, l.label + ' ⧉')
      : [ext(l.href, l.kind === 'source' ? (p.source_name || 'Source') : LABEL[l.kind] || l.label), linkFlag(l.href)]).flat().filter(Boolean);
  }
  const LINK_WORD = { broken: 'Broken link', error: 'Link not answering', redirected: 'Link moved', blocked: 'Link not checkable' };
  function linkFlag(href) {
    const c = DATA && DATA.links && DATA.links.get(String(href || '').trim());
    if (!c || !LINK_WORD[c.status]) return null;
    return el('span', { class: 'pz-badge pz-lk-' + c.status, title: (c.note || '') + (c.checked_at ? ' Checked ' + fmtDate(c.checked_at) + '.' : '') }, LINK_WORD[c.status]);
  }
  function badgeNodes(p) {
    const bc = P.bucketCheck(p);
    return P.badges(p, DATA && DATA.latest).map(b => el('span', { class: 'pz-badge pz-b-' + b.toLowerCase().replace(/[^a-z]+/g, ''),
      title: b === 'Bucket to check' ? bc.reason + (bc.suggest ? ' The definitions point to ' + bc.suggest + '.' : '') : null }, b));
  }
  // What High / Medium / Low mean: the stored definitions (peer_groups, from the file), else the same text from peers-core.
  function bucketDef(k) { const g = DATA && DATA.groups.find(x => x.kind === 'tms_bucket' && x.key === k); return (g && g.data && g.data.definition) || P.BUCKET_DEF[k]; }
  function bucketKey() {
    const n = (k) => DATA.peers.filter(p => p.bucket === k).length, chk = DATA.peers.filter(p => P.bucketCheck(p).status === 'check').length;
    return el('details', { class: 'pz-bkey' }, el('summary', null, 'What the TMS buckets mean'),
      el('dl', { class: 'pz-kv' }, ...['High', 'Medium', 'Low'].map(k => [el('dt', null, el('span', { class: 'pz-bk pz-bk-' + k.toLowerCase() }, k), ' (' + n(k) + ')'), el('dd', null, bucketDef(k))]).flat(),
        el('dt', null, el('span', { class: 'pz-bk pz-bk-none' }, 'Not classified'), ' (' + DATA.peers.filter(p => !p.bucket).length + ')'), el('dd', null, 'No bucket yet (the With Intelligence rows): a person or Grok Bot sets it, with the reason.')),
      chk ? el('p', { class: 'pz-muted' }, chk + ' funds have a bucket that their own style or strategy text contradicts: filter "Data quality" → "Bucket to check". The bucket is never changed automatically.') : null);
  }
  const bucketChip = (b) => el('span', { class: 'pz-bk pz-bk-' + (b ? String(b).toLowerCase() : 'none'), title: b ? bucketDef(b) : 'No TMS bucket yet' }, b || 'Not classified');

  // ---------------------------------------------------------------------------------------------------- Taranis
  // Taranis's figures, from the benchmark row: monthly returns (data.monthly, else sep / oct / nov), the stated Nov, Sep–Nov
  // and YTD, and what follows from the months (compounded YTD, drawdown). Stated figures come first; nothing is estimated.
  function taranis() {
    const b = (DATA.bench && DATA.bench.data) || {};
    const months = P.taranisMonthly(b, DATA.bench && DATA.bench.period);
    const year = months.length ? months[months.length - 1].period.slice(0, 4) : null;
    const inYear = months.filter(m => m.period.slice(0, 4) === year);
    const fullYear = inYear.length && inYear[0].period === year + '-01' && inYear.every((m, i) => Number(m.period.slice(5)) === i + 1);
    const at = (mm) => { const x = months.find(m => m.period === year + '-' + mm); return x ? x.value : null; };
    const ytdMonths = fullYear ? P.compound(inYear.map(m => m.value)) : null;
    const dd = fullYear ? P.maxDrawdown(inYear) : null;
    const sepNovMonths = [at('09'), at('10'), at('11')].every(P.isNum) ? P.compound([at('09'), at('10'), at('11')]) : null;
    return { b, months, year, cum: fullYear ? P.cumulative(inYear) : [], ytdMonths, dd,
      values: { id: 'taranis', name: 'Taranis', nov: P.isNum(b.nov) ? b.nov : at('11'), sep_nov: P.isNum(b.sep_nov) ? b.sep_nov : sepNovMonths,
        ytd: P.isNum(b.ytd) ? b.ytd : ytdMonths, r2025: P.isNum(b.r2025) ? b.r2025 : null, ann3y: P.isNum(b.ann3y) ? b.ann3y : null,
        max_dd: dd ? dd.value : null, aum: P.isNum(b.aum_m) ? b.aum_m : null },
      bases: { ytd: P.isNum(b.ytd) ? (b.ytd_basis || 'Stated') : fullYear ? 'Compounded from the monthly returns' : null,
        max_dd: dd ? year + ', from the monthly returns (' + monthName(dd.from) + ' to ' + monthName(dd.to) + ')' : null } };
  }
  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthName = (p) => (p ? MONTH_NAMES[Number(String(p).slice(5, 7)) - 1] + ' ' + String(p).slice(0, 4) : 'n/a');

  // ---------------------------------------------------------------------------------------------------- filtering
  // skip (16 Dec 2026): leave one filter out, so each filter's option counts follow every other filter (cascading counts)
  function passes(p, skip) {
    // 18 Dec 2026: a record merged into another fund is not a fund of its own (it stays stored and visible in Match review)
    if (p && p.merged_into) return false;
    const inSet = (key, v) => { const arr = FIL[key]; return key === skip || !arr || !arr.length || arr.includes(v === null || v === undefined || v === '' ? 'n/a' : String(v)); };
    if (!inSet('src', srcLabel(p.src))) return false;
    if (!inSet('bucket', p.bucket)) return false;
    if (!inSet('strat', P.strategyGroup(p).group)) return false;
    if (!inSet('grp', p.wi_grp)) return false;
    if (!inSet('style', p.style)) return false;
    if (!inSet('veh', p.veh)) return false;
    if (!inSet('geo', p.geo)) return false;
    if (!inSet('status', p.status)) return false;
    if (!inSet('liq', p.liquidity)) return false;
    if (skip !== 'badge' && FIL.badge && FIL.badge.length && !FIL.badge.some(b => P.badges(p, DATA.latest).includes(b))) return false;
    if (FIL.issue && FIL.issue.length && window.PeersOps) { const have = window.PeersOps.issuesOf(p, { links: DATA.links, suggestions: DATA.openSuggestion }).map(i => i.key);
      if (!FIL.issue.some(k => have.includes(k))) return false; }
    const rng = (r, v, scale) => { if (!r) return true; const has = r.min !== null || r.max !== null; if (!has) return true;
      if (!P.isNum(v)) return false; const n = Number(v) * scale; return (r.min === null || n >= r.min) && (r.max === null || n <= r.max); };
    // 17 Dec 2026 (AUM -> YTD): the AUM range filter is replaced by the YTD range (an old #peers?aum=... link no longer filters)
    if (!rng(FIL.nov, p.nov, 100) || !rng(FIL.ytd, p.ytd, 100)) return false;
    if (FIL.hasYtd && !P.isNum(p.ytd)) return false;
    if (FIL.has3y && !P.isNum(p.ann3y)) return false;
    if (FIL.hasWi && !p.wi_id) return false;
    if (FIL.q) { const t = [p.name, p.manager, p.identifier, p.notes].filter(Boolean).join(' ').toLowerCase(); if (!t.includes(FIL.q.toLowerCase())) return false; }
    return true;
  }
  // option counts for one filter, over the funds that pass every OTHER filter (16 Dec 2026: cascading); a chosen value stays
  // listed with 0 so it can be cleared
  function facet(key, valueOf) {
    const c = new Map();
    for (const p of DATA.peers) { if (!passes(p, key)) continue; const v = valueOf(p); const k = v === null || v === undefined || v === '' ? 'n/a' : String(v); c.set(k, (c.get(k) || 0) + 1); }
    for (const v of FIL[key] || []) if (!c.has(v)) c.set(v, 0);
    return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }

  // 18 Dec 2026 (Peers integration): the analysis universe shared by Analytics and Compare with Taranis.
  //  - the Funds-table filters (passes: active by default; merged records never count);
  //  - each underlying fund once, as the Overview counts it (PeersOverview.dedupe: the same normalised fund name; the record
  //    with the most figures represents the fund; within one status, so an active fund is never represented by an inactive one).
  //    Nothing is merged: the other record stays in the Funds table, Match review and the Overview's "stored twice" list;
  //  - the Overview's Geography and Strategy display groups (FIL.ageo / FIL.astrat; the stored text is never changed).
  let REP = null;
  function repIds() {
    if (REP && REP.data === DATA) return REP.ids;
    const OV = window.PeersOverview, live = DATA.peers.filter(p => !p.merged_into && !p.deleted_at), byStatus = new Map();
    for (const p of live) { const k = String(p.status || 'active').toLowerCase(); if (!byStatus.has(k)) byStatus.set(k, []); byStatus.get(k).push(p); }
    const ids = new Set();
    for (const list of byStatus.values()) (OV && OV.dedupe ? OV.dedupe(list, aumOf).funds : list).forEach(p => ids.add(p.id));
    REP = { data: DATA, ids }; return ids;
  }
  const isFundRep = (p) => !!p && repIds().has(p.id);
  function groupPasses(p) {
    const OV = window.PeersOverview; if (!OV) return true;
    const g = FIL.ageo || [], s = FIL.astrat || [];
    return (!g.length || g.includes(OV.geoGroup(p).key)) && (!s.length || s.includes(OV.strategyOf(p).key));
  }
  function inUniverse(p, skip) { return passes(p, skip) && isFundRep(p) && groupPasses(p); }
  // records left out of the universe as a second record of the same fund (within the other filters)
  const twinsLeft = () => DATA.peers.filter(p => passes(p) && groupPasses(p) && !isFundRep(p) && !p.merged_into && !p.deleted_at);

  // ---------------------------------------------------------------------------------------------------- header strip
  // 16 Dec 2026 (Peers redesign): the tiles carry R (reported) or C (calculated); the monthly boxes sit beside a blue line of
  // the compounded monthly returns; the drawdown has an "i" with its definition and its peak-to-trough months. The WI group
  // ranks and the With Intelligence strategy label are no longer shown here (they stay stored in the benchmark row).
  function headerStrip() {
    const b = DATA.bench && DATA.bench.data, OV = window.PeersOverview;
    if (OV) OV.ensureCss();
    const box = el('section', { class: 'pz-strip', 'aria-label': 'Taranis Market Sentiment' });
    box.appendChild(el('div', { class: 'pz-strip-h' }, el('b', null, 'Taranis Market Sentiment'),
      b ? el('span', { class: 'pz-muted' }, ' · ' + monthName(String(DATA.bench.period || '').slice(0, 7))) : null,
      b && OV ? el('span', { class: 'pz-rc-key' }, OV.tagRC('r'), ' reported ', OV.tagRC('c'), ' calculated from the monthly returns') : null));
    if (!b) { box.appendChild(el('p', { class: 'pz-muted' }, 'No benchmark stored yet.')); return box; }
    const T = taranis();
    const rc = (k) => (!OV ? null : k === 'max_dd' ? OV.tagRC('c', 'Calculated from the monthly returns') : P.isNum(b[k]) ? OV.tagRC('r', 'Reported figure') : P.isNum(T.values[k]) ? OV.tagRC('c', 'Calculated from the monthly returns') : null);
    const tiles = el('div', { class: 'pz-tiles' });
    const tile = (k, key, extra) => tiles.appendChild(el('div', { class: 'pz-tile' + (P.isNum(T.values[key]) && Number(T.values[key]) < 0 ? ' neg' : P.isNum(T.values[key]) ? ' pos' : '') },
      el('span', { class: 'pz-tile-k' }, k, extra || null), el('span', { class: 'pz-tile-v' }, pctOf(key, T.values[key]), rc(key))));
    tile('November', 'nov'); tile('Sep–Nov', 'sep_nov'); tile('YTD', 'ytd');
    if (P.isNum(T.values.max_dd)) tile('Max drawdown ' + T.year, 'max_dd', OV ? OV.ddInfo(T) : null);
    tiles.appendChild(aumTile(b, OV));
    box.appendChild(tiles);
    if (T.months.length) {
      const months = el('div', { class: 'pz-months', role: 'list', 'aria-label': 'Taranis monthly returns (reported)' },
        T.months.map(m => el('span', { class: 'pz-mon ' + (m.value < 0 ? 'neg' : 'pos'), role: 'listitem', title: monthName(m.period) + ': ' + P.fmtPct(m.value, 2) + ' (reported)' },
          el('span', { class: 'pz-mon-k' }, MONTH_NAMES[Number(m.period.slice(5, 7)) - 1]), el('span', { class: 'pz-mon-v' }, P.fmtPct(m.value, 1)))));
      const chart = OV ? OV.stripChart(T) : null;
      box.appendChild(el('div', { class: 'pz-strip-perf' + (chart ? ' has-chart' : '') }, el('div', { class: 'pz-strip-mwrap' }, el('span', { class: 'pz-strip-sub' }, 'Monthly returns ', OV ? OV.tagRC('r', 'Reported monthly returns') : null), months), chart));
    }
    return box;
  }
  // 20 Dec 2026: Taranis's AuM opens and closes: closed the first time, then as left for the browser session (app.js's
  // pfIsOpen / pfSetOpen, as the iConnections and Preqin filters). While closed the figure is not in the page at all; its
  // place is kept, so the card does not move.
  const AUM_FOLD = 'peers-taranis-aum';
  function aumTile(b, OV) {
    const store = pfStore();
    let open = pfIsOpen(AUM_FOLD, store, true);
    const chev = el('span', { 'aria-hidden': 'true' }), val = el('span', { class: 'pz-tile-v', id: 'pz-taranis-aum' });
    const btn = el('button', { type: 'button', class: 'pz-tile-k pz-tile-fold', 'aria-controls': 'pz-taranis-aum' }, chev, 'AuM');
    const draw = () => {
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      chev.textContent = open ? '\u25BE ' : '\u25B8 ';
      clear(val);
      if (open) val.append(...[P.fmtAumM(b.aum_m) + (b.aum_as_of ? ' (' + b.aum_as_of + ')' : ''), P.isNum(b.aum_m) && OV ? OV.tagRC('r', 'Reported figure') : null].filter(Boolean));
    };
    btn.addEventListener('click', () => { open = !open; pfSetOpen(AUM_FOLD, open, store); draw(); });
    draw();
    return el('div', { class: 'pz-tile pz-tile-aum' }, btn, val);
  }
  function lastUpdated() {
    const r = DATA.runs[0];
    if (!r) return el('p', { class: 'pz-updated', role: 'status' }, 'Not updated yet');
    const t = new Date(r.finished_at || r.started_at), two = (n) => String(n).padStart(2, '0');
    return el('p', { class: 'pz-updated', role: 'status' }, 'Last updated ' + two(t.getDate()) + '/' + two(t.getMonth() + 1) + '/' + t.getFullYear() + ' ' + two(t.getHours()) + ':' + two(t.getMinutes())
      + ' · ' + ({ seed: 'Seed file', excel: 'Excel import', n8n: 'n8n workflow' }[r.source] || r.source));
  }

  // ---------------------------------------------------------------------------------------------------- table
  const COLS = [
    ['name', 'Fund'], ['manager', 'Manager'], ['src', 'Source'], ['bucket', 'TMS bucket'], ['strategy', 'Strategy'], ['fit', 'Closest to Taranis'], ['wi_grp', 'WI group'], ['style', 'Style'],
    ['veh', 'Vehicle'], ['geo', 'Geography'], ['nov', 'Nov', true], ['sep_nov', 'Sep–Nov', true], ['ytd', 'YTD', true],
    ['r2025', '2025', true], ['ann3y', '3Y ann.', true], ['max_dd', 'Max DD', true], ['liquidity', 'Liquidity'], ['identifier', 'Identifier'], ['links', 'Links']];
  const NUM_COLS = new Set(['aum', 'nov', 'sep_nov', 'ytd', 'r2025', 'ann3y', 'max_dd']);
  const sortVal = (p, k) => (k === 'aum' ? aumOf(p) : k === 'src' ? srcLabel(p.src) : k === 'strategy' ? P.strategyGroup(p).group : p[k]);
  function sorted(rows) {
    const { key, dir } = PV.sort;
    if (key === 'fit') return P.strategyOrder(rows, { dir });   // 20 Dec 2026: bucket, then closeness to Taranis's strategy, then name
    return rows.slice().sort((a, b) => {
      // TMS bucket (16 Dec 2026): High, Medium, Low, then Not classified last in either direction; same bucket by fund name
      if (key === 'bucket') { const R = { High: 1, Medium: 2, Low: 3 }, rx = R[a.bucket] || 9, ry = R[b.bucket] || 9;
        if (rx === 9 || ry === 9) return (rx - ry) || String(a.name).localeCompare(String(b.name));
        return ((rx - ry) * dir) || String(a.name).localeCompare(String(b.name)); }
      const x = sortVal(a, key), y = sortVal(b, key);
      if (NUM_COLS.has(key)) { const nx = P.isNum(x), ny = P.isNum(y); if (!nx && !ny) return String(a.name).localeCompare(String(b.name)); if (!nx) return 1; if (!ny) return -1; return ((Number(x) - Number(y)) * dir) || String(a.name).localeCompare(String(b.name)); }
      const bx = x === null || x === undefined || String(x).trim() === '', by = y === null || y === undefined || String(y).trim() === '';
      if (bx || by) return bx && by ? String(a.name).localeCompare(String(b.name)) : bx ? 1 : -1;     // blanks last, either direction
      return (String(x).localeCompare(String(y), undefined, { sensitivity: 'base', numeric: true }) * dir) || String(a.name).localeCompare(String(b.name));
    });
  }
  // 20 Dec 2026: why a fund sits where it does in "Closest to Taranis's strategy": the Taranis traits its shown strategy names
  // (P.strategyFit), or "No strategy information" (never shown as a poor match).
  function fitNote(p) {
    const f = P.strategyFit(p);
    return el('span', { class: 'pz-fit' + (f.score === null ? ' none' : ''),
      title: f.score === null ? 'No strategy text, strategy or style stored: sorted last in its bucket, not scored.'
        : 'Taranis: long/short equity, technology, systematic, long-biased, global. Read from ' + (f.from === 'name' ? 'the fund name only (no strategy stored)' : 'the strategy, style and With Intelligence strategy text') + '. Score ' + f.score + ' of 100.' },
      f.reason);
  }
  function cell(p, k) {
    switch (k) {
      case 'name': return el('td', { class: 'pz-name' }, el('button', { class: 'pz-open', type: 'button', onclick: () => openDrawer(p.id) }, p.name), badgeNodes(p));
      case 'src': return el('td', null, el('span', { class: 'pz-src pz-src-' + String(p.src || 'na').toLowerCase() }, srcLabel(p.src)));
      case 'bucket': return el('td', null, bucketChip(p.bucket));
      case 'strategy': { const sg = P.strategyGroup(p); return el('td', { title: sg.raw || 'No strategy stored' }, sg.group); }
      case 'fit': return el('td', { class: 'pz-fit-td' }, fitNote(p));
      case 'ytd': return el('td', { class: 'num ' + tone(p.ytd), title: p.ytd_basis ? 'Basis: ' + p.ytd_basis : 'No basis stated' }, pctYtd(p.ytd));
      case 'nov': case 'sep_nov': case 'r2025': case 'ann3y': case 'max_dd': return el('td', { class: 'num ' + tone(p[k]) }, pct(p[k]));
      case 'links': return el('td', { class: 'pz-links' }, linkIconsCell(p));
      case 'geo': { // a long country list: the first three, the rest on hover
        const all = String(p.geo || '').split(/\s*,\s*/).filter(Boolean);
        return el('td', all.length > 3 ? { title: all.join(', ') } : null, all.length > 3 ? all.slice(0, 3).join(', ') + ' +' + (all.length - 3) + ' more' : P.text(p.geo));
      }
      default: return el('td', null, P.text(p[k]));
    }
  }
  // The Funds table's Links cell (16 Dec 2026): one local icon per stored link (P.linkIcons), a tooltip and accessible name
  // "Type · domain", a badge when the Link check found the link broken, moved or not answering; "—" when there is none.
  function linkIconsCell(p) {
    const items = P.linkIcons(p, DATA && DATA.links);
    if (!items.length) return el('span', { class: 'pz-lk-none', title: 'No stored links', 'aria-label': 'No stored links' }, '—');
    return el('div', { class: 'pz-lk' }, items.map(l => {
      const ic = typeof sourceIcon === 'function' ? sourceIcon(l.icon, { decorative: true }) : null;
      return el('a', { class: 'pz-lk-a pz-lk-' + l.kind + (l.warn ? ' pz-lk-warn' : ''), href: l.href, target: '_blank', rel: 'noopener noreferrer', title: l.tip, 'aria-label': l.tip },
        ic || el('span', { 'aria-hidden': 'true' }, l.label.charAt(0)),
        l.warn ? el('span', { class: 'pz-lk-badge pz-lk-b-' + l.warn, 'aria-hidden': 'true' }, l.warn === 'redirected' ? '↪' : '!') : null);
    }));
  }
  // In a table row only the icons show; the label stays as the link's accessible name and its hover title.
  function iconOnly(nodes) {
    const out = [].concat(nodes || []).filter(Boolean);
    for (const n of out) for (const a of (n.matches && n.matches('a') ? [n] : [...(n.querySelectorAll ? n.querySelectorAll('a') : [])])) {
      const label = a.textContent.trim(), ic = a.querySelector('.src-ic');
      if (!ic || !label) continue;
      a.setAttribute('aria-label', label); if (!a.title) a.title = label;
      for (const c of [...a.childNodes]) if (c !== ic) c.remove();
      ic.querySelectorAll('img').forEach(i => i.setAttribute('alt', ''));
    }
    return out;
  }
  const tone = (v) => (P.isNum(v) ? (Number(v) < 0 ? 'neg' : 'pos') : 'na');
  function exportCsv(rows) {
    const cols = COLS.filter(c => c[0] !== 'links' && !PV.hidden.has(c[0]));
    const val = (p, k) => (k === 'aum' ? aumOf(p) : k === 'src' ? srcLabel(p.src) : k === 'fit' ? P.strategyFit(p).reason : p[k]);
    const esc = (v) => { if (v === null || v === undefined || v === '') return 'n/a'; const s = String(v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lines = [cols.map(c => c[1]).concat(['WI link', 'Source link']).join(',')]
      .concat(rows.map(p => cols.map(c => esc(val(p, c[0]))).concat([esc(p.wi_url), esc(p.url)]).join(',')));
    const a = el('a', { href: URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })), download: 'taranis-peers-' + new Date().toISOString().slice(0, 10) + '.csv' });
    document.body.appendChild(a); a.click(); a.remove();
  }

  // 16 Dec 2026 (Peers redesign): TMS bucket first (chips with live counts), then Strategy, Style, WI group, Vehicle,
  // Geography, Liquidity, Source, Data quality and Search. Every count follows the other filters (facet()).
  const FACETS = [['strat', 'Strategy', p => P.strategyGroup(p).group], ['style', 'Style', p => p.style], ['grp', 'WI group', p => p.wi_grp],
    ['veh', 'Vehicle', p => p.veh], ['geo', 'Geography', p => p.geo], ['liq', 'Liquidity', p => p.liquidity],
    ['src', 'Source', p => srcLabel(p.src)]];
  const BADGES = ['Gross', 'Stale', 'Press est.', 'Worst month', 'Conflict', 'Check', 'Bucket to check'];
  const FACET_HINT = { strat: 'Grouped for display from the stored strategy text (which is not changed). "To check": the text only says "Equity". "Not stated": no strategy stored.' };
  function filterPanel(redraw) {
    const panel = el('div', { class: 'card pz-filters' });
    const toggle = (key, v) => { const s = new Set(FIL[key] || []); s.has(v) ? s.delete(v) : s.add(v); FIL[key] = [...s]; writeUrl(); redraw(true); };
    // TMS bucket: the primary filter
    const bOpts = new Map(facet('bucket', p => p.bucket));
    const bSel = FIL.bucket || [];
    panel.appendChild(el('div', { class: 'pz-fb', role: 'group', 'aria-label': 'TMS bucket' }, el('span', { class: 'find-lab' }, 'TMS bucket'),
      el('button', { type: 'button', class: 'pov-seg pov-all' + (bSel.length ? '' : ' on'), 'aria-pressed': String(!bSel.length), onclick: () => { FIL.bucket = []; writeUrl(); redraw(true); } },
        el('span', { class: 'pov-seg-l' }, 'All funds'), el('span', { class: 'pov-seg-n' }, String([...bOpts.values()].reduce((a, b) => a + b, 0)))),
      [['High', 'pov-high'], ['Medium', 'pov-medium'], ['Low', 'pov-low'], ['n/a', 'pov-none']].map(([k, c]) => el('button', { type: 'button', class: 'pov-seg ' + c + (bSel.includes(k) ? ' on' : ''),
        'aria-pressed': String(bSel.includes(k)), title: k === 'n/a' ? 'No TMS bucket yet' : bucketDef(k), onclick: () => toggle('bucket', k) },
        el('span', { class: 'pov-seg-l' }, k === 'n/a' ? 'Not classified' : k), el('span', { class: 'pov-seg-n' }, String(bOpts.get(k) || 0))))));
    const groupsBox = el('div', { class: 'pz-facets' });
    for (const [key, label, fn] of FACETS) {
      const opts = facet(key, fn).filter(([v, n]) => n > 0 || (FIL[key] || []).includes(v));
      if (opts.length < 2 && !(FIL[key] || []).length) continue;
      const det = el('details', { class: 'pz-facet' + ((FIL[key] || []).length ? ' on' : '') }, el('summary', null, label + ((FIL[key] || []).length ? ' · ' + FIL[key].length : '')));
      const list = el('div', { class: 'pz-facet-list' });
      if (FACET_HINT[key]) list.appendChild(el('p', { class: 'pz-facet-hint' }, FACET_HINT[key]));
      for (const [v, n] of opts.slice(0, 60)) {
        const id = 'pzf-' + key + '-' + v.replace(/[^a-z0-9]+/gi, '-');
        const cb = el('input', { type: 'checkbox', id });
        cb.checked = (FIL[key] || []).includes(v);
        cb.addEventListener('change', () => toggle(key, v));
        list.appendChild(el('label', { for: id, class: 'pz-check' + (n ? '' : ' pz-zero') }, cb, ' ' + (v === 'n/a' ? 'Not stated' : v) + ' ', el('span', { class: 'pz-muted' }, '(' + n + ')')));
      }
      det.appendChild(list); groupsBox.appendChild(det);
    }
    const badgeCount = (b) => DATA.peers.filter(p => passes(p, 'badge') && P.badges(p, DATA.latest).includes(b)).length;
    const badgeDet = el('details', { class: 'pz-facet' + ((FIL.badge || []).length ? ' on' : '') }, el('summary', null, 'Data quality' + ((FIL.badge || []).length ? ' · ' + FIL.badge.length : '')));
    const bl = el('div', { class: 'pz-facet-list' });
    for (const b of BADGES) {
      const n = badgeCount(b), on = (FIL.badge || []).includes(b);
      if (!n && !on) continue;
      const cb = el('input', { type: 'checkbox' }); cb.checked = on;
      cb.addEventListener('change', () => toggle('badge', b));
      bl.appendChild(el('label', { class: 'pz-check' }, cb, ' ' + b + ' ', el('span', { class: 'pz-muted' }, '(' + n + ')')));
    }
    badgeDet.appendChild(bl); groupsBox.appendChild(badgeDet);
    const q = el('input', { class: 'search', type: 'search', placeholder: 'Fund, manager, identifier or notes', value: FIL.q || '', 'aria-label': 'Search peers' });
    // the list updates at once; the filter counts follow after a short pause (the box keeps its focus)
    q.addEventListener('input', () => { FIL.q = q.value.trim(); writeUrl(); redraw(); clearTimeout(PV.qTimer);
      PV.qTimer = setTimeout(() => { if (document.activeElement === q) { PV.refocus = true; redraw(true); } }, 450); });
    groupsBox.appendChild(el('label', { class: 'field pz-q' }, el('span', { class: 'find-lab' }, 'Search'), q));
    panel.appendChild(groupsBox);
    // the filters in use, each removable
    const chips = [];
    for (const [key, label] of [['strat', 'Strategy']].concat(FACETS.slice(1).map(f => [f[0], f[1]])).concat([['badge', 'Data quality']]))
      for (const v of FIL[key] || []) chips.push(el('span', { class: 'pov-chip' }, label + ': ' + (v === 'n/a' ? 'Not stated' : v),
        el('button', { type: 'button', class: 'pov-chip-x', 'aria-label': 'Remove ' + label + ' ' + v, onclick: () => toggle(key, v) }, '×')));
    if (chips.length) panel.appendChild(el('div', { class: 'pov-chips pz-fchips' }, chips));
    const more = el('details', { class: 'pz-more-f' }, el('summary', null, 'More filters (ranges)'));
    panel.appendChild(more);
    panel.appendChild(bucketKey());
    const ranges = el('div', { class: 'pz-ranges' });
    for (const [key, label, unit] of [['nov', 'Nov return', '%'], ['ytd', 'YTD', '%']]) {
      const r = FIL[key] || { min: null, max: null };
      const mk = (side) => { const i = el('input', { class: 'search pz-num', type: 'number', step: 'any', placeholder: side, value: r[side] === null ? '' : r[side], 'aria-label': label + ' ' + side + ' (' + unit + ')' });
        i.addEventListener('change', () => { FIL[key] = Object.assign({ min: null, max: null }, FIL[key], { [side]: i.value === '' ? null : Number(i.value) }); writeUrl(); redraw(true); }); return i; };
      ranges.appendChild(el('div', { class: 'pz-range' }, el('span', { class: 'find-lab' }, label + ' (' + unit + ')'), mk('min'), '–', mk('max')));
    }
    for (const [key, label] of [['hasYtd', 'Has YTD'], ['has3y', 'Has 3Y'], ['hasWi', 'Has WI ID']]) {
      const cb = el('input', { type: 'checkbox' }); cb.checked = !!FIL[key];
      cb.addEventListener('change', () => { FIL[key] = cb.checked; writeUrl(); redraw(true); });
      ranges.appendChild(el('label', { class: 'pz-check' }, cb, ' ' + label));
    }
    more.appendChild(ranges);
    const active = chips.length + (FIL.bucket || []).length + (FIL.q ? 1 : 0) + ['nov', 'ytd'].filter(k => FIL[k] && (FIL[k].min !== null || FIL[k].max !== null)).length
      + ['hasYtd', 'has3y', 'hasWi'].filter(k => FIL[k]).length;
    if (active) panel.insertBefore(el('div', { class: 'pz-freset' }, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { const keep = { tab: FIL.tab, cmp: FIL.cmp, ov: FIL.ov, ovgeo: FIL.ovgeo, ovstrat: FIL.ovstrat, ageo: FIL.ageo, astrat: FIL.astrat, an: FIL.an, per: FIL.per, cper: FIL.cper };
      FIL = Object.assign(P.queryToFilters(''), keep); FIL.status = ['active']; writeUrl(); redraw(true); } }, 'Reset filters (' + active + ')')), more);
    return panel;
  }
  // a fund card (16 Dec 2026): the same facts as the table row, read at a glance; the card opens the fund profile
  function fundCard(p) {
    const sg = P.strategyGroup(p), issues = window.PeersOps ? window.PeersOps.issuesOf(p, { links: DATA.links, suggestions: DATA.openSuggestion }) : [];
    const fig = (label, v, title, fmt) => el('div', { class: 'pz-fc-fig' }, el('span', { class: 'pz-fc-k' }, label), el('span', { class: 'pz-fc-v ' + tone(v), title: title || null }, P.isNum(v) ? (fmt || pct)(v) : 'n/a'));
    const dq = issues.length ? el('span', { class: 'pz-fc-dq warn', title: issues.map(i => i.label).join('\n') }, issues.length + ' data issue' + (issues.length === 1 ? '' : 's')) : el('span', { class: 'pz-fc-dq ok' }, 'Data complete');
    const card = el('article', { class: 'pz-fc', tabindex: '0', role: 'button', 'aria-label': 'Open the profile of ' + p.name });
    const open = (e) => { if (e.target.closest('a,button:not(.pz-fc-open)')) return; openDrawer(p.id); };
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === card) openDrawer(p.id); });
    card.append(
      el('div', { class: 'pz-fc-h' }, el('div', { class: 'pz-fc-t' }, el('button', { class: 'pz-open pz-fc-open', type: 'button', onclick: () => openDrawer(p.id) }, p.name),
        el('span', { class: 'pz-fc-m' }, P.text(p.manager))), bucketChip(p.bucket)),
      el('div', { class: 'pz-fc-tags' }, el('span', { title: sg.raw || 'No strategy stored' }, sg.group), p.style ? el('span', null, p.style) : null,
        p.veh ? el('span', null, p.veh) : null, p.geo ? el('span', { title: p.geo }, String(p.geo).split(/\s*,\s*/).slice(0, 2).join(', ') + (String(p.geo).split(',').length > 2 ? ' +' : '')) : null),
      el('div', { class: 'pz-fc-fit' }, el('span', { class: 'pz-fc-k' }, 'Closest to Taranis: '), fitNote(p)),
      // 17 Dec 2026 (AUM -> YTD): the AUM figure is no longer on the card; the YTD (already here) takes its place
      el('div', { class: 'pz-fc-figs' }, fig('Nov', p.nov), fig('YTD', p.ytd, p.ytd_as_of ? 'YTD to ' + p.ytd_as_of : 'No YTD date stated', pctYtd)),
      el('div', { class: 'pz-fc-f' }, dq, el('span', { class: 'pz-fc-links' }, linkIconsCell(p))));
    return card;
  }

  function drawTable(host) {
    const out = el('div');
    const redraw = (full) => { if (full) { clear(host); drawTable(host); return; } paint(); };
    host.appendChild(filterPanel(redraw));
    const bar = el('div', { class: 'pz-bar' });
    const count = el('span', { class: 'find-count', role: 'status', 'aria-live': 'polite' });
    const colsDet = el('details', { class: 'pz-cols' }, el('summary', null, 'Columns'));
    const cl = el('div', { class: 'pz-facet-list' });
    for (const [k, label] of COLS) {
      if (k === 'name') continue;
      const cb = el('input', { type: 'checkbox' }); cb.checked = !colHidden(k);
      cb.addEventListener('change', () => {
        if (k === 'src') { setShowSources(cb.checked); PV.hidden.delete('src'); redraw(true); return; }   // the Source column follows "Show sources"
        cb.checked ? PV.hidden.delete(k) : PV.hidden.add(k);
        try { localStorage.setItem('peers.hiddenCols', JSON.stringify([...PV.hidden])); } catch (_) { /* optional */ } paint(); });
      cl.appendChild(el('label', { class: 'pz-check' }, cb, ' ' + label));
    }
    colsDet.appendChild(cl);
    let rows = [];
    // cards (default) or the compact table, remembered in this browser
    if (!PV.view) { try { PV.view = localStorage.getItem('peers.fundsView') || 'cards'; } catch (_) { PV.view = 'cards'; } }
    const viewBtn = (v, label) => el('button', { type: 'button', class: 'pz-vbtn' + (PV.view === v ? ' on' : ''), 'aria-pressed': String(PV.view === v),
      onclick: () => { PV.view = v; try { localStorage.setItem('peers.fundsView', v); } catch (_) { /* optional */ } redraw(true); } }, label);
    const sortSel = el('select', { class: 'pz-sortsel', 'aria-label': 'Sort the cards by' },
      [['fit', 'Closest to Taranis\'s strategy'], ['bucket', 'TMS bucket'], ['name', 'Fund name'], ['ytd', 'YTD'], ['nov', 'November'], ['max_dd', 'Max drawdown']].map(([k, l]) => { const o = el('option', { value: k }, 'Sort: ' + l); if (PV.sort.key === k) o.selected = true; return o; }));
    sortSel.addEventListener('change', () => { PV.sort = { key: sortSel.value, dir: NUM_COLS.has(sortSel.value) ? -1 : 1 }; paint(); });
    bar.append(count, el('span', { class: 'pz-vseg', role: 'group', 'aria-label': 'View' }, viewBtn('cards', 'Cards'), viewBtn('table', 'Table')),
      PV.view === 'cards' ? sortSel : colsDet, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => exportCsv(rows) }, 'Export view (CSV)'));
    host.append(bar, out);
    let shown = 60;
    function paint() {
      rows = sorted(DATA.peers.filter(p => passes(p)));
      clear(count); count.append(el('span', { class: 'find-count-n' }, rows.length + ' of ' + DATA.peers.filter(p => !p.merged_into).length), ' funds');
      clear(out);
      if (!rows.length) return out.appendChild(empty('No fund matches', 'Change the search or the filters; all ' + DATA.peers.length + ' funds are still here.'));
      if (PV.view === 'cards') {
        const grid = el('div', { class: 'pz-fcards' }, rows.slice(0, shown).map(fundCard));
        out.appendChild(grid);
        if (rows.length > shown) out.appendChild(el('div', { class: 'pz-fmore' }, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { shown += 60; paint(); } },
          'Show more (' + Math.min(60, rows.length - shown) + ' of ' + (rows.length - shown) + ' left)')));
        return;
      }
      const cols = COLS.filter(c => !colHidden(c[0]));
      const head = el('tr');
      for (const [k, label, num] of cols) {
        const on = PV.sort.key === k;
        head.appendChild(el('th', { scope: 'col', class: num ? 'num' : null, 'aria-sort': on ? (PV.sort.dir > 0 ? 'ascending' : 'descending') : 'none' },
          k === 'links' ? label : el('button', { class: 'pz-sort', type: 'button', onclick: () => { PV.sort = { key: k, dir: on ? -PV.sort.dir : (NUM_COLS.has(k) ? -1 : 1) }; paint(); } },
            label, on ? (PV.sort.dir > 0 ? ' ▲' : ' ▼') : '')));
      }
      const tb = el('tbody');
      for (const p of rows) tb.appendChild(el('tr', null, cols.map(([k]) => cell(p, k))));
      out.appendChild(el('div', { class: 'pz-scroll' }, el('table', { class: 'pz-table pz-funds' }, el('thead', null, head), tb)));
    }
    paint();
    if (PV.refocus) { PV.refocus = false; const qi = host.querySelector('.pz-q input'); if (qi) { qi.focus(); const n = qi.value.length; try { qi.setSelectionRange(n, n); } catch (_) { /* search inputs */ } } }
  }

  // ---------------------------------------------------------------------------------------------------- drawer
  async function openDrawer(id) {
    const p = DATA.byId.get(id); if (!p) return;
    closeDrawer();
    const shade = el('div', { class: 'pz-shade', onclick: closeDrawer });
    const panel = el('aside', { class: 'pz-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': p.name, tabindex: '-1' });
    panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
    const back = document.activeElement;
    panel._back = back;
    if (window.PeersAdmin && window.PeersAdmin.fillDrawer) {          // the fund profile of peers-admin.js (15 Dec 2026)
      document.body.append(shade, panel); panel.focus();
      return window.PeersAdmin.fillDrawer(panel, p);
    }
    panel.appendChild(el('div', { class: 'pz-dr-head' }, el('h2', null, p.name), el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: closeDrawer, 'aria-label': 'Close' }, 'Close')));
    panel.appendChild(el('div', { class: 'pz-dr-badges' }, el('span', { class: 'pz-src pz-src-' + String(p.src || 'na').toLowerCase() }, srcLabel(p.src)), badgeNodes(p)));
    const links = linkNodes(p); if (links.length) panel.appendChild(el('div', { class: 'pz-dr-links' }, links));
    const bc = P.bucketCheck(p);
    panel.appendChild(el('p', { class: 'pz-dr-bucket' }, 'TMS bucket: ', bucketChip(p.bucket), ' ', el('span', { class: 'pz-muted' }, p.bucket ? bucketDef(p.bucket) : '')));
    if (bc.status === 'check') panel.appendChild(el('p', { class: 'pz-warn' }, 'Bucket to check: ' + bc.reason + (bc.suggest ? ' The definitions point to ' + bc.suggest + '.' : '') + ' Not changed automatically.'));
    const hint = hintNotice(relatedOf(p.id), p.id); if (hint) panel.appendChild(hint);   // v3: display-only "possibly the same fund"
    const inCmp = (FIL.cmp || []).includes(p.id);
    panel.appendChild(el('div', { class: 'pz-dr-links' }, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => {
      FIL.cmp = [...new Set((FIL.cmp || []).concat(p.id))].slice(-CMP_MAX); FIL.cview = ['detail']; PV.tab = 'compare'; writeUrl(); closeDrawer(); go('peers', { keepScroll: true }); } },
      inCmp ? 'Open in Compare with Taranis' : 'Compare with Taranis')));
    // every field, n/a where no figure
    const dl = el('dl', { class: 'pz-dl' });
    const SKIP = new Set(['id', 'name', 'deleted_at']);
    const fmt = (k, v) => (['nov', 'sep_nov', 'ytd', 'r2025', 'ann3y', 'max_dd', 'since_inception', 'return_1y', 'vol_ann'].includes(k) ? pctOf(k, v)
      : ['aum_wi', 'aum_tms', 'strategy_aum_wi'].includes(k) ? P.fmtAumM(v) : P.text(v));
    for (const k of Object.keys(p)) if (!SKIP.has(k)) {
      const v = p[k];
      const val = (k === 'url' || /_url$/.test(k)) && v ? ext(v, v)
        : k === 'field_sources' && v && typeof v === 'object' ? el('ul', { class: 'pz-fs' }, Object.entries(v).map(([fk, fv]) => el('li', null, el('b', null, fk.replace(/_/g, ' ') + ': '),
            fv && fv.url ? ext(fv.url, fv.source_name || fv.url) : (fv && fv.source_name) || 'n/a', fv && fv.as_of ? ' · ' + fv.as_of : '', fv && fv.data_quality ? ' · ' + fv.data_quality : '')))
        : fmt(k, v);
      dl.append(el('dt', null, k.replace(/_/g, ' ')), el('dd', null, val));
    }
    panel.appendChild(el('h3', null, 'All fields')); panel.appendChild(dl);
    const prof = DATA.profiles.find(f => f.peer_id === p.id) || DATA.profiles.find(f => (f.peer_candidates || []).includes(p.id));
    if (prof) panel.appendChild(el('section', null, el('h3', null, 'Flagship profile' + (prof.peer_id ? '' : ' (proposed link, not confirmed)')), profileCard(prof, true)));
    const more = el('section', null, el('h3', null, 'History, share classes and merges'), el('p', { class: 'pz-muted' }, 'Loading…'));
    panel.appendChild(more);
    document.body.append(shade, panel); panel.focus();
    try {
      const enc = encodeURIComponent(p.id);
      const [hist, classes, merges] = await Promise.all([
        readRows('peer_metrics_history', 'select=*&peer_id=eq.' + enc + '&order=ingested_at.desc', 'peers.history', {}),
        readRows('peer_share_classes', 'select=*&peer_id=eq.' + enc + '&order=name.asc', 'peers.classes', {}),
        readRows('peer_dedupe_log', 'select=*&peer_id=eq.' + enc + '&order=id.desc', 'peers.merges', {})]);
      clear(more); more.appendChild(el('h3', null, 'History, share classes and merges'));
      more.appendChild(el('p', null, el('b', null, 'Metric history: '), hist.length ? '' : 'none yet (new months will appear here).'));
      for (const h of hist) more.appendChild(el('p', { class: 'pz-muted' }, (h.period || 'n/a') + ' · ' + h.metric + ' ' + (P.isNum(h.value) ? pctOf(h.metric, h.value) : P.text(h.value_text)) + ' (' + (h.basis || '') + ', ' + (h.source || '') + ')'));
      more.appendChild(el('p', null, el('b', null, 'Share classes: '), classes.length ? classes.length : 'none'));
      for (const s of classes) more.appendChild(el('p', { class: 'pz-muted' }, s.wi_url ? ext(s.wi_url, s.name) : s.name, ' · Nov ' + pct(s.nov) + ' · Sep–Nov ' + pct(s.sep_nov) + (s.notes ? ' · ' + s.notes : '')));
      more.appendChild(el('p', null, el('b', null, 'Merged rows: '), merges.length ? '' : 'none'));
      for (const m of merges) more.appendChild(el('p', { class: 'pz-muted' }, 'Run ' + m.run_id + ': ' + m.action + ' by ' + m.by_rule + (m.detail && m.detail.incoming_name ? ' (as "' + m.detail.incoming_name + '")' : '')));
      more.appendChild(el('p', { class: 'pz-muted' }, 'Last written by ' + (p.last_source || 'n/a') + (p.source_file ? ' from ' + p.source_file : '') + ', ' + fmtDate(p.updated_at) + '.'));
    } catch (e) { clear(more); more.appendChild(el('p', { class: 'pz-muted' }, 'Could not load the history: ' + e.message)); }
  }
  function closeDrawer() {
    const d = document.querySelector('.pz-drawer'), s = document.querySelector('.pz-shade');
    const back = d && d._back; if (d) d.remove(); if (s) s.remove();
    if (back && back.focus) try { back.focus(); } catch (_) { /* element gone */ }
  }

  // ---------------------------------------------------------------------------------------------------- profiles
  // Research profiles (16 Dec 2026): identity, figures, facts, strategy and watch points, each in its own block; nothing invented.
  function profileFlags(f) {
    const linked = f.peer_id && DATA.byId.get(f.peer_id), cands = (f.peer_candidates || []).map(id => DATA.byId.get(id)).filter(Boolean);
    const hasRet = [f.ytd, f.y2023, f.y2024, f.y2025, f.cum_3y].some(P.isNum), text = [f.perf_notes, f.ytd_basis, f.aum_basis].join(' ');
    const out = [];
    if (!linked) out.push(['warn', cands.length ? 'Not linked to a fund record' : 'No matching fund record', cands.length ? cands.length + ' possible fund records: see below.' : 'No stored fund matches this profile.']);
    if (!hasRet) out.push(['na', 'No return figures', 'The profile gives no YTD, calendar-year or 3-year figure.']);
    if (/gross/i.test(text)) out.push(['info', 'Gross figures', 'At least one figure is stated gross of fees.']);
    if (/unverified|estimate|not confirmed|unaudited|indicative/i.test(text)) out.push(['warn', 'Unverified figures', 'The notes call a figure an estimate or unverified.']);
    if (/stale|old|as of 20(1\d|2[0-4])/i.test(text)) out.push(['na', 'Possibly stale', 'The notes date a figure to an earlier year.']);
    return out;
  }
  function profileCard(f, inDrawer) {
    const card = el('article', { class: 'pz-pcard' });
    const linked = f.peer_id && DATA.byId.get(f.peer_id);
    card.appendChild(el('header', { class: 'pz-pc-head' },
      el('div', { class: 'pz-pc-id' }, el('h3', { class: 'pz-pc-name' }, linked && !inDrawer ? el('button', { class: 'pz-open', type: 'button', onclick: () => openDrawer(f.peer_id) }, f.name) : f.name),
        el('div', { class: 'pz-pc-mgr' }, f.manager_origin || el('span', { class: 'pz-muted' }, 'Manager not stated'))),
      f.style ? el('span', { class: 'pz-pc-style' }, f.style) : null));
    const flags = profileFlags(f);
    if (flags.length) card.appendChild(el('div', { class: 'pz-pc-flags' }, flags.map(([k, t, why]) => el('span', { class: 'pz-flag pz-flag-' + k, title: why }, t))));
    const metric = (k, v, money) => el('div', { class: 'pz-pc-m' + (!P.isNum(v) ? ' na' : money ? '' : Number(v) < 0 ? ' neg' : ' pos') },
      el('span', { class: 'pz-pc-mk' }, k), el('span', { class: 'pz-pc-mv' }, !P.isNum(v) ? 'n/a' : money ? P.fmtAumM(v) : P.fmtPct(v, 1)));
    // 17 Dec 2026 (AUM -> YTD): the profile's AUM figure and its basis are not shown; the YTD 2026 figure (first) stays
    card.appendChild(el('div', { class: 'pz-pc-sec' }, el('div', { class: 'pz-pc-lab' }, 'Performance'),
      el('div', { class: 'pz-pc-metrics' }, metric('YTD 2026', f.ytd), metric('2025', f.y2025), metric('2024', f.y2024), metric('2023', f.y2023), metric('3Y cumulative', f.cum_3y)),
      f.ytd_basis ? el('div', { class: 'pz-pc-basis' }, 'YTD: ' + f.ytd_basis) : null));
    const facts = [['Universe', f.universe], ['Exposure', f.exposure], ['Worst known loss', f.worst_loss]].filter(([, v]) => v);
    if (facts.length) card.appendChild(el('div', { class: 'pz-pc-sec' }, el('div', { class: 'pz-pc-lab' }, 'Exposure and universe'),
      el('dl', { class: 'pz-pc-dl' }, facts.map(([k, v]) => [el('dt', null, k), el('dd', null, v)]).flat())));
    if (f.strategy) {
      const long = String(f.strategy).length > 200;
      const p = el('p', { class: 'pz-pc-text' + (long ? ' clamp' : '') }, f.strategy);
      const sec = el('div', { class: 'pz-pc-sec' }, el('div', { class: 'pz-pc-lab' }, 'Strategy'), p);
      if (long) { const t = el('button', { class: 'pz-linkbtn', type: 'button', 'aria-expanded': 'false' }, 'Show all');
        t.addEventListener('click', () => { const on = p.classList.toggle('clamp'); t.setAttribute('aria-expanded', String(!on)); t.textContent = on ? 'Show all' : 'Show less'; }); sec.appendChild(t); }
      card.appendChild(sec);
    }
    if (f.watch_points) card.appendChild(el('div', { class: 'pz-pc-watch' }, el('div', { class: 'pz-pc-lab' }, 'Watch points'), el('p', { class: 'pz-pc-text' }, f.watch_points)));
    const more = [];
    if (f.perf_notes) more.push(el('div', null, el('div', { class: 'pz-pc-lab' }, 'Notes on the figures'), el('p', { class: 'pz-pc-text pz-muted' }, f.perf_notes)));
    if (!linked) {
      const cands = (f.peer_candidates || []).map(id => DATA.byId.get(id)).filter(Boolean);
      more.push(el('div', null, el('div', { class: 'pz-pc-lab' }, 'Fund record'), el('p', { class: 'pz-pc-text pz-muted' }, cands.length ? 'Not linked yet. Possible fund records: ' : 'No stored fund matches this profile.',
        cands.map((c, i) => [i ? ', ' : '', el('button', { class: 'pz-open', type: 'button', onclick: () => openDrawer(c.id) }, c.name)]).flat())));
    }
    const srcs = DATA.sources.filter(x => String(x.subject || '').toLowerCase().startsWith(String(f.name).toLowerCase().split(' ')[0]));
    if (srcs.length) more.push(el('div', null, el('div', { class: 'pz-pc-lab' }, 'Sources'), el('div', { class: 'pz-links' }, srcs.map(x => x.url ? ext(x.url, x.subject) : el('span', null, x.subject)))));
    if (more.length) card.appendChild(el('details', { class: 'pz-pc-more' }, el('summary', null, 'More details'), ...more));
    return card;
  }
  function drawProfiles(host) {
    const v = PV.prof, nLinked = DATA.profiles.filter(f => f.peer_id && DATA.byId.has(f.peer_id)).length;
    host.appendChild(el('div', { class: 'pz-intro' }, el('b', null, DATA.profiles.length + ' research profiles'), ': written notes on flagship funds (strategy, exposure, figures, watch points) from the seed file. They are separate from the '
      + DATA.peers.length + ' fund records: ' + nLinked + ' of ' + DATA.profiles.length + ' are linked to a fund record' + (nLinked < DATA.profiles.length ? '; the others list possible matches.' : '.')));
    const panel = el('div', { class: 'card pz-filters' });
    const q = el('input', { class: 'search', type: 'search', placeholder: 'Strategy, watch points, universe, manager origin', value: v.q });
    q.addEventListener('input', () => { v.q = q.value; paint(); });
    const sel = (key, label, opts) => { const s = el('select', { class: 'search', 'aria-label': label }); s.appendChild(el('option', { value: '' }, 'Any'));
      for (const o of opts) s.appendChild(el('option', { value: o }, o)); s.value = v[key]; s.addEventListener('change', () => { v[key] = s.value; paint(); });
      return el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, label), s); };
    const styles = [...new Set(DATA.profiles.map(f => f.style).filter(Boolean))].sort();
    panel.append(el('label', { class: 'field pz-q' }, el('span', { class: 'find-lab' }, 'Search'), q),
      el('div', { class: 'find-grid' }, sel('style', 'Style', styles), sel('exposure', 'Exposure type', ['low net', 'net long', 'market-neutral', 'concentrated']),
        sel('ret', 'Return available', ['yes', 'no']), sel('gross', 'Gross vs net', ['gross', 'net']), sel('bucket', 'TMS bucket', ['High', 'Medium', 'Low'])));
    const out = el('div');
    host.append(panel, out);
    function paint() {
      clear(out);
      const rows = DATA.profiles.filter(f => {
        if (v.style && f.style !== v.style) return false;
        if (v.exposure && !P.exposureTypes(f.exposure).includes(v.exposure)) return false;
        const hasRet = [f.ytd, f.y2023, f.y2024, f.y2025, f.cum_3y].some(P.isNum);
        if (v.ret === 'yes' && !hasRet) return false; if (v.ret === 'no' && hasRet) return false;
        const gross = /gross/i.test([f.ytd_basis, f.perf_notes].join(' '));
        if (v.gross === 'gross' && !gross) return false; if (v.gross === 'net' && gross) return false;
        if (v.bucket) { const ids = f.peer_id ? [f.peer_id] : (f.peer_candidates || []); if (!ids.some(id => (DATA.byId.get(id) || {}).bucket === v.bucket)) return false; }
        if (v.q) { const t = [f.name, f.strategy, f.watch_points, f.universe, f.manager_origin, f.style].join(' ').toLowerCase(); if (!t.includes(v.q.toLowerCase())) return false; }
        return true;
      });
      out.appendChild(el('p', { class: 'find-count' }, rows.length + ' of ' + DATA.profiles.length + ' research profiles'));
      if (!rows.length) return out.appendChild(empty('No profile matches', 'Change the filters.'));
      const g = el('div', { class: 'pz-pgrid' }); rows.forEach(f => g.appendChild(profileCard(f))); out.appendChild(g);
    }
    paint();
  }

  // ---------------------------------------------------------------------------------------------------- charts
  // Hover and focus tooltips (16 Dec 2026): each chart mark's <title> becomes a data-tip shown at once next to the pointer
  // (the browser's own title tooltip is slow and easy to miss). The text is also kept as the mark's accessible name.
  let TIP = null;
  function tipBox() { if (!TIP) { TIP = el('div', { class: 'pz-tip', role: 'tooltip', hidden: true }); document.body.appendChild(TIP); } return TIP; }
  function showTip(text, x, y) {
    const t = tipBox(); t.textContent = text; t.hidden = false;
    const r = t.getBoundingClientRect(), vw = document.documentElement.clientWidth;
    t.style.left = Math.max(8, Math.min(vw - r.width - 8, x + 14)) + 'px';
    t.style.top = (y - r.height - 12 < 8 ? y + 18 : y - r.height - 12) + 'px';
  }
  function hideTip() { if (TIP) TIP.hidden = true; }
  function tipify(holder) {
    const svg = holder.querySelector('svg'); if (!svg) return;
    for (const t of [...svg.querySelectorAll('title')]) {
      if (t.parentNode === svg) continue;
      const host = t.parentNode, txt = t.textContent;
      host.setAttribute('data-tip', txt); if (!host.getAttribute('aria-label')) host.setAttribute('aria-label', txt);
      t.remove();
    }
    holder.addEventListener('mousemove', (e) => { const g = e.target.closest && e.target.closest('[data-tip]'); if (g && holder.contains(g)) showTip(g.getAttribute('data-tip'), e.clientX, e.clientY); else hideTip(); });
    holder.addEventListener('mouseleave', hideTip);
    holder.addEventListener('focusin', (e) => { const g = e.target.closest && e.target.closest('[data-tip]'); if (g) { const r = g.getBoundingClientRect(); showTip(g.getAttribute('data-tip'), r.left + r.width / 2, r.top); } });
    holder.addEventListener('focusout', hideTip);
  }
  // ---- footnotes and wide tables (17 Dec 2026) ------------------------------------------------------------------------
  // One footnote block per card, bottom right, small italic grey, always wrapping: "As at <date>", "* <caveat>" lines,
  // then "Source: …". foot: a string (one caveat) or { asAt, notes: [..], source, taranis }. With taranis: true the two fee
  // notes (TARANIS_FEE_NOTE, PEER_FEE_NOTE, kept with Taranis's profile under "TMS strategy") are added.
  // Other modules: A.footnote(foot) returns the element (for a table or a section); A.chartBox(title, chart, note, foot).
  function footnote(foot) {
    const lines = C.footLines(foot, { taranisNote: TARANIS_FEE_NOTE, peerNote: PEER_FEE_NOTE });
    if (!lines.length) return null;
    // 16 Dec 2026 (Peers redesign): the fee notes and the source sit in a small "i" tooltip; the as-at date and the caveats
    // stay in view. The PNG export still prints every line.
    const fee = new Set(['* ' + TARANIS_FEE_NOTE, '* ' + PEER_FEE_NOTE]);
    // foot.tipAll (Compare): every line goes in the tooltip, nothing printed
    const tipLines = foot && foot.tipAll ? lines : lines.filter(l => fee.has(l) || /^Source: /.test(l)), shown = lines.filter(l => !tipLines.includes(l));
    const id = 'pz-ft-' + Math.random().toString(36).slice(2, 9);
    return el('div', { class: 'pz-foot', role: 'note' }, shown.map(l => el('div', { class: 'pz-foot-l' + (/^As at /.test(l) ? ' pz-foot-asat' : '') }, l)),
      tipLines.length ? el('span', { class: 'pz-foot-i' }, el('button', { class: 'pz-foot-ib', type: 'button', 'aria-label': 'Source and fee basis', 'aria-describedby': id }, 'i'),
        el('span', { class: 'pz-foot-tip', role: 'tooltip', id }, tipLines.map(l => el('span', { class: 'pz-foot-tl' + (/^Source: /.test(l) ? ' pz-foot-src' : '') }, l.replace(/^\* /, ''))))) : null);
  }
  // A wide table in a scrolling box: the first column stays in place, and "Scroll →" with a fade at the right edge shows
  // only while there is more to the right. Returns the wrapper to append; the table itself is unchanged.
  function scrollTable(table) {
    table.classList.add('pz-sticky1');
    // 18 Dec 2026: the hint sits above the table, never over a heading or a value; a thin fade marks the right edge
    const box = el('div', { class: 'pz-scroll pz-scrollx-box' }, table), hint = el('span', { class: 'pz-scroll-hint', 'aria-hidden': 'true' }, 'More columns: scroll →');
    const wrap = el('div', { class: 'pz-scrollx' }, hint, box);
    const upd = () => { const more = box.scrollWidth - box.clientWidth - box.scrollLeft > 4; wrap.classList.toggle('pz-more', more); };
    box.addEventListener('scroll', upd, { passive: true });
    if (typeof ResizeObserver === 'function') new ResizeObserver(upd).observe(box); else window.addEventListener('resize', upd);
    requestAnimationFrame(upd); setTimeout(upd, 250);
    return wrap;
  }
  // chartBox(title, chart, note, foot): note may be a plain string (kept working: it becomes a "*" caveat line); foot as in
  // footnote(). The "as at" date defaults to the chart's own; the Taranis fee notes are added whenever Taranis is drawn
  // (foot.taranis = false turns them off); the source defaults to With Intelligence and TMS.
  function footOf(res, note, foot) {
    const f = typeof foot === 'string' ? { notes: [foot] } : Object.assign({}, foot || {});
    f.notes = [].concat(note ? [note] : [], res && res.notes ? res.notes : [], f.notes || [], res && res.dropped ? [res.dropped + ' without a figure not shown.'] : []);
    if (f.asAt === undefined) f.asAt = (res && res.asOf) || null;
    if (f.taranis === undefined) f.taranis = !!(res && /pc-taranis/.test(res.svg || ''));
    if (f.source === undefined) f.source = 'With Intelligence; TMS';
    return f;
  }
  function chartBox(title, res, note, foot) {
    const box = el('figure', { class: 'card pz-chart' });
    const holder = el('div', { class: 'pz-svg-holder' }); holder.innerHTML = res.svg;          // built from escaped text in peers-charts.js
    const f = footOf(res, note, foot);
    if (f.asAt) { const a = holder.querySelector('svg > .pc-asof'); if (a) a.remove(); }   // the date is in the footnote now
    tipify(holder);
    holder.addEventListener('click', (e) => { const g = e.target.closest('[data-peer]'); if (g && DATA.byId.has(g.getAttribute('data-peer'))) openDrawer(g.getAttribute('data-peer')); });
    holder.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const g = e.target.closest('[data-peer]'); if (g && DATA.byId.has(g.getAttribute('data-peer'))) openDrawer(g.getAttribute('data-peer')); } });
    const lines = C.footLines(f, { taranisNote: TARANIS_FEE_NOTE, peerNote: PEER_FEE_NOTE });
    const fileName = String(title || 'chart').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() + '.png';
    // 16 Dec 2026: on a narrow screen the chart keeps its minimum width and scrolls; a fade and "Swipe for more →" show
    // while part of it is off-screen to the right (and "← more" once scrolled), like the tables
    const hintR = el('span', { class: 'pz-scroll-hint pz-chart-hint', 'aria-hidden': 'true' }, 'Swipe for more →');
    const hintL = el('span', { class: 'pz-scroll-hintl', 'aria-hidden': 'true' }, '← more');
    const swrap = el('div', { class: 'pz-scrollx pz-chartx' }, holder, hintR, hintL);
    const upd = () => { const over = holder.scrollWidth - holder.clientWidth;
      swrap.classList.toggle('pz-more', over - holder.scrollLeft > 4); swrap.classList.toggle('pz-less', over > 4 && holder.scrollLeft > 4);
      if (over > 4) holder.setAttribute('aria-label', title + ': wider than the screen, scroll sideways to see all of it'); else holder.removeAttribute('aria-label'); };
    holder.addEventListener('scroll', upd, { passive: true });
    if (typeof ResizeObserver === 'function') new ResizeObserver(upd).observe(holder); else window.addEventListener('resize', upd);
    requestAnimationFrame(upd); setTimeout(upd, 250);
    box.append(swrap, el('figcaption', { class: 'pz-figfoot' },
      el('button', { class: 'btn btn-sm btn-quiet pz-png', type: 'button', onclick: () => C.downloadPng(holder.querySelector('svg'), fileName, { title, lines }) }, 'Download PNG'),
      footnote(f)));
    return box;
  }
  const METRICS = [['nov', 'November'], ['sep_nov', 'Sep–Nov'], ['ytd', 'YTD'], ['r2025', '2025'], ['ann3y', '3Y annualised'], ['max_dd', 'Max drawdown']];
  const metricLabel = (k) => (METRICS.find(m => m[0] === k) || [k, k])[1];
  function taranisChart(T, asOf) {
    const note = [];
    if (P.isNum(T.b.ytd) && P.isNum(T.ytdMonths) && Math.abs(T.b.ytd - T.ytdMonths) >= 0.0005 && pctYtd(T.b.ytd) !== pctYtd(T.ytdMonths))   // said only when the two printed figures differ
      note.push('YTD stated ' + pctYtd(T.b.ytd) + (T.b.ytd_basis ? ' (' + T.b.ytd_basis + ')' : '') + '; the line compounds the monthly figures as stored, '
        + pctYtd(T.ytdMonths) + '. The difference comes from rounding of the monthly figures.');
    if (T.dd) note.push('Largest fall in ' + T.year + ': ' + P.fmtPct(T.dd.value, 1) + ', ' + monthName(T.dd.from) + ' to ' + monthName(T.dd.to) + '.');
    return chartBox('Taranis monthly returns', C.monthlyBars({ months: T.months, cumulative: T.cum, title: 'Taranis: monthly returns ' + (T.year || ''), asOf,
      cumLabel: 'Compounded since January' }), null, { notes: note, taranis: true, source: 'Taranis SA' });
  }
  function drawCharts(host) {
    if (window.PeersAnalytics) return window.PeersAnalytics.draw(host);      // peers-analytics.js (15 Dec 2026); below: the earlier charts, if it is missing
    const rows = DATA.peers.filter(passes);
    const T = taranis(), tv = T.values;
    const asOf = DATA.latest || (DATA.bench && DATA.bench.period) || '';
    host.appendChild(el('p', { class: 'pz-muted' }, 'Charts follow the filters of the Peers tab (' + rows.length + ' of ' + DATA.peers.length + ' peers). Taranis is gold; click a bar or point to open the fund.'));
    // 1. Taranis itself
    const grid0 = el('div', { class: 'pz-charts pz-wide' });
    grid0.appendChild(taranisChart(T, asOf));
    grid0.appendChild(chartBox('Taranis among the peers', C.standing({ rows, metrics: METRICS.slice(0, 5).map(([key, label]) => ({ key, label })), taranis: tv,
      title: 'Where Taranis stands among the ' + rows.length + ' peers', asOf }), 'Each dot is a peer; the box is the middle half of the peers and its line the median.'));
    host.appendChild(grid0);
    // 2. Ranking: any metric, any group
    host.appendChild(el('h3', { class: 'pz-h3' }, 'Ranking'));
    const ctl = el('div', { class: 'find-grid pz-ctl' });
    const mk = (label, opts, val, on) => { const s2 = el('select', { class: 'search', 'aria-label': label }); for (const [v, t] of opts) s2.appendChild(el('option', { value: v }, t));
      s2.value = val; s2.addEventListener('change', () => on(s2.value)); return el('label', { class: 'field find-field' }, el('span', { class: 'find-lab' }, label), s2); };
    const groups = [['all', 'All filtered peers'], ...[1, 2, 3].filter(g => rows.some(p => Number(p.wi_grp) === g)).map(g => ['g' + g, ((DATA.groups.find(x => x.kind === 'wi_group' && String(x.key) === String(g)) || {}).data || {}).label || 'WI group ' + g]),
      ...['High', 'Medium', 'Low'].filter(k => rows.some(p => p.bucket === k)).map(k => ['b' + k, 'TMS bucket ' + k])];
    PV.rank = PV.rank || { metric: 'nov', group: 'all' };
    if (!groups.some(g => g[0] === PV.rank.group)) PV.rank.group = 'all';
    const rankBox = el('div', { class: 'pz-charts' });
    const paintRank = () => {
      clear(rankBox);
      const g = PV.rank.group, k = PV.rank.metric;
      const gr = g === 'all' ? rows : g[0] === 'g' ? rows.filter(p => Number(p.wi_grp) === Number(g.slice(1))) : rows.filter(p => p.bucket === g.slice(1));
      const gl = (groups.find(x => x[0] === g) || [g, g])[1], tvk = tv[k];
      const r = P.rankAmong(tvk, gr.map(p => p[k]));
      rankBox.appendChild(chartBox('Ranking ' + metricLabel(k) + ' ' + gl, C.rankedBars({ rows: gr, valueKey: k, labelKey: 'name', idKey: 'id', limit: 12,
        taranis: P.isNum(tvk) ? { label: 'Taranis', value: tvk } : null, median: P.median(gr.map(p => p[k])), title: metricLabel(k) + ': ' + gl, asOf, xLabel: metricLabel(k) + ' (%)' }),
        (r ? 'Taranis ranks ' + r.rank + ' of ' + r.of + ' (ahead of ' + r.beats + ' peers). ' : 'Taranis has no ' + metricLabel(k) + ' figure' + (k === 'max_dd' ? ' over the same period' : '') + '. ')
        + (k === 'max_dd' ? 'Peers\' drawdowns cover different periods (see each fund\'s basis). ' : '')));
      rankBox.appendChild(chartBox('Distribution ' + metricLabel(k) + ' ' + gl, C.histogram({ values: gr.map(p => p[k]), taranis: tvk, title: metricLabel(k) + ' distribution: ' + gl, asOf, xLabel: metricLabel(k) + ' (%)' })));
    };
    ctl.append(mk('Measure', METRICS, PV.rank.metric, (v) => { PV.rank.metric = v; paintRank(); }), mk('Peers', groups, PV.rank.group, (v) => { PV.rank.group = v; paintRank(); }));
    host.append(ctl, rankBox); paintRank();
    // 3. Scatter, composition, coverage
    host.appendChild(el('h3', { class: 'pz-h3' }, 'The peer set'));
    const grid = el('div', { class: 'pz-charts' });
    grid.appendChild(chartBox('Sep-Nov vs Nov', C.scatter({ rows, xKey: 'nov', yKey: 'sep_nov', idKey: 'id', labelKey: 'name', colorKey: 'bucket',
      taranis: { label: 'Taranis', x: tv.nov, y: tv.sep_nov }, title: 'Sep–Nov vs November return', asOf, xLabel: 'November (%)', yLabel: 'Sep–Nov (%)' }), 'Colour = TMS bucket (faint: no bucket).'));
    grid.appendChild(chartBox('Composition', C.composition({ rows, dimensions: [{ key: 'bucket', label: 'Bucket' }, { key: 'style', label: 'Style' }, { key: 'veh', label: 'Vehicle' }, { key: 'geo', label: 'Geography' }],
      title: 'Composition of the filtered peers', asOf })));
    grid.appendChild(chartBox('Coverage', C.coverage({ rows, fields: [{ key: 'ytd', label: 'YTD' }, { key: 'r2025', label: '2025' }, { key: 'ann3y', label: '3Y ann.' },
      { key: 'max_dd', label: 'Max DD' }, { label: 'Fund-level AUM', test: (p) => levelOf(p) === 'Fund' }], title: 'Data coverage', asOf })));
    host.appendChild(grid);
  }

  // ---------------------------------------------------------------------------------------------------- compare with Taranis
  // Pick any peers (up to CMP_MAX); the choice lives in the URL (cmp=...), so a comparison can be shared. Side by side:
  // a table (with the difference to Taranis in points), grouped bars, and where each stands among the filtered peers.
  const CMP_MAX = 6;
  function drawCompare(host) {
    // 16 Dec 2026: "All peers" (default, peers-compare.js) or "Detailed, up to 6" (below)
    if (window.PeersCompare) {
      const PCm = window.PeersCompare, api = window.PeersPage.api, view = PCm.currentView(api);
      PCm.viewSwitch(host, api, view, () => { clear(host); drawCompare(host); });
      if (view === 'all') {
        const box = el('div'); host.appendChild(box);
        PCm.renderAllPeers(box, api, { onOpenDetail: () => { PCm.setView(api, 'detail'); clear(host); drawCompare(host); } });
        PCm.renderManyLines(host, api, {});
        return;
      }
    }
    if (window.PeersOverview) return drawCompareDetail(host);
    const T = taranis(), tv = T.values, asOf = DATA.latest || (DATA.bench && DATA.bench.period) || '';
    const chosen = (FIL.cmp || []).map(id => DATA.byId.get(id)).filter(Boolean);
    const set = (ids) => { FIL.cmp = ids.slice(0, CMP_MAX); writeUrl(); clear(host); drawCompare(host); };
    // picker
    const pick = el('section', { class: 'card pz-pick' });
    const q = el('input', { class: 'search', type: 'search', placeholder: 'Type a fund or manager to add it', 'aria-label': 'Add a peer to compare' });
    const hits = el('div', { class: 'pz-hits', role: 'listbox', 'aria-label': 'Matching peers' });
    const showHits = () => {
      clear(hits); const t = q.value.trim().toLowerCase(); if (t.length < 2) return;
      const found = DATA.peers.filter(p => !(FIL.cmp || []).includes(p.id) && [p.name, p.manager].join(' ').toLowerCase().includes(t)).slice(0, 8);
      if (!found.length) return hits.appendChild(el('p', { class: 'pz-muted' }, 'No peer matches "' + q.value.trim() + '".'));
      for (const p of found) hits.appendChild(el('button', { class: 'pz-hit', type: 'button', role: 'option', disabled: chosen.length >= CMP_MAX ? '' : null, onclick: () => set((FIL.cmp || []).concat(p.id)) },
        el('b', null, p.name), el('span', { class: 'pz-muted' }, ' ' + [p.manager, p.style, p.bucket ? 'bucket ' + p.bucket : null, P.isNum(p.ytd) ? 'YTD ' + pctYtd(p.ytd) : null].filter(Boolean).join(' · '))));
    };
    q.addEventListener('input', showHits);
    const chips = el('div', { class: 'pz-chosen' }, el('span', { class: 'pz-cmp-chip pz-cmp-t' }, el('i', { class: 'pz-dot', style: 'background:var(--pc-taranis, #C48500)' }), 'Taranis'),
      chosen.map((p, i) => el('span', { class: 'pz-cmp-chip' }, el('i', { class: 'pz-dot', style: 'background:' + C.SERIES[i % C.SERIES.length] }), p.name,
        el('button', { type: 'button', class: 'pz-x', 'aria-label': 'Remove ' + p.name, onclick: () => set(FIL.cmp.filter(x => x !== p.id)) }, '×'))));
    const quick = el('div', { class: 'pz-rv-actions' });
    const suggest = (label, list) => { const ids = list.slice(0, CMP_MAX).map(p => p.id); if (ids.length) quick.appendChild(el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => set(ids) }, label)); };
    const high = DATA.peers.filter(p => p.bucket === 'High' && P.isNum(p.ytd)).sort((a, b) => (aumOf(b) || 0) - (aumOf(a) || 0));
    suggest('Largest High-bucket peers with a YTD', high);
    const near = DATA.peers.filter(p => P.isNum(p.ytd) && P.isNum(tv.ytd)).sort((a, b) => Math.abs(a.ytd - tv.ytd) - Math.abs(b.ytd - tv.ytd));
    suggest('Closest YTD to Taranis', near);
    const best = DATA.peers.filter(passes).filter(p => P.isNum(p.nov)).sort((a, b) => b.nov - a.nov);
    suggest('Best November (filtered)', best);
    if (chosen.length) quick.appendChild(el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => set([]) }, 'Clear'));
    pick.append(el('h3', { class: 'pz-h3 pz-h3-0' }, 'Compare Taranis with any peer'), el('p', { class: 'pz-muted' }, 'Up to ' + CMP_MAX + ' peers. The choice is kept in the page address, so the comparison can be shared.'),
      el('label', { class: 'field pz-q' }, q), hits, chips, quick);
    host.appendChild(pick);
    if (!chosen.length) {
      host.appendChild(empty('No peer chosen yet', 'Type a fund above, use a suggestion, or open a fund and choose "Compare with Taranis".'));
      host.appendChild(el('div', { class: 'pz-charts pz-wide' }, taranisChart(T, asOf)));
      return;
    }
    // table
    const cols = [{ taranis: true, p: tv, name: 'Taranis' }].concat(chosen.map((p, i) => ({ p, name: p.name, colour: C.SERIES[i % C.SERIES.length] })));
    const tb = el('tbody');
    const section = (t) => tb.appendChild(el('tr', { class: 'pz-sec' }, el('th', { scope: 'rowgroup', colspan: String(cols.length + 1) }, t)));
    const perfRow = (k) => tb.appendChild(el('tr', null, el('th', { scope: 'row' }, metricLabel(k)), cols.map(c => {
      const v = c.p[k], d = k !== 'max_dd' && !c.taranis && P.isNum(v) && P.isNum(tv[k]) ? (Number(v) - Number(tv[k])) * 100 : null;
      return el('td', { class: 'num ' + tone(v), title: c.taranis && T.bases[k] ? T.bases[k] : (!c.taranis && (k === 'ytd' || k === 'max_dd') && c.p.ytd_basis ? 'Basis: ' + c.p.ytd_basis : '') },
        pctOf(k, v), d === null ? null : el('div', { class: 'pz-diff ' + (d < 0 ? 'neg' : 'pos') }, (d > 0 ? '+' : '') + d.toFixed(1) + ' pts vs Taranis'));
    })));
    const textRow = (label, fn) => tb.appendChild(el('tr', null, el('th', { scope: 'row' }, label), cols.map(c => el('td', null, fn(c)))));
    section('Performance'); METRICS.forEach(([k]) => perfRow(k));
    tb.appendChild(el('tr', null, el('td', { colspan: String(cols.length + 1), class: 'pz-muted' }, 'Max drawdown is not compared in points: Taranis\'s is ' + (T.bases.max_dd || 'not stated') + '; the peers\' cover the periods in their basis.')));
    section('Size and terms');
    textRow('AUM', c => c.taranis ? (P.isNum(tv.aum) ? P.fmtAumM(tv.aum) + (T.b.aum_as_of ? ' (' + T.b.aum_as_of + ')' : '') : 'n/a')
      : [P.isNum(c.p.aum_wi) ? 'WI ' + P.fmtAumM(c.p.aum_wi) : null, P.isNum(c.p.aum_tms) ? 'TMS ' + P.fmtAumM(c.p.aum_tms) + (c.p.aum_tms_level ? ' (' + c.p.aum_tms_level + ')' : '') : null].filter(Boolean).join(' · ') || 'n/a');
    textRow('Vehicle', c => c.taranis ? P.text(T.b.veh) : P.text(c.p.veh)); textRow('Liquidity', c => c.taranis ? P.text(T.b.liquidity) : P.text(c.p.liquidity));
    section('Profile');
    textRow('Manager', c => c.taranis ? P.text(T.b.manager) : P.text(c.p.manager)); textRow('Style', c => c.taranis ? P.text(T.b.style) : P.text(c.p.style));
    textRow('TMS bucket', c => c.taranis ? '—' : bucketChip(c.p.bucket)); textRow('Geography', c => c.taranis ? P.text(T.b.geo) : P.text(c.p.geo));
    section('Data');
    textRow('As of', c => c.taranis ? P.text(DATA.bench && DATA.bench.period) : P.text(c.p.as_of));
    textRow('YTD basis', c => c.taranis ? P.text(T.bases.ytd) : P.text(c.p.ytd_basis));
    textRow('Data quality', c => c.taranis ? '—' : el('span', null, P.text(c.p.data_quality), ' ', badgeNodes(c.p)));
    textRow('Links', c => c.taranis ? (T.b.wi_url ? ext(T.b.wi_url, 'With Intelligence profile') : 'n/a') : el('div', { class: 'pz-links' }, linkNodes(c.p)));
    const head = el('tr', null, el('th', { scope: 'col' }, ''), cols.map(c => el('th', { scope: 'col', class: c.taranis ? 'pz-col-t' : null },
      el('i', { class: 'pz-dot', style: 'background:' + (c.taranis ? 'var(--pc-taranis, #C48500)' : c.colour) }),
      c.taranis ? 'Taranis' : el('button', { class: 'pz-open', type: 'button', onclick: () => openDrawer(c.p.id) }, c.name))));
    host.appendChild(el('div', { class: 'pz-cmp-wrap' }, scrollTable(el('table', { class: 'pz-table pz-cmp' }, el('thead', null, head), tb))));
    // charts
    const series = [{ id: 'taranis', label: 'Taranis', values: tv, taranis: true }].concat(chosen.map(p => ({ id: p.id, label: p.name, values: p })));
    const rows = DATA.peers.filter(passes);
    host.appendChild(el('div', { class: 'pz-charts pz-wide' },
      chartBox('Taranis vs chosen peers', C.compareBars({ series, metrics: METRICS.slice(0, 5).map(([key, label]) => ({ key, label })), title: 'Returns: Taranis and the chosen peers', asOf }),
        'n/a = no figure stored (never shown as 0).'),
      chartBox('Standing with chosen peers', C.standing({ rows, metrics: METRICS.slice(0, 5).map(([key, label]) => ({ key, label })), taranis: tv, highlight: chosen.map(p => p.id),
        title: 'Taranis and the chosen peers among the ' + rows.length + ' filtered peers', asOf }), 'Ringed: the chosen peers, in their colour.')));
    if (window.PeersAnalytics) window.PeersAnalytics.compareExtras(host, chosen);     // the calculated part: same months for every fund
  }

  /* The detailed comparison (16 Dec 2026, Peers redesign).
     - High / Medium / Low / All funds buttons choose the pool (URL key "cb"); the Funds filters still apply.
     - "Funds with available data": a YTD to Taranis's month. Selectable (up to CMP_MAX). A missing drawdown is named.
     - "Funds without available data": the rest, each with what is missing and why.
     - Ranks and medians use every eligible fund of the pool (not only the chosen ones): Taranis's place among them.
     - The as-at date, "Ringed = chosen peers", the fee notes and the source are in the "i" tooltips. */
  function compareDetailData() {
    const S = window.PeersStats, tMonth = String((DATA.bench && DATA.bench.period) || '').slice(0, 7);
    const pool = DATA.peers.filter(p => passes(p, 'bucket') && (!(FIL.cb || []).length || FIL.cb.includes(p.bucket || 'n/a')));
    const ytdMonth = (p) => (S && S.figurePeriod ? S.figurePeriod(p, 'ytd') : null);
    const withData = [], without = [];
    for (const p of pool) {
      const ym = P.isNum(p.ytd) ? ytdMonth(p) : null;
      const gaps = [];
      if (!P.isNum(p.ytd)) gaps.push('No YTD stored');
      else if (!ym) gaps.push('YTD with no month stated');
      else if (ym !== tMonth) gaps.push('YTD runs to ' + monthName(ym) + ', not ' + monthName(tMonth));
      const soft = [];
      // 17 Dec 2026 (AUM -> YTD): a missing AUM is no longer named here
      if (!P.isNum(p.max_dd)) soft.push('No max drawdown');
      (gaps.length ? without : withData).push({ p, gaps, soft, ym });
    }
    withData.sort((a, b) => b.p.ytd - a.p.ytd);
    without.sort((a, b) => String(a.p.name).localeCompare(String(b.p.name)));
    return { tMonth, pool, withData, without };
  }
  function drawCompareDetail(host) {
    const OV = window.PeersOverview, T = taranis(), tv = T.values;
    const redraw = () => { const y = window.scrollY; clear(host); drawCompare(host); window.scrollTo(0, y); };
    const R = compareDetailData(), tMonth = R.tMonth, asAt = tMonth ? monthName(tMonth) : 'n/a';
    const chosenIds = (FIL.cmp || []).filter(id => DATA.byId.has(id));
    const chosen = chosenIds.map(id => DATA.byId.get(id));
    const setCmp = (ids) => { FIL.cmp = ids.slice(0, CMP_MAX); writeUrl(); redraw(); };
    // bucket buttons
    const cb = FIL.cb || [], cnt = (k) => DATA.peers.filter(p => passes(p, 'bucket') && (k === null || (p.bucket || 'n/a') === k)).length;
    const seg = (k, label, cls) => { const on = k === null ? !cb.length : cb.includes(k);
      return el('button', { type: 'button', class: 'pov-seg ' + cls + (on ? ' on' : ''), 'aria-pressed': String(on),
        onclick: () => { FIL.cb = k === null ? [] : on ? cb.filter(x => x !== k) : cb.concat(k); writeUrl(); redraw(); } },
        el('span', { class: 'pov-seg-l' }, label), el('span', { class: 'pov-seg-n' }, String(cnt(k)))); };
    const info = OV.infoTip('About this comparison', ['As at ' + asAt + ' (Taranis\'s figures; each peer\'s own date is in its column).',
      'Funds with available data: a YTD to the same month as Taranis (' + monthName(tMonth) + '). Ranks and medians use all of them, not only the funds you choose.',
      'Ringed or coloured = the peers you chose.', TARANIS_FEE_NOTE, PEER_FEE_NOTE, 'Source: With Intelligence; TMS list; fund documents.'], 'right');
    host.appendChild(el('section', { class: 'card pz-cd-top' },
      el('div', { class: 'pz-cd-h' }, el('h3', { class: 'pz-h3 pz-h3-0' }, 'Detailed comparison with Taranis'), info),
      el('div', { class: 'pov-segs', role: 'group', 'aria-label': 'TMS bucket' }, seg(null, 'All funds', 'pov-all'), seg('High', 'High', 'pov-high'), seg('Medium', 'Medium', 'pov-medium'), seg('Low', 'Low', 'pov-low')),
      el('p', { class: 'pz-cd-sum', role: 'status' }, R.pool.length + ' funds in this group: ', el('b', null, R.withData.length + ' with available data'), ', ' + R.without.length + ' without. Choose up to ' + CMP_MAX + ' to see side by side.')));
    // 18 Dec 2026: the one-fund workspace (peers-workspace.js): any eligible fund against Taranis, over the same pool (cb)
    if (window.PeersWorkspace) { const ws = el('div'); host.appendChild(ws);
      try { window.PeersWorkspace.render(ws, window.PeersPage.api, { pool: (p) => passes(p, 'bucket'), onChange: redraw }); }
      catch (e) { ws.appendChild(el('p', { class: 'pz-warn', role: 'alert' }, 'The one-fund comparison could not be drawn: ' + String((e && e.message) || e))); } }
    // the two lists
    const softTxt = (x) => (x.soft.length ? el('span', { class: 'pz-cd-soft', title: x.soft.join('; ') }, x.soft.map(() => 'no DD').join(', ')) : null);
    const pickList = el('div', { class: 'pz-cd-list', role: 'group', 'aria-label': 'Funds with available data' });
    for (const x of R.withData) {
      const on = chosenIds.includes(x.p.id), full = !on && chosenIds.length >= CMP_MAX;
      const cbx = el('input', { type: 'checkbox', disabled: full ? '' : null, 'aria-label': 'Compare ' + x.p.name }); cbx.checked = on;
      cbx.addEventListener('change', () => setCmp(on ? chosenIds.filter(i => i !== x.p.id) : chosenIds.concat(x.p.id)));
      pickList.appendChild(el('label', { class: 'pz-cd-row' + (on ? ' on' : ''), title: full ? 'Already ' + CMP_MAX + ' chosen: remove one first' : null }, cbx,
        el('span', { class: 'pz-cd-name' }, x.p.name), bucketChip(x.p.bucket), el('span', { class: 'pz-cd-ytd ' + tone(x.p.ytd) }, pctYtd(x.p.ytd)), softTxt(x)));
    }
    const filt = el('input', { type: 'search', class: 'search pz-cd-q', placeholder: 'Filter this list', 'aria-label': 'Filter the funds with available data' });
    filt.addEventListener('input', () => { const t = filt.value.trim().toLowerCase(); pickList.querySelectorAll('.pz-cd-row').forEach(r => { r.hidden = !!t && !r.textContent.toLowerCase().includes(t); }); });
    const reasons = new Map(); for (const x of R.without) { const k = x.gaps[0].replace(/ to .*/, ' to another month'); reasons.set(k, (reasons.get(k) || 0) + 1); }
    // each list stays open or closed as the person left it (ticking a fund redraws the view)
    if (PV.cdWith === undefined) PV.cdWith = true;
    const keepOpen = (d, key) => { d.addEventListener('toggle', () => { PV[key] = d.open; }); return d; };
    host.appendChild(el('div', { class: 'pz-cd-lists' },
      keepOpen(el('details', { class: 'card pz-cd-with', open: PV.cdWith ? '' : null }, el('summary', null, 'Funds with available data (' + R.withData.length + ')', chosenIds.length ? ' · ' + chosenIds.length + ' chosen' : ''),
        R.withData.length ? [filt, pickList] : el('p', { class: 'pz-muted' }, 'No fund in this group has a YTD to ' + monthName(tMonth) + '.')), 'cdWith'),
      keepOpen(el('details', { class: 'card pz-cd-without', open: PV.cdWithout ? '' : null }, el('summary', null, 'Funds without available data (' + R.without.length + ')'),
        el('p', { class: 'pz-muted' }, [...reasons.entries()].map(([k, n]) => k + ': ' + n).join(' · ')),
        el('ul', { class: 'pz-cd-wl' }, R.without.slice(0, 300).map(x => el('li', null, el('button', { class: 'pz-open', type: 'button', onclick: () => openDrawer(x.p.id) }, x.p.name), ' — ', x.gaps.concat(x.soft).join('; ')))),
        R.without.length > 300 ? el('p', { class: 'pz-muted' }, 'First 300 shown; the Funds tab lists them all.') : null), 'cdWithout')));
    if (chosenIds.length) host.appendChild(el('div', { class: 'pz-chosen' }, chosen.map((p, i) => el('span', { class: 'pz-cmp-chip' }, el('i', { class: 'pz-dot', style: 'background:' + C.SERIES[i % C.SERIES.length] }), p.name,
      el('button', { type: 'button', class: 'pz-x', 'aria-label': 'Remove ' + p.name, onclick: () => setCmp(chosenIds.filter(x => x !== p.id)) }, '×'))),
      el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => setCmp([]) }, 'Clear')));
    // ranks over every eligible fund of the group
    const elig = R.withData.map(x => x.p);
    const rankOf = (v, vals) => (P.isNum(v) ? P.rankAmong(v, vals) : null);
    const RK = { ytd: elig.map(p => p.ytd), max_dd: R.pool.map(p => p.max_dd) };
    const rankTxt = (k, v) => { const r = rankOf(v, RK[k]); return r ? el('div', { class: 'pz-cd-rank', title: 'Among the ' + (r.of - 1) + ' funds of this group with a figure (Taranis included in the count). 1 = ' + (k === 'max_dd' ? 'smallest fall' : 'best') }, 'Rank ' + r.rank + ' of ' + r.of) : null; };
    const med = (k) => P.median(RK[k]);
    const cols = [{ taranis: true, name: 'Taranis' }].concat(chosen.map((p, i) => ({ p, name: p.name, colour: C.SERIES[i % C.SERIES.length] })));
    const tb = el('tbody');
    const row = (label, fn, medCell) => tb.appendChild(el('tr', null, el('th', { scope: 'row' }, label), cols.map(c => el('td', { class: 'num' }, fn(c))), el('td', { class: 'num pz-cd-med' }, medCell || '—')));
    row('YTD to ' + monthName(tMonth), c => { const v = c.taranis ? tv.ytd : c.p.ytd; return [el('span', { class: tone(v) }, pctYtd(v)), rankTxt('ytd', v)]; }, pctYtd(med('ytd')));
    // 17 Dec 2026 (AUM -> YTD): the "AUM (fund)" row is gone; the YTD row above is the figure that replaces it
    row('Max drawdown', c => { const v = c.taranis ? tv.max_dd : c.p.max_dd; return [el('span', { class: tone(v), title: c.taranis ? (T.bases.max_dd || '') : 'As reported (its own period)' }, pct(v)), rankTxt('max_dd', v)]; }, pct(med('max_dd')));
    row('Strategy', c => (c.taranis ? P.text(T.b.approach) : el('span', { title: P.strategyGroup(c.p).raw || 'No strategy stored' }, P.strategyGroup(c.p).group)));
    row('Liquidity', c => P.text(c.taranis ? T.b.liquidity : c.p.liquidity));
    row('As at', c => (c.taranis ? asAt : P.text(c.p.ytd_as_of || c.p.as_of)));
    const head = el('tr', null, el('th', { scope: 'col' }, ''), cols.map(c => el('th', { scope: 'col', class: c.taranis ? 'pz-col-t' : null },
      el('i', { class: 'pz-dot', style: 'background:' + (c.taranis ? 'var(--pc-taranis, #C48500)' : c.colour) }),
      c.taranis ? 'Taranis' : el('button', { class: 'pz-open', type: 'button', onclick: () => openDrawer(c.p.id) }, c.name))), el('th', { scope: 'col', class: 'num' }, 'Group median'));
    host.appendChild(el('section', { class: 'card pz-cd-table' }, el('div', { class: 'pz-cd-h' }, el('h3', { class: 'pz-h3 pz-h3-0' }, chosen.length ? 'Side by side' : 'Taranis against this group'),
      OV.infoTip('How the ranks work', ['Ranks use every fund of this group with the figure, not only the funds you chose: YTD only with a YTD to ' + monthName(tMonth) + '.', 'Rank 1 = best YTD, smallest drawdown.', 'Missing figures are left out, never counted as zero.'], 'right')),
      scrollTable(el('table', { class: 'pz-table pz-cmp pz-cd' }, el('thead', null, head), tb)),
      chosen.length ? null : el('p', { class: 'pz-muted' }, 'Tick funds under "Funds with available data" to add them next to Taranis.')));
    if (chosen.length) {
      const series = [{ id: 'taranis', label: 'Taranis', values: tv, taranis: true }].concat(chosen.map(p => ({ id: p.id, label: p.name, values: p })));
      const foot = { tipAll: true, asAt, taranis: true, source: 'With Intelligence; TMS', notes: ['Ringed: the peers you chose, in their colour.'] };
      host.appendChild(el('div', { class: 'pz-charts pz-wide' },
        chartBox('Taranis vs chosen peers', C.compareBars({ series, metrics: [['nov', 'November'], ['ytd', 'YTD'], ['max_dd', 'Max drawdown']].map(([key, label]) => ({ key, label })), title: 'Taranis and the chosen peers', asOf: asAt }), null, foot),
        chartBox('Standing in the group', C.standing({ rows: elig, metrics: [['nov', 'November'], ['ytd', 'YTD'], ['max_dd', 'Max drawdown']].map(([key, label]) => ({ key, label })), taranis: tv, highlight: chosen.map(p => p.id),
          title: 'Taranis and the chosen peers among the ' + elig.length + ' funds with available data', asOf: asAt }), null, foot)));
      if (window.PeersAnalytics && window.PeersAnalytics.compareExtras) window.PeersAnalytics.compareExtras(host, chosen);
    }
    ensureCdCss();
  }
  function ensureCdCss() {
    if (document.getElementById('pz-cd-css')) return;
    const s = el('style', { id: 'pz-cd-css' });
    s.textContent = '.pz-cd-top{display:flex;flex-direction:column;gap:8px;margin-bottom:10px}.pz-cd-h{display:flex;align-items:center;gap:6px}.pz-cd-sum{font-size:11px;color:var(--ink-2);margin:0}'
      + '.pz-cd-lists{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr));gap:10px;margin-bottom:10px;align-items:start}.pz-cd-lists details{padding:10px 12px}.pz-cd-lists summary{cursor:pointer;font-weight:600;font-size:11.5px}'
      + '.pz-cd-q{width:100%;margin:8px 0 6px}.pz-cd-list{max-height:340px;overflow:auto;display:flex;flex-direction:column;gap:1px}'
      + '.pz-cd-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto auto;gap:8px;align-items:center;padding:5px 6px;border-radius:6px;font-size:11px;cursor:pointer}.pz-cd-row:hover{background:var(--paper)}.pz-cd-row.on{background:color-mix(in srgb,var(--ink-2) 9%,var(--card))}.pz-cd-row[hidden]{display:none}'
      + '.pz-cd-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pz-cd-ytd{font-variant-numeric:tabular-nums;font-weight:600;min-width:62px;text-align:right}.pz-cd-ytd.neg{color:var(--bad)}.pz-cd-ytd.pos{color:var(--good)}'
      + '.pz-cd-soft{font-size:9.5px;color:var(--ink-3);white-space:nowrap}.pz-cd-wl{margin:6px 0 0;padding-left:18px;font-size:10.5px;line-height:1.6;max-height:340px;overflow:auto;color:var(--ink-2)}'
      + '.pz-cd-rank{font-size:9.5px;color:var(--ink-3);font-weight:400}.pz-cd-med{color:var(--ink-2)}.pz-cd td .neg{color:var(--bad)}.pz-cd td .pos{color:var(--good)}.pz-cd-table{margin-bottom:10px}'
      + '@media (max-width:640px){.pz-cd-row{grid-template-columns:auto minmax(0,1fr) auto;}.pz-cd-row .pz-bk,.pz-cd-soft{display:none}}';
    document.head.appendChild(s);
  }

  // ---------------------------------------------------------------------------------------------------- other tabs
  function nameOf(id) { const p = DATA.byId.get(id); return p ? p.name : id; }
  // Review decisions go through public.peers_review_decide (schema-47): a preview first (nothing written), then the write with the
  // preview's plan_id, so what is written is exactly what was shown. Merges fill blanks only; the absorbed row is marked, not deleted.
  const PCT_KEYS = ['nov', 'sep_nov', 'ytd', 'r2025', 'ann3y', 'max_dd', 'since_inception', 'return_1y', 'vol_ann'];
  // other: the value shown beside it. Two different YTDs that read the same with one decimal show two, so a person deciding
  // between them (Match review, an import conflict) sees what differs.
  function fmtVal(k, v, other) {
    if (v === null || v === undefined || v === '') return 'n/a';
    if (k === 'ytd' && P.isNum(v)) { const same = P.isNum(other) && Number(other) !== Number(v) && pctYtd(other) === pctYtd(v); return same ? pct(Number(v)) : pctYtd(Number(v)); }
    if (PCT_KEYS.includes(k)) return P.fmtPct(Number(v));
    if (/^aum_(wi|tms)$/.test(k) && Number.isFinite(Number(v))) return P.fmtAumM(Number(v));
    const t = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return t.length > 160 ? t.slice(0, 157) + '…' : t;
  }
  const LABELS = Object.assign(Object.fromEntries(COLS.map(c => [c[0], c[1]])), { aum_tms: 'TMS AUM', aum_tms_level: 'TMS AUM level', aum_tms_note: 'TMS AUM note',
    aum_wi: 'WI AUM', veh: 'Vehicle', url: 'Link', run_id: 'TMS run', gross_net: 'Gross / net', ytd_basis: 'YTD basis', ytd_as_of: 'YTD as of',
    tms_status: 'TMS status', ticker_id: 'Ticker / ID', peer_model: 'Peer model', share_classes_text: 'Share classes', strategy_blurb: 'Strategy' });
  const label = (k) => LABELS[k] || (k.charAt(0).toUpperCase() + k.slice(1)).replace(/_/g, ' ');
  function canWrite() { return !(typeof DEMO !== 'undefined' && DEMO) && typeof supaRpc === 'function'; }
  async function decide(args) { return await supaRpc('peers_review_decide', args); }
  // v3: send the "different fund" reason as p_note. The database takes p_note only after the proposed change (part B of the
  // database proposal); before it, PostgREST answers "Could not find the function … p_note …" and the call is repeated without
  // the note, once per page load, so a decision never fails because of the note. Returns { res, noteSent }.
  let NOTE_OK = null;   // null: not known yet; true: the database keeps the note; false: it does not take p_note yet
  async function decideWithNote(args, note) {
    if (!note || NOTE_OK === false) return { res: await decide(args), noteSent: false };
    try { const res = await decide(Object.assign({}, args, { p_note: note })); NOTE_OK = true; return { res, noteSent: true }; }
    catch (e) {
      const m = String((e && e.message) || e);
      if (NOTE_OK !== true && /could not find the function/i.test(m) && /p_note/.test(m)) { NOTE_OK = false; return { res: await decide(args), noteSent: false }; }
      throw e;
    }
  }
  function previewBox(plan, onConfirm, onCancel, opts) {
    const pl = plan.plan || {};
    const box = el('div', { class: 'pz-preview', role: 'region', 'aria-label': 'Preview of this decision' });
    if (plan.action === 'merge') {
      const fills = Object.entries(pl.fills || {}), kept = Object.entries(pl.kept || {});
      // v3: source -> destination with their identifiers, then the impact, before the field-by-field detail
      const ctx = opts || {}, dest = DATA.byId.get(pl.stays) || {}, ixm = guardIx();
      const src = ctx.kind === 'peer' ? Object.assign({}, ctx.inc || {}) : (DATA.byId.get(pl.absorbed) || {});
      const srcId = ctx.kind === 'peer' ? ((ctx.inc || {}).id || 'none (review item ' + ctx.queueId + ')') : pl.absorbed;
      const v = (x) => (x === null || x === undefined || String(x).trim() === '' ? 'none' : String(x));
      const facts = (o, id, isins) => el('dl', { class: 'pz-kv' },
        el('dt', null, 'Name'), el('dd', null, v(o.name || o.wi_name)), el('dt', null, 'Record id'), el('dd', null, v(id)),
        el('dt', null, 'WI ID'), el('dd', null, v(String(o.wi_id || '').replace(/^wi-/, ''))), el('dt', null, 'ISIN / identifier'), el('dd', null, v(isins)),
        el('dt', null, 'Manager'), el('dd', null, v(o.manager)), el('dt', null, 'Vehicle · domicile'), el('dd', null, v(o.veh) + ' · ' + v(o.domicile)),
        el('dt', null, 'TMS bucket'), el('dd', null, v(o.bucket)));
      const isinOf = (o, id) => [o.identifier, ...(DATA.isinRows || []).filter(x => x.peer_id === id).map(x => x.id_value)].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join('; ');
      const copies = (ixm.copies && ixm.copies.get(pl.stays)) || [];
      const others = (ctx.candidates || []).filter(c => c !== pl.stays && c !== pl.absorbed);
      const wiFill = (pl.fills || {}).wi_id;
      box.append(el('div', { class: 'pz-mg', role: 'group', 'aria-label': 'Source and destination' },
        el('div', { class: 'pz-mg-side', 'data-side': 'source' }, el('div', { class: 'pz-pc-lab' }, ctx.kind === 'peer' ? 'From: the incoming record (source)' : 'From: the fund that is absorbed (source)'), facts(src, srcId, isinOf(src, srcId))),
        el('div', { class: 'pz-mg-arrow', 'aria-hidden': 'true' }, '→'),
        el('div', { class: 'pz-mg-side', 'data-side': 'destination' }, el('div', { class: 'pz-pc-lab' }, 'Into: the fund that stays (destination)'), facts(dest, pl.stays, isinOf(dest, pl.stays)))),
        el('div', { class: 'pz-impact' }, el('div', { class: 'pz-pc-lab' }, 'Impact'), el('ul', { class: 'pz-fs' },
          el('li', null, fills.length + ' blank field' + (fills.length === 1 ? '' : 's') + ' of the destination filled' + (wiFill ? ', including WI ID ' + wiFill : '') + '; '
            + kept.length + ' differing field' + (kept.length === 1 ? '' : 's') + ' keep the destination\'s value' + (pl.kept && pl.kept.bucket ? ' (TMS bucket stays ' + fmtVal('bucket', pl.kept.bucket.kept) + ')' : '') + '.'),
          el('li', null, ctx.kind === 'peer' ? 'The incoming record is not added as a separate fund; this review item is closed as merged.'
            : nameOf(pl.absorbed) + ' (id ' + pl.absorbed + ') is marked "merged into ' + pl.stays + '" and hidden from the list; it is not deleted.'),
          el('li', null, (pl.identifiers_added || []).length ? 'Identifiers added to the destination: ' + pl.identifiers_added.map(i => i.id_type + ' ' + i.id_value).join(', ') + '.' : 'No identifier is added.'),
          copies.length ? el('li', { class: 'pz-warn' }, 'Not changed: ' + copies.join(', ') + ' (a numbered copy of the destination, the same fund stored twice). Merge it into ' + pl.stays + ' separately.') : null,
          others.length ? el('li', null, 'Not changed: the other candidate' + (others.length === 1 ? ' ' : 's ') + others.map(c => nameOf(c) + ' (id ' + c + ')').join(', ') + '.') : null,
          el('li', null, 'Nothing is deleted. Undo stays available under "Recent decisions".'))));
      box.append(...[
        el('p', null, el('b', null, nameOf(pl.stays)), ' stays. ', ...(pl.absorbed ? [el('b', null, nameOf(pl.absorbed)), ' is marked "merged" and hidden from the list; it is not deleted.'] : ['The incoming row fills its blanks.'])),
        pl.absorbed_already_merged_into ? el('p', { class: 'pz-warn' }, nameOf(pl.absorbed) + ' was already merged into ' + nameOf(pl.absorbed_already_merged_into) + '. Its values still fill the blanks here; it stays linked to the first fund.') : null,
        el('p', { class: 'pz-muted' }, fills.length ? fills.length + ' blank field' + (fills.length === 1 ? '' : 's') + ' will be filled:' : 'No blank field to fill.'),
        fills.length ? el('dl', { class: 'pz-kv' }, ...fills.map(([k, v]) => [el('dt', null, label(k)), el('dd', null, fmtVal(k, v))]).flat()) : null,
        kept.length ? el('p', { class: 'pz-muted' }, 'These differ; the value of the row that stays is kept, nothing is replaced:') : null,
        kept.length ? el('dl', { class: 'pz-kv' }, ...kept.map(([k, v]) => [el('dt', null, label(k)), el('dd', null, 'kept: ' + fmtVal(k, v.kept, v.other) + ' · other: ' + fmtVal(k, v.other, v.kept))]).flat()) : null,
        ...(pl.flags || []).map(f => el('p', { class: 'pz-warn' }, f.reason)),
        pl.notes_append ? el('p', { class: 'pz-muted' }, 'Added to the notes: ' + fmtVal('notes', pl.notes_append)) : null,
        (pl.identifiers_added || []).length ? el('p', { class: 'pz-muted' }, 'Identifiers added: ' + pl.identifiers_added.map(i => i.id_type + ' ' + i.id_value).join(', ')) : null,
        pl.src_both ? el('p', { class: 'pz-muted' }, 'Source becomes "both".') : null].filter(Boolean));
    } else if (plan.action === 'approve') {
      box.append(el('p', null, 'Adds ', el('b', null, pl.name || pl.insert), ' as a new peer (id ' + pl.insert + ').'));
      if (opts && opts.reason) box.append(el('p', { class: 'pz-ov-reason' }, 'A different fund, because: ', el('i', null, opts.reason)),
        el('p', { class: opts.noteKept ? 'pz-muted' : 'pz-warn', 'data-note': opts.noteKept ? 'kept' : 'not-kept' }, opts.noteKept
          ? 'The reason is saved with the decision (decision log), together with who decided and when.'
          : 'The database does not keep this reason yet (it needs the planned update): it is shown here and in the confirmation only.'));
    } else {
      box.append(el('p', null, 'Closes this item: the rows stay as they are and are not merged.'));
    }
    const ok = el('button', { class: 'btn btn-sm', type: 'button' }, (opts && opts.confirmText) || (plan.action === 'merge' ? 'Confirm merge' : plan.action === 'approve' ? 'Confirm: add as new' : 'Confirm: not the same fund'));
    ok.addEventListener('click', () => onConfirm(ok));
    const no = el('button', { class: 'btn btn-sm btn-quiet', type: 'button' }, 'Cancel');
    no.addEventListener('click', onCancel);
    box.append(el('div', { class: 'pz-rv-actions' }, ok, no),
      el('p', { class: 'pz-muted' }, 'Nothing has been written yet. After confirming, Undo stays available under "Recent decisions".'));
    return box;
  }
  // 16 Dec 2026 (guard v2): every pending new-fund item is blocked, needs a check, or clear (PeersCore.dupCheck). Blocked: it IS a
  // stored fund (same id, a numbered copy of an id, same WI ID or ISIN): "Add as a new peer" is off. Needs a check: it MAY be one
  // (a share class's WI ID, the same name, or a similar name with a compatible manager and vehicle): the possible matches are shown
  // with their evidence, and "Add as a new peer" only comes after the person writes why it is a different fund. Nothing is merged
  // or rejected automatically, and nothing is written before the preview is confirmed.
  function reviewCard(r) {
    const inc = r.incoming || {};
    const title = r.kind === 'proposed_merge' ? (DATA.byId.has(inc.wi_id) ? nameOf(inc.wi_id) : (inc.wi_name || inc.wi_id)) : (inc.name || inc.id);
    const rows = (r.kind === 'proposed_merge' ? [inc.wi_id].concat(r.candidates) : r.candidates).filter(Boolean);
    const slot = el('div', { class: 'pz-rv-slot', 'aria-live': 'polite' });
    const actions = el('div', { class: 'pz-rv-actions' });
    const chk = r.kind === 'peer' ? guardOf(inc) : { outcome: null, hits: [] };
    const blocks = chk.hits.filter(h => h.level === 'block'), checks = chk.hits.filter(h => h.level === 'review');
    const dup = chk.hits[0] || null, noteId = dup ? 'pz-dup-' + r.id : null;
    const card = el('article', { class: 'card pz-rv', 'data-queue': String(r.id), 'data-dup': dup ? dup.rule : null, 'data-guard': chk.outcome },
      el('div', { class: 'pz-rv-h' }, el('b', null, title), el('span', { class: 'pz-badge' }, r.kind === 'proposed_merge' ? 'Possible duplicate' : 'Ambiguous match'),
        chk.outcome === 'blocked' ? el('span', { class: 'pz-badge pz-b-check' }, 'Already stored') : null,
        chk.outcome === 'review' ? el('span', { class: 'pz-badge pz-b-buckettocheck' }, 'Check: may be stored') : null),
      el('p', { class: 'pz-muted' }, r.reason),
      el('p', null, 'Rows involved: ', ...rows.map((id, i) => [i ? ' · ' : '', DATA.byId.has(id) ? el('button', { class: 'pz-open', type: 'button', onclick: () => openDrawer(id) }, nameOf(id)) : el('span', null, id)]).flat()),
      chk.outcome === 'blocked' ? dupNotice(r, blocks, noteId) : chk.outcome === 'review' ? checkNotice(r, inc, checks, noteId) : null,
      hintNotice(r.kind === 'peer' ? P.relatedForIncoming(inc, guardIx(), chk.hits, undefined, notSame())
        : relatedOf(inc.wi_id).filter(h => (r.candidates || []).includes(h.peerId)), r.kind === 'peer' ? null : inc.wi_id),
      actions, slot);
    if (!canWrite()) { actions.appendChild(el('p', { class: 'pz-muted' }, 'Sample mode: decisions are made when signed in.')); return card; }
    let reason = '';
    const ask = async (action, target, b0, opts) => {
      if (action === 'approve' && chk.outcome === 'blocked') return;                                // the button is off; this is the second lock
      if (action === 'approve' && chk.outcome === 'review' && !P.overrideReasonOk(reason)) return;  // no reasoned override, no add
      clear(slot); b0.disabled = true;
      // v3: a "different fund" add sends its written reason as p_note (kept in peer_dedupe_log.detail.note), with the preview and
      // with the confirmed write, so the write carries exactly the reason that was previewed. noteArgs drops it when the database
      // does not take p_note yet (before the proposed change): the decision still works and the page says the reason was not kept.
      const note = action === 'approve' && opts && opts.reason ? String(opts.reason).trim() : null;
      const ctx = Object.assign({}, opts || {}, { kind: r.kind, inc, target, candidates: r.candidates || [], queueId: r.id });
      try {
        const sent = await decideWithNote({ p_queue_id: r.id, p_action: action, p_target: target || null }, note);
        const plan = sent.res;
        ctx.noteKept = !!note && sent.noteSent;
        slot.appendChild(previewBox(plan, async (b) => {
          b.disabled = true;
          try {
            await decideWithNote({ p_queue_id: r.id, p_action: action, p_target: target || null, p_dry_run: false, p_plan: plan.plan_id }, sent.noteSent ? note : null);
            toast((opts && opts.done) || (action === 'merge' ? 'Merged. Undo is under "Recent decisions".' : action === 'approve' ? 'Added as a new peer.' : 'Marked as not the same fund.'));
            go('peers', { keepScroll: true });
          } catch (e) { b.disabled = false; slot.appendChild(el('p', { class: 'pz-warn', role: 'alert' }, String((e && e.message) || e))); }
        }, () => clear(slot), ctx));
      } catch (e) { slot.appendChild(el('p', { class: 'pz-warn', role: 'alert' }, String((e && e.message) || e))); }
      b0.disabled = false;
    };
    const btn = (text, action, target, quiet, opts) => {
      const b = el('button', { class: 'btn btn-sm' + (quiet ? ' btn-quiet' : ''), type: 'button' }, text);
      b.addEventListener('click', () => ask(action, target, b, typeof opts === 'function' ? opts() : opts)); return b;
    };
    // v3: a candidate that is a numbered copy of another stored fund ("<id>-2") says so, and two candidates with the same name show their ids
    const ixc = guardIx(), dupNames = new Set((r.candidates || []).map(nameOf).filter((n, i, a) => a.indexOf(n) !== i));
    const candLabel = (c) => nameOf(c) + (ixc.copyOf && ixc.copyOf.get(c) ? ' (id ' + c + ': a numbered copy of ' + ixc.copyOf.get(c) + ')' : dupNames.has(nameOf(c)) ? ' (id ' + c + ')' : '');
    for (const c of r.candidates) actions.appendChild(btn('Preview merge with ' + candLabel(c), 'merge', c));
    if (r.kind === 'proposed_merge') { actions.appendChild(btn('Not the same fund', 'reject', null, true)); return card; }
    if (chk.outcome === 'blocked') {
      actions.appendChild(el('button', { class: 'btn btn-sm', type: 'button', disabled: 'disabled', 'aria-disabled': 'true', 'aria-describedby': noteId,
        'data-act': 'approve', title: 'Off: ' + dupWhy(dup) }, 'Add as a new peer'));
      const what = dup.rule === 'suffix_id' ? 'a numbered copy of ' + nameOf(dup.peerId) : 'already stored as ' + nameOf(dup.peerId);
      actions.appendChild(btn('Close: ' + what, 'reject', null, true, { confirmText: 'Confirm: close, ' + what, done: 'Closed: ' + what + '. Nothing was added.' }));
    } else if (chk.outcome === 'review') {
      const top = checks[0], what = top.rule === 'share_class' ? 'a share class of ' + nameOf(top.peerId) : 'the same fund as ' + nameOf(top.peerId);
      actions.appendChild(btn('Close: ' + what, 'reject', null, true, { confirmText: 'Confirm: close, ' + what, done: 'Closed: ' + what + '. Nothing was added.' }));
      // the override: a written reason first, then "Add as a new peer" (preview, then confirm)
      const taId = 'pz-ov-' + r.id, hintId = taId + '-hint';
      const ta = el('textarea', { id: taId, class: 'pz-ov-text', rows: '2', 'aria-describedby': hintId + ' ' + noteId,
        placeholder: 'e.g. Separate Irish UCITS vehicle with its own ISINs; the stored fund is the Cayman fund.' });
      const add = el('button', { class: 'btn btn-sm', type: 'button', disabled: 'disabled', 'aria-disabled': 'true', 'data-act': 'approve' }, 'Add as a new peer');
      const hint = el('p', { class: 'pz-muted', id: hintId }, 'Write why it is a different fund (at least a short sentence). "Add as a new peer" stays off until then.');
      ta.addEventListener('input', () => { reason = ta.value.trim(); const ok = P.overrideReasonOk(reason); add.disabled = !ok; add.setAttribute('aria-disabled', ok ? 'false' : 'true'); });
      add.addEventListener('click', () => ask('approve', null, add, { reason, confirmText: 'Confirm: add as a different fund', done: 'Added as a new peer (a different fund: ' + reason + ').' }));
      const form = el('div', { class: 'pz-override', role: 'group', 'aria-label': 'Add as a different fund' },
        el('label', { for: taId }, el('b', null, 'This is a different fund: '), 'why?'), ta, hint, el('div', { class: 'pz-rv-actions' }, add));
      form.hidden = true;
      const open = el('button', { class: 'btn btn-sm btn-quiet', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'pz-ovf-' + r.id }, 'This is a different fund…');
      form.id = 'pz-ovf-' + r.id;
      open.addEventListener('click', () => { const on = form.hidden; form.hidden = !on; open.setAttribute('aria-expanded', on ? 'true' : 'false'); if (on) ta.focus(); });
      actions.appendChild(open); actions.after(form);
    } else {
      actions.appendChild(btn('Add as a new peer', 'approve'));
      actions.appendChild(btn('Reject', 'reject', null, true));
    }
    return card;
  }
  function guardIx() {
    // once per load (DATA is rebuilt on reload). v3: the known-different pairs come from peer_distinct_pairs when it can be read,
    // else from the list in peers-core.js (null = use the list).
    if (!DATA.dupIx) DATA.dupIx = P.dupIndex(DATA.peers, DATA.classWi, DATA.isinRows, DATA.distinctRows || null);
    return DATA.dupIx;
  }
  // v3: the display-only "possibly the same fund" hint (TMS strategy record vs With Intelligence legal fund). Never blocks or writes.
  function notSame() { if (!DATA.notSame) DATA.notSame = P.notSamePairs(DATA.review || []); return DATA.notSame; }
  function relatedOf(id) {
    if (!DATA.relIx) DATA.relIx = P.relatedIndex(guardIx(), undefined, notSame());
    return DATA.relIx.get(id) || [];
  }
  function hintText(h, otherId) {
    const kind = h.kind === 'tms_tms' ? 'two TMS strategy records of the same manager' : 'same manager, TMS strategy record vs With Intelligence legal fund';
    return ['Possibly the same fund as ', nameOf(otherId), ': ' + kind + (h.basis === 'reviewed' ? ' (on the reviewed list of 16 Dec 2026)' : '') + '. Needs evidence before any merge.'];
  }
  // one note per related fund; display only (role note, no button that writes)
  function hintNotice(list, ownId) {
    if (!list.length) return null;
    return el('div', { class: 'pz-hint', role: 'note', 'data-hint': list.map(h => h.peerId).join(' ') },
      ...list.map(h => el('p', null, el('span', { class: 'pz-badge pz-b-hint' }, 'Hint'), ' ', ...hintText(h, h.peerId).map((t, i) => i === 1 && DATA.byId.has(h.peerId) && h.peerId !== ownId
        ? el('button', { class: 'pz-open', type: 'button', onclick: () => openDrawer(h.peerId) }, t) : t))),
      el('p', { class: 'pz-muted' }, 'This is only a hint: it does not block anything and changes no data. A merge needs evidence for this pair (identifiers, documents, figures) and a person\'s approval.'));
  }
  function guardOf(inc) {
    if (!DATA.guard) DATA.guard = new Map();
    const k = JSON.stringify([inc.id, inc.wi_id, inc.name, inc.manager, inc.veh, inc.identifier, inc.isin]);
    if (!DATA.guard.has(k)) DATA.guard.set(k, P.dupCheck(inc, guardIx()));
    return DATA.guard.get(k);
  }
  function dupWhy(h) {
    const f = nameOf(h.peerId);
    if (h.rule === 'id') return 'Its id ' + h.value + ' is already a stored fund\'s id (' + f + ').';
    if (h.rule === 'suffix_id') return 'Its id ' + h.value + ' is a numbered copy of the stored fund ' + f + ' (id ' + h.peerId + '): adding it would store that fund twice under an artificial id.';
    if (h.rule === 'wi_id') return 'With Intelligence ID ' + h.value + ' is already ' + f + '\'s WI ID.';
    if (h.rule === 'share_class') return 'With Intelligence ID ' + h.value + ' is a share class of ' + f + (h.className ? ' (' + h.className + ')' : '') + '.';
    if (h.rule === 'isin') return 'ISIN ' + h.value + ' already belongs to ' + f + '.';
    if (h.rule === 'name') return 'The name is the same as the stored fund ' + f + '.';
    if (h.rule === 'legal_name') return 'Its name is a legal-fund name that only names the manager ("' + ((h.evidence && h.evidence.brand) || '') + '" plus words such as Master, Fund, LP), and this manager has one stored fund: ' + f + ' (a TMS strategy record of the same manager, compatible vehicle).';
    return 'The name is close to the stored fund ' + f + ', with a compatible manager and vehicle.';
  }
  // v3: the stored fund also exists as a numbered copy ("<id>-2"): the same fund stored twice
  function copiesNote(h) {
    if (!h.copies || !h.copies.length) return null;
    return el('p', { class: 'pz-warn', 'data-copies': h.copies.join(' ') }, 'Also stored as ' + h.copies.map(c => c).join(', ') + ': a numbered copy of ' + h.peerId
      + ' (the same fund stored twice). Compare against ' + h.peerId + ', the main record; the copy is merged into it separately.');
  }
  // blocked: the fund (opens its record), why, and the safe way on
  function dupNotice(r, dups, id) {
    const h = dups[0], f = nameOf(h.peerId), inCands = (r.candidates || []).includes(h.peerId);
    const open = (pid) => el('button', { class: 'pz-open', type: 'button', onclick: () => openDrawer(pid) }, 'Open ' + nameOf(pid));
    const way = inCands
      ? 'To add this row\'s figures to it, use "Preview merge with ' + f + '": it fills blanks only and shows a preview first. Or close the item.'
      : f + ' is not among this item\'s candidates, so it cannot be merged from here. If it is the same fund, close the item: nothing is added.'
        + (h.rule === 'suffix_id' ? ' If it is a different fund, it needs its own id from the sender (re-send it under a new id).' : '');
    return el('div', { class: 'pz-dup', id, role: 'note' },
      el('p', null, el('b', null, '"Add as a new peer" is off: '), dupWhy(h), h.rule === 'suffix_id' ? ' ' : ' Adding it would store the fund twice. ', DATA.byId.has(h.peerId) ? open(h.peerId) : null),
      copiesNote(h),
      dups.length > 1 ? el('p', { class: 'pz-muted' }, 'Also matches: ', ...dups.slice(1).map((x, i) => [i ? ' · ' : '', dupWhy(x), ' ', open(x.peerId)]).flat()) : null,
      el('p', { class: 'pz-muted' }, way));
  }
  // needs a check: each possible match with its evidence (name, manager, vehicle, domicile); a person decides
  const HOW = { same: 'same core name', contains: 'one name contains the other', similar: 'similar core name' };
  function checkNotice(r, inc, hits, id) {
    const shown = hits.slice(0, 5), v = (x) => (x === null || x === undefined || String(x).trim() === '' ? 'not stated' : String(x));
    const rule = (h) => h.rule === 'share_class' ? 'Share class' : h.rule === 'name' ? 'Same name' : h.rule === 'legal_name' ? 'Legal-fund name, one stored fund' : 'Similar name';
    const match = (h) => {
      const p = DATA.byId.get(h.peerId) || {}, ev = h.evidence || null;
      const simPct = Math.round(P.trigramSimilarity(P.coreName(inc.name), P.coreName(p.name)) * 100) + '%';
      const sim = ev && HOW[ev.how] ? Math.round(ev.similarity * 100) + '% (' + HOW[ev.how] + ')' : h.rule === 'name' ? '100% (same name)'
        : h.rule === 'legal_name' ? simPct + ' (the names differ: the incoming name only names the manager, "' + ev.brand + '")' : simPct;
      const mgrNote = ev ? (ev.manager === 'same' ? 'same' : ev.manager === 'related' ? 'related' : 'one not stated') : null;
      return el('div', { class: 'pz-match', 'data-peer': h.peerId, 'data-rule': h.rule },
        el('p', null, el('span', { class: 'pz-badge' }, rule(h)), ' ', el('button', { class: 'pz-open', type: 'button', onclick: () => openDrawer(h.peerId) }, nameOf(h.peerId)),
          el('span', { class: 'pz-muted' }, ' · id ' + h.peerId),
          h.rule === 'share_class' ? el('span', { class: 'pz-muted' }, ' · class ' + (h.className || h.value)) : null),
        copiesNote(h),
        el('dl', { class: 'pz-kv' },
          el('dt', null, 'Name similarity'), el('dd', null, sim),
          el('dt', null, 'Manager'), el('dd', null, v(inc.manager) + ' · stored: ' + v(p.manager) + (mgrNote ? ' (' + mgrNote + ')' : '')),
          el('dt', null, 'Vehicle'), el('dd', null, v(P.vehicleOf(inc.veh, inc.name) || inc.veh) + ' · stored: ' + v(P.vehicleOf(p.veh, p.name) || p.veh)),
          el('dt', null, 'Domicile'), el('dd', null, v(inc.domicile) + ' · stored: ' + v(p.domicile))));
    };
    const top = hits[0];
    return el('div', { class: 'pz-dup pz-dupcheck', id, role: 'note' },
      el('p', null, el('b', null, 'Check before adding: '), dupWhy(top), hits.length > 1 ? ' ' + (hits.length - 1) + ' more possible match' + (hits.length === 2 ? '' : 'es') + ' below.' : ''),
      top.rule === 'share_class' ? el('p', { class: 'pz-muted' }, 'A share class can be the same fund or a separate vehicle (for example a UCITS filed under an offshore fund). Close the item if it is that class; if it is a separate fund, say why and add it.') : null,
      ...shown.map(match),
      hits.length > shown.length ? el('p', { class: 'pz-muted' }, 'And ' + (hits.length - shown.length) + ' more.') : null,
      el('p', { class: 'pz-muted' }, 'Same fund: merge into a candidate or close the item. A different fund: "This is a different fund…", write why, then add. Nothing is decided automatically.'));
  }
  let RVF = 'all';   // review tab: which group of items is shown (all, blocked, review, clear)
  function drawReview(host) {
    const pending = DATA.review.filter(r => r.status === 'pending');
    host.appendChild(el('p', { class: 'pz-muted' }, pending.length + ' item' + (pending.length === 1 ? '' : 's') + ' waiting for a person. Nothing here is merged automatically; every decision shows a preview first.'));
    const peerItems = pending.filter(r => r.kind === 'peer'), n = { blocked: 0, review: 0, clear: 0 };
    for (const r of peerItems) n[guardOf(r.incoming || {}).outcome]++;
    if (!DATA.classWiReady || !DATA.isinReady) host.appendChild(el('p', { class: 'pz-warn' }, 'The ' + [!DATA.classWiReady ? 'share classes' : null, !DATA.isinReady ? 'stored ISINs' : null].filter(Boolean).join(' and ') + ' could not be read: the check for funds already stored covers the funds\' own ids, WI IDs, ISINs and names only.'));
    if (!pending.length) host.appendChild(empty('Nothing to review', 'Ambiguous matches from the seed, an Excel import or n8n land here.'));
    else {
      const list = el('div', { class: 'pz-review' });
      const show = (f) => (r) => f === 'all' || (r.kind === 'peer' && guardOf(r.incoming || {}).outcome === f);
      const fill = () => { clear(list); const rs = pending.filter(show(RVF)); for (const r of rs) list.appendChild(reviewCard(r)); if (!rs.length) list.appendChild(el('p', { class: 'pz-muted' }, 'No item in this group.')); };
      if (peerItems.length) {
        const opts = [['all', 'All', pending.length], ['blocked', 'Already stored', n.blocked], ['review', 'To check', n.review], ['clear', 'Clear', n.clear]];
        const bar = el('div', { class: 'pz-guard-filter', role: 'group', 'aria-label': 'Show review items' });
        const btns = opts.map(([k, t, c]) => { const b = el('button', { class: 'btn btn-sm btn-quiet', type: 'button', 'aria-pressed': RVF === k ? 'true' : 'false', 'data-f': k }, t + ' (' + c + ')');
          b.addEventListener('click', () => { RVF = k; btns.forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false')); fill(); }); return b; });
        bar.append(...btns);
        host.appendChild(el('div', { class: 'pz-guard-sum' },
          el('p', null, 'Duplicate check of the ' + peerItems.length + ' new-fund item' + (peerItems.length === 1 ? '' : 's') + ': ',
            el('b', null, n.blocked + ' already stored'), ' ("Add as a new peer" is off) · ',
            el('b', null, n.review + ' to check'), ' (may be stored; adding needs a written reason) · ',
            el('b', null, n.clear + ' clear'), '.'), bar));
      }
      fill(); host.appendChild(list);
    }
    const done = DATA.review.filter(r => r.status !== 'pending').sort((a, b) => String(b.decided_at || '').localeCompare(String(a.decided_at || ''))).slice(0, 20);
    if (!done.length) return;
    const word = { merged: 'Merged', approved: 'Added as new', rejected: 'Not the same fund' };
    host.appendChild(el('h3', { class: 'pz-h3' }, 'Recent decisions'));
    const list = el('div', { class: 'pz-review' });
    for (const r of done) {
      const inc = r.incoming || {};
      const line = el('div', { class: 'pz-rv-done' },
        el('span', null, el('b', null, r.kind === 'proposed_merge' ? nameOf(inc.wi_id) : (inc.name || inc.id)), ' · ', word[r.status] || r.status,
          ' · ', r.decided_by || 'n/a', ' · ', r.decided_at ? fmtDate(r.decided_at) : 'n/a'));
      if (canWrite()) {
        const u = el('button', { class: 'btn btn-sm btn-quiet', type: 'button' }, 'Undo');
        u.addEventListener('click', async () => {
          if (!confirm('Undo this decision? The rows go back to how they were and the item returns to the queue.')) return;
          u.disabled = true;
          try { await supaRpc('peers_review_undo', { p_queue_id: r.id }); toast('Undone.'); go('peers', { keepScroll: true }); }
          catch (e) { u.disabled = false; line.appendChild(el('p', { class: 'pz-warn', role: 'alert' }, String((e && e.message) || e))); }
        });
        line.appendChild(u);
      }
      list.appendChild(line);
    }
    host.appendChild(list);
  }
  function drawExcluded(host) {
    const inactive = DATA.peers.filter(p => ['inactive', 'excluded_by_decision'].includes(String(p.status)));
    host.appendChild(el('div', { class: 'pz-intro' }, el('b', null, 'Left out of the peer set by a person'), ' (in the source workbooks, with the reason) or set inactive. Nothing is left out or rejected automatically: Grok Bot and the bucket definitions only propose, and a fund with too little information stays in the set as "Not classified" for a person to decide.'));
    if (!DATA.excluded.length && !inactive.length) return host.appendChild(empty('Nothing left out', 'Funds a person leaves out of the peer set appear here, with the reason.'));
    const t = el('tbody');
    for (const e of DATA.excluded) t.appendChild(el('tr', null, el('td', null, e.url ? ext(e.url, e.name || 'n/a') : P.text(e.name)), el('td', null, P.text(e.manager)),
      el('td', null, e.reason), el('td', null, P.text(e.detail || e.status)), el('td', null, P.text(e.source))));
    for (const p of inactive) t.appendChild(el('tr', null, el('td', null, el('button', { class: 'pz-open', type: 'button', onclick: () => openDrawer(p.id) }, p.name)),
      el('td', null, P.text(p.manager)), el('td', null, 'Status: ' + p.status), el('td', null, P.text(p.notes)), el('td', null, srcLabel(p.src))));
    host.appendChild(el('div', { class: 'pz-scroll' }, el('table', { class: 'pz-table' }, el('thead', null, el('tr', null, ['Fund', 'Manager', 'Why', 'Detail', 'Source'].map(h => el('th', { scope: 'col' }, h)))), t)));
  }
  // The seed file's list named "iconnections_shortlist_ids" (16 Dec 2026). No iConnections integration exists for funds: the column
  // shows a link only where one is stored, so the list is not presented as an iConnections feature.
  function drawShortlist(host) {
    const ids = DATA.set.iconnections_shortlist_ids || [];
    const withIconn = ids.filter(id => (DATA.byId.get(id) || {}).iconn_url).length;
    host.appendChild(el('div', { class: 'pz-intro' }, el('b', null, ids.length + ' funds'), ' saved as a shortlist in the seed file (where it is named "iConnections shortlist"). It is a saved list only: there is no iConnections connection for funds, and '
      + (withIconn ? withIconn + ' of them have' : 'none of them has') + ' an iConnections link stored. The console\'s iConnections import covers investors, not funds. A link appears in the iConnections column once one is stored.'));
    if (!ids.length) return host.appendChild(empty('No shortlist stored', 'A shortlist comes with the seed file or a later import.'));
    const t = el('tbody');
    ids.forEach((id, i) => { const p = DATA.byId.get(id);
      t.appendChild(el('tr', null, el('td', { class: 'num' }, String(i + 1)), el('td', { class: 'pz-name' }, p ? el('button', { class: 'pz-open', type: 'button', onclick: () => openDrawer(id) }, p.name) : id),
        el('td', null, p ? P.text(p.manager) : 'n/a'), el('td', null, p ? bucketChip(p.bucket) : 'n/a'), el('td', null, p && p.wi_grp ? 'Group ' + p.wi_grp : 'n/a'),
        el('td', { class: 'num' }, p ? pct(p.nov) : 'n/a'), el('td', { class: 'num' }, p ? pctYtd(p.ytd) : 'n/a'),
        el('td', null, p && p.iconn_url ? ext(p.iconn_url, 'iConnections profile') : el('span', { class: 'pz-muted' }, 'Not linked')),
        el('td', { class: 'pz-links' }, p ? linkNodes(p) : null))); });
    host.appendChild(el('div', { class: 'pz-scroll' }, el('table', { class: 'pz-table' }, el('thead', null, el('tr', null, ['#', 'Fund', 'Manager', 'Bucket', 'WI group', 'Nov', 'YTD', 'iConnections', 'Links'].map((h, i) => el('th', { scope: 'col', class: [0, 5, 6].includes(i) ? 'num' : null }, h)))), t)));
  }
  function drawRuns(host) {
    if (!DATA.runs.length) return host.appendChild(empty('No imports yet', 'Every seed, Excel import and n8n run is listed here.'));
    const t = el('tbody');
    for (const r of DATA.runs) t.appendChild(el('tr', null, el('td', { class: 'num' }, String(r.id)), el('td', null, r.source), el('td', null, P.text(r.file_name || r.run_name)),
      el('td', null, fmtDate(r.finished_at || r.started_at)), ['inserted', 'updated', 'unchanged', 'queued', 'flagged_conflicts', 'skipped'].map(k => el('td', { class: 'num' }, String(r[k] ?? 0)))));
    host.appendChild(el('div', { class: 'pz-scroll' }, el('table', { class: 'pz-table' }, el('thead', null, el('tr', null,
      ['Run', 'Source', 'File / run', 'Finished', 'Inserted', 'Updated', 'Unchanged', 'Queued', 'Conflicts', 'Skipped'].map(h => el('th', { scope: 'col' }, h)))), t)));
  }
  function drawSources(host) {
    if (!DATA.sources.length) return host.appendChild(empty('No sources stored', 'Sources come with the seed file or later imports.'));
    const ul = el('ul', { class: 'pz-sources' });
    for (const s of DATA.sources) ul.appendChild(el('li', null, s.url ? ext(s.url, s.subject) : el('span', null, s.subject + ' (no link)'),
      s.subject_original && s.subject_original !== s.subject ? el('span', { class: 'pz-muted' }, ' · originally "' + s.subject_original + '"') : null,
      s.link_status ? el('span', { class: 'pz-badge' }, s.link_status) : null));
    host.appendChild(ul);
  }
  // ---------------------------------------------------------------------------------------------------- link check
  // The check runs server-side in the peers Edge Function (/check-links), one batch per call; this tab repeats the call.
  const IS_WI = /^https?:\/\/([a-z0-9-]+\.)*withintelligence\.com([\/:?#]|$)/i;
  let LINK_RUN = null;
  function linkUsers() {
    const m = new Map();
    const add = (u, who) => { const k = String(u || '').trim(); if (!/^https?:\/\//i.test(k)) return; if (!m.has(k)) m.set(k, []); m.get(k).push(who); };
    for (const p of DATA.peers) add(p.url, { peer: p.id, label: p.name });
    for (const s of DATA.sources) add(s.url, { label: 'Source: ' + s.subject });
    return m;
  }
  async function callCheck(body) {
    if (typeof ensureToken === 'function') await ensureToken();
    const res = await fetch(CFG.supabaseUrl + '/functions/v1/peers/check-links', { method: 'POST',
      headers: { Authorization: 'Bearer ' + session.token, apikey: CFG.supabaseAnonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    let j = {}; try { j = await res.json(); } catch (_) { /* not JSON */ }
    if (!res.ok) throw new Error(j.message || j.error || ('The link check answered ' + res.status + '.'));
    return j;
  }
  function drawLinks(host) {
    const users = linkUsers();
    const pub = [...users.keys()].filter(u => !IS_WI.test(u));
    const wiCount = DATA.peers.filter(p => p.wi_url).length;
    const checks = pub.map(u => DATA.links.get(u)).filter(Boolean);
    const count = (st) => checks.filter(c => c.status === st).length;
    const last = checks.map(c => c.checked_at).sort().pop();
    const sum = el('div', { class: 'pz-strip' },
      el('p', null, el('b', null, pub.length + ' public links'), ' used by funds and sources', last ? ' · last checked ' + fmtDate(last) : ' · not checked yet'),
      el('div', { class: 'pz-tiles' }, ...[['ok', 'Working'], ['redirected', 'Moved'], ['broken', 'Broken'], ['error', 'Not answering'], ['blocked', 'Not checkable'], [null, 'Not checked yet']]
        .map(([st, word]) => el('div', { class: 'pz-tile' + (st === 'broken' && count('broken') ? ' neg' : '') }, el('span', { class: 'pz-tile-k' }, word),
          el('span', { class: 'pz-tile-v' }, String(st ? count(st) : pub.length - checks.length))))),
      el('p', { class: 'pz-muted' }, wiCount + ' With Intelligence links are not checked: that site needs a sign-in. "Not checkable" means the site refuses automated checks; open those by hand.'));
    host.appendChild(sum);

    const status = el('p', { class: 'pz-muted', role: 'status', 'aria-live': 'polite' });
    const bar = el('div', { class: 'pz-rv-actions' });
    if (typeof DEMO !== 'undefined' && DEMO) { bar.appendChild(el('p', { class: 'pz-muted' }, 'Sample mode: links are checked when signed in.')); }
    else {
      const all = el('button', { class: 'btn btn-sm', type: 'button' }, 'Check links now');
      const bad = el('button', { class: 'btn btn-sm btn-quiet', type: 'button' }, 'Re-check problem links');
      const stop = el('button', { class: 'btn btn-sm btn-quiet', type: 'button', hidden: '' }, 'Stop');
      const run = async (onlyFailed) => {
        LINK_RUN = { stop: false }; const me = LINK_RUN; all.disabled = bad.disabled = true; stop.hidden = false;
        let done = 0, rounds = 0, j = null;
        try {
          for (;;) {
            status.textContent = 'Checking… ' + done + ' checked so far. Sites are asked one link at a time, so this takes a few minutes.';
            j = await callCheck({ limit: 60, only_failed: !!onlyFailed });
            done += j.checked || 0; rounds++;
            if (me.stop || !j.checked || rounds >= 20) break;
            if (onlyFailed ? !(j.left > 0) || rounds >= 4 : !(j.due > 0)) break;
          }
          status.textContent = (me.stop ? 'Stopped. ' : 'Done. ') + done + ' links checked' + (j && j.due ? '; ' + j.due + ' still due.' : '.');
          if (!me.stop) setTimeout(() => go('peers', { keepScroll: true }), 900);
        } catch (e) { status.textContent = 'The link check stopped: ' + String((e && e.message) || e); }
        all.disabled = bad.disabled = false; stop.hidden = true; LINK_RUN = null;
      };
      all.addEventListener('click', () => run(false));
      bad.addEventListener('click', () => run(true));
      stop.addEventListener('click', () => { if (LINK_RUN) LINK_RUN.stop = true; status.textContent = 'Stopping after this batch…'; });
      bar.append(all, bad, stop);
    }
    host.append(bar, status);

    const order = { broken: 0, error: 1, redirected: 2, blocked: 3 };
    const probs = pub.map(u => DATA.links.get(u)).filter(c => c && c.status in order)
      .sort((a, b) => order[a.status] - order[b.status] || String(a.url).localeCompare(String(b.url)));
    host.appendChild(el('h3', { class: 'pz-h3' }, probs.length ? 'Links to look at (' + probs.length + ')' : 'Links to look at'));
    if (!probs.length) return host.appendChild(empty(checks.length ? 'No problem links' : 'Not checked yet', checks.length ? 'Every checked link answered.' : 'Run "Check links now" to test every public link.'));
    const tb = el('tbody');
    for (const c of probs) {
      const who = users.get(String(c.url).trim()) || [];
      tb.appendChild(el('tr', null,
        el('td', null, el('span', { class: 'pz-badge pz-lk-' + c.status }, LINK_WORD[c.status])),
        el('td', { class: 'pz-url' }, ext(c.url, c.url.replace(/^https?:\/\//, '').slice(0, 70)), c.final_url ? el('div', { class: 'pz-muted' }, '→ ' + c.final_url.slice(0, 90)) : null),
        el('td', null, ...who.slice(0, 3).map((w, i) => [i ? el('br') : null, w.peer ? el('button', { class: 'pz-open', type: 'button', onclick: () => openDrawer(w.peer) }, w.label) : el('span', null, w.label)]).flat().filter(Boolean),
          who.length > 3 ? el('span', { class: 'pz-muted' }, ' +' + (who.length - 3) + ' more') : null),
        el('td', null, c.note || (c.http_code ? String(c.http_code) : 'n/a'), c.fail_count > 1 ? el('div', { class: 'pz-muted' }, 'Failed ' + c.fail_count + ' checks in a row') : null),
        el('td', { class: 'num' }, c.checked_at ? fmtDate(c.checked_at) : 'n/a')));
    }
    host.appendChild(el('div', { class: 'pz-scroll' }, el('table', { class: 'pz-table' },
      el('thead', null, el('tr', null, ...['Result', 'Link', 'Used by', 'Why', 'Checked'].map(h => el('th', { scope: 'col' }, h)))), tb)));
  }
  // Taranis's fee basis, said once here (next to Taranis's profile) and reused by every chart and table footnote that shows
  // Taranis (PeersPage.api.taranisNote). The peers' basis is not stored (the "Gross / net" field describes exposure).
  const TARANIS_FEE_NOTE = 'Taranis: audited track record, net of management and performance fees. Source: Taranis SA.';
  const PEER_FEE_NOTE = 'Peers: fee basis (gross or net) not stored.';
  const TMS_FIELDS = [['mandate', 'Mandate'], ['approach', 'Approach'], ['typical_exposure', 'Typical exposure'], ['universe', 'Universe'],
    ['vehicle_liquidity', 'Vehicle and liquidity'], ['track_record', 'Track record']];
  function drawTms(host) {
    const t = DATA.tms || {};
    const form = el('form', { class: 'card pz-tms' });
    const inputs = {};
    for (const [k, label] of TMS_FIELDS) { inputs[k] = el('textarea', { class: 'search', rows: '2', 'aria-label': label }); inputs[k].value = t[k] || '';
      form.appendChild(el('label', { class: 'field' }, el('span', { class: 'find-lab' }, label), inputs[k])); }
    const status = el('p', { class: 'pz-muted', role: 'status' }, t.updated_at ? 'Last saved ' + fmtDate(t.updated_at) + (t.updated_by ? ' by ' + t.updated_by : '') + '.' : 'Not filled in yet.');
    form.append(el('button', { class: 'btn', type: 'submit' }, 'Save TMS strategy'), status);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (typeof DEMO !== 'undefined' && DEMO) { status.textContent = 'Sample mode: nothing is saved.'; return; }
      const patch = { updated_at: new Date().toISOString(), updated_by: (typeof session !== 'undefined' && session && session.email) || null };
      for (const [k] of TMS_FIELDS) patch[k] = inputs[k].value.trim() || null;
      try { await supaPatch('tms_profile', 'id=eq.1', patch); Object.assign(DATA.tms || (DATA.tms = {}), patch); status.textContent = 'Saved.'; }
      catch (err) { status.textContent = 'Not saved: ' + err.message; }
    });
    host.appendChild(form);
    // Analyse peers: fill the stored template with the TMS profile and the currently filtered peers.
    const box = el('section', { class: 'card' }, el('h3', null, 'Analyse peers'));
    const tpl = DATA.set.analysis_prompt_template;
    const btn = el('button', { class: 'btn btn-sm', type: 'button' }, 'Fill the analysis prompt');
    const outArea = el('textarea', { class: 'search pz-prompt', rows: '10', readonly: 'readonly', 'aria-label': 'Filled analysis prompt' });
    btn.addEventListener('click', () => {
      const rows = DATA.peers.filter(passes);
      const peersJson = JSON.stringify({ peers: rows.map(p => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== null && v !== ''))),
        profiles: DATA.profiles, sources: DATA.sources.map(s => ({ subject: s.subject, url: s.url })) });
      const tmsVals = Object.fromEntries(TMS_FIELDS.map(([k]) => [k, (inputs[k].value || '').trim()]));
      if (!tpl) { outArea.value = 'No analysis prompt template is stored yet (peer_settings.analysis_prompt_template). The data that would fill {{peers_json}}:\n\n' + peersJson; return; }
      outArea.value = String(tpl).replace(/\{\{\s*tms\.([a-z_]+)\s*\}\}/g, (m, k) => tmsVals[k] || '(not stated: state your assumption)').replace(/\{\{\s*peers_json\s*\}\}/g, peersJson);
    });
    const copy = el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => { try { navigator.clipboard.writeText(outArea.value); toast('Prompt copied'); } catch (_) { outArea.select(); } } }, 'Copy');
    box.append(el('p', { class: 'pz-muted' }, 'Uses the filters of the Peers tab. The filled prompt is longer than Grok Bot\'s question box takes, so copy it from here.'), btn, ' ', copy, outArea);
    host.appendChild(box);
  }

  // ---------------------------------------------------------------------------------------------------- page
  function waiting(body, why) {
    body.appendChild(el('div', { class: 'empty peer-empty' }, el('div', { class: 'big' }, 'No peer data yet'),
      el('p', null, 'Hedge funds that compete with Taranis appear here once they are loaded from a file or sent by the peers workflow. No sample or placeholder funds are shown.'),
      why ? el('p', { class: 'peer-why' }, why) : null));
  }
  function linkSummary(d) {
    const urls = new Set();
    for (const p of d.peers) if (/^https?:\/\//i.test(String(p.url || '').trim())) urls.add(String(p.url).trim());
    for (const x of d.sources) if (/^https?:\/\//i.test(String(x.url || '').trim())) urls.add(String(x.url).trim());
    const pub = [...urls].filter(u => !IS_WI.test(u)), checks = pub.map(u => d.links.get(u)).filter(Boolean);
    return { total: pub.length, checked: checks.length, broken: checks.filter(c => c.status === 'broken').length };
  }
  RENDER.peers = function (body) {
    clear(body); ensureCss();
    fill(body, loadAll, (d) => {
      DATA = d;
      setTimeout(ensureThemeCss, 0);
      if (!d.peers.length) return waiting(body, d.missing ? 'The peers tables are not reachable.' : '');
      LAST_RUN = d.runs[0] ? d.runs[0].id : null;
      body.append(headerStrip(), lastUpdated());
      const tabs = el('div', { class: 'pz-tabbar' });
      const pane = el('div', { class: 'pz-pane', role: 'tabpanel' });
      // 16 Dec 2026: no number on the Compare tab (it read as a count of results; it was the number of chosen peers)
      const counts = { review: d.review.filter(r => r.status === 'pending').length, profiles: d.profiles.length, excluded: d.excluded.length,
        shortlist: (d.set.iconnections_shortlist_ids || []).length, sources: d.sources.length };
      // what each tool in the "More" menu holds, in words; Link check says when nothing has been checked rather than showing 0
      const lk = linkSummary(d);
      const MORE = {
        profiles: () => { const nl = d.profiles.filter(f => f.peer_id && d.byId.has(f.peer_id)).length; return { n: d.profiles.length, text: d.profiles.length + ' written notes on flagship funds (not the ' + d.peers.length + ' fund records); ' + nl + ' linked to a fund record' }; },
        review: () => ({ n: counts.review, text: counts.review ? counts.review + ' imported rows that may be a stored fund: a person merges or keeps them apart' : 'No imported row waiting: rows that may be a stored fund come here' }),
        links: () => lk.checked ? { n: lk.broken, warn: lk.broken > 0, text: lk.broken + ' broken of ' + lk.checked + ' checked · ' + (lk.total - lk.checked) + ' not checked yet' } : { tag: 'Not run', text: 'None of the ' + lk.total + ' public links has been checked yet' },
        excluded: () => ({ n: d.excluded.length, text: 'Funds a person left out, with the reason. Nothing is left out automatically' }),
        shortlist: () => ({ n: counts.shortlist, text: 'A saved list from the seed file; no iConnections link stored for these funds' }),
        sources: () => ({ n: d.sources.length, text: 'Documents and pages the figures come from' }),
        tms: () => ({ text: 'Taranis\'s own strategy profile and the analysis prompt' })
      };
      const DRAW = { table: drawTable, profiles: drawProfiles, compare: drawCompare, charts: drawCharts, review: drawReview, excluded: drawExcluded, shortlist: drawShortlist, runs: drawRuns, sources: drawSources, links: drawLinks, tms: drawTms };
      const all = TABS.map(t => ({ key: t[0], label: t[1], row: t[2] || 1 }));
      for (const [key, label, draw, o] of EXTRA_TABS) {
        DRAW[key] = draw; const at = o && o.before ? all.findIndex(t => t.key === o.before) : -1;
        const t = { key, label, row: (o && o.row) || 1, count: o && o.count }; if (at >= 0) all.splice(at, 0, t); else all.push(t);
      }
      if (!DRAW[PV.tab]) PV.tab = all[0].key;
      tabs.setAttribute('role', 'navigation'); tabs.setAttribute('aria-label', 'Peers sections');
      const show = (focusTab) => {
        clear(tabs);
        const open = (key) => { PV.tab = key; writeUrl(); show(true); };
        const list = el('div', { class: 'pz-nav-main', role: 'tablist', 'aria-label': 'Peers views' });
        for (const t of all.filter(x => x.row === 1)) {
          const n = t.count ? t.count(d) : counts[t.key], on = PV.tab === t.key;
          list.appendChild(el('button', { class: 'pz-navtab' + (on ? ' on' : ''), role: 'tab', 'aria-selected': String(on), type: 'button', 'data-tab': t.key,
            tabindex: on ? '0' : '-1', onclick: () => open(t.key) }, t.label, n ? el('span', { class: 'pz-n' }, String(n)) : null));
        }
        list.addEventListener('keydown', (e) => { if (!['ArrowRight', 'ArrowLeft'].includes(e.key)) return; const bs = [...list.querySelectorAll('[role=tab]')];
          const i = bs.indexOf(document.activeElement); if (i < 0) return; const nb = bs[(i + (e.key === 'ArrowRight' ? 1 : bs.length - 1)) % bs.length]; nb.focus(); e.preventDefault(); });
        // the "More" menu: records and tools, each with what it holds
        const sec = all.filter(x => x.row === 2), cur = sec.find(x => x.key === PV.tab);
        const menu = el('div', { class: 'pz-menu', role: 'menu', hidden: '' });
        const btn = el('button', { class: 'pz-morebtn' + (cur ? ' on' : ''), type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, cur ? 'More: ' + cur.label : 'More', el('span', { 'aria-hidden': 'true', class: 'pz-caret' }, '▾'));
        const close = (refocus) => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('click', outside, true); if (refocus) btn.focus(); };
        const outside = (e) => { if (!menu.contains(e.target) && e.target !== btn && !btn.contains(e.target)) close(false); };
        for (const t of sec) {
          const info = MORE[t.key] ? MORE[t.key]() : {};
          menu.appendChild(el('button', { class: 'pz-mi' + (PV.tab === t.key ? ' on' : ''), role: 'menuitem', type: 'button', 'data-tab': t.key, onclick: () => { close(false); open(t.key); } },
            el('span', { class: 'pz-mi-top' }, el('span', { class: 'pz-mi-l' }, t.label), info.n ? el('span', { class: 'pz-n' + (info.warn ? ' warn' : '') }, String(info.n)) : null, info.tag ? el('span', { class: 'pz-n tag' }, info.tag) : null),
            info.text ? el('span', { class: 'pz-mi-d' }, info.text) : null));
        }
        btn.addEventListener('click', () => { const opening = menu.hidden; if (!opening) return close(false); menu.hidden = false; btn.setAttribute('aria-expanded', 'true');
          document.addEventListener('click', outside, true); const f = menu.querySelector('.pz-mi.on') || menu.querySelector('.pz-mi'); if (f) f.focus(); });
        menu.addEventListener('keydown', (e) => { const items = [...menu.querySelectorAll('.pz-mi')], i = items.indexOf(document.activeElement);
          if (e.key === 'Escape') { e.preventDefault(); close(true); }
          else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); } });
        const guide = el('a', { class: 'pz-guide', href: 'https://github.com/nadaoabdullah2000-jpg/taranis-console/blob/main/docs/peers-guide.md', target: '_blank', rel: 'noopener', title: 'How the data is filled and what each tab does (opens in a new tab)' }, 'Guide');
        tabs.append(list, guide, el('div', { class: 'pz-more-wrap' }, btn, menu));
        clear(pane);
        DRAW[PV.tab](pane);
        if (focusTab) { const b = tabs.querySelector('.pz-nav-main [data-tab="' + PV.tab + '"]') || btn; b.focus(); }
      };
      body.append(tabs, pane); show(); writeUrl();
      startPoll();
    });
  };
  // Live refresh: no realtime channel in this app, so the page checks for a newer import run every 60 s while it is open.
  function startPoll() {
    if (POLL) clearInterval(POLL);
    POLL = setInterval(async () => {
      if (typeof current === 'undefined' || current !== 'peers') { clearInterval(POLL); POLL = null; return; }
      try {
        const r = await readRows('peer_import_runs', 'select=id&status=eq.done&dry_run=eq.false&order=id.desc&limit=1', 'peers.lastrun', {});
        const id = r && r[0] ? r[0].id : null;
        if (id !== null && id !== LAST_RUN && !document.querySelector('.pz-drawer')) go('peers', { keepScroll: true });
      } catch (_) { /* next tick */ }
    }, 60000);
  }

  let cssDone = false;
  /* 17 Dec 2026: the Taranis palette and the compact type of the Peers module, as CSS custom properties scoped to the Peers page.
     Scope: the page body that holds the Peers pane (:has(> .pz-pane)) and the parts the Peers page puts on <body> (the fund
     drawer, its shade, the chart tooltip). Nothing outside the Peers page reads these values. Only the eight palette colours,
     and opacity variants of them (rgba / color-mix with transparent), are used.
       Light: Light (#F6FBFC) page and cards, Dark (#14131B) text. Dark: Dark page and cards, Light text.
       Small text never uses Primary (#00A1C4) or Secondary (#C48500) on Light (they are 3.0:1): links and accents use
       Accent 2 (#00657B, 6.5:1), Taranis's labels Accent 4 (#936400, 4.9:1). On Dark, Accent 4 (3.6:1) and Accent 2 (2.7:1)
       are not used for small text: losses use Accent 3 (#DAB360), Taranis's labels Accent 3, links Primary or Accent 1. */
  const THEME_SCOPE = ':is(div,main):has(> .pz-pane)';
  const THEME_PARTS = [THEME_SCOPE, '.pz-drawer', '.pz-shade', '.pz-tip'];
  const sc = (sel) => THEME_PARTS.map(p => sel ? p + ' ' + sel : p).join(',');
  const LIGHT_VARS = '--ink:#14131B;--ink-2:#00657B;--ink-3:rgba(20,19,27,.74);--paper:#F6FBFC;--card:#F6FBFC;--rule:#9FDCE9;--rule-2:rgba(159,220,233,.5);'
    + '--accent:#00657B;--accent-soft:rgba(159,220,233,.35);--good:#00657B;--good-soft:rgba(159,220,233,.35);--bad:#936400;--bad-soft:rgba(218,179,96,.22);'
    + '--signal:#936400;--signal-soft:rgba(218,179,96,.22);--quiet:rgba(20,19,27,.74);--quiet-soft:rgba(20,19,27,.06);--shadow:none;'
    + '--pc-taranis:#C48500;--pc-taranis-text:#936400;--pc-grid:#9FDCE9;--bk-high-on:#F6FBFC;--pu-on7:#F6FBFC;--pz-head-bg:#00657B;--pz-head-ink:#F6FBFC;--pc-on-neg:#F6FBFC';
  const DARK_VARS = '--ink:#F6FBFC;--ink-2:#9FDCE9;--ink-3:rgba(246,251,252,.74);--paper:#14131B;--card:#14131B;--rule:rgba(159,220,233,.30);--rule-2:rgba(159,220,233,.15);'
    + '--accent:#00A1C4;--accent-soft:rgba(0,161,196,.18);--good:#00A1C4;--good-soft:rgba(0,161,196,.18);--bad:#DAB360;--bad-soft:rgba(218,179,96,.16);'
    + '--signal:#DAB360;--signal-soft:rgba(218,179,96,.16);--quiet:rgba(246,251,252,.74);--quiet-soft:rgba(246,251,252,.08);--shadow:none;'
    + '--pc-taranis:#C48500;--pc-taranis-text:#DAB360;--pc-grid:rgba(159,220,233,.30);--bk-high-on:#14131B;--pu-on7:#14131B;--pz-head-bg:#00657B;--pz-head-ink:#F6FBFC;--pc-on-neg:#14131B';
  const THEME_CSS = sc('') + '{' + LIGHT_VARS + '}'
    + '@media (prefers-color-scheme:dark){' + THEME_PARTS.map(p => ':root:not([data-theme="light"]) ' + p).join(',') + '{' + DARK_VARS + '}}'
    + THEME_PARTS.map(p => ':root[data-theme="dark"] ' + p).join(',') + '{' + DARK_VARS + '}'
    // surfaces and type: a smaller body size with a clear hierarchy (titles 14-15px, body 12.5px, notes 11px, chart text 9.5-10.5px)
    + THEME_SCOPE + '{background:var(--paper);color:var(--ink);font-size:12.5px;line-height:1.45}'
    + '.pz-drawer{color:var(--ink);font-size:11px;line-height:1.45}.pz-shade{background:rgba(20,19,27,.35)}'
    + sc('.btn') + '{font-size:12px;padding:5px 12px}' + sc('.btn-sm') + '{font-size:11.5px;padding:3px 9px}'
    + sc('.search') + ',' + sc('select') + ',' + sc('input') + '{font-size:12px}' + sc('.find-lab') + ',' + sc('.field span') + '{font-size:11px}'
    + sc('.pz-h3') + '{font-size:14.5px;margin:12px 0 5px}' + sc('.pz-pane .pz-h3-0') + '{margin-top:0}' + sc('h3') + '{font-size:14px}' + sc('h4') + '{font-size:12.5px}'
    + sc('.pz-pane') + '{padding:10px;margin-bottom:12px}' + sc('.pz-sec') + '{padding:10px 12px}' + sc('.card') + '{box-shadow:none}'
    + sc('.pz-ov-grid') + '{gap:10px}' + sc('.pz-charts') + '{gap:10px}'
    // table headers: Accent 2 band with Light text (6.5:1)
    + sc('thead th') + ',' + sc('.pz-pane thead th') + ',.pz-drawer.pz-drawer.pz-drawer thead th' + '{background:var(--pz-head-bg);color:var(--pz-head-ink)}' + sc('thead th :not([class*="tip"])') + ',' + sc('.pz-pane thead th :not([class*="tip"])') + ',.pz-drawer.pz-drawer.pz-drawer thead th :not([class*="tip"])' + '{color:inherit}'
    // TMS bucket chips: solid palette fills, each with the text colour that passes AA on it
    + sc('.pz-bk-high') + '{background:#00657B;color:#F6FBFC}' + sc('.pz-bk-medium') + '{background:#00A1C4;color:#14131B}' + sc('.pz-bk-low') + '{background:#DAB360;color:#14131B}'
    + sc('.pz-bk-none') + '{background:none;border:1px dashed var(--ink-3);color:var(--ink-3)}'
    // charts: smaller (capped width, so their height follows), centred in their card, tighter margins
    + sc('.pz-svg-holder svg') + '{max-width:760px}' + sc('svg.pc-svg') + '{max-width:760px;margin-left:auto;margin-right:auto}'
    + sc('.pz-chart') + '{padding:8px 10px}' + sc('.pz-chart figcaption') + '{font-size:11px}'
    + '@media (max-width:640px){' + sc('.pz-svg-holder svg') + '{min-width:560px}' + THEME_SCOPE + '{font-size:12px}}';
  function ensureThemeCss() {
    if (typeof document === 'undefined') return;
    let st = document.getElementById('pz-theme-css');
    if (!st) { st = document.createElement('style'); st.id = 'pz-theme-css'; st.textContent = THEME_CSS; }
    document.head.appendChild(st);   // (re)placed last, after the CSS the other Peers modules add
  }
  function ensureCss() {
    ensureThemeCss();
    if (cssDone) return; cssDone = true;
    document.head.appendChild(el('style', null,
      '.pz-strip{border:1px solid var(--rule,#9FDCE9);border-radius:10px;padding:12px 14px;margin:0 0 8px;background:var(--card,#F6FBFC)}'
      + '.pz-strip-h{margin-bottom:8px}.pz-tiles{display:flex;flex-wrap:wrap;gap:8px}'
      + '.pz-tile{display:flex;flex-direction:column;min-width:86px;padding:6px 10px;border-radius:8px;background:var(--paper,#F6FBFC)}'
      + '.pz-tile.pz-tile-aum{min-width:184px}.pz-tile-aum .pz-tile-v{min-height:22px}.pz-tile-fold{align-self:flex-start;font:inherit;background:none;border:1px solid transparent;border-radius:6px;min-height:24px;padding:0 8px;margin:-5px 0 -4px -9px;cursor:pointer}.pz-tile-fold:hover{border-color:var(--rule,#9FDCE9)}.pz-tile-fold:focus-visible{outline:2px solid var(--accent,#00657B);outline-offset:1px}'
      + '.pz-tile-k{font-size:10px;color:var(--ink-3,#00657B)}.pz-tile-v{font-weight:600;font-variant-numeric:tabular-nums}'
      + '.pz-tile.neg .pz-tile-v,.pz-table .neg{color:var(--bad,#936400)}.pz-tile.pos .pz-tile-v,.pz-table .pos{color:var(--good,#00657B)}.pz-table .na{color:var(--ink-3,#00657B)}'
      + '.pz-ranks{margin:8px 0 0;font-size:11.5px}.pz-muted{color:var(--ink-3,#00657B);font-size:11px}.pz-updated{font-size:10px;font-style:normal;color:var(--ink-3,#00657B);margin:0 0 8px}'
      + '.pz-tabs{margin:0 0 10px;flex-wrap:wrap}.pz-filters{display:flex;flex-direction:column;gap:8px;margin-bottom:8px}.pz-q input{width:100%}'
      // 16 Dec 2026 (Peers redesign): bucket chips first, ordered filters, cards, flat (no shadows)
      + '.pz-fb{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.pz-fb .find-lab{margin-right:4px}.pz-facet.on{border-color:var(--ink-2,#14131B)}.pz-facet-hint{font-size:10px;color:var(--ink-3);margin:0 0 4px;max-width:300px;line-height:1.4}.pz-zero{opacity:.55}'
      + '.pz-fchips{margin-top:2px}.pz-freset{display:flex;justify-content:flex-end}.pz-more-f summary{cursor:pointer;font-size:11px;color:var(--ink-2)}.pz-more-f .pz-ranges{margin-top:6px}'
      + '.pz-vseg{display:inline-flex;border:1px solid var(--rule);border-radius:8px;overflow:hidden}.pz-vbtn{border:0;background:var(--card);color:var(--ink-2);font:inherit;font-size:11px;padding:4px 12px;cursor:pointer}.pz-vbtn.on{background:var(--ink-2,#14131B);color:var(--card,#F6FBFC);font-weight:600}'
      + '.pz-sortsel{font:inherit;font-size:11px;padding:4px 6px;border:1px solid var(--rule);border-radius:6px;background:var(--card);color:var(--ink)}'
      + '.pz-fcards{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:10px}'
      + '.pz-fc{display:flex;flex-direction:column;gap:8px;padding:12px 14px;border:1px solid var(--rule);border-radius:10px;background:var(--card);cursor:pointer;box-shadow:none;min-width:0}'
      + '.pz-fc:hover,.pz-fc:focus-visible{border-color:var(--ink-2,#14131B);outline:none}.pz-fc-h{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}.pz-fc-t{display:flex;flex-direction:column;min-width:0}'
      + '.pz-fc-open{font-weight:650;font-size:13px;text-align:left;overflow-wrap:anywhere}.pz-fc .pz-open.pz-fc-open{color:var(--ink,#14131B);font-weight:700;font-size:13.5px;line-height:1.3;text-decoration:none;letter-spacing:-.005em}.pz-fc .pz-open.pz-fc-open:hover{text-decoration:underline}.pz-fc-m{color:var(--ink-3)}.pz-fc-m{font-size:10.5px;color:var(--ink-3)}'
      + '.pz-fc-fit{font-size:11px;line-height:1.4;color:var(--ink-2);overflow-wrap:anywhere}.pz-fc-fit .pz-fc-k{font-size:10.5px;text-transform:none;letter-spacing:0}.pz-fit{color:var(--ink)}.pz-fit.none{color:var(--ink-3);font-style:italic}.pz-fit-td{min-width:150px}'
      + '.pz-fc-tags{display:flex;flex-wrap:wrap;gap:4px}.pz-fc-tags>span{font-size:10px;padding:1px 7px;border-radius:999px;background:var(--paper);color:var(--ink-2);border:1px solid var(--rule)}'
      + '.pz-fc-figs{display:grid;grid-template-columns:1fr 1fr 1.6fr;gap:6px}.pz-fc-fig{display:flex;flex-direction:column;min-width:0}.pz-fc-k{font-size:9.5px;color:var(--ink-3);text-transform:uppercase;letter-spacing:.04em}'
      + '.pz-fc-v{font-weight:650;font-variant-numeric:tabular-nums;font-size:12px}.pz-fc-v.neg{color:var(--bad,#936400)}.pz-fc-v.pos{color:var(--good,#00657B)}.pz-fc-v.na{color:var(--ink-3);font-weight:400}'
      + '.pz-fc-f{display:flex;justify-content:space-between;align-items:center;gap:8px;border-top:1px solid var(--rule);padding-top:7px}.pz-fc-dq{font-size:10px}.pz-fc-dq.warn{color:var(--signal,#936400)}.pz-fc-dq.ok{color:var(--good,#00657B)}'
      + '.pz-fmore{display:flex;justify-content:center;margin:12px 0}'
      + '.pz-facets{display:flex;flex-wrap:wrap;gap:6px;align-items:flex-start}.pz-facets .pz-q{flex:1 1 220px;min-width:200px}.pz-facet{border:1px solid var(--rule,#9FDCE9);border-radius:8px;padding:4px 8px;background:var(--card,#F6FBFC)}'
      + '.pz-facet summary{cursor:pointer;font-size:11.5px}.pz-facet-list{display:flex;flex-direction:column;gap:2px;max-height:220px;overflow:auto;padding:6px 2px}'
      + '.pz-check{font-size:11.5px;display:flex;gap:6px;align-items:center}.pz-ranges{display:flex;flex-wrap:wrap;gap:10px;align-items:center}'
      + '.pz-range{display:flex;gap:4px;align-items:center}.pz-num{width:84px}.pz-bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:6px 0}'
      + '.pz-cols{position:relative}.pz-cols summary{cursor:pointer;font-size:11.5px}.pz-scroll{overflow:auto;max-width:100%;border:1px solid var(--rule,#9FDCE9);border-radius:8px}'
      + '.pz-table{border-collapse:collapse;width:100%;font-size:11px}.pz-table th,.pz-table td{padding:6px 8px;border-bottom:1px solid var(--rule,#9FDCE9);text-align:left;vertical-align:top}'
      + '.pz-table th{position:sticky;top:0;background:var(--card,#F6FBFC);z-index:1;white-space:nowrap}.pz-table .num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}'
      + '.pz-sort{background:none;border:0;font:inherit;font-weight:600;cursor:pointer;color:inherit;padding:0}.pz-open{background:none;border:0;padding:0;font:inherit;color:var(--accent,#00657B);cursor:pointer;text-align:left;text-decoration:underline}'
      + '.pz-name{min-width:180px}.pz-badge{display:inline-block;font-size:9.5px;padding:1px 6px;border-radius:999px;background:var(--paper,#F6FBFC);color:var(--ink-2,#14131B);margin:2px 4px 0 0}'
      + '.pz-links{white-space:nowrap}.pz-links .src-link{display:inline-flex;margin-right:6px;vertical-align:middle}'
      + '.pz-b-buckettocheck{background:#F6FBFC;color:#936400}.pz-bk{display:inline-block;font-size:10px;font-weight:600;padding:1px 8px;border-radius:999px;white-space:nowrap}'
      + '.pz-bk-high{background:#F6FBFC;color:#00657B}.pz-bk-medium{background:#F6FBFC;color:#00657B}.pz-bk-low{background:#F6FBFC;color:#00657B}.pz-bk-none{background:none;border:1px dashed var(--rule,#9FDCE9);color:var(--ink-3,#00657B);font-weight:400}'
      + '.pz-bkey summary{cursor:pointer;font-size:11.5px}.pz-bkey dd{color:var(--ink-2,#14131B)}.pz-dr-bucket{margin:6px 0;font-size:11.5px}'
      + '.pz-b-conflict,.pz-b-check{background:#F6FBFC;color:#936400}.pz-b-stale,.pz-b-pressest{background:#F6FBFC;color:#936400}'
      + '.pz-src{font-size:10px;padding:1px 6px;border-radius:6px;background:var(--paper,#F6FBFC)}.pz-src-wi{background:#F6FBFC;color:#00657B}.pz-src-tms{background:#F6FBFC;color:#00657B}.pz-src-both{background:#F6FBFC;color:#00657B}'
      + '.pz-links{display:flex;flex-wrap:wrap;gap:6px}.pz-link{color:var(--accent,#00657B)}.pz-copy{font-size:10.5px;border:1px solid var(--rule,#9FDCE9);border-radius:6px;background:none;cursor:pointer;color:inherit}'
      + '/* Funds table Links cell (16 Dec 2026): the cell stays a table cell (full row height, the row background and divider), icons centred */.pz-table.pz-funds td.pz-links{display:table-cell;vertical-align:middle;white-space:normal;min-width:116px;width:116px}.pz-table.pz-funds th.pz-th-links{vertical-align:middle}.pz-lk{display:flex;flex-wrap:wrap;align-items:center;gap:4px;max-width:108px}.pz-lk-a{position:relative;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:6px;color:var(--ink);text-decoration:none;flex:none}.pz-lk-a:hover{background:color-mix(in srgb,var(--ink-2) 12%,transparent)}.pz-lk-a:focus-visible{outline:2px solid var(--accent,#00657B);outline-offset:1px}.pz-lk-a .src-ic{margin:0}.pz-lk-badge{position:absolute;top:-3px;right:-3px;min-width:12px;height:12px;border-radius:6px;font-size:8.5px;line-height:12px;font-weight:700;text-align:center;color:#F6FBFC;background:var(--bad,#936400);box-shadow:none}.pz-lk-b-redirected{background:var(--bk-medium, #00A1C4)}.pz-lk-none{color:var(--ink-3,#00657B)}'
      + '.pz-shade{position:fixed;inset:0;background:rgba(20,19,27,.35);z-index:60}.pz-drawer{position:fixed;top:0;right:0;bottom:0;width:min(560px,100vw);background:var(--card,#F6FBFC);z-index:61;overflow:auto;padding:16px 18px;box-shadow:none;border-left:1px solid var(--rule,#9FDCE9)}'
      + '.pz-dr-head{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}.pz-dr-head h2{margin:0;font-size:17px}.pz-dr-links,.pz-dr-badges{margin:8px 0;display:flex;flex-wrap:wrap;gap:6px}'
      + '.pz-dl{display:grid;grid-template-columns:150px 1fr;gap:3px 10px;font-size:11px}.pz-dl dt{color:var(--ink-3,#00657B)}.pz-dl dd{margin:0;overflow-wrap:anywhere}'
      + '.pz-charts{display:grid;grid-template-columns:minmax(0,1000px);gap:14px}.pz-chart{margin:0}.pz-svg-holder{overflow-x:auto}.pz-svg-holder svg{width:100%;height:auto;max-width:920px;display:block}.pz-svg-holder [data-peer]{cursor:pointer}'
      + '.pz-review{display:flex;flex-direction:column;gap:10px}.pz-rv{border:1px solid var(--rule,#9FDCE9);border-radius:10px;padding:12px 14px;background:var(--card,#F6FBFC)}.pz-rv p{margin:4px 0}.pz-rv-actions{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}.pz-preview{border:1px solid var(--rule,#9FDCE9);border-radius:8px;padding:10px 12px;margin-top:6px;background:var(--paper,#F6FBFC)}.pz-kv{display:grid;grid-template-columns:minmax(110px,max-content) 1fr;gap:2px 12px;margin:4px 0 8px;font-size:11px}.pz-kv dt{color:var(--ink-3,#00657B)}.pz-kv dd{margin:0;overflow-wrap:anywhere}.pz-warn{color:var(--signal,#936400);font-size:11px}.pz-rv-done{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;border-bottom:1px solid var(--rule,#9FDCE9);padding:6px 0;font-size:11.5px}.pz-h3{margin:16px 0 6px;font-size:14px}.pz-lk-broken{color:var(--bad,#936400)}.pz-lk-error,.pz-lk-blocked{color:var(--signal,#936400)}.pz-lk-redirected{color:var(--ink-2,#14131B)}.pz-url{max-width:360px;overflow-wrap:anywhere}.pz-rv-h{display:flex;gap:8px;align-items:center}.pz-dup{border:1px solid color-mix(in srgb,var(--signal,#936400) 45%,var(--rule,#9FDCE9));border-left-width:4px;border-radius:8px;padding:8px 10px;margin:6px 0;background:color-mix(in srgb,var(--signal,#936400) 7%,var(--card,#F6FBFC))}.pz-dup p{margin:3px 0}.pz-dup .pz-open{margin-left:4px}.pz-rv-actions .btn[disabled]{opacity:.55;cursor:not-allowed}.pz-dupcheck{border-color:color-mix(in srgb,var(--accent,#00657B) 40%,var(--rule,#9FDCE9));background:color-mix(in srgb,var(--accent,#00657B) 6%,var(--card,#F6FBFC))}.pz-match{border-top:1px solid var(--rule,#9FDCE9);padding-top:6px;margin-top:6px}.pz-match .pz-kv{margin:2px 0 2px}.pz-override{border:1px dashed var(--rule,#9FDCE9);border-radius:8px;padding:8px 10px;margin:4px 0;display:flex;flex-direction:column;gap:4px}.pz-override[hidden]{display:none}.pz-ov-text{width:100%;box-sizing:border-box;font:inherit;font-size:11.5px;padding:6px 8px;border:1px solid var(--rule,#9FDCE9);border-radius:6px;background:var(--card,#F6FBFC);color:var(--ink,#14131B)}.pz-ov-reason{font-size:11.5px}.pz-guard-sum{margin:6px 0 10px}.pz-guard-sum p{margin:0 0 6px;font-size:11.5px}.pz-guard-filter{display:flex;flex-wrap:wrap;gap:6px}.pz-guard-filter .btn[aria-pressed=true]{background:color-mix(in srgb,var(--ink-2,#14131B) 14%,var(--card,#F6FBFC));font-weight:650;box-shadow:inset 0 -2px 0 var(--ink-2,#14131B)}.pz-sources{display:flex;flex-direction:column;gap:6px;padding-left:18px}'
      // v3 (16 Dec 2026): the display-only hint, and the merge preview's source -> destination block
      + '.pz-hint{border:1px dashed color-mix(in srgb,var(--ink-2,#14131B) 35%,var(--rule,#9FDCE9));border-radius:8px;padding:6px 10px;margin:6px 0;background:color-mix(in srgb,var(--ink-2,#14131B) 4%,var(--card,#F6FBFC))}.pz-hint p{margin:3px 0;font-size:11px}.pz-b-hint{color:var(--ink-2,#14131B);border-style:dashed}'
      + '.pz-mg{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:8px;align-items:stretch;margin:2px 0 8px}.pz-mg-side{border:1px solid var(--rule,#9FDCE9);border-radius:8px;padding:6px 10px;background:var(--card,#F6FBFC)}.pz-mg-side[data-side=destination]{border-color:color-mix(in srgb,var(--good,#00657B) 45%,var(--rule,#9FDCE9))}.pz-mg-arrow{align-self:center;font-size:17px;color:var(--ink-3,#00657B)}.pz-impact{margin:0 0 6px}.pz-impact li{font-size:11px;margin:2px 0}'
      + '@media (max-width:640px){.pz-mg{grid-template-columns:1fr}.pz-mg-arrow{transform:rotate(90deg);justify-self:center}}'
      + '.pz-tms{display:flex;flex-direction:column;gap:8px;margin-bottom:10px}.pz-tms textarea,.pz-prompt{width:100%}.pz-prompt{margin-top:8px;font-family:ui-monospace,monospace;font-size:10.5px}'
      + '.pz-strip-perf{display:grid;grid-template-columns:1fr;gap:10px 18px;margin-top:10px;align-items:start}.pz-strip-perf.has-chart{grid-template-columns:minmax(0,1fr) minmax(260px,420px)}.pz-strip-sub{display:block;font-size:10px;color:var(--ink-3,#00657B);margin-bottom:4px}.pz-rc-key{font-size:10px;color:var(--ink-3,#00657B);margin-left:10px}@media (max-width:760px){.pz-strip-perf.has-chart{grid-template-columns:1fr}}'
      + '.pz-months{display:flex;flex-wrap:wrap;gap:4px;margin-top:0}.pz-mon{display:flex;flex-direction:column;align-items:center;min-width:46px;padding:3px 4px;border-radius:6px;background:var(--paper,#F6FBFC);font-variant-numeric:tabular-nums}'
      + '.pz-mon-k{font-size:9.5px;color:var(--ink-3,#00657B)}.pz-mon-v{font-size:10.5px;font-weight:600}.pz-mon.neg .pz-mon-v{color:var(--bad,#936400)}.pz-mon.pos .pz-mon-v{color:var(--good,#00657B)}'
      + '.pz-link.src-link{display:inline-flex;align-items:center;gap:0}.pz-links .src-link{font-size:11px}.pz-fs{margin:0;padding-left:16px}'
      + '.pz-ctl{margin:4px 0 8px}.pz-pick{display:flex;flex-direction:column;gap:8px;margin-bottom:10px}.pz-h3-0{margin-top:0}.pz-hits{display:flex;flex-direction:column;gap:2px}'
      + '.pz-hit{text-align:left;background:none;border:1px solid var(--rule,#9FDCE9);border-radius:8px;padding:6px 10px;cursor:pointer;color:inherit;font:inherit}.pz-hit:hover,.pz-hit:focus-visible{border-color:var(--accent,#00657B)}'
      + '.pz-chosen{display:flex;flex-wrap:wrap;gap:6px}.pz-cmp-chip{display:inline-flex;align-items:center;gap:6px;padding:3px 4px 3px 10px;border:1px solid var(--rule,#9FDCE9);border-radius:999px;font-size:11px;background:var(--card,#F6FBFC)}'
      + '.pz-cmp-t{padding-right:10px;font-weight:600}.pz-x{border:0;background:none;cursor:pointer;font-size:14px;line-height:1;color:var(--ink-3,#00657B);padding:0 6px}'
      + '.pz-dot{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px;flex:none;box-shadow:0 0 0 1px var(--ink-3,#00657B)}'
      // 20 Dec 2026: a Light ring in the teal table header, so every series marker shows there (Accent 2 is the header's own colour)
      + '.pz-table thead th .pz-dot{box-shadow:0 0 0 2px #F6FBFC;margin:0 8px 0 2px}'
      + '.pz-cmp th[scope=row]{white-space:nowrap;color:var(--ink-2,#14131B);font-weight:500}.pz-cmp thead th{white-space:normal;min-width:130px;vertical-align:bottom}.pz-cmp .pz-col-t,.pz-cmp td:nth-child(2){background:rgba(196,133,0,.07)}'
      + '.pz-cmp .pz-sec th{background:var(--paper,#F6FBFC);font-size:10px;text-transform:uppercase;letter-spacing:.04em;color:var(--ink-3,#00657B)}.pz-diff{font-size:9.5px;font-weight:400}.pz-cmp-wrap{margin-bottom:10px}'
      // 17 Dec 2026: the chart palette (one reserved orange for Taranis; no peer colour near it), the footnote block, wide tables
      + ':root{--pc-taranis:#C48500;--bk-high:#00657B;--bk-medium:#00A1C4;--bk-low:#DAB360;--chart-0:#9FDCE9;--chart-1:#00A1C4;--chart-2:#C48500;--chart-3:#00657B;--chart-4:#DAB360;--chart-5:#9FDCE9;--chart-6:#936400}'
      + '@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bk-high:#9FDCE9;--bk-medium:#00A1C4;--bk-low:#DAB360;--chart-0:#00657B;--chart-1:#00A1C4;--chart-2:#C48500;--chart-3:#9FDCE9;--chart-4:#DAB360;--chart-5:#00657B;--chart-6:#936400}}'
      + ':root[data-theme="dark"]{--bk-high:#9FDCE9;--bk-medium:#00A1C4;--bk-low:#DAB360;--chart-0:#00657B;--chart-1:#00A1C4;--chart-2:#C48500;--chart-3:#9FDCE9;--chart-4:#DAB360;--chart-5:#00657B;--chart-6:#936400}'
      + '.pz-figfoot{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:6px 16px;margin-top:6px}.pz-figfoot .pz-png{flex:none}'
      + '.pz-foot{flex:1 1 260px;min-width:0;margin-left:auto;text-align:right;font-size:9.5px;line-height:1.4;color:var(--ink-3,#00657B);overflow-wrap:anywhere;white-space:normal}'
      + '.pz-foot-i{position:relative;display:inline-flex;margin-left:4px;vertical-align:middle}.pz-foot-ib{width:15px;height:15px;border-radius:50%;border:1px solid var(--ink-3,#00657B);background:none;color:var(--ink-3,#00657B);font:600 9px/13px Georgia,serif;font-style:italic;padding:0;cursor:help}'
      + '.pz-foot-tip{display:none;position:absolute;z-index:50;right:0;bottom:calc(100% + 6px);width:min(320px,80vw);background:var(--ink,#14131B);color:var(--card,#F6FBFC);font-size:10px;line-height:1.45;padding:7px 9px;border-radius:6px;text-align:left}'
      + '.pz-foot-i:hover .pz-foot-tip,.pz-foot-ib:focus+.pz-foot-tip{display:block}.pz-foot-tl{display:block;margin:2px 0}'
      + '.pz-foot-l{max-width:100%}.pz-card-foot{display:flex;justify-content:flex-end;margin-top:6px}'
      + '.pz-scrollx{position:relative}.pz-scrollx .pz-scroll{max-width:100%;overflow:auto}'
      + '.pz-scroll-hint{display:none;align-items:center;justify-content:flex-end;font-size:9.5px;font-weight:600;color:var(--ink-3,#00657B);margin:0 2px 3px;pointer-events:none}'
      + '.pz-scrollx.pz-more:not(.pz-chartx)::after{content:"";position:absolute;right:0;bottom:0;top:20px;width:16px;pointer-events:none;background:linear-gradient(to right,transparent,color-mix(in srgb,var(--ink-2,#14131B) 14%,transparent));border-radius:0 10px 10px 0}'
      + '.pz-scrollx.pz-more .pz-scroll-hint{display:flex}.pz-chart-hint{position:absolute;right:1px;top:1px;bottom:1px;width:110px;margin:0;align-items:center;padding:0 8px 0 0;border-radius:0;color:var(--ink-2,#14131B);background:linear-gradient(to right,transparent,var(--card,#F6FBFC) 70%);z-index:3}.pz-scroll-hintl{display:none;position:absolute;left:0;top:0;bottom:0;width:60px;align-items:center;padding-left:6px;font-size:10px;font-weight:600;color:var(--ink-2,#14131B);pointer-events:none;background:linear-gradient(to left,transparent,var(--card,#F6FBFC) 70%);z-index:3}.pz-scrollx.pz-less .pz-scroll-hintl{display:flex}'
      + '.pz-sticky1 tr>:first-child{position:sticky;left:0;z-index:2;box-shadow:1px 0 0 var(--rule,#9FDCE9)}.pz-sticky1 thead tr>:first-child{z-index:4}'
      + '.pz-sticky1 tr>td:first-child{background:var(--card,#F6FBFC)}.pz-sticky1 tbody tr:nth-child(even)>td:first-child{background:color-mix(in srgb,var(--ink-2) 4%,var(--card))}'
      + '.pz-sticky1 tr>th:first-child{background:color-mix(in srgb,var(--ink-2) 11%,var(--card,#F6FBFC))}.pz-sticky1 .pa-row-t>:first-child{background:color-mix(in srgb,var(--pc-taranis) 9%,var(--card))}'
      + '.pz-sticky1 .pa-band>th:first-child,.pz-sticky1 .pz-sec>th:first-child{position:static}'
      + '@media (max-width:640px){.pz-sticky1 tr>:first-child{max-width:42vw;white-space:normal!important}.pz-foot{text-align:left;flex-basis:100%}}'
      + '@media (max-width:640px){.pz-svg-holder svg{min-width:640px}.pz-dl{grid-template-columns:1fr}.pz-num{width:70px}.pz-mon{min-width:40px}.pz-cmp thead th{min-width:110px}}'
      // 16 Dec 2026: readability (solid surfaces, zebra rows, header band, contrast), the navigation and the research profiles
      + '.pz-tabbar,.pz-pane,.pz-strip,.pz-scroll,.pz-chart,.pz-pane .card,.pz-intro,.pz-pcard,.pz-pane details.card{background-color:var(--card)}.pz-pane{background:var(--paper);border:1px solid var(--rule);border-radius:12px;padding:14px;margin-bottom:16px}.pz-intro{border:1px solid var(--rule);border-left:3px solid var(--ink-2);border-radius:8px;padding:10px 14px;margin:0 0 12px;font-size:11.5px;line-height:1.5;color:var(--ink)}.pz-tabbar{display:flex;align-items:center;gap:8px;border:1px solid var(--rule);border-radius:12px;padding:5px;margin:0 0 12px;position:relative}.pz-nav-main{display:flex;gap:2px;overflow-x:auto;scrollbar-width:thin;flex:1 1 auto;min-width:0}.pz-navtab{border:0;background:transparent;padding:8px 12px;border-radius:8px;font:inherit;font-size:12px;font-weight:500;color:var(--ink-2);white-space:nowrap;cursor:pointer;display:inline-flex;align-items:center;gap:6px}.pz-navtab:hover{background:color-mix(in srgb,var(--ink-2) 8%,var(--card));color:var(--ink)}.pz-navtab.on{background:color-mix(in srgb,var(--ink-2) 14%,var(--card));color:var(--ink);font-weight:650;box-shadow:inset 0 -2px 0 var(--ink-2)}.pz-navtab:focus-visible,.pz-morebtn:focus-visible,.pz-mi:focus-visible{outline:2px solid var(--accent,#00657B);outline-offset:1px}.pz-n{display:inline-block;min-width:18px;padding:0 6px;border-radius:9px;font-size:10px;font-weight:600;line-height:17px;text-align:center;background:color-mix(in srgb,var(--ink-2) 14%,var(--card));color:var(--ink)}.pz-n.warn{background:color-mix(in srgb,var(--bad,#936400) 16%,var(--card));color:var(--bad,#936400)}.pz-n.tag{font-weight:500;color:var(--ink-3)}.pz-more-wrap{position:relative;flex:none}.pz-morebtn{border:1px solid var(--rule);background:var(--card);color:var(--ink);border-radius:8px;padding:7px 12px;font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap;display:inline-flex;gap:6px;align-items:center}.pz-morebtn.on{border-color:var(--ink-2);font-weight:600}.pz-caret{font-size:9.5px;color:var(--ink-3)}.pz-tip{position:fixed;z-index:60;max-width:320px;padding:7px 10px;border-radius:8px;background:var(--ink,#14131B);color:var(--card,#F6FBFC);font-size:10.5px;line-height:1.4;white-space:pre-line;pointer-events:none;box-shadow:none;border:1px solid var(--rule,#9FDCE9)}.pz-tip[hidden]{display:none}.pz-svg-holder [data-tip]{cursor:pointer}.pz-guide{flex:none;font-size:11.5px;color:var(--ink-2);padding:7px 6px;white-space:nowrap}.pz-guide:hover{color:var(--ink)}.pz-menu{position:absolute;right:0;top:calc(100% + 6px);z-index:30;width:min(360px,calc(100vw - 32px));background:var(--card);border:1px solid var(--rule);border-radius:10px;box-shadow:none;border:1px solid var(--rule,#9FDCE9);padding:6px;display:flex;flex-direction:column;gap:2px}.pz-menu[hidden]{display:none}.pz-mi{display:flex;flex-direction:column;gap:2px;text-align:left;border:0;background:transparent;border-radius:8px;padding:8px 10px;font:inherit;color:var(--ink);cursor:pointer}.pz-mi:hover,.pz-mi.on{background:color-mix(in srgb,var(--ink-2) 9%,var(--card))}.pz-mi-top{display:flex;align-items:center;gap:8px}.pz-mi-l{font-weight:600;font-size:12px}.pz-mi-d{font-size:10.5px;color:var(--ink-3);line-height:1.35}.pz-scroll{border:1px solid var(--rule);border-radius:10px;overflow:auto}.pz-table{background:var(--card);color:var(--ink);font-size:11.5px}.pz-table th{background:color-mix(in srgb,var(--ink-2) 11%,var(--card));color:var(--ink);font-weight:650;font-size:10.5px;padding:9px 10px;border-bottom:1px solid color-mix(in srgb,var(--ink-2) 32%,var(--card));vertical-align:bottom}.pz-table td{padding:8px 10px;border-bottom:1px solid color-mix(in srgb,var(--rule) 80%,var(--card));color:var(--ink)}.pz-table tbody tr:nth-child(even)>td{background:color-mix(in srgb,var(--ink-2) 4%,var(--card))}.pz-table tbody tr:hover>td{background:color-mix(in srgb,var(--ink-2) 8%,var(--card))}.pz-table tbody tr:last-child>td{border-bottom:0}.pz-funds td{vertical-align:middle}.pz-funds .pz-name .pz-open,.pz-table .pz-name>.pz-open{font-weight:600;color:var(--ink);text-decoration-color:color-mix(in srgb,var(--ink) 35%,transparent)}.pz-table .num{color:var(--ink);font-weight:500}.pz-table .neg{color:var(--bad,#936400)}.pz-table .pos{color:var(--good,#00657B)}.pz-table .pz-sort{color:var(--ink);font-weight:650}.pz-funds .pz-name{min-width:230px}.pz-funds td:nth-child(2){min-width:170px}.pz-funds td:nth-child(8){min-width:140px}.pz-funds td{line-height:1.35}.pz-funds .pz-name .pz-badge{margin-top:4px}.pz-badge{background:color-mix(in srgb,var(--ink-2) 7%,var(--card));color:var(--ink-2);border:1px solid color-mix(in srgb,var(--ink-2) 22%,var(--card));font-weight:500;line-height:15px}.pz-b-buckettocheck{color:var(--signal,#936400);background:color-mix(in srgb,var(--signal,#936400) 4%,var(--card));border-color:color-mix(in srgb,var(--signal,#936400) 32%,var(--card))}.pz-b-stale{color:var(--ink-3);border-style:dashed}.pz-pgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:14px}.pz-pcard{border:1px solid var(--rule);border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:12px;color:var(--ink);box-shadow:none}.pz-pc-head{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}.pz-pc-name{margin:0;font-size:15px;line-height:1.3;font-weight:650}.pz-pc-name .pz-open{font-weight:650}.pz-pc-mgr{font-size:11px;color:var(--ink-2);margin-top:2px}.pz-pc-style{flex:none;font-size:10.5px;padding:2px 8px;border-radius:6px;background:color-mix(in srgb,var(--ink-2) 10%,var(--card));color:var(--ink);white-space:nowrap}.pz-pc-flags{display:flex;flex-wrap:wrap;gap:6px}.pz-flag{font-size:10px;padding:1px 8px;border-radius:999px;border:1px solid;cursor:help}.pz-flag-warn{color:var(--signal,#936400);border-color:color-mix(in srgb,var(--signal,#936400) 40%,var(--card));background:color-mix(in srgb,var(--signal,#936400) 8%,var(--card))}.pz-flag-na{color:var(--ink-3);border-color:var(--rule);border-style:dashed}.pz-flag-info{color:var(--ink-2);border-color:color-mix(in srgb,var(--ink-2) 30%,var(--card))}.pz-pc-sec{display:flex;flex-direction:column;gap:6px}.pz-pc-lab{font-size:10px;font-weight:650;text-transform:uppercase;letter-spacing:.05em;color:var(--ink-3)}.pz-pc-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.pz-pc-m{display:flex;flex-direction:column;padding:6px 8px;border-radius:8px;background:color-mix(in srgb,var(--ink-2) 5%,var(--card));border:1px solid color-mix(in srgb,var(--rule) 70%,var(--card))}.pz-pc-mk{font-size:10px;color:var(--ink-3)}.pz-pc-mv{font-size:14px;font-weight:650;font-variant-numeric:tabular-nums;color:var(--ink)}.pz-pc-m.neg .pz-pc-mv{color:var(--bad,#936400)}.pz-pc-m.pos .pz-pc-mv{color:var(--good,#00657B)}.pz-pc-m.na .pz-pc-mv{color:var(--ink-3);font-weight:500;font-style:italic;font-size:11.5px}.pz-pc-basis{font-size:10.5px;color:var(--ink-3)}.pz-pc-dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 12px;margin:0;font-size:11.5px}.pz-pc-dl dt{color:var(--ink-3)}.pz-pc-dl dd{margin:0;color:var(--ink)}.pz-pc-text{margin:0;font-size:11.5px;line-height:1.5}.pz-pc-text.clamp{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}.pz-pc-watch{border-left:3px solid var(--signal,#936400);background:color-mix(in srgb,var(--signal,#936400) 7%,var(--card));padding:8px 10px;border-radius:0 8px 8px 0;display:flex;flex-direction:column;gap:4px}.pz-pc-more summary{cursor:pointer;font-size:11px;font-weight:600;color:var(--ink-2)}.pz-pc-more>div{margin-top:8px}.pz-linkbtn{align-self:flex-start;background:none;border:0;padding:0;font:inherit;font-size:11px;color:var(--accent,#00657B);text-decoration:underline;cursor:pointer}@media (max-width:640px){.pz-pane{padding:8px;border-radius:10px}.pz-tabbar{padding:4px}.pz-navtab{padding:7px 9px;font-size:11.5px}.pz-morebtn{padding:7px 9px}.pz-pgrid{grid-template-columns:1fr}.pz-pc-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.pz-table{font-size:11px}}'));
  }
  // test hook: the pure parts the tests reach without a browser session
  window.PeersPage = { passes: (p) => passes(p), setData: (d) => { DATA = d; }, setFilters: (f) => { FIL = f; }, filters: () => FIL, cols: COLS, openDrawer: (id) => openDrawer(id),
    // for peers-admin.js (15 Dec 2026): the page's data and helpers, so the new tabs look and behave like the others
    registerTab: (key, label, draw, o) => { if (!EXTRA_TABS.some(t => t[0] === key)) EXTRA_TABS.push([key, label, draw, o || {}]); },
    api: { data: () => DATA, filters: () => FIL, setFilter: (k, v) => { FIL[k] = v; writeUrl(); }, writeUrl: () => writeUrl(), openDrawer: (id) => openDrawer(id), closeDrawer: () => closeDrawer(),
      openTab: (k, patch) => { if (patch) Object.assign(FIL, patch); PV.tab = k === 'runs' ? 'import' : k; writeUrl(); go('peers', { keepScroll: true }); },
      showSources: () => SRC.on, setShowSources, relatedOf: (id) => relatedOf(id), hintNotice: (list, ownId) => hintNotice(list, ownId),
      reload: () => go('peers', { keepScroll: true }), bucketChip, bucketDef, badgeNodes, linkNodes, linkFlag, ext, pct, aumOf, levelOf, srcLabel, taranis, monthName,
      canWrite, fmtVal, label, profileCard, chartBox, footnote, scrollTable, taranisNote: TARANIS_FEE_NOTE, peerFeeNote: PEER_FEE_NOTE,
      drawRuns: (h) => drawRuns(h), passes: (p) => passes(p), passesExcept: (p, k) => passes(p, k), CMP_MAX: () => CMP_MAX,
      inUniverse: (p) => inUniverse(p), isFundRep, groupPasses, twinsLeft } };
})();
