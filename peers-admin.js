/* Taranis's Peers: the management tabs (15 Dec 2026). Overview, Classification (High / Medium / Low, Grok Bot's suggestions),
   Data quality and Import, and the fund profile in the side panel. Loaded after peers.js; uses its PeersPage.api, app.js's
   el / clear / empty / toast / fmtDate / supaRpc / readRows, and peers-core.js, peers-charts.js and peers-ops.js.
   Peers only: nothing here touches the allocator pages, WI 01, the Ask Grok Bot questions or n8n.
   Every write is previewed first and confirmed (schema-50: peers_bucket_decide, peers_classify_request, peers_console_import);
   a missing figure is shown as "Not available", never as 0. */
(function () {
  'use strict';
  const PP = window.PeersPage, P = window.PeersCore, C = window.PeersCharts, O = window.PeersOps;
  if (!PP || !PP.registerTab || !P || !C || !O) return;
  const A = PP.api;
  const D = () => A.data();
  const NA = 'Not available';
  const pctOr = (v, d) => (P.isNum(v) ? P.fmtPct(Number(v), d === undefined ? 2 : d) : NA);
  const sampleMode = () => typeof DEMO !== 'undefined' && DEMO;
  const errText = (e) => { const m = String((e && e.message) || e || 'Unknown error');
    return /PGRST202|Could not find the function|schema cache/i.test(m) ? 'This needs the Peers database update (schema-50), not applied yet.' : m; };
  const alertBox = (msg) => el('p', { class: 'pz-alert', role: 'alert' }, msg);
  const okBox = (msg) => el('p', { class: 'pz-ok', role: 'status' }, msg);
  const BUCKETS = ['High', 'Medium', 'Low'];
  const openSug = (id) => D().openSuggestion.get(id) || null;
  const issueCtx = () => ({ links: D().links, suggestions: D().openSuggestion });
  const cnt = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));
  function tile(label, value, opts) {
    opts = opts || {};
    const inner = [el('span', { class: 'pz-tile-k' }, label), el('span', { class: 'pz-tile-v' }, value), opts.sub ? el('span', { class: 'pz-tile-s' }, opts.sub) : null];
    return opts.onclick ? el('button', { class: 'pz-tile pz-tile-btn' + (opts.cls ? ' ' + opts.cls : ''), type: 'button', onclick: opts.onclick, title: opts.title || null }, inner)
      : el('div', { class: 'pz-tile' + (opts.cls ? ' ' + opts.cls : '') }, inner);
  }
  const section = (title, ...kids) => el('section', { class: 'card pz-sec' }, el('h3', { class: 'pz-h3 pz-h3-0' }, title), ...kids);
  function csvDownload(name, header, rows) {
    const esc = (v) => { if (v === null || v === undefined || v === '') return ''; const s = String(v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const a = el('a', { href: URL.createObjectURL(new Blob(['﻿' + [header].concat(rows).map(r => r.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })), download: name });
    document.body.appendChild(a); a.click(); a.remove();
  }
  const fundBtn = (p) => el('button', { class: 'pz-open', type: 'button', onclick: () => A.openDrawer(p.id) }, p.name);

  // ================================================================================================ Overview
  // 16 Dec 2026 (Peers redesign): one universe for the whole tab, the active funds counted once each (peers-overview.js), narrowed
  // in place by the selection bar (All funds / High / Medium / Low / Not classified / chosen funds; kept in the URL as "ov").
  // Every tile, card and chart below is drawn from that same list; nothing switches tab except the explicit action buttons.
  const OVST = { index: null };
  function drawOverview(host) {
    const OV = window.PeersOverview, d = D();
    if (!OV) return drawOverviewPlain(host);
    OV.ensureCss();
    const redraw = () => { const y = window.scrollY; host.replaceChildren(); drawOverview(host); window.scrollTo(0, y); };
    const fl = A.filters();
    const U = OV.universe(d.peers, fl.ov, A.aumOf, { geo: fl.ovgeo, strat: fl.ovstrat });
    const list = U.list, T = A.taranis();
    const month = String((d.bench && d.bench.period) || '').slice(0, 7);
    const S = window.PeersStats, periodOf = S && S.figurePeriod ? (p, k) => S.figurePeriod(p, k) : null;
    const setOv = (ov) => { A.setFilter('ov', ov.length ? ov : []); redraw(); };
    // the Geography and Strategy filters (key null: clear both)
    const setF = (k, v) => { if (k) A.setFilter(k, v || []); else { A.setFilter('ovgeo', []); A.setFilter('ovstrat', []); } redraw(); };
    OV.renderSelectionBar(host, A, U, setOv, setF);
    if (!list.length && (U.filtered || U.sel.funds.length || U.sel.buckets.length) && OV.renderEmpty) {
      OV.renderEmpty(host, U, () => setOv([]), () => { setF(null); const b = host.querySelector('.pov-fd-s'); if (b) b.focus(); });
      return;
    }
    OV.renderDuplicates(host, A, U);

    const byB = (b) => list.filter(p => (b ? p.bucket === b : !p.bucket)).length;
    const cov = OV.coverage(list, month, periodOf);
    const toCheck = list.filter(p => O.issuesOf(p, issueCtx()).some(i => i.key === 'bucket_check')).length;
    // narrowed view (a selection or a filter): only the suggestions for the funds in view
    const narrowed = U.filtered || U.sel.funds.length || U.sel.buckets.length;
    const inView = narrowed && OV.recordIds ? OV.recordIds(U, list) : null;
    const grokReview = d.suggestions.filter(s => (s.status === 'suggested' || s.status === 'uncertain') && (!inView || inView.has(s.peer_id))).length;
    const withIssues = list.filter(p => O.issuesOf(p, issueCtx()).length).length;
    const pick = (b) => () => { A.setFilter('ov', [b]); redraw(); };
    const share = (n) => (list.length ? Math.round(n / list.length * 100) + '% of ' + list.length : '');
    host.appendChild(el('div', { class: 'pz-tiles pz-kpis' },
      tile('Funds in view', String(list.length), { sub: U.records + ' active records' + (U.left.duplicate ? ', ' + U.left.duplicate + ' duplicate' + (U.left.duplicate === 1 ? '' : 's') + ' counted once' : '') }),
      ...BUCKETS.map(b => tile(b, String(byB(b)), { cls: 'pz-kpi-' + b.toLowerCase(), sub: 'show only ' + b, onclick: pick(b), title: A.bucketDef(b) })),
      tile('Not classified', String(byB(null)), { sub: 'show only these', onclick: pick('n/a') }),
      tile('With November', String(cov.nov), { sub: share(cov.nov) }),
      tile('YTD to ' + OV.monthLabel(month), String(cov.ytdSame), { sub: cov.ytdOther + cov.ytdUnknown ? (cov.ytdOther + cov.ytdUnknown) + ' more to other months' : 'all YTDs to this month', title: 'Funds whose YTD runs to the same month as Taranis\'s' }),
      tile('No performance figure', String(cov.none), { sub: share(cov.none) }),
      tile('Classification to check', String(toCheck), { cls: toCheck ? 'warn' : '', sub: 'open review', onclick: () => A.openTab('classify', { cls: ['check'] }) }),
      tile('Grok Bot suggestions', String(grokReview), { sub: 'to review', onclick: () => A.openTab('classify', { cls: ['grok'] }) }),
      tile('Funds with data issues', String(withIssues), { sub: 'open data quality', onclick: () => A.openTab('quality') })));

    const grid = el('div', { class: 'pz-ov-grid' });
    // classification mix of the funds in view
    const mix = BUCKETS.map(b => [b, byB(b)]).concat([['Not classified', byB(null)]]);
    const total = list.length || 1;
    grid.appendChild(section('Classification',
      el('div', { class: 'pz-stack', role: 'img', 'aria-label': mix.map(([k, n]) => k + ' ' + n).join(', ') },
        mix.map(([k, n]) => n ? el('span', { class: 'pz-stack-seg pz-bk-' + (k === 'Not classified' ? 'none' : k.toLowerCase()), style: 'flex:' + n, title: k + ': ' + n }) : null)),
      el('dl', { class: 'pz-kv pz-mix' }, mix.map(([k, n]) => [el('dt', null, A.bucketChip(k === 'Not classified' ? null : k)),
        el('dd', null, n + ' (' + Math.round(n / total * 100) + '%)' + (k !== 'Not classified' ? ' · ' + A.bucketDef(k) : ' · no bucket yet'))]).flat()),
      el('button', { class: 'btn btn-sm', type: 'button', onclick: () => A.openTab('classify', { cls: ['check'] }) }, 'Review classifications')));

    if (window.PeersAmong) { const box = el('section', { class: 'card pz-sec pz-am-card' }); grid.appendChild(box); window.PeersAmong.renderAmongCard(box, A, list); }
    if (window.PeersYtd) { const box = el('section', { class: 'card pz-sec pz-ytd-card' }); grid.appendChild(box); window.PeersYtd.renderYtdCard(box, A, list); }
    // index benchmarking: below the YTD heatmap, above the YTD bands (17 Dec 2026: were AuM) (structure only until index figures are stored)
    { const box = el('section', { class: 'card pz-sec pov-idx-card' }); grid.appendChild(box);
      OV.renderIndexCard(box, A, list, { index: OVST.index, onIndex: (k) => { OVST.index = k; redraw(); } }); }
    if (window.PeersAum) { const box = el('section', { class: 'card pz-sec pz-aum-card' }); grid.appendChild(box); window.PeersAum.renderYtdBandsCard(box, A, list); }

    // data coverage and last updates: secondary, compact
    const rows = O.coverage(list);
    const months = [...cov.otherMonths.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([m, n]) => OV.monthLabel(m) + ' ' + n).join(', ');
    const run = d.runs[0], lastLink = [...d.links.values()].map(c => c.checked_at).filter(Boolean).sort().pop();
    const lastSug = d.suggestions.map(s => s.answered_at).filter(Boolean).sort().pop();
    const lastPeer = list.map(p => p.updated_at).filter(Boolean).sort().pop();
    const when = (v) => (v ? fmtDate(v) : 'Never');
    grid.appendChild(el('section', { class: 'card pz-sec pz-sec-minor' }, el('h3', { class: 'pz-h4' }, 'Data coverage'),
      el('div', { class: 'pz-bars pz-bars-sm' }, rows.map(c => el('div', { class: 'pz-barrow' }, el('span', { class: 'pz-barlab' }, c.label),
        el('span', { class: 'pz-bartrack', role: 'img', 'aria-label': c.label + ': ' + c.filled + ' of ' + c.of }, el('span', { class: 'pz-barfill' + (c.share < 0.5 ? ' low' : ''), style: 'width:' + Math.round((c.share || 0) * 100) + '%' })),
        el('span', { class: 'num' }, c.filled + ' / ' + c.of)))),
      el('p', { class: 'pz-minor' }, 'Of the ' + list.length + ' funds in view. Missing information shows as "Not available", never as zero. '
        + 'YTD: ' + cov.ytdSame + ' to ' + OV.monthLabel(month) + (months ? '; to other months: ' + months : '') + (cov.ytdUnknown ? '; ' + cov.ytdUnknown + ' with no month stated' : '') + '.'),
      el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => A.openTab('quality') }, 'Open data quality')));
    grid.appendChild(el('section', { class: 'card pz-sec pz-sec-minor' }, el('h3', { class: 'pz-h4' }, 'Last updates'), el('dl', { class: 'pz-kv pz-kv-sm' },
      el('dt', null, 'Last import'), el('dd', null, run ? when(run.finished_at || run.started_at) + ' · ' + ({ seed: 'Seed file', excel: 'Excel import', n8n: 'n8n workflow' }[run.source] || run.source) + ' · ' + (run.inserted || 0) + ' added, ' + (run.updated || 0) + ' updated' : 'Never'),
      el('dt', null, 'Last change to a fund'), el('dd', null, when(lastPeer)),
      el('dt', null, 'Taranis figures'), el('dd', null, (d.bench ? OV.monthLabel(month) + ', updated ' + when(d.benchUpdated) : 'Not stored')),
      el('dt', null, 'Latest figure date'), el('dd', null, d.latest ? fmtDate(d.latest) : NA),
      el('dt', null, 'Last link check'), el('dd', null, when(lastLink)),
      el('dt', null, 'Last Grok Bot answer'), el('dd', null, d.suggestionsReady ? when(lastSug) : 'Not set up yet'))));
    host.appendChild(grid);
  }
  // fallback when peers-overview.js is not loaded (older cached page): every stored fund, no selection
  function drawOverviewPlain(host) {
    const d = D(), peers = d.peers;
    const byB = (b) => peers.filter(p => (b ? p.bucket === b : !p.bucket)).length;
    host.appendChild(el('div', { class: 'pz-tiles pz-kpis' }, tile('Peer funds', String(peers.length)),
      ...BUCKETS.map(b => tile(b, String(byB(b)), { cls: 'pz-kpi-' + b.toLowerCase(), title: A.bucketDef(b) })), tile('Not classified', String(byB(null)))));
    const grid = el('div', { class: 'pz-ov-grid' });
    if (window.PeersAmong) { const box = el('section', { class: 'card pz-sec pz-am-card' }); grid.appendChild(box); window.PeersAmong.renderAmongCard(box, A, peers); }
    if (window.PeersYtd) { const box = el('section', { class: 'card pz-sec pz-ytd-card' }); grid.appendChild(box); window.PeersYtd.renderYtdCard(box, A); }
    if (window.PeersAum) { const box = el('section', { class: 'card pz-sec pz-aum-card' }); grid.appendChild(box); window.PeersAum.renderYtdBandsCard(box, A); }
    host.appendChild(grid);
  }

  // ================================================================================================ Classification
  // 16 Dec 2026: buckets first (in their colours), then the review lists, then Grok Bot's two lists grouped under its icon
  const CLS_VIEWS = [['High', 'High'], ['Medium', 'Medium'], ['Low', 'Low'], ['check', 'To check'], ['unclassified', 'Not classified'], ['all', 'All funds'],
    ['grok', 'Suggestions'], ['waiting', 'Waiting']];
  const CLS_GROK = new Set(['grok', 'waiting']);
  // 20 Dec 2026: the Classification list's order, kept for the session like the Funds tab's sort: 'fit' (default) groups High,
  // Medium, Low, Not classified and puts the fund closest to Taranis's strategy first in each (P.strategyOrder); 'name' is the old order.
  const CLS_SORT = { key: 'fit' };
  function clsRows(view) {
    const ps = D().peers;
    switch (view) {
      case 'check': return ps.filter(p => O.issuesOf(p, issueCtx()).some(i => i.key === 'bucket_check'));
      case 'unclassified': return ps.filter(p => !p.bucket);
      case 'grok': return ps.filter(p => { const s = openSug(p.id); return s && (s.status === 'suggested' || s.status === 'uncertain'); });
      case 'waiting': return ps.filter(p => { const s = openSug(p.id); return s && s.status === 'requested'; });
      case 'all': return ps.slice();
      default: return ps.filter(p => p.bucket === view);
    }
  }
  function proposal(p) {
    const s = openSug(p.id), bc = P.bucketCheck(p);
    if (s && (s.status === 'suggested' || s.status === 'uncertain')) return { bucket: s.bucket, from: 'Grok Bot', s };
    if (bc.status === 'check' && !(p.field_sources && p.field_sources.bucket && p.field_sources.bucket.decided_by)) return { bucket: bc.suggest, from: 'Definitions' };
    return null;
  }
  function evidenceNodes(p) {
    const out = [], s = openSug(p.id), bc = P.bucketCheck(p), fsb = p.field_sources && p.field_sources.bucket;
    if (s && s.status !== 'requested') {
      out.push(el('div', { class: 'pz-ev' }, el('b', null, 'Grok Bot' + (s.status === 'uncertain' ? ' (uncertain)' : '') + (s.confidence ? ', confidence ' + s.confidence : '') + ': '),
        s.reasoning || 'No reasoning given.', s.missing ? el('div', { class: 'pz-muted' }, 'Missing: ' + s.missing) : null,
        (s.evidence || []).length ? el('ul', { class: 'pz-fs' }, s.evidence.map(e => el('li', null, A.ext(e.url, e.source_name || e.url), e.quote ? el('q', { class: 'pz-q' }, e.quote) : null, e.as_of ? ' · ' + e.as_of : '')))
          : el('div', { class: 'pz-warn' }, 'No source given: cannot be approved as verified.')));
    } else if (s && s.status === 'requested') out.push(el('div', { class: 'pz-muted' }, 'Asked Grok Bot ' + fmtDate(s.requested_at) + (s.requested_by ? ' (' + s.requested_by + ')' : '') + ': waiting for its answer.'));
    if (bc.status === 'check') out.push(el('div', { class: 'pz-ev' }, el('b', null, 'Definitions: '), bc.reason));
    if (fsb && fsb.decided_by) out.push(el('div', { class: 'pz-muted' }, (fsb.source_name || 'Decided') + ' by ' + fsb.decided_by + ' on ' + (fsb.as_of || NA) + (fsb.reason ? ': ' + fsb.reason : '')));
    const facts = [p.style && 'Style: ' + p.style, p.peer_model && 'Peer model: ' + p.peer_model, p.strategy_primary && 'Strategy: ' + [p.strategy_primary, p.strategy_secondary].filter(Boolean).join(' / ')].filter(Boolean);
    if (facts.length) out.push(el('div', { class: 'pz-muted' }, facts.join(' · ')));
    if (p.strategy_blurb) out.push(el('details', { class: 'pz-more' }, el('summary', null, 'Strategy text (stored)'), el('p', null, p.strategy_blurb)));
    const src = [p.wi_url && A.ext(p.wi_url, 'With Intelligence profile'), p.url && A.ext(p.url, p.source_name || 'Source'), p.website_url && A.ext(p.website_url, 'Website')].filter(Boolean);
    if (src.length) out.push(el('div', { class: 'pz-dr-links' }, src));
    return out;
  }
  // the decision form for one fund: set / keep / approve / reject, each previewed before it is written
  function decisionBox(p, onDone) {
    const box = el('div', { class: 'pz-decide' });
    if (sampleMode() || typeof supaRpc !== 'function') { box.appendChild(el('p', { class: 'pz-muted' }, 'Sample mode: classifications are decided when signed in.')); return box; }
    const s = openSug(p.id), prop = proposal(p);
    const slot = el('div', { 'aria-live': 'polite' });
    const name = 'pzb-' + String(p.id).replace(/[^a-z0-9]/gi, '');
    const radios = BUCKETS.map(b => { const r = el('input', { type: 'radio', name, value: b, id: name + b }); if ((prop && prop.bucket) ? prop.bucket === b : p.bucket === b) r.checked = true;
      return el('label', { class: 'pz-check', for: name + b }, r, ' ', A.bucketChip(b)); });
    const reason = el('textarea', { class: 'search pz-reason', rows: '2', 'aria-label': 'Reason for this bucket', placeholder: 'Why this bucket (shown on the fund and in the log)' });
    if (prop && prop.from === 'Definitions') reason.value = P.bucketCheck(p).reason;
    const run = async (args, btn, what) => {
      clear(slot); btn.disabled = true;
      try {
        const pv = await supaRpc('peers_bucket_decide', Object.assign({ p_peer_id: p.id }, args));
        const pl = pv.plan || {};
        const ok = el('button', { class: 'btn btn-sm', type: 'button' }, what === 'reject' ? 'Confirm: reject suggestion' : pl.from === pl.to ? 'Confirm: keep ' + (pl.to || '') : 'Confirm change');
        const no = el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => { clear(slot); btn.focus(); } }, 'Cancel');
        slot.appendChild(el('div', { class: 'pz-preview', role: 'region', 'aria-label': 'Preview' },
          el('p', null, el('b', null, p.name), ': ', A.bucketChip(pl.from), ' → ', A.bucketChip(pl.to), pl.from === pl.to ? ' (no change; recorded as reviewed)' : ''),
          pl.reason ? el('p', { class: 'pz-muted' }, 'Reason: ' + pl.reason) : null,
          (pl.evidence || []).length ? el('p', { class: 'pz-muted' }, 'Sources: ', pl.evidence.map((e, i) => [i ? ' · ' : '', A.ext(e.url, e.source_name || e.url)]).flat()) : null,
          el('p', { class: 'pz-muted' }, 'Nothing is written yet. After confirming, Undo stays available under "Recent decisions".'),
          el('div', { class: 'pz-rv-actions' }, ok, no)));
        ok.focus();
        ok.addEventListener('click', async () => {
          ok.disabled = true;
          try { await supaRpc('peers_bucket_decide', Object.assign({ p_peer_id: p.id }, args, { p_dry_run: false, p_plan: pv.plan_id }));
            toast(what === 'reject' ? 'Suggestion rejected; the bucket stays.' : 'Saved: ' + p.name + ' is ' + pl.to + '.'); onDone && onDone(); }
          catch (e) { ok.disabled = false; slot.appendChild(alertBox('Not saved: ' + errText(e))); }
        });
      } catch (e) { slot.appendChild(alertBox(errText(e))); }
      btn.disabled = false;
    };
    const chosen = () => { const r = box.querySelector('input[name="' + name + '"]:checked'); return r ? r.value : null; };
    const setBtn = el('button', { class: 'btn btn-sm', type: 'button' }, 'Preview bucket change');
    setBtn.addEventListener('click', () => { const b = chosen();
      if (!b) { clear(slot); slot.appendChild(alertBox('Choose High, Medium or Low.')); return; }
      if (!reason.value.trim()) { clear(slot); slot.appendChild(alertBox('Give the reason for this bucket.')); reason.focus(); return; }
      if (b === p.bucket) run({ p_action: 'confirm', p_reason: reason.value }, setBtn, 'confirm'); else run({ p_action: 'set', p_bucket: b, p_reason: reason.value }, setBtn, 'set'); });
    const actions = [setBtn];
    if (p.bucket) { const keep = el('button', { class: 'btn btn-sm btn-quiet', type: 'button' }, 'Keep ' + p.bucket);
      keep.addEventListener('click', () => run({ p_action: 'confirm', p_reason: reason.value || null }, keep, 'confirm')); actions.push(keep); }
    if (s && (s.status === 'suggested' || s.status === 'uncertain')) {
      if (s.bucket) { const ap = el('button', { class: 'btn btn-sm', type: 'button' }, 'Preview: approve Grok Bot\'s ' + s.bucket);
        ap.addEventListener('click', () => run({ p_action: 'approve', p_suggestion_id: s.id }, ap, 'approve')); actions.push(ap); }
      const rj = el('button', { class: 'btn btn-sm btn-quiet', type: 'button' }, 'Reject suggestion');
      rj.addEventListener('click', () => run({ p_action: 'reject', p_suggestion_id: s.id, p_reason: reason.value || null }, rj, 'reject')); actions.push(rj);
    }
    box.append(el('fieldset', { class: 'pz-fs-b' }, el('legend', null, 'Bucket'), radios), el('label', { class: 'field' }, el('span', { class: 'find-lab' }, 'Reason'), reason),
      el('div', { class: 'pz-rv-actions' }, actions), slot);
    return box;
  }
  async function askGrok(ids, status) {
    if (!ids.length) { status.textContent = 'Select at least one fund.'; return; }
    status.textContent = 'Sending…';
    try { const r = await supaRpc('peers_classify_request', { p_ids: ids });
      status.textContent = cnt(r.requested, 'fund') + ' sent to Grok Bot' + (r.already_open ? '; ' + r.already_open + ' already had an open request' : '') + '. Its suggestions appear under "Grok Bot suggestions"; nothing changes until you approve.';
      setTimeout(A.reload, 1500); }
    catch (e) { status.textContent = ''; status.appendChild(alertBox('Not sent: ' + errText(e))); }
  }
  // 20 Dec 2026: the Taranis traits the fund's shown strategy names, so the "Closest to Taranis's strategy" order can be read
  function fitLine(p) {
    const f = P.strategyFit(p);
    return el('div', { class: 'pz-cls-fit' + (f.score === null ? ' none' : ''), title: f.score === null ? 'No strategy stored: last in its bucket, not scored.' : 'Score ' + f.score + ' of 100' },
      'Closest to Taranis: ' + f.reason);
  }
  function drawClassify(host) {
    const f = A.filters(); const view = (f.cls && f.cls[0]) || 'check';
    host.appendChild(el('details', { class: 'card pz-defs', open: '' }, el('summary', null, el('b', null, 'What High, Medium and Low mean')),
      el('dl', { class: 'pz-kv' }, BUCKETS.map(b => [el('dt', null, A.bucketChip(b)), el('dd', null, A.bucketDef(b))]).flat(),
        el('dt', null, A.bucketChip(null)), el('dd', null, 'No bucket yet. Grok Bot can suggest one; a person decides.')),
      el('p', { class: 'pz-muted pz-cls-note' }, '"To check" lists funds whose bucket contradicts their own style or strategy text. Nothing is reclassified automatically: every change is previewed, needs a reason, is logged and can be undone.')));
    host.appendChild(el('div', { class: 'pz-intro pz-cls-note' }, el('b', null, 'Only a person decides. '), 'Grok Bot answers and the bucket definitions are suggestions: they never change, reject or remove a fund. When the information is not enough, the fund stays "Not classified" or the suggestion is marked uncertain, and it stays here for a person. Buckets a person set are kept as they are.'));
    const bar = el('div', { class: 'pz-cls-views', role: 'group', 'aria-label': 'Classification view' });
    const main = el('div', { class: 'pz-cls-main' }), grok = el('div', { class: 'pz-cls-grok', role: 'group', 'aria-label': 'Grok Bot' },
      el('span', { class: 'pz-cls-grok-h' }, el('img', { src: './assets/src-grok.svg', alt: '', width: 16, height: 16 }), 'Grok Bot'));
    for (const [k, l] of CLS_VIEWS) {
      const n = clsRows(k).length, tone = BUCKETS.includes(k) ? ' pz-clsv-' + k.toLowerCase() : '';
      (CLS_GROK.has(k) ? grok : main).appendChild(el('button', { class: 'pz-clsv' + tone + (view === k ? ' on' : ''), type: 'button', 'aria-pressed': String(view === k),
        'aria-label': (CLS_GROK.has(k) ? 'Grok Bot ' + l.toLowerCase() : l) + ', ' + n + ' funds',
        onclick: () => { A.setFilter('cls', [k]); clear(host); drawClassify(host); const o = host.querySelector('.pz-clsv.on'); if (o) o.focus(); } },
        el('span', null, l), k === 'check' ? null : el('b', { class: 'pz-clsv-n' }, String(n))));   // 18 Dec 2026: no number badge on "To check" (the count stays on the Classification tab and in its label)
    }
    bar.append(main, grok);
    host.appendChild(bar);
    const q = el('input', { class: 'search', type: 'search', placeholder: 'Find a fund or manager', 'aria-label': 'Find a fund in this view' });
    const status = el('p', { class: 'pz-muted', role: 'status', 'aria-live': 'polite' });
    const out = el('div');
    const sortSel = el('select', { class: 'pz-sortsel', 'aria-label': 'Order the funds by' },
      [['fit', 'Closest to Taranis\'s strategy'], ['name', 'Fund name']].map(([k, l]) => { const o = el('option', { value: k }, 'Order: ' + l); if (CLS_SORT.key === k) o.selected = true; return o; }));
    sortSel.addEventListener('change', () => { CLS_SORT.key = sortSel.value; paint(); });
    const tools = el('div', { class: 'pz-bar' }, q, sortSel);
    const grokOk = D().suggestionsReady && !sampleMode() && typeof supaRpc === 'function';
    const sel = new Set();
    const askBtn = el('button', { class: 'btn btn-sm', type: 'button' }, 'Ask Grok Bot to classify the selected');
    askBtn.addEventListener('click', () => askGrok([...sel], status));
    if (grokOk) tools.appendChild(askBtn);
    tools.appendChild(el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => {
      const rows = clsRows(view);
      csvDownload('peer-classification-' + view + '-' + new Date().toISOString().slice(0, 10) + '.csv', ['Fund', 'Manager', 'Bucket now', 'Proposed', 'Proposed by', 'Reason', 'Style', 'Peer model', 'Grok Bot sources'],
        rows.map(p => { const pr = proposal(p), s = openSug(p.id), bc = P.bucketCheck(p);
          return [p.name, p.manager, p.bucket || 'Not classified', pr ? (pr.bucket || 'a person decides') : '', pr ? pr.from : '', s && s.reasoning ? s.reasoning : bc.reason || '', p.style, p.peer_model,
            s ? (s.evidence || []).map(e => e.url).join(' ') : '']; }));
    } }, 'Export this view (CSV)'));
    host.append(tools, status, out);
    if (!D().suggestionsReady) host.insertBefore(el('p', { class: 'pz-muted' }, 'Grok Bot suggestions start once the Peers database update (schema-50) is applied.'), out);
    const paint = () => {
      clear(out);
      const term = q.value.trim().toLowerCase();
      const found = clsRows(view).filter(p => !term || [p.name, p.manager].join(' ').toLowerCase().includes(term));
      const rows = CLS_SORT.key === 'fit' ? P.strategyOrder(found) : found.sort((a, b) => String(a.name).localeCompare(String(b.name)));
      if (!rows.length) { out.appendChild(empty(term ? 'No fund matches' : 'Nothing here', term ? 'Change the search.' : view === 'check' ? 'Every bucket agrees with its fund\'s own description.' : view === 'grok' ? 'No Grok Bot suggestion is waiting. Select funds and ask Grok Bot to classify them.' : 'No fund in this view.')); return; }
      const tb = el('tbody');
      for (const p of rows.slice(0, 300)) {
        const pr = proposal(p), s = openSug(p.id);
        const cb = el('input', { type: 'checkbox', 'aria-label': 'Select ' + p.name }); cb.checked = sel.has(p.id); cb.disabled = !!(s && s.status === 'requested');
        cb.addEventListener('change', () => { cb.checked ? sel.add(p.id) : sel.delete(p.id); askBtn.textContent = 'Ask Grok Bot to classify the selected' + (sel.size ? ' (' + sel.size + ')' : ''); });
        const detail = el('tr', { class: 'pz-detail', hidden: '' }, el('td', { colspan: grokOk ? '6' : '5' }, el('div', { class: 'pz-detail-in' }, decisionBox(p, A.reload))));
        const open = el('button', { class: 'btn btn-sm btn-quiet', type: 'button', 'aria-expanded': 'false' }, 'Review');
        open.addEventListener('click', () => { const on = detail.hidden; detail.hidden = !on; open.setAttribute('aria-expanded', String(on)); open.textContent = on ? 'Close' : 'Review';
          if (on) { const r = detail.querySelector('input[type=radio]:checked') || detail.querySelector('input,textarea,button'); if (r) r.focus(); } });
        tb.append(el('tr', null, grokOk ? el('td', null, cb) : null,
          el('td', { class: 'pz-name' }, fundBtn(p), el('div', { class: 'pz-muted' }, p.manager || ''), fitLine(p)),
          el('td', null, A.bucketChip(p.bucket), el('div', { class: 'pz-prov ' + (p.field_sources && p.field_sources.bucket && p.field_sources.bucket.decided_by ? 'human' : 'src') },
            p.field_sources && p.field_sources.bucket && p.field_sources.bucket.decided_by ? 'Decided by a person' : p.bucket ? 'From the source list' : 'Not decided yet')),
          el('td', null, pr ? (pr.bucket ? A.bucketChip(pr.bucket) : el('span', { class: 'pz-muted' }, 'A person decides')) : el('span', { class: 'pz-muted' }, '—'),
            pr ? el('div', { class: 'pz-prov sys' }, 'Suggestion by ' + pr.from + ', not applied') : null),
          el('td', { class: 'pz-why' }, evidenceNodes(p)),
          el('td', null, open)), detail);
      }
      out.appendChild(el('div', { class: 'pz-scroll' }, el('table', { class: 'pz-table pz-cls' }, el('thead', null, el('tr', null,
        (grokOk ? ['Select'] : []).concat(['Fund', 'Bucket now', 'Proposed', 'Reason and sources', '']).map(h => el('th', { scope: 'col' }, h)))), tb)));
      if (rows.length > 300) out.appendChild(el('p', { class: 'pz-muted' }, 'Showing 300 of ' + rows.length + '; search to narrow.'));
    };
    q.addEventListener('input', paint);
    paint();
    recentDecisions(host);
  }
  async function recentDecisions(host) {
    if (sampleMode() || typeof readRows !== 'function') return;
    const box = el('section', null, el('h3', { class: 'pz-h3' }, 'Recent decisions'), el('p', { class: 'pz-muted' }, 'Loading…'));
    host.appendChild(box);
    try {
      const rows = await readRows('peer_dedupe_log', 'select=id,action,status,peer_id,detail,created_at&action=like.bucket_*&order=id.desc&limit=25', 'peers.bucketlog', {});
      clear(box); box.appendChild(el('h3', { class: 'pz-h3' }, 'Recent decisions'));
      const list = rows.filter(r => r.action !== 'bucket_undo');
      if (!list.length) { box.appendChild(el('p', { class: 'pz-muted' }, 'No classification decided in the console yet.')); return; }
      const word = { bucket_set: 'Set', bucket_confirm: 'Kept', bucket_approve: 'Approved Grok Bot', bucket_reject: 'Rejected Grok Bot' };
      for (const r of list) {
        const d = r.detail || {}, p = D().byId.get(r.peer_id);
        const line = el('div', { class: 'pz-rv-done' }, el('span', null, p ? fundBtn(p) : r.peer_id, ' · ', word[r.action] || r.action, ' · ', d.from || 'Not classified', ' → ', d.to || 'Not classified',
          ' · ', d.by || NA, ' · ', fmtDate(r.created_at), r.status === 'undone' ? ' · undone' : ''));
        if (r.status === 'applied') {
          const u = el('button', { class: 'btn btn-sm btn-quiet', type: 'button' }, 'Undo');
          u.addEventListener('click', async () => { u.disabled = true;
            try { await supaRpc('peers_bucket_undo', { p_log_id: r.id }); toast('Undone.'); A.reload(); }
            catch (e) { u.disabled = false; line.appendChild(alertBox(errText(e))); } });
          line.appendChild(u);
        }
        box.appendChild(line);
      }
    } catch (e) { clear(box); box.append(el('h3', { class: 'pz-h3' }, 'Recent decisions'), el('p', { class: 'pz-muted' }, 'Could not load: ' + errText(e))); }
  }

  // ================================================================================================ Data quality
  function drawQuality(host) {
    const f = A.filters(), peers = D().peers;
    const per = new Map(peers.map(p => [p.id, O.issuesOf(p, issueCtx())]));
    const count = (k) => peers.filter(p => per.get(p.id).some(i => i.key === k)).length;
    const chosen = (f.issue && f.issue[0]) || null;
    const lastLink = [...D().links.values()].map(c => c.checked_at).filter(Boolean).sort().pop();
    const linkCount = (st) => [...D().links.values()].filter(c => c.status === st).length;
    host.appendChild(el('div', { class: 'pz-tiles pz-kpis' },
      tile('Funds with no issue', String(peers.filter(p => !per.get(p.id).length).length), { cls: 'pos' }),
      tile('Working links', String(linkCount('ok')), { sub: lastLink ? 'checked ' + fmtDate(lastLink) : 'not checked yet', onclick: () => A.openTab('links') }),
      tile('Broken links', String(linkCount('broken')), { cls: linkCount('broken') ? 'neg' : '', onclick: () => A.openTab('links') }),
      tile('Moved links', String(linkCount('redirected')), { onclick: () => A.openTab('links') })));
    // 16 Dec 2026: impossible monthly returns (-100% or below) are never charted; they are listed here
    const bad = window.PeersPerf ? window.PeersPerf.invalidFromApi(A) : [];
    if (bad.length) host.appendChild(el('section', { class: 'card pz-sec' }, el('h3', { class: 'pz-h3 pz-h3-0' }, 'Impossible monthly returns (' + bad.length + ')'),
      el('p', { class: 'pz-muted' }, 'A fund cannot lose 100% or more in a month. These figures are left out of every chart and calculation until they are corrected in the source and re-imported.'),
      el('ul', null, bad.map(b => el('li', null, b.id === 'taranis' ? el('b', null, 'Taranis') : el('button', { class: 'pz-open', type: 'button', onclick: () => A.openDrawer(b.id) }, b.name || b.id), ': ' + b.period + ', ' + (b.value * 100).toFixed(1) + '%. ' + b.why)))));
    const groups = [...new Set(O.ISSUES.map(i => i.group))];
    const grid = el('div', { class: 'pz-dq-grid' });
    for (const g of groups) {
      grid.appendChild(el('section', { class: 'card pz-sec' }, el('h3', { class: 'pz-h3 pz-h3-0' }, g),
        O.ISSUES.filter(i => i.group === g).map(i => { const n = count(i.key);
          return el('button', { class: 'pz-issue' + (chosen === i.key ? ' on' : '') + (n ? '' : ' none'), type: 'button', 'aria-pressed': String(chosen === i.key), title: i.hint,
            onclick: () => { A.setFilter('issue', chosen === i.key ? [] : [i.key]); clear(host); drawQuality(host); const t = host.querySelector('.pz-dq-list h3'); if (t) t.focus(); } },
            el('span', null, i.label), el('b', { class: 'num' }, String(n))); })));
    }
    host.appendChild(grid);
    const list = el('section', { class: 'pz-dq-list' });
    host.appendChild(list);
    if (!chosen) { list.appendChild(el('p', { class: 'pz-muted' }, 'Choose an issue to list its funds. Each fund opens with the fix: the Classification tab for buckets, an Excel import for figures and dates, the Link check for links.')); return; }
    const meta = O.ISSUES.find(i => i.key === chosen);
    const rows = peers.filter(p => per.get(p.id).some(i => i.key === chosen));
    list.appendChild(el('h3', { class: 'pz-h3', tabindex: '-1' }, meta.label + ' · ' + rows.length));
    list.appendChild(el('p', { class: 'pz-muted' }, meta.hint));
    list.appendChild(el('div', { class: 'pz-bar' },
      el('button', { class: 'btn btn-sm', type: 'button', onclick: () => A.openTab('table', { issue: [chosen] }) }, 'Show in the Funds table'),
      meta.group === 'Classification' ? el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => A.openTab('classify', { cls: [chosen === 'unclassified' ? 'unclassified' : chosen === 'grok_review' ? 'grok' : 'check'] }) }, 'Open Classification') : null,
      meta.group === 'Links' ? el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => A.openTab('links') }, 'Open Link check') : null,
      el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => csvDownload('peer-issues-' + chosen + '.csv', ['Fund', 'Manager', 'Bucket', 'Issue', 'Detail'],
        rows.map(p => [p.name, p.manager, p.bucket || 'Not classified', meta.label, (per.get(p.id).find(i => i.key === chosen) || {}).detail || ''])) }, 'Export (CSV)')));
    if (!rows.length) { list.appendChild(empty('No fund has this issue', 'Nothing to fix here.')); return; }
    const tb = el('tbody');
    for (const p of rows.slice(0, 400)) { const it = per.get(p.id).find(i => i.key === chosen);
      tb.appendChild(el('tr', null, el('td', { class: 'pz-name' }, fundBtn(p)), el('td', null, P.text(p.manager)), el('td', null, A.bucketChip(p.bucket)), el('td', null, it.detail || '—'),
        el('td', { class: 'num' }, String(per.get(p.id).length)))); }
    list.appendChild(el('div', { class: 'pz-scroll' }, el('table', { class: 'pz-table' }, el('thead', null, el('tr', null, ['Fund', 'Manager', 'Bucket', 'Detail', 'All issues'].map(h => el('th', { scope: 'col' }, h)))), tb)));
  }

  // ================================================================================================ Import
  const IMP = { file: null, sheets: null, sheet: 0, header: null, scale: {}, asOf: '', plan: null, server: null, result: null, sha: null, busy: false, view: 'all', error: null };
  function loadReader() { return typeof loadIconnReader === 'function' ? loadIconnReader() : Promise.reject(new Error('The file reader is not available.')); }
  function parseCsv(text) {
    const rows = []; let row = [], cell = '', q = false;
    const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    for (let i = 0; i < text.length; i++) { const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
      if (c === '"') q = true; else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c; }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.map(r => r.map(c => (c.trim() === '' ? null : c)));
  }
  async function readFile(file) {
    const buf = await file.arrayBuffer();
    const R = await loadReader();
    IMP.sha = await R.sha256Hex(buf);
    if (/\.csv$/i.test(file.name) || file.type === 'text/csv') return [{ name: file.name, rows: parseCsv(new TextDecoder().decode(buf).replace(/^﻿/, '')) }];
    const sheets = await R.readWorkbook(buf);
    return sheets.filter(s => s.rows.length).map(s => { const width = Math.max(0, ...s.rows.map(r => r.cells.length)); const grid = [];
      for (const r of s.rows) { const cells = r.cells.slice(); while (cells.length < width) cells.push(null); grid.push(cells); } return { name: s.name, rows: grid }; });
  }
  function replan() {
    const sh = IMP.sheets[IMP.sheet]; if (!sh) { IMP.plan = null; return; }
    if (IMP.header === null) IMP.header = O.findHeaderRow(sh.rows);
    const d = D();
    // v3: the Match review duplicate check runs on the file's new funds too (share classes, ISINs, known-different pairs)
    IMP.plan = O.importPlan(sh.rows, IMP.header, d.peers, { scale: IMP.scale, history: d.months, classes: d.classWi || [], isins: d.isinRows || [],
      distinct: d.distinctRows || null, notSame: P.notSamePairs ? P.notSamePairs(d.review || []) : [] });
    IMP.server = null; IMP.result = null;
  }
  function payload() {
    const runKey = [IMP.sha, IMP.sheet, IMP.header, JSON.stringify(IMP.scale), IMP.asOf].join('|');
    return O.buildPayload(IMP.plan, { runName: 'excel-' + IMP.sha.slice(0, 12) + '-' + simpleHash(runKey), fileName: IMP.file ? IMP.file.name : null, asOf: IMP.asOf || null });
  }
  function simpleHash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(16); }
  const OUTCOME = { insert: 'New fund', update: 'Existing fund', review: 'To review (possible match)', duplicate: 'Duplicate in the file', skip: 'Not imported', taranis: 'Taranis (monthly returns only)',
    held: 'Held: may already be stored' };
  // 16 Dec 2026: a step indicator, what a file needs, the outcome as a chart, what needs attention, and the import history here.
  function requirements(open) {
    const row = (k, v) => el('tr', null, el('th', { scope: 'row' }, k), el('td', null, v));
    return el('details', { class: 'pz-req', open: open ? '' : null }, el('summary', null, 'What the file needs, and how duplicates are handled'),
      el('div', { class: 'pz-req-grid' },
        el('div', null, el('div', { class: 'pz-pc-lab' }, 'Columns'), el('table', { class: 'pz-table pz-mini' }, el('tbody', null,
          row('Required', 'Fund name: a header such as "Fund", "Fund name" or "Name". One row per fund.'),
          row('Recommended', 'Manager; WI ID or Identifier (ISIN, CRD). They make matching exact.'),
          row('Figures', 'Nov, Sep–Nov, YTD, 2025, 3Y annualised, Max drawdown, 1 year, Since inception: decimals (0.041) or percents (4.1 or 4.1%). Blank or "n/a" stays missing, never 0.'),
          row('Size', 'AUM in millions (a header with "bn" is read as billions); "AUM as of".'),
          row('Monthly returns', 'One column per month, named "2026-11" or "Nov 2026". A row named "Taranis" carries Taranis\'s own months.'),
          row('Other', 'TMS bucket, Style, Vehicle, Geography, Liquidity, Website, LinkedIn, iConnections link, Source, Notes, As of.')))),
        el('div', null, el('div', { class: 'pz-pc-lab' }, 'Files'), el('p', { class: 'pz-pc-text' }, 'Excel (.xlsx; the sheet with a fund-name column is chosen, another can be picked) or CSV (comma or semicolon). The header row is found in the first 10 rows.'),
          el('div', { class: 'pz-pc-lab' }, 'Duplicates and matching'), el('ul', { class: 'pz-req-ul' },
            el('li', null, 'The same fund twice in the file (same WI id, identifier, or fund name and manager): the first row is used, the others are listed and not imported.'),
            el('li', null, 'Two rows that match the same stored fund: only the first updates it.'),
            el('li', null, 'A new fund that may already be stored (a share class\'s WI ID, the same or a similar name, or a legal-fund name of a manager with one stored fund) is held, not imported. If it is a different fund, write why in a "Different fund" column and import again. A numbered copy of a stored id ("…-2") is refused.'),
            el('li', null, 'Stored funds are matched by WI id, identifier, then the exact fund name. An uncertain match goes to Match review for a person: never merged automatically.'),
            el('li', null, 'A stored figure is never silently replaced: a different value is a conflict (the newer dated figure wins, the other goes to history); a stored month is never replaced. A bucket already set is not changed by an import (a blank one can be filled).')))));
  }
  function outcomeBar(s) {
    const parts = [['New funds', s.new, 'var(--good,#00657B)'], ['Existing: changes', s.existing - s.unchanged, '#00657B'], ['Existing: no change', s.unchanged, '#9FDCE9'],
      ['To review', s.review, 'var(--signal,#936400)'], ['Held: may be stored', s.held || 0, '#C48500'], ['Duplicates', s.duplicates, '#00657B'], ['Not imported', s.skipped, 'var(--bad,#936400)'], ['Taranis row', s.taranisMonths ? 1 : 0, '#C48500']].filter(p => p[1] > 0);
    const total = parts.reduce((a, p) => a + p[1], 0) || 1;
    return el('figure', { class: 'pz-obar', 'aria-label': 'What happens to the ' + s.rows + ' rows' },
      el('figcaption', null, el('b', null, 'What happens to the ' + s.rows + ' rows'), el('span', { class: 'pz-muted' }, ' · before the database check; nothing is written yet')),
      el('div', { class: 'pz-obar-track' }, parts.map(([l, n, c]) => el('span', { class: 'pz-obar-seg', style: 'width:' + (n / total * 100).toFixed(2) + '%;background:' + c, title: l + ': ' + n + ' rows (' + Math.round(n / total * 100) + '%)' }))),
      el('ul', { class: 'pz-obar-key' }, parts.map(([l, n, c]) => el('li', null, el('i', { style: 'background:' + c }), l + ' ', el('b', null, String(n))))));
  }
  function attention(plan) {
    const s = plan.summary, items = [];
    if (plan.errors.length) items.push(['neg', plan.errors.length + ' column ' + (plan.errors.length === 1 ? 'question' : 'questions') + ' to answer before importing (see Column mapping).', 'problems']);
    if (s.duplicates) items.push(['warn', s.duplicates + ' duplicate ' + (s.duplicates === 1 ? 'row' : 'rows') + ' in the file: not imported. Check that the kept row is the right one.', 'duplicate']);
    if (s.review) items.push(['warn', s.review + (s.review === 1 ? ' row looks' : ' rows look') + ' like a stored fund but not certainly: it goes to Match review for a person.', 'review']);
    if (s.held) items.push(['warn', s.held + (s.held === 1 ? ' new fund may' : ' new funds may') + ' already be stored: held, not imported. Each row says which fund and why; a "Different fund" column with a reason releases it.', 'held']);
    if (s.hints) items.push(['info', s.hints + (s.hints === 1 ? ' row has' : ' rows have') + ' a hint "possibly the same fund" (display only; nothing is held or changed).', 'hints']);
    if (s.withProblems) items.push(['neg', s.withProblems + (s.withProblems === 1 ? ' row has' : ' rows have') + ' values that cannot be read: those values are left out, the rest of the row is kept.', 'problems']);
    if (s.changed) items.push(['warn', s.changed + (s.changed === 1 ? ' stored fund gets' : ' stored funds get') + ' a different value: listed as conflicts, the newer dated figure wins.', 'changes']);
    if (s.classificationChanges) items.push(['warn', s.classificationChanges + (s.classificationChanges === 1 ? ' row would change' : ' rows would change') + ' a bucket: not applied by the import; decide in Classification.', 'classification']);
    return items;
  }
  function drawImport(host) {
    const STEP = !IMP.plan ? 1 : IMP.result ? 4 : IMP.server ? 3 : 2;
    const head = el('section', { class: 'card pz-sec' }, el('h3', { class: 'pz-h3 pz-h3-0' }, 'Import funds or monthly returns'),
      el('ol', { class: 'pz-stepper', 'aria-label': 'Import steps' }, ['Choose a file', 'Review the preview', 'Check with the database', 'Confirm'].map((t, i) =>
        el('li', { class: i + 1 < STEP ? 'done' : i + 1 === STEP ? 'on' : null, 'aria-current': i + 1 === STEP ? 'step' : null }, el('span', { class: 'pz-step-n' }, i + 1 < STEP ? '✓' : String(i + 1)), el('span', null, t)))),
      el('p', { class: 'pz-muted' }, 'Nothing is written until the last step. Then a stored figure is never silently replaced, and a bucket already set is never changed by an import.'));
    host.appendChild(head);
    const input = el('input', { type: 'file', accept: '.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv', id: 'pz-imp-file', class: 'pz-file' });
    const asOf = el('input', { type: 'date', class: 'search', id: 'pz-imp-asof', value: IMP.asOf || '' });
    asOf.addEventListener('change', () => { IMP.asOf = asOf.value; if (IMP.plan) { IMP.server = null; IMP.result = null; paint(); } });
    const drop = el('label', { class: 'pz-drop', for: 'pz-imp-file' }, el('span', { class: 'pz-drop-ic', 'aria-hidden': 'true' }, '⇪'),
      el('span', { class: 'pz-drop-t' }, el('b', null, IMP.file ? IMP.file.name : 'Choose an Excel or CSV file'), el('span', { class: 'pz-muted' }, IMP.file ? 'Choose or drop another file to replace it' : 'or drop it here · .xlsx or .csv')));
    head.append(el('div', { class: 'pz-imp-pick' }, drop, input, el('label', { class: 'field', for: 'pz-imp-asof' }, el('span', { class: 'find-lab' }, 'Figures as of (optional)'), asOf)),
      el('p', { class: 'pz-muted' }, '"Figures as of" decides which value wins when a stored figure differs: the newer date. Leave empty if the file has an "As of" column or you are unsure.'),
      requirements(!IMP.plan));
    const hist = el('section', { class: 'card pz-sec', id: 'pz-imp-history' }, el('h3', { class: 'pz-h3 pz-h3-0' }, 'Import history'),
      el('p', { class: 'pz-muted' }, 'Every seed, Excel import and workflow run, newest first.'));
    A.drawRuns(hist);
    const area = el('div', { 'aria-live': 'polite' });
    host.appendChild(area);
    const take = async (file) => {
      if (!file) return;
      Object.assign(IMP, { file, sheets: null, sheet: 0, header: null, scale: {}, plan: null, server: null, result: null, error: null, busy: true });
      paint();
      try { IMP.sheets = await readFile(file); if (!IMP.sheets.length) throw new Error('The file has no rows.');
        const best = IMP.sheets.findIndex(s => O.mapColumns((s.rows[O.findHeaderRow(s.rows)] || []).map(c => (c == null ? '' : c))).some(m => m.field === 'name'));
        IMP.sheet = best >= 0 ? best : 0; replan(); }
      catch (e) { IMP.error = errText(e); }
      IMP.busy = false; clear(host); drawImport(host);
    };
    input.addEventListener('change', () => take(input.files && input.files[0]));
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('on'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('on'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('on'); take(e.dataTransfer.files && e.dataTransfer.files[0]); });
    function paint() {
      clear(area);
      if (IMP.busy) { area.appendChild(el('p', { class: 'pz-muted', role: 'status' }, 'Reading the file…')); return; }
      if (IMP.error) { area.appendChild(alertBox('Could not read the file: ' + IMP.error)); return; }
      if (!IMP.plan) { area.appendChild(empty('No file chosen', 'The preview appears here. Earlier imports are listed below, under Import history.')); return; }
      const sh = IMP.sheets[IMP.sheet], plan = IMP.plan, s = plan.summary;
      // sheet and header row
      const shSel = el('select', { class: 'search', 'aria-label': 'Sheet' }, IMP.sheets.map((x, i) => el('option', { value: String(i), selected: i === IMP.sheet ? '' : null }, x.name + ' (' + x.rows.length + ' rows)')));
      shSel.addEventListener('change', () => { IMP.sheet = Number(shSel.value); IMP.header = null; IMP.scale = {}; replan(); paint(); });
      const hdSel = el('select', { class: 'search', 'aria-label': 'Header row' }, sh.rows.slice(0, 10).map((r, i) => el('option', { value: String(i), selected: i === IMP.header ? '' : null }, 'Row ' + (i + 1) + ': ' + r.filter(c => c !== null).slice(0, 4).join(' | ').slice(0, 60))));
      hdSel.addEventListener('change', () => { IMP.header = Number(hdSel.value); IMP.scale = {}; replan(); paint(); });
      area.appendChild(el('div', { class: 'pz-bar' }, el('label', { class: 'field' }, el('span', { class: 'find-lab' }, 'Sheet'), shSel), el('label', { class: 'field' }, el('span', { class: 'find-lab' }, 'Header row'), hdSel)));
      for (const e of plan.errors) area.appendChild(alertBox(e));
      // columns
      const mt = el('tbody');
      for (const m of plan.mapping.filter(x => x.kind !== 'empty')) {
        let how = m.kind === 'field' ? el('code', null, m.field) : m.kind === 'month' ? 'Monthly return, ' + m.field : el('span', { class: 'pz-muted' }, 'Not imported');
        const cell = el('td', null, m.note || '');
        if (m.scale && (m.scale === 'mixed' || IMP.scale[m.col] || m.autoScale === 'mixed')) {
          const sel = el('select', { class: 'search', 'aria-label': 'How to read ' + m.header }, [['', 'Choose…'], ['percent', 'Whole percents (4.1 = 4.1%)'], ['decimal', 'Decimals (0.041 = 4.1%)']]
            .map(([v, l]) => el('option', { value: v, selected: (IMP.scale[m.col] || '') === v ? '' : null }, l)));
          sel.addEventListener('change', () => { if (sel.value) IMP.scale[m.col] = sel.value; else delete IMP.scale[m.col]; replan(); paint(); });
          cell.appendChild(sel);
        }
        mt.appendChild(el('tr', null, el('td', null, String(m.header)), el('td', null, how), cell));
      }
      area.appendChild(el('details', { class: 'card pz-sec', open: '' }, el('summary', null, el('b', null, 'Column mapping'), ' · ' + plan.mapping.filter(m => m.kind === 'field').length + ' fields, ' + plan.mapping.filter(m => m.kind === 'month').length + ' month columns, ' + plan.mapping.filter(m => m.kind === 'ignored').length + ' not imported'),
        el('div', { class: 'pz-scroll pz-map' }, el('table', { class: 'pz-table' }, el('thead', null, el('tr', null, ['Column in the file', 'Imported as', 'Note'].map(h => el('th', { scope: 'col' }, h)))), mt))));
      // summary
      const setView = (v) => () => { IMP.view = v; paint(); };
      area.appendChild(outcomeBar(s));
      const att = attention(plan);
      area.appendChild(att.length ? el('div', { class: 'pz-attn', role: 'region', 'aria-label': 'Needs attention' }, el('div', { class: 'pz-pc-lab' }, 'Needs attention'),
        el('ul', null, att.map(([k, t, v]) => el('li', { class: 'pz-attn-' + k }, t, ' ', el('button', { class: 'pz-linkbtn', type: 'button', onclick: setView(v) }, 'Show rows')))))
        : el('div', { class: 'pz-attn pz-attn-ok' }, 'Nothing needs attention: every row is either new, an update of one stored fund, or unchanged.'));
      area.appendChild(el('div', { class: 'pz-tiles pz-kpis' },
        tile('Rows', String(s.rows), { onclick: setView('all') }), tile('New funds', String(s.new), { onclick: setView('insert') }),
        tile('Changes to stored funds', String(s.changed + s.filled), { sub: s.filled + ' blanks filled · ' + s.changed + ' with a different value', onclick: setView('changes') }),
        tile('Unchanged', String(s.unchanged), { onclick: setView('unchanged') }), tile('To review', String(s.review), { cls: s.review ? 'warn' : '', onclick: setView('review') }),
        tile('Duplicates in the file', String(s.duplicates), { cls: s.duplicates ? 'warn' : '', onclick: setView('duplicate') }),
        tile('Held: may be stored', String(s.held || 0), { cls: s.held ? 'warn' : '', onclick: setView('held') }),
        tile('Rows with problems', String(s.withProblems), { cls: s.withProblems ? 'neg' : '', onclick: setView('problems') }),
        tile('Classification changes', String(s.classificationChanges), { cls: s.classificationChanges ? 'warn' : '', onclick: setView('classification') }),
        tile('Monthly returns', String(s.months), { sub: 'of stored funds', onclick: setView('months') }),
        tile('Taranis months', String(s.taranisMonths), { onclick: setView('taranis') })));
      // rows
      const pick = { all: () => true, insert: r => r.match.action === 'insert', changes: r => (r.changes || []).length > 0, unchanged: r => r.match.action === 'update' && !(r.changes || []).length,
        review: r => r.match.action === 'review', duplicate: r => r.match.action === 'duplicate', held: r => r.match.action === 'held', hints: r => (r.related || []).length > 0, problems: r => r.problems.length > 0, classification: r => (r.changes || []).some(c => c.kind === 'classification'),
        months: r => r.match.action === 'update' && r.monthly.length > 0, taranis: r => r.taranis }[IMP.view] || (() => true);
      const recs = plan.records.filter(pick);
      const rb = el('tbody');
      for (const r of recs.slice(0, 300)) {
        const stored = r.match.peerId && D().byId.get(r.match.peerId);
        const ch = (r.changes || []).map(c => el('div', { class: 'pz-ch pz-ch-' + c.kind }, el('span', { class: 'pz-badge' }, c.kind === 'fill' ? 'Fill blank' : c.kind === 'classification' ? 'Bucket change' : 'Different value'), ' ',
          el('b', null, A.label(c.field)), ': ', c.kind === 'fill' ? '' : A.fmtVal(c.field, c.old, c.value) + ' → ', A.fmtVal(c.field, c.value, c.old)));
        const months = (r.monthlyDiff || (r.taranis ? r.monthly.map(m => ({ ...m, kind: 'add' })) : [])).filter(m => m.kind !== 'same');
        if (months.length) ch.push(el('div', { class: 'pz-muted' }, 'Months: ', months.map(m => m.period + ' ' + P.fmtPct(m.value, 1) + (m.kind === 'conflict' ? ' (stored ' + P.fmtPct(m.stored, 1) + ': kept)' : '')).join(' · ')));
        const tr = rb.appendChild(el('tr', null, el('td', { 'data-label': 'Row' }, String(r.row)),
          el('td', { class: 'pz-name', 'data-label': 'Fund' }, stored ? fundBtn(stored) : (r.data.name || el('span', { class: 'pz-muted' }, 'No name')), r.data.manager ? el('div', { class: 'pz-muted' }, r.data.manager) : null),
          el('td', { 'data-label': 'Outcome' }, OUTCOME[r.match.action] || r.match.action, r.match.by ? el('div', { class: 'pz-muted' }, 'matched by ' + r.match.by) : null,
            r.duplicateOf && !r.match.reason ? el('div', { class: 'pz-muted' }, 'same fund as row ' + r.duplicateOf) : null, r.match.reason ? el('div', { class: 'pz-muted' }, r.match.reason) : null),
          el('td', { 'data-label': 'What changes' }, ch.length ? ch : el('span', { class: 'pz-muted' }, r.match.action === 'update' ? 'No change' : r.match.action === 'insert' ? Object.keys(r.data).length + ' fields' : '—'), r.notes.map(n => el('div', { class: 'pz-muted' }, n))),
          el('td', { 'data-label': 'Problems' }, r.problems.length ? r.problems.map(x => el('div', { class: 'pz-warn' }, (x.field ? A.label(x.field) + ': ' : '') + x.reason)) : el('span', { class: 'pz-muted' }, '—'))));
        // one block per cell, so the phone layout (label | content) keeps every line in the content column
        for (const td of tr.cells) { const w = el('div'); while (td.firstChild) w.appendChild(td.firstChild); td.appendChild(w); }
      }
      area.appendChild(el('h3', { class: 'pz-h3' }, 'Preview by row · ' + recs.length));
      area.appendChild(recs.length ? el('div', { class: 'pz-scroll' }, el('table', { class: 'pz-table resp-table' }, el('thead', null, el('tr', null, ['Row', 'Fund', 'Outcome', 'What changes', 'Problems'].map(h => el('th', { scope: 'col' }, h)))), rb))
        : empty('No row in this view', 'Choose another figure above.'));
      // server check and write
      const act = el('div', { class: 'card pz-sec' });
      area.appendChild(act);
      const nothing = !plan.records.some(r => ['insert', 'update', 'review'].includes(r.match.action)) && !s.taranisMonths;
      if (sampleMode() || typeof supaRpc !== 'function') { act.appendChild(el('p', { class: 'pz-muted' }, 'Sample mode: the preview above is local; importing needs a sign-in.')); return; }
      if (plan.errors.length) { act.appendChild(el('p', { class: 'pz-warn' }, 'Resolve the points marked above before importing.')); return; }
      if (nothing) { act.appendChild(el('p', { class: 'pz-muted' }, 'Nothing to import in this file.')); return; }
      const chk = el('button', { class: 'btn', type: 'button' }, IMP.server ? 'Check again with the database' : 'Check with the database');
      const out = el('div', { 'aria-live': 'polite' });
      act.append(el('h3', { class: 'pz-h3 pz-h3-0' }, 'Import'), el('p', { class: 'pz-muted' }, 'The database repeats the check with its own rules and says exactly what it would write. Still nothing is written.'), chk, out);
      const showServer = () => {
        clear(out); const sv = IMP.server, su = (sv.ingest && sv.ingest.summary) || {}, mo = sv.monthly || {}, tm = sv.taranis_months || {};
        out.appendChild(el('div', { class: 'pz-tiles pz-kpis' }, tile('Funds added', String(su.inserted || 0)), tile('Funds updated', String(su.updated || 0)), tile('Unchanged', String(su.unchanged || 0)),
          tile('To Match review', String(su.queued || 0)), tile('Conflicts', String(su.conflicts || 0), { cls: su.conflicts ? 'warn' : '' }), tile('Values not accepted', String(su.rejected || 0), { cls: su.rejected ? 'neg' : '', title: 'Values that fail the field rules (for example a percent above 1000%); the rest of the row is imported' }),
          tile('Months added', String(mo.add || 0)), tile('Months kept (differ)', String((mo.conflicts || []).length), { cls: (mo.conflicts || []).length ? 'warn' : '' }),
          tile('Taranis months added', String(tm.add || 0)), tile('Taranis months kept (differ)', String((tm.conflicts || []).length))));
        const confl = (sv.ingest && sv.ingest.conflicts) || [], rej = ((sv.ingest && sv.ingest.rejected) || []).concat(mo.rejected || []);
        if (confl.length) out.appendChild(el('details', null, el('summary', null, 'Conflicts (' + confl.length + '): which value is kept'), el('ul', null, confl.slice(0, 200).map(c => el('li', null, (D().byId.get(c.peer) || {}).name || c.peer, ': ', A.label(c.field), ' stored ', A.fmtVal(c.field, c.old, c.new), ', file ', A.fmtVal(c.field, c.new, c.old), ' → keeps the ', c.kept === 'new' ? 'file value (newer); the stored one goes to history' : 'stored value (newer)')))));
        if (rej.length) out.appendChild(el('details', null, el('summary', null, 'Values not accepted (' + rej.length + ')'), el('ul', null, rej.slice(0, 200).map(r => el('li', null, [r.peer_id || r.id, r.period, r.field].filter(Boolean).join(' · ') + ': ' + r.reason)))));
        out.appendChild(el('p', { class: 'pz-confirm' }, el('b', null, 'Confirm: '), (su.inserted || 0) + ' added, ' + (su.updated || 0) + ' updated, ' + (su.unchanged || 0) + ' unchanged, ' + (su.queued || 0) + ' to Match review, '
          + s.duplicates + ' duplicates and ' + s.skipped + ' rows skipped; ' + ((mo.add || 0) + (tm.add || 0)) + ' monthly returns added.'));
        const go = el('button', { class: 'btn', type: 'button' }, 'Import ' + ((su.inserted || 0) + (su.updated || 0)) + ' funds and ' + ((mo.add || 0) + (tm.add || 0)) + ' months');
        const cancel = el('button', { class: 'btn btn-quiet', type: 'button', onclick: () => { IMP.server = null; paint(); } }, 'Cancel');
        out.append(el('div', { class: 'pz-rv-actions' }, go, cancel));
        go.addEventListener('click', async () => {
          go.disabled = cancel.disabled = true; go.textContent = 'Importing…';
          try { IMP.result = await supaRpc('peers_console_import', { p: IMP.payload, p_dry_run: false, p_plan: sv.plan_id }); IMP.server = null; paint(); }
          catch (e) { go.disabled = cancel.disabled = false; go.textContent = 'Import'; out.appendChild(alertBox('Not imported: ' + errText(e) + ' Nothing was written.')); }
        });
        go.focus();
      };
      chk.addEventListener('click', async () => {
        chk.disabled = true; clear(out); out.appendChild(el('p', { class: 'pz-muted', role: 'status' }, 'Checking…'));
        try { IMP.payload = payload(); IMP.server = await supaRpc('peers_console_import', { p: IMP.payload }); showServer(); }
        catch (e) { clear(out); out.appendChild(alertBox('The check failed: ' + errText(e))); }
        chk.disabled = false;
      });
      if (IMP.server) showServer();
      if (IMP.result) {
        const r = IMP.result, su = (r.ingest && r.ingest.summary) || {}, mo = r.monthly || {}, tm = r.taranis_months || {};
        clear(act);
        act.append(el('h3', { class: 'pz-h3 pz-h3-0' }, r.ingest && r.ingest.repeat ? 'Already imported' : 'Imported'),
          okBox(r.ingest && r.ingest.repeat ? 'This exact file was imported before; nothing changed.' : cnt(su.inserted || 0, 'fund') + ' added, ' + (su.updated || 0) + ' updated, ' + (su.queued || 0) + ' sent to Match review, ' + cnt(su.conflicts || 0, 'conflict') + ' recorded, ' + cnt(mo.added || 0, 'monthly return') + ' and ' + cnt(tm.added || 0, 'Taranis month') + ' stored.'),
          el('div', { class: 'pz-rv-actions' }, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { const h = document.getElementById('pz-imp-history'); if (h) h.scrollIntoView({ behavior: 'smooth' }); } }, 'Show Import history'),
            su.queued ? el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => A.openTab('review') }, 'Open Match review') : null,
            el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => { Object.assign(IMP, { file: null, sheets: null, plan: null, result: null }); A.reload(); } }, 'Import another file')));
      }
    }
    paint();
    host.appendChild(hist);
  }

  // ================================================================================================ fund profile (side panel)
  const PERF_ROWS = [['nov', 'November'], ['sep_nov', 'Sep–Nov'], ['ytd', 'YTD'], ['r2025', '2025'], ['ann3y', '3Y annualised'], ['max_dd', 'Max drawdown'], ['since_inception', 'Since inception'], ['return_1y', '1 year']];
  function sourceOf(p, k) {
    const fs = (p.field_sources && p.field_sources[k]) || null;
    if (fs && (fs.url || fs.source_name)) return [fs.url ? A.ext(fs.url, fs.source_name || 'Source') : fs.source_name, fs.as_of ? ' · ' + fs.as_of : '', fs.data_quality ? ' · ' + fs.data_quality : ''];
    if (k === 'ytd' && p.ytd_basis) return [p.ytd_basis, p.ytd_as_of ? ' · ' + p.ytd_as_of : ''];
    if (p.url || p.source_name) return [p.url ? A.ext(p.url, p.source_name || 'Source') : p.source_name, p.as_of ? ' · ' + p.as_of : ''];
    if (p.wi_url && p.src !== 'TMS') return [A.ext(p.wi_url, 'With Intelligence'), p.as_of ? ' · ' + p.as_of : ''];
    return [el('span', { class: 'pz-warn' }, 'No source')];
  }
  /* strategySection(p) (20 Dec 2026): the strategy text as its source words it, under "Strategy (With Intelligence)" when it
     comes from With Intelligence (its field source, or a fund linked to With Intelligence without one), with the source link and date.
     Empty: says the With Intelligence strategy text has not been read yet (or that no With Intelligence profile is linked). */
  function strategySection(p) {
    const fs = (p.field_sources && p.field_sources.strategy_blurb) || null;
    const wiLinked = !!(p.wi_url || p.wi_id);
    const srcName = fs && fs.source_name ? String(fs.source_name) : wiLinked ? 'With Intelligence' : null;
    const isWi = /with\s*intelligence/i.test(srcName || '');
    const text = String(p.strategy_blurb || '').trim();
    const head = text ? 'Strategy (' + (srcName || 'source not stated') + ')' : 'Strategy (With Intelligence)';
    const srcLink = fs && fs.url ? A.ext(fs.url, srcName || fs.url) : isWi && p.wi_url ? A.ext(p.wi_url, 'With Intelligence profile') : null;
    const f = P.strategyFit(p);
    return el('section', { class: 'pz-dsec pz-dsec-wistrat', 'aria-label': head }, el('h3', null, head),
      text ? el('p', { class: 'pz-blurb-t' }, text)
        : el('p', { class: 'pz-muted pz-strat-none' }, wiLinked ? 'The With Intelligence strategy text has not been read yet for this fund.'
          : 'No With Intelligence profile is linked to this fund, so there is no With Intelligence strategy text to read yet.'),
      text ? el('p', { class: 'pz-muted pz-small' }, 'Source: ', srcLink || srcName || 'not stated', fs && fs.as_of ? ' · ' + fs.as_of : '')
        : srcLink ? el('p', { class: 'pz-muted pz-small' }, 'Profile: ', srcLink) : null,
      el('p', { class: 'pz-small pz-strat-fit' }, el('b', null, 'Closest to Taranis: '), f.reason,
        f.score === null ? '' : el('span', { class: 'pz-muted' }, ' (' + (f.from === 'name' ? 'from the fund name; ' : '') + 'score ' + f.score + ' of 100)')));
  }
  async function fillDrawer(panel, p) {
    const T = A.taranis(), tv = T.values;
    panel.appendChild(el('div', { class: 'pz-dr-head' }, el('div', null, el('h2', null, p.name), el('p', { class: 'pz-muted pz-dr-mgr' }, p.manager || 'Manager not available')),
      el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: A.closeDrawer, 'aria-label': 'Close' }, 'Close')));
    // 16 Dec 2026: sources (the Source chip, the line under each figure, the Sources section) only when "Show sources" is on
    const showSrc = A.showSources ? A.showSources() : true;
    const srcBtn = el('button', { class: 'btn btn-sm btn-quiet pz-srctoggle', type: 'button', 'aria-pressed': String(showSrc),
      onclick: () => { A.setShowSources(!showSrc); while (panel.firstChild) panel.removeChild(panel.firstChild); fillDrawer(panel, p); } }, showSrc ? 'Hide sources' : 'Show sources');
    panel.appendChild(el('div', { class: 'pz-dr-badges' }, showSrc ? el('span', { class: 'pz-src pz-src-' + String(p.src || 'na').toLowerCase() }, A.srcLabel(p.src)) : null, A.bucketChip(p.bucket), A.badgeNodes(p),
      A.setShowSources ? srcBtn : null));
    const inCmp = (A.filters().cmp || []).includes(p.id);
    panel.appendChild(el('div', { class: 'pz-dr-links' }, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => {
      const f = A.filters(); A.closeDrawer(); A.openTab('compare', { cmp: [...new Set((f.cmp || []).concat(p.id))].slice(-A.CMP_MAX()) }); } }, inCmp ? 'Open in Compare with Taranis' : 'Compare with Taranis')));
    // 20 Dec 2026: the fund's own strategy text near the top, under its source, with how close it reads to Taranis's strategy.
    // Before, it sat low in "Strategy and profile" as "Strategy description (as the source words it)" with no source named, and an
    // empty one read only "No strategy description stored." An empty one now says the With Intelligence text has not been read yet.
    panel.appendChild(strategySection(p));
    // v3 (16 Dec 2026): display-only hint, e.g. a TMS strategy record and the With Intelligence legal fund of the same manager
    const hint = A.relatedOf && A.hintNotice ? A.hintNotice(A.relatedOf(p.id), p.id) : null;
    if (hint) panel.appendChild(el('section', { class: 'pz-dsec', 'aria-label': 'Possibly the same fund' }, el('h3', null, 'Possibly the same fund'), hint));
    // links
    const L = [['wi_url', 'With Intelligence profile'], ['iconn_url', 'iConnections profile'], ['website_url', 'Official website'], ['linkedin_url', 'LinkedIn page'], ['url', p.source_name || 'Source']];
    const linkItems = L.filter(([k]) => p[k]).map(([k, l]) => el('li', null, A.ext(p[k], l), A.linkFlag(p[k])));
    const missingLinks = L.slice(0, 4).filter(([k]) => !p[k]).map(([, l]) => l);
    panel.appendChild(el('section', { class: 'pz-dsec' }, el('h3', null, 'Links'), linkItems.length ? el('ul', { class: 'pz-linklist' }, linkItems) : el('p', { class: 'pz-muted' }, 'No link stored.'),
      p.iconn_comment ? el('p', { class: 'pz-muted' }, 'iConnections (Grok Bot): ' + p.iconn_comment) : null,
      missingLinks.length ? el('p', { class: 'pz-muted' }, 'Not available: ' + missingLinks.join(', ') + '.') : null));
    // classification
    const cls = el('section', { class: 'pz-dsec' }, el('h3', null, 'Classification'),
      el('p', null, A.bucketChip(p.bucket), ' ', el('span', { class: 'pz-muted' }, p.bucket ? A.bucketDef(p.bucket) : 'No TMS bucket yet.')), evidenceNodes(p));
    const dec = el('details', { class: 'pz-more' }, el('summary', null, 'Change or confirm the bucket'), decisionBox(p, () => { A.closeDrawer(); A.reload(); }));
    cls.appendChild(dec);
    if (!sampleMode() && typeof supaRpc === 'function' && D().suggestionsReady && !openSug(p.id)) {
      const st = el('span', { class: 'pz-muted', role: 'status' });
      cls.appendChild(el('div', { class: 'pz-rv-actions' }, el('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => askGrok([p.id], st) }, 'Ask Grok Bot to classify'), st));
    }
    panel.appendChild(cls);
    // performance
    const pr = el('tbody');
    for (const [k, l] of PERF_ROWS) {
      const v = p[k], t = tv[k];
      if (!P.isNum(v) && !['nov', 'sep_nov', 'ytd'].includes(k)) continue;
      // the source sits under the measure's name: four columns fit the panel on a phone
      pr.appendChild(el('tr', null, el('th', { scope: 'row' }, l, P.isNum(v) && showSrc ? el('div', { class: 'pz-srccell' }, sourceOf(p, k)) : null), el('td', { class: 'num ' + (P.isNum(v) ? (v < 0 ? 'neg' : 'pos') : 'na') }, pctOr(v, k === 'ytd' ? 1 : 2)),
        el('td', { class: 'num' }, P.isNum(t) ? P.fmtPct(t, k === 'ytd' ? 1 : 2) : NA), el('td', { class: 'num' }, P.isNum(v) && P.isNum(t) && k !== 'max_dd' ? ((v - t) * 100 >= 0 ? '+' : '') + ((v - t) * 100).toFixed(1) + ' pts' : '—')));
    }
    panel.appendChild(el('section', { class: 'pz-dsec' }, el('h3', null, 'Performance'),
      el('div', { class: 'pz-scroll' }, el('table', { class: 'pz-table pz-mini' }, el('thead', null, el('tr', null, ['Measure', 'Fund', 'Taranis', 'Difference'].map((h, i) => el('th', { scope: 'col', class: i ? 'num' : null }, h)))), pr)),
      el('p', { class: 'pz-muted' }, (p.ytd_as_of ? 'YTD as of ' + p.ytd_as_of + '. ' : 'YTD has no date of its own. ') + (p.ytd_basis ? 'Basis: ' + p.ytd_basis + '. ' : '') + (p.as_of ? 'Figures as of ' + p.as_of + '. ' : 'The figures have no date. ') + 'Max drawdown is not compared in points: the periods differ.')));
    // monthly returns
    const mm = D().months.get(p.id);
    const msec = el('section', { class: 'pz-dsec' }, el('h3', null, 'Monthly returns'));
    if (mm && mm.size) {
      const months = [...mm.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([period, value]) => ({ period, value }));
      const year = months[months.length - 1].period.slice(0, 4), inYear = months.filter(m => m.period.startsWith(year));
      const full = inYear.length && inYear[0].period === year + '-01' && inYear.every((m, i) => Number(m.period.slice(5)) === i + 1);
      msec.appendChild(A.chartBox('Monthly returns', C.monthlyBars({ months, cumulative: full ? P.cumulative(inYear) : [], title: p.name + ': monthly returns', cumLabel: 'Compounded since January' }),
        full ? 'Compounded ' + year + ': ' + P.fmtPct(P.compound(inYear.map(m => m.value)), 2) + '. ' + (P.maxDrawdown(inYear) ? 'Largest fall: ' + P.fmtPct(P.maxDrawdown(inYear).value, 1) + '.' : '') : 'Not every month of ' + year + ' is stored, so no compounded figure.'));
    } else msec.appendChild(el('p', { class: 'pz-muted' }, D().monthsReady ? 'No monthly returns stored. Add them with an Excel import (columns named like "2026-11").' : 'Not available.'));
    panel.appendChild(msec);
    // 17 Dec 2026 (AUM -> YTD): the AuM section is no longer shown in the profile; the fund's YTD is in Performance above
    // strategy and profile
    // 18 Dec 2026 (Peers integration): every stored strategy and profile field, in its original wording, never cut to a label.
    // The source's primary and secondary strategy are shown apart (they are often different texts); the structured TMS fields
    // (bucket, style, peer model) stay separate from the source's own description. Empty fields say N/A.
    const prof = [['Style (TMS)', p.style], ['Peer model (TMS)', p.peer_model], ['Similarity (TMS)', p.similarity], ['Strategy, primary (source)', p.strategy_primary],
      ['Strategy, secondary (source)', p.strategy_primary && p.strategy_secondary === p.strategy_primary ? null : p.strategy_secondary], ['Approach', p.approach], ['Industries', p.industries], ['Tech basis', p.tech_basis],
      ['Gross / net exposure', p.gross_net], ['Benchmark', p.benchmark], ['Vehicle', p.veh], ['Share classes', p.share_classes_text], ['Liquidity', p.liquidity], ['Liquidity terms', p.liquidity_note],
      ['Geography', p.geo], ['Domicile', p.domicile], ['Location', p.location], ['Inception', p.inception], ['Identifier', p.identifier], ['Ticker / ID', p.ticker_id],
      ['Related vehicle', p.related_vehicle], ['Related from', p.related_from], ['WI group', p.wi_grp], ['TMS status', p.tms_status], ['Status', p.status], ['Data quality', p.data_quality]];
    const shown = prof.filter(([, v]) => P.text(v) !== 'n/a'), blank = prof.filter(([k, v]) => P.text(v) === 'n/a' && !/^Strategy, secondary/.test(k)).map(([k]) => k.replace(/ \((TMS|source)\)$/, ''));
    panel.appendChild(el('section', { class: 'pz-dsec pz-dsec-strat' }, el('h3', null, 'Strategy and profile'),
      // 20 Dec 2026: the strategy text itself is now the "Strategy (…)" section at the top of the profile
      el('dl', { class: 'pz-kv' }, shown.map(([k, v]) => [el('dt', null, k), el('dd', { class: 'pz-wrap' }, String(v))]).flat()),
      blank.length ? el('p', { class: 'pz-muted pz-small' }, 'Not stored: ' + blank.join(', ') + '.') : null,
      p.notes ? el('div', { class: 'pz-blurb' }, el('h4', { class: 'pz-h4' }, 'Notes'), el('p', { class: 'pz-blurb-t pz-muted' }, p.notes)) : null,
      p.source_note ? el('p', { class: 'pz-muted pz-small' }, 'Source note: ' + p.source_note) : null));
    // sources
    const fsEntries = Object.entries(p.field_sources || {});
    if (showSrc) panel.appendChild(el('section', { class: 'pz-dsec pz-dsec-src' }, el('h3', null, 'Sources'),
      fsEntries.length ? el('ul', { class: 'pz-fs' }, fsEntries.map(([k, v]) => el('li', null, el('b', null, A.label(k) + ': '), v && v.url ? A.ext(v.url, v.source_name || v.url) : (v && v.source_name) || NA,
        v && v.as_of ? ' · ' + v.as_of : '', v && v.data_quality ? ' · ' + v.data_quality : '', v && v.decided_by ? ' · ' + v.decided_by : ''))) : el('p', { class: 'pz-muted' }, 'No per-figure sources stored.'),
      el('p', { class: 'pz-muted' }, 'Record source: ', p.url ? A.ext(p.url, p.source_name || p.url) : (p.source_name || NA), (p.last_source || p.updated_at) ? ' · last written' + (p.last_source ? ' by ' + p.last_source : '') + (p.source_file ? ' from ' + p.source_file : '') + (p.updated_at ? ' on ' + fmtDate(p.updated_at) : '') + '.' : '')));
    // issues
    const iss = O.issuesOf(p, issueCtx());
    panel.appendChild(el('section', { class: 'pz-dsec' }, el('h3', null, 'Data quality'), iss.length ? el('ul', { class: 'pz-fs' }, iss.map(i => el('li', null, el('b', null, i.label), i.detail ? ': ' + i.detail : ''))) : el('p', { class: 'pz-muted' }, 'No issue found.')));
    // flagship profile
    const fp = D().profiles.find(f => f.peer_id === p.id) || D().profiles.find(f => (f.peer_candidates || []).includes(p.id));
    if (fp) panel.appendChild(el('section', { class: 'pz-dsec' }, el('h3', null, 'Flagship profile' + (fp.peer_id ? '' : ' (proposed link, not confirmed)')), A.profileCard(fp, true)));
    // history
    const more = el('section', { class: 'pz-dsec' }, el('h3', null, 'History'), el('p', { class: 'pz-muted', role: 'status' }, 'Loading…'));
    panel.appendChild(more);
    panel.appendChild(el('details', { class: 'pz-more' }, el('summary', null, 'All stored fields'), (() => { const dl = el('dl', { class: 'pz-dl' });
      for (const k of Object.keys(p)) if (!['id', 'name', 'deleted_at', 'field_sources'].includes(k)) dl.append(el('dt', null, k.replace(/_/g, ' ')), el('dd', null, (k === 'url' || /_url$/.test(k)) && p[k] ? A.ext(p[k], p[k]) : A.fmtVal(k, p[k])));
      return dl; })()));
    if (sampleMode() || typeof readRows !== 'function') { clear(more); more.append(el('h3', null, 'History'), el('p', { class: 'pz-muted' }, 'Sample mode.')); return; }
    try {
      const enc = encodeURIComponent(p.id);
      const [hist, classes, log] = await Promise.all([
        readRows('peer_metrics_history', 'select=*&peer_id=eq.' + enc + '&metric=neq.month&order=ingested_at.desc', 'peers.history', {}),
        readRows('peer_share_classes', 'select=*&peer_id=eq.' + enc + '&order=name.asc', 'peers.classes', {}),
        readRows('peer_dedupe_log', 'select=*&peer_id=eq.' + enc + '&order=id.desc', 'peers.merges', {})]);
      // 16 Dec 2026: share classes' own monthly returns (schema-51 peer_share_class_months; absent until applied)
      const classMonths = classes.length ? await readRows('peer_share_class_months', 'select=share_class_id,period,value&share_class_id=in.(' + classes.map(c => c.id).join(',') + ')&order=period.asc', 'peers.classmonths', {}).catch(() => []) : [];
      clear(more); more.appendChild(el('h3', null, 'History'));
      more.appendChild(el('p', null, el('b', null, 'Earlier and replaced figures: '), hist.length ? '' : 'none.'));
      if (hist.length) more.appendChild(el('ul', { class: 'pz-fs' }, hist.slice(0, 40).map(h => el('li', null, (h.period || NA) + ' · ' + A.label(h.metric) + ' ' + (P.isNum(h.value) ? A.fmtVal(h.metric, h.value) : P.text(h.value_text)) + ' (' + (h.basis || '') + (h.source ? ', ' + h.source : '') + ')'))));
      more.appendChild(el('p', null, el('b', null, 'Share classes: '), classes.length ? '' : 'none.'));
      if (classes.length) more.appendChild(el('ul', { class: 'pz-fs' }, classes.map(s => el('li', null, s.wi_url ? A.ext(s.wi_url, s.name) : s.name, ' · Nov ' + pctOr(s.nov) + ' · Sep–Nov ' + pctOr(s.sep_nov),
        ...(() => { const ms = P.classMonthsLine(classMonths, s.id); return ms ? [el('div', { class: 'pz-muted pz-cls-months' }, ms)] : []; })()))));
      const W = { merged: 'Matched an import', standardized: 'Spelling made standard', bucket_set: 'Bucket set', bucket_confirm: 'Bucket kept', bucket_approve: 'Grok Bot bucket approved', bucket_reject: 'Grok Bot suggestion rejected', bucket_undo: 'Decision undone', fill_blank: 'Blank filled from an import' };
      more.appendChild(el('p', null, el('b', null, 'Decisions and merges: '), log.length ? '' : 'none.'));
      if (log.length) more.appendChild(el('ul', { class: 'pz-fs' }, log.slice(0, 40).map(m => { const d = m.detail || {};
        return el('li', null, fmtDate(m.created_at) + ' · ' + (W[m.action] || m.action) + (d.from !== undefined || d.to !== undefined ? ': ' + (d.from || 'Not classified') + ' → ' + (d.to || 'Not classified') : '') + (d.by ? ' · ' + d.by : '') + (d.field ? ' · ' + P.logChange(d, A.label) : '') + (m.status === 'undone' ? ' · undone' : '')); })));
    } catch (e) { clear(more); more.append(el('h3', null, 'History'), el('p', { class: 'pz-muted' }, 'Could not load the history: ' + errText(e))); }
  }

  // ================================================================================================ registration and styles
  PP.registerTab('overview', 'Overview', drawOverview, { before: 'table' });
  PP.registerTab('classify', 'Classification', drawClassify, { before: 'compare', count: (d) => d.peers.filter(p => O.issuesOf(p, { links: d.links, suggestions: d.openSuggestion }).some(i => i.key === 'bucket_check' || i.key === 'grok_review')).length });
  PP.registerTab('quality', 'Data quality', drawQuality, { before: 'profiles' });
  PP.registerTab('import', 'Import', drawImport, { before: 'profiles' });
  window.PeersAdmin = { fillDrawer };
  const css = document.createElement('style');
  css.textContent = '.pz-blurb{margin:4px 0 10px}.pz-blurb-t{margin:0;white-space:pre-line;line-height:1.5;overflow-wrap:anywhere}.pz-dsec-strat .pz-wrap{white-space:normal;overflow-wrap:anywhere}.pz-small{font-size:10.5px}.pov-idx-card,.pz-aum-card{grid-column:1/-1}.pz-sec-minor{padding:10px 12px}.pz-h4{font-size:11px;font-weight:600;margin:0 0 6px;color:var(--ink-2,#14131B)}.pz-minor{font-size:10px;color:var(--ink-3,#00657B);margin:6px 0;line-height:1.45}.pz-bars-sm .pz-barrow{font-size:10.5px}.pz-kv-sm{font-size:10.5px}.pz-tile-s{font-size:9.5px;color:var(--ink-3,#00657B)}'
    + '.pz-kpis{margin:0 0 12px}.pz-tile-btn{border:1px solid var(--rule,#9FDCE9);cursor:pointer;text-align:left;font:inherit;color:inherit}.pz-tile-btn:hover,.pz-tile-btn:focus-visible{border-color:var(--accent,#00657B)}'
    + '.pz-tile-s{font-size:10px;color:var(--ink-3,#00657B)}.pz-tile.warn .pz-tile-v{color:var(--signal,#936400)}.pz-kpi-high{box-shadow:inset 3px 0 0 var(--bk-high,#00657B)}.pz-kpi-medium{box-shadow:inset 3px 0 0 var(--bk-medium,#00A1C4)}.pz-kpi-low{box-shadow:inset 3px 0 0 var(--bk-low,#DAB360)}'
    + '.pz-ov-grid,.pz-dq-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:12px;margin-bottom:12px}.pz-sec{padding:12px 14px}'
    + '.pz-stack{display:flex;height:14px;border-radius:7px;overflow:hidden;margin:4px 0 10px;background:var(--paper,#F6FBFC)}.pz-stack-seg{display:block;height:100%;border-radius:0;padding:0}'
    + '.pz-mix dd{font-size:11px}.pz-mini{font-size:11px}.pz-mini th[scope=row]{font-weight:500;white-space:normal;min-width:110px}.pz-mini th[scope=col]{white-space:normal}.pz-mini th[scope=row] .pz-srccell *{white-space:normal}.pz-mini th[scope=row] .pz-srccell{font-weight:400;color:var(--ink-3,#00657B);margin-top:2px}.pz-two{display:grid;grid-template-columns:1fr 1fr;gap:12px}.pz-rank{margin:4px 0;padding-left:20px;font-size:11px}.pz-rank li{margin:2px 0}.pz-rank-row{display:inline-flex;width:100%;justify-content:space-between;align-items:flex-start;gap:8px;vertical-align:top}.pz-rank-row button{text-align:left}'
    + '.pz-bars{display:flex;flex-direction:column;gap:4px;margin:6px 0}.pz-barrow{display:grid;grid-template-columns:minmax(110px,34%) 1fr 44px;gap:8px;align-items:center;font-size:11px}'
    + '.pz-bartrack{display:block;height:9px;border-radius:5px;background:var(--paper,#F6FBFC);overflow:hidden}.pz-barfill{display:block;height:100%;background:var(--accent,#00657B)}.pz-barfill.low{background:#C48500}'
    + '.pz-ytd-card{grid-column:1/-1}.pz-cls-views{margin:10px 0;display:flex;flex-wrap:wrap;gap:10px;align-items:stretch}.pz-cls-main,.pz-cls-grok{display:flex;flex-wrap:wrap;gap:6px;align-items:center}'
    + '.pz-cls-grok{border:1px solid var(--rule,#9FDCE9);border-radius:12px;padding:4px 6px 4px 10px;background:var(--paper,#F6FBFC)}.pz-cls-grok-h{display:inline-flex;align-items:center;gap:6px;font-size:10.5px;font-weight:600;color:var(--ink-2,#14131B);margin-right:2px}'
    + '.pz-cls-note{font-size:10.5px;font-style:italic;line-height:1.5;color:var(--ink-3,#00657B)}.pz-intro.pz-cls-note{padding:8px 12px}.pz-intro.pz-cls-note b{font-style:normal;color:var(--ink-2,#14131B)}'
    + '.pz-cls-fit{font-size:10.5px;line-height:1.4;color:var(--ink-2,#14131B);margin-top:2px;overflow-wrap:anywhere}.pz-cls-fit.none{color:var(--ink-3,#00657B);font-style:italic}'
    + '.pz-clsv{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--rule,#9FDCE9);background:var(--card,#F6FBFC);color:var(--ink,#14131B);border-radius:999px;padding:5px 6px 5px 12px;font:inherit;font-size:11.5px;cursor:pointer}'
    + '.pz-clsv-n{font-size:10px;min-width:22px;text-align:center;padding:1px 7px;border-radius:999px;background:var(--paper,#F6FBFC)}.pz-clsv:hover{border-color:var(--ink-3,#00657B)}'
    + '.pz-clsv.on{border-color:var(--ink,#14131B);box-shadow:inset 0 0 0 1px var(--ink,#14131B);font-weight:600}'
    + '.pz-clsv-high{background:#F6FBFC;color:#00657B;border-color:#9FDCE9}.pz-clsv-medium{background:#F6FBFC;color:#00657B;border-color:#9FDCE9}.pz-clsv-low{background:#F6FBFC;color:#00657B;border-color:#9FDCE9}'
    + '.pz-clsv-high .pz-clsv-n,.pz-clsv-medium .pz-clsv-n,.pz-clsv-low .pz-clsv-n{background:rgba(246,251,252,.7)}.pz-clsv-high.on{border-color:#00657B;box-shadow:inset 0 0 0 1px #00657B}.pz-clsv-medium.on{border-color:#00657B;box-shadow:inset 0 0 0 1px #00657B}.pz-clsv-low.on{border-color:#00657B;box-shadow:inset 0 0 0 1px #00657B}.pz-why{min-width:260px;max-width:520px}.pz-ev{margin:0 0 4px}.pz-q{display:block;font-style:italic;color:var(--ink-2,#14131B);margin:2px 0}'
    + '.pz-detail td{background:var(--paper,#F6FBFC)}.pz-detail-in{padding:6px 2px}.pz-decide{display:flex;flex-direction:column;gap:6px}.pz-fs-b{border:0;padding:0;margin:0;display:flex;gap:14px;flex-wrap:wrap}.pz-fs-b legend{font-size:10.5px;color:var(--ink-3,#00657B);padding:0;margin-bottom:4px}'
    + '.pz-reason{width:100%;max-width:640px}.pz-alert{color:var(--bad,#936400);font-size:11.5px;margin:6px 0}.pz-ok{color:var(--good,#00657B);font-size:11.5px;margin:6px 0}'
    + '.pz-issue{display:flex;justify-content:space-between;gap:10px;width:100%;background:none;border:0;border-top:1px solid var(--rule,#9FDCE9);padding:7px 2px;font:inherit;font-size:11.5px;color:inherit;cursor:pointer;text-align:left}'
    + '.pz-issue:hover,.pz-issue:focus-visible{color:var(--accent,#00657B)}.pz-issue.on{font-weight:600;color:var(--accent,#00657B)}.pz-issue.none{color:var(--ink-3,#00657B)}'
    + '.pz-steps{margin:4px 0 8px;padding-left:20px;font-size:11.5px}.pz-imp-pick{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end}.pz-file{position:absolute;width:1px;height:1px;opacity:0}'
    + '.pz-drop{display:flex;flex-wrap:wrap;gap:6px;align-items:center;border:2px dashed var(--rule,#9FDCE9);border-radius:10px;padding:14px 16px;cursor:pointer;min-width:min(100%,360px)}.pz-drop.on,.pz-drop:hover{border-color:var(--accent,#00657B)}'
    + '.pz-file:focus-visible+.pz-drop,.pz-drop:focus-within{outline:2px solid var(--accent,#00657B)}.pz-ch{font-size:11px;margin:1px 0}.pz-ch-conflict .pz-badge,.pz-ch-classification .pz-badge{background:#F6FBFC;color:#936400}'
    + '.pz-dsec{border-top:1px solid var(--rule,#9FDCE9);padding:8px 0 4px;margin-top:6px}.pz-dsec h3{font-size:13px;margin:4px 0 6px}.pz-dr-mgr{margin:2px 0 0}.pz-linklist{list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:4px}'
    + '.pz-srccell{font-size:10.5px;max-width:200px;overflow-wrap:anywhere}.pz-more summary{cursor:pointer;font-size:11.5px;margin:6px 0}.pz-tabs-2 .chip{font-size:10.5px;padding:3px 10px;opacity:.9}.pz-tabbar{margin:0 0 10px}.pz-tabbar .pz-tabs{margin:0 0 6px}'
    + '.pz-defs summary{cursor:pointer}.pz-defs{padding:10px 14px}'
    + '@media (max-width:640px){.pz-two{grid-template-columns:1fr}.pz-barrow{grid-template-columns:110px 1fr 40px}.pz-why{min-width:200px}.pz-tile{min-width:calc(50% - 4px)}}';
  css.textContent += ".pz-stepper{display:flex;flex-wrap:wrap;gap:6px 18px;list-style:none;padding:0;margin:8px 0 6px}.pz-stepper li{display:flex;align-items:center;gap:8px;font-size:11.5px;color:var(--ink-3)}.pz-step-n{width:22px;height:22px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--rule);font-size:10.5px;font-weight:600;background:var(--card)}.pz-stepper li.on{color:var(--ink);font-weight:600}.pz-stepper li.on .pz-step-n{background:var(--ink-2);color:var(--card);border-color:var(--ink-2)}.pz-stepper li.done{color:var(--ink-2)}.pz-stepper li.done .pz-step-n{background:color-mix(in srgb,var(--ink-2) 14%,var(--card));border-color:transparent;color:var(--ink)}.pz-drop{padding:20px;gap:14px;flex:1 1 420px;flex-wrap:nowrap;background:color-mix(in srgb,var(--ink-2) 4%,var(--card))}.pz-drop-ic{font-size:25px;color:var(--ink-2);line-height:1}.pz-drop-t{display:flex;flex-direction:column;gap:2px;font-size:12px}.pz-req{margin-top:10px;border-top:1px solid var(--rule);padding-top:8px}.pz-req>summary{cursor:pointer;font-weight:600;font-size:11.5px;color:var(--ink-2)}.pz-req-grid{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:16px;margin-top:10px}.pz-req-ul{margin:4px 0 8px;padding-left:18px;font-size:11.5px;line-height:1.5}.pz-req .pz-table th[scope=row]{background:color-mix(in srgb,var(--ink-2) 6%,var(--card));width:110px;font-size:10.5px}.pz-obar{margin:0 0 12px;padding:12px 14px;border:1px solid var(--rule);border-radius:10px;background:var(--card)}.pz-obar figcaption{font-size:11.5px;margin-bottom:8px}.pz-obar-track{display:flex;height:18px;border-radius:6px;overflow:hidden;background:var(--paper)}.pz-obar-seg{display:block;height:100%;min-width:3px}.pz-obar-key{display:flex;flex-wrap:wrap;gap:6px 16px;list-style:none;padding:0;margin:8px 0 0;font-size:11px}.pz-obar-key i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px;vertical-align:-1px}.pz-attn{border:1px solid color-mix(in srgb,var(--signal,#936400) 35%,var(--card));background:color-mix(in srgb,var(--signal,#936400) 6%,var(--card));border-radius:10px;padding:10px 14px;margin:0 0 12px;color:var(--ink)}.pz-attn ul{margin:6px 0 0;padding-left:18px;font-size:11.5px;line-height:1.6}.pz-attn-neg{color:var(--bad,#936400)}.pz-attn-ok{border-color:var(--rule);background:var(--card);font-size:11.5px}.pz-confirm{font-size:11.5px;margin:10px 0 6px}.pz-map{max-height:340px}.pz-prov{font-size:10px;margin-top:3px;color:var(--ink-3);white-space:nowrap}.pz-prov.human{color:var(--good,#00657B);font-weight:600}.pz-prov.sys{color:var(--signal,#936400)}@media (max-width:640px){.pz-req-grid{grid-template-columns:1fr}.pz-drop{flex-basis:100%}}";   // 16 Dec 2026: Import steps, file needs, outcome chart, attention list; classification provenance
  document.head.appendChild(css);
})();
