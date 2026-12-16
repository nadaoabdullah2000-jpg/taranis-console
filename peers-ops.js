/* Taranis's Peers: operations (15 Dec 2026). Pure functions behind the Overview, Data quality and Import tabs of the Peers page
   (peers-admin.js): what is filled and what is missing, the data-quality issues of a fund, and the plan of an Excel import (column
   mapping, monthly-return columns, units, matching with the stored funds, duplicates and a field-by-field diff). Nothing here
   writes: the import's preview and write go through public.peers_console_import (schema-50), which applies the same rules
   (blanks filled, a differing value is a listed conflict, a name-only match goes to the review queue).
   UMD: window.PeersOps in the browser, module.exports under Node (tests/peers-ops.test.mjs). Needs peers-core.js. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./peers-core.js'));
  else root.PeersOps = factory(root.PeersCore);
})(typeof self !== 'undefined' ? self : this, function (P) {
  'use strict';
  const blank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const hasAum = (p) => P.isNum(p.aum_wi) || P.isNum(p.aum_tms) || P.isNum(p.strategy_aum_wi);
  const aumDated = (p) => (P.isNum(p.aum_tms) && ISO.test(String(p.aum_as_of || ''))) || ((P.isNum(p.aum_wi) || P.isNum(p.strategy_aum_wi)) && ISO.test(String(p.aum_wi_as_of || '')));

  // ---- coverage: how many funds have each piece of information -----------------------------------------------------------
  const COVERAGE = [
    ['bucket', 'TMS bucket', 'Classification'], ['style', 'Style', 'Profile'], ['veh', 'Vehicle', 'Profile'], ['liquidity', 'Liquidity', 'Profile'],
    ['aum', 'AuM', 'Size', hasAum], ['aum_date', 'AuM with its date', 'Size', aumDated],
    ['nov', 'November return', 'Performance'], ['sep_nov', 'Sep–Nov return', 'Performance'], ['ytd', 'YTD return', 'Performance'],
    ['ytd_date', 'YTD with a YYYY-MM-DD date', 'Performance', (p) => P.isNum(p.ytd) && ISO.test(String(p.ytd_as_of || ''))],
    ['ytd_basis', 'YTD with its basis', 'Performance', (p) => P.isNum(p.ytd) && !blank(p.ytd_basis)],
    ['r2025', '2025 return', 'Performance'], ['ann3y', '3Y annualised', 'Performance'], ['max_dd', 'Max drawdown', 'Performance'],
    ['wi_url', 'With Intelligence link', 'Links'], ['iconn_url', 'iConnections link', 'Links'], ['website_url', 'Website', 'Links'],
    ['linkedin_url', 'LinkedIn page', 'Links'], ['data_quality', 'Data-quality class', 'Sources']
  ];
  function coverage(peers) {
    const n = peers.length;
    return COVERAGE.map(([key, label, group, fn]) => {
      const filled = peers.filter(p => (fn ? fn(p) : !blank(p[key]))).length;
      return { key, label, group, filled, missing: n - filled, of: n, share: n ? filled / n : null };
    });
  }

  // ---- data-quality issues of one fund -------------------------------------------------------------------------------------
  // ctx: { links: Map(url -> link check row), suggestions: Map(peer id -> open Grok Bot suggestion) }
  const ISSUES = [
    { key: 'bucket_check', label: 'Classification to check', group: 'Classification', hint: 'The bucket contradicts the fund\'s own style or strategy text.' },
    { key: 'unclassified', label: 'Not classified', group: 'Classification', hint: 'No TMS bucket yet.' },
    { key: 'grok_review', label: 'Grok Bot suggestion to review', group: 'Classification', hint: 'Grok Bot answered: a person approves or rejects.' },
    { key: 'aum_missing', label: 'No AuM', group: 'Size', hint: 'Neither a With Intelligence nor a TMS AuM figure.' },
    { key: 'aum_no_date', label: 'AuM without its date', group: 'Size', hint: 'An AuM figure with no reporting date (aum_wi_as_of / aum_as_of).' },
    { key: 'perf_bad_date', label: 'Performance date not YYYY-MM-DD', group: 'Performance', hint: 'For example "Nov 2026": a person picks the exact date.' },
    { key: 'perf_no_source', label: 'Performance without a source', group: 'Performance', hint: 'A return with no source link or name, or a YTD without its basis.' },
    { key: 'perf_no_date', label: 'Performance without a date', group: 'Performance', hint: 'A return with no reporting date.' },
    { key: 'perf_missing', label: 'No return at all', group: 'Performance', hint: 'No November, Sep–Nov or YTD figure.' },
    { key: 'profile_missing', label: 'Style, vehicle or liquidity missing', group: 'Profile', hint: 'Part of the record standard.' },
    { key: 'invalid', label: 'Value outside the standard', group: 'Profile', hint: 'A value the record standard does not accept.' },
    { key: 'link_broken', label: 'Broken or moved link', group: 'Links', hint: 'Found by the last link check.' },
    { key: 'no_links', label: 'No profile or website link', group: 'Links', hint: 'No With Intelligence, iConnections, website or LinkedIn link.' },
    { key: 'review', label: 'Flagged for review', group: 'Review', hint: 'Status "check" or a recorded conflict between sources.' }
  ];
  const ISSUE = Object.fromEntries(ISSUES.map(i => [i.key, i]));
  function issuesOf(p, ctx) {
    ctx = ctx || {};
    const out = [], add = (key, detail) => out.push({ key, label: ISSUE[key].label, detail: detail || null });
    const bc = P.bucketCheck(p);
    if (bc.status === 'check' && !(p.field_sources && p.field_sources.bucket && p.field_sources.bucket.decided_by)) add('bucket_check', bc.reason + (bc.suggest ? ' The definitions point to ' + bc.suggest + '.' : ''));
    if (!p.bucket) add('unclassified');
    const sug = ctx.suggestions && ctx.suggestions.get(p.id);
    if (sug && (sug.status === 'suggested' || sug.status === 'uncertain')) add('grok_review', sug.status === 'uncertain' ? 'Grok Bot was not sure: ' + (sug.missing || sug.reasoning || 'no source') : 'Grok Bot suggests ' + sug.bucket + '.');
    const chk = P.checkPeer(p);
    if (!hasAum(p)) add('aum_missing');
    else if (!aumDated(p)) add('aum_no_date');
    const badDates = chk.problems.filter(x => ['as_of', 'aum_wi_as_of', 'aum_as_of', 'inception', 'last_reviewed'].includes(x.field)).map(x => x.field + ' "' + x.value + '"')
      .concat(chk.gaps.filter(g => g.field === 'ytd_as_of').map(g => 'ytd_as_of "' + g.value + '"'));
    if (badDates.length) add('perf_bad_date', badDates.join(', '));
    const noSrc = chk.gaps.filter(g => g.reason === 'No source.' && P.PERF.includes(g.field)).map(g => g.field);
    if (chk.gaps.some(g => g.field === 'ytd_basis')) noSrc.push('ytd basis');
    if (noSrc.length) add('perf_no_source', noSrc.join(', '));
    const noDate = chk.gaps.filter(g => g.reason === 'No reporting date.' && P.PERF.includes(g.field)).map(g => g.field);
    if (noDate.length) add('perf_no_date', noDate.join(', '));
    if (!['nov', 'sep_nov', 'ytd'].some(k => P.isNum(p[k]))) add('perf_missing');
    const prof = ['style', 'veh', 'liquidity'].filter(k => blank(p[k]));
    if (prof.length) add('profile_missing', prof.join(', '));
    const inv = chk.problems.filter(x => !/date|as_of|inception|last_reviewed/.test(x.field));
    if (inv.length) add('invalid', inv.map(x => x.field + ': ' + x.reason).join(' '));
    if (ctx.links) {
      const bad = ['url', 'wi_url', 'iconn_url', 'website_url', 'linkedin_url'].map(k => p[k]).filter(Boolean)
        .map(u => ctx.links.get(String(u).trim())).filter(c => c && (c.status === 'broken' || c.status === 'redirected'));
      if (bad.length) add('link_broken', bad.map(c => c.status + ': ' + c.url).join(' · '));
    }
    if (['wi_url', 'iconn_url', 'website_url', 'linkedin_url'].every(k => blank(p[k]))) add('no_links');
    if (String(p.status || '').toLowerCase() === 'check' || /\bConflict \d{4}-\d{2}-\d{2}/.test(String(p.notes || ''))) add('review');
    return out;
  }

  // ---- import: columns -----------------------------------------------------------------------------------------------------
  // header (folded) -> peers column. The standard's own column names are accepted as they are (aum_wi, ytd_as_of, ...), and so
  // are the console's export labels and the seed file's headers (peers-core HEADER_MAP, through detectMapping).
  const fold = (h) => String(h == null ? '' : h).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[’]/g, "'").replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
  const COLUMNS = ['id', 'name', 'manager', 'wi_id', 'wi_url', 'as_of', 'style', 'bucket', 'veh', 'geo', 'location', 'domicile', 'liquidity',
    'aum_wi', 'aum_wi_as_of', 'aum_wi_level', 'strategy_aum_wi', 'aum_tms', 'aum_as_of', 'aum_tms_level', 'aum_tms_note', 'nov', 'sep_nov', 'ytd', 'ytd_basis', 'ytd_as_of',
    'r2025', 'ann3y', 'max_dd', 'since_inception', 'return_1y', 'vol_ann', 'inception', 'identifier', 'url', 'source_name', 'data_quality', 'iconn_url', 'iconn_comment',
    'website_url', 'linkedin_url', 'strategy_blurb', 'strategy_primary', 'strategy_secondary', 'peer_model', 'notes', 'status', 'wi_grp', 'industries', 'gross_net'];
  const EXTRA = [
    ['name', /^(fund|fund name|fonds|name|nom)$/], ['manager', /^(manager|firm|management company|gerant)$/], ['bucket', /^(tms bucket|bucket|classification|similarity)$/],
    ['wi_grp', /^wi group$/], ['aum_wi', /^(wi aum|aum wi|fund aum)(\s*\(.*\))?$/], ['strategy_aum_wi', /^(strategy aum|strategy aum wi)(\s*\(.*\))?$/],
    ['aum_tms', /^(aum|tms aum|aum tms|aum \(m\))(\s*\((usd\s*)?(m|mn|bn|md|mrd|millions?|billions?)(\s*usd)?\))?$/], ['veh', /^(vehicle|vehicule|veh)$/], ['geo', /^(geography|geo|region)$/], ['sep_nov', /^sep\s*-\s*nov(ember)?(\s*20\d\d)?\s*%?$/],
    ['r2025', /^(2025|r2025|full year 2025|fy ?2025|2025 return)\s*%?$/], ['ann3y', /^(3y ann\.?|3y annualised|3y annualized|3 year annualised)\s*%?$/],
    ['max_dd', /^(max dd|max drawdown|maximum drawdown)\s*%?$/], ['wi_url', /^(wi link|wi url|with intelligence (link|url|profile))$/], ['url', /^(source link|source url|url)$/],
    ['source_name', /^(source|source name)$/], ['iconn_url', /^(iconnections( link| url| profile)?)$/], ['iconn_comment', /^(iconnections comment|grok iconnections comment)$/],
    ['website_url', /^(website|web site|official website)$/], ['linkedin_url', /^(linkedin( page| url)?)$/], ['data_quality', /^(data quality|quality)$/],
    ['aum_wi_as_of', /^(wi aum as of|aum wi as of|fund aum as of)$/], ['aum_as_of', /^(aum as of|aum date|tms aum as of)$/], ['ytd_as_of', /^(ytd as of|ytd date)$/],
    ['as_of', /^(as of|figures as of|perf as of)$/], ['strategy_blurb', /^(strategy|strategy description|strategie)$/], ['identifier', /^(identifier|isin|crd|ticker)$/],
    ['liquidity', /^liquidity$/], ['style', /^style$/], ['notes', /^notes?$/], ['ytd', /^ytd(\s*20\d\d)?\s*%?$/], ['nov', /^nov(ember)?(\s*20\d\d)?\s*%?$/],
    // v3: a person's written reason that a row is a different fund from a stored one it resembles (never sent to the database)
    ['different_fund', /^(different fund|different fund reason|not the same fund|not a duplicate)$/]
  ];
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
    janv: 1, fev: 2, fevr: 2, mars: 3, avr: 4, mai: 5, juin: 6, juil: 7, aout: 8, déc: 12 };
  // A month column: "2026-01", "2026/01", "Jan 2026", "Jan-26", "January 2026", or a date / Excel date in the header row.
  function monthOf(h) {
    if (typeof h === 'number' && h > 30000 && h < 80000) { const d = P.excelSerialToISO(h); return d ? d.slice(0, 7) : null; }
    const t = fold(h).replace(/\s*(return|perf|performance|%)\s*$/g, '').trim();
    let m = /^(20\d\d)[-/.](0?[1-9]|1[0-2])(?:[-/.]\d{1,2})?$/.exec(t);
    if (m) return m[1] + '-' + String(m[2]).padStart(2, '0');
    m = /^([a-z]{3,9})\.?[\s'-]*(20\d\d|\d\d)$/.exec(t);
    if (m) { const k = m[1].slice(0, 4) in MON ? m[1].slice(0, 4) : m[1].slice(0, 3); const mm = MON[k] || MON[m[1]];
      if (mm) return (m[2].length === 2 ? '20' + m[2] : m[2]) + '-' + String(mm).padStart(2, '0'); }
    return null;
  }
  function mapColumns(headers) {
    const det = P.detectMapping(headers.map(h => (typeof h === 'number' ? String(h) : h)));
    const used = new Set(), out = [];
    headers.forEach((h, i) => {
      const t = fold(h);
      let field = null, kind = 'ignored', unit = null, note = null;
      const month = monthOf(h);
      if (!t) { out.push({ col: i, header: '', field: null, kind: 'empty' }); return; }
      if (COLUMNS.includes(t.replace(/ /g, '_'))) field = t.replace(/ /g, '_');
      if (!field) for (const [f, re] of EXTRA) if (re.test(t)) { field = f; break; }
      if (!field && det.map[i]) field = P.F[det.map[i]] || null;
      if (field && month) field = null;                                   // "Nov 2026" with a year is a month column, not the Nov field
      if (/^nov(ember)?$/.test(t)) field = 'nov';
      if (field && used.has(field)) { note = 'Second "' + field + '" column: ignored.'; field = null; }
      if (field) { used.add(field); kind = 'field'; if (/^aum|^strategy_aum/.test(field) && !/_as_of|_level|_note/.test(field)) { const u = /\b(md|mrd|bn|billions?|milliards?)\b/.test(t) ? 1000 : 1; unit = u; } }
      else if (month) { kind = 'month'; field = month; }
      out.push({ col: i, header: String(h), field, kind, unit, note });
    });
    return out;
  }
  // "1.2%" -> 0.012; "-3,5 %" -> -0.035; numbers as they are; "" / "n/a" / "-" -> null (missing, never 0)
  function readNumber(v) {
    if (v === null || v === undefined) return { value: null };
    if (typeof v === 'number') return Number.isFinite(v) ? { value: v } : { value: null, bad: true };
    const s = String(v).trim().replace(/^\((.*)\)$/, '-$1');
    if (!s || /^(n\/?a|na|-|—|–|none|null|nd)$/i.test(s)) return { value: null };
    const pctSign = /%\s*$/.test(s);
    let t = s.replace(/[%$€£\s]/g, '');
    let mult = 1;
    const unit = /(bn|b|mn|m|k)$/i.exec(t);
    if (unit) { mult = { bn: 1000, b: 1000, mn: 1, m: 1, k: 0.001 }[unit[1].toLowerCase()]; t = t.slice(0, -unit[1].length); }
    if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
    else if (/^-?\d+,\d+$/.test(t)) t = t.replace(',', '.');
    const n = Number(t);
    if (!Number.isFinite(n)) return { value: null, bad: true };
    return { value: pctSign ? n / 100 : n * mult, percentSign: pctSign, unitMult: unit ? mult : null };
  }
  const RETURN_FIELDS = new Set(P.PERF.concat(['vol_ann']));
  const MONEY_FIELDS = new Set(P.MONEY);
  const DATE_FIELDS = new Set(['as_of', 'aum_wi_as_of', 'aum_as_of', 'inception', 'last_reviewed']);

  // v3: one sentence per duplicate-check hit (the same wording as the Match review cards)
  function guardWhy(h, ix) {
    const p = (ix && ix.byId && ix.byId.get(h.peerId)) || {}, f = (p.name || h.peerId) + ' (' + h.peerId + ')';
    const copies = h.copies && h.copies.length ? ' It is also stored as ' + h.copies.join(', ') + ', a numbered copy.' : '';
    const t = { isin: 'ISIN ' + h.value + ' already belongs to ' + f + '.', share_class: 'With Intelligence ID ' + h.value + ' is a share class of ' + f + '.',
      name: 'The name is the same as the stored fund ' + f + '.', wi_id: 'With Intelligence ID ' + h.value + ' is already ' + f + '\'s WI ID.',
      legal_name: 'Its name only names the manager (a legal-fund name), and this manager has one stored fund: ' + f + '.',
      similar: 'The name is close to the stored fund ' + f + ', with a compatible manager and vehicle.' }[h.rule] || ('It matches ' + f + ' (' + h.rule + ').');
    return t + copies;
  }
  // ---- import: the plan ----------------------------------------------------------------------------------------------------
  // rows: arrays of cell values (the header row included); headerIndex: which row holds the headers; peers: the stored funds.
  // Returns everything the preview shows; buildPayload turns it into what peers_console_import receives.
  function importPlan(rows, headerIndex, peers, opts) {
    opts = opts || {};
    const headers = (rows[headerIndex] || []).map(c => (c === null || c === undefined ? '' : c));
    const mapping = mapColumns(headers);
    const errors = [];
    if (!mapping.some(m => m.field === 'name')) errors.push('No fund-name column found (a header such as "Fund" or "name").');
    const data = rows.slice(headerIndex + 1).filter(r => r && r.some(c => !blank(c)));
    // a return column with whole percents (4.12 for 4.12%) is read as percents; a mixed column is not guessed
    const scale = {};
    for (const m of mapping) if (m.kind === 'month' || (m.kind === 'field' && RETURN_FIELDS.has(m.field))) {
      const vals = data.map(r => readNumber(r[m.col])).filter(x => x.value !== null && !x.percentSign).map(x => x.value);
      let auto = P.percentScale(vals); const chosen = opts.scale && opts.scale[m.col];
      // a month above +-50% read as decimals is not believable: ask rather than store a 100% month
      if (auto === 'decimal' && m.kind === 'month' && vals.some(v => Math.abs(v) > 0.5)) auto = 'mixed';
      const s = chosen || auto; scale[m.col] = s; m.scale = s; m.autoScale = auto;
      if (s === 'percent') m.note = 'Read as whole percents (4.1 = 4.1%): divided by 100.' + (chosen ? ' (your choice)' : '');
      if (s === 'decimal' && chosen) m.note = 'Read as decimals (0.041 = 4.1%). (your choice)';
      if (s === 'mixed') { m.note = 'Mixes decimals and whole percents: choose how to read this column. Not imported until then.'; errors.push('Column "' + m.header + '" mixes decimals and whole percents: choose how to read it.'); }
    }
    const byId = new Map(peers.map(p => [p.id, p])), index = P.buildIndex(peers);
    // v3: the Match review duplicate index (share classes' WI IDs, stored ISINs, known-different pairs: from opts when given)
    const gix = opts.dupIndex || P.dupIndex(peers, opts.classes || [], opts.isins || [], opts.distinct || null);
    const byName = new Map();
    for (const p of peers) { const k = P.normName(p.name); if (!k) continue; if (!byName.has(k)) byName.set(k, []); byName.get(k).push(p); }
    const seen = new Map(), seenName = new Map(), targeted = new Map(), records = [];
    data.forEach((r, i) => {
      const rowNo = headerIndex + 2 + i, rec = { row: rowNo, data: {}, monthly: [], problems: [], notes: [] };
      for (const m of mapping) {
        const cell = r[m.col];
        if (m.kind === 'month') {
          const x = readNumber(cell); if (x.value === null) { if (x.bad) rec.problems.push({ field: m.header, reason: 'Not a number: "' + cell + '".' }); continue; }
          if (!x.percentSign && scale[m.col] === 'mixed') continue;
          let v = x.value; if (!x.percentSign && scale[m.col] === 'percent') v = v / 100;
          if (Math.abs(v) > 1.5) { rec.problems.push({ field: m.header, reason: 'Return above 150%: not imported.' }); continue; }
          rec.monthly.push({ period: m.field, value: Math.round(v * 1e8) / 1e8 }); continue;
        }
        if (m.kind !== 'field' || blank(cell)) continue;
        const f = m.field;
        if (RETURN_FIELDS.has(f) || MONEY_FIELDS.has(f) || f === 'wi_grp') {
          const x = readNumber(cell); if (x.value === null) { if (x.bad) rec.problems.push({ field: f, reason: 'Not a number: "' + cell + '".' }); continue; }
          if (RETURN_FIELDS.has(f) && !x.percentSign && scale[m.col] === 'mixed') continue;
          let v = x.value;
          if (RETURN_FIELDS.has(f) && !x.percentSign && scale[m.col] === 'percent') v = v / 100;
          if (RETURN_FIELDS.has(f) && Math.abs(v) > 10) { rec.problems.push({ field: f, reason: 'Looks like a percent above 1000%: not imported.' }); continue; }
          if (MONEY_FIELDS.has(f) && m.unit && !x.unitMult) v = v * m.unit;
          rec.data[f] = f === 'wi_grp' ? String(cell).trim() : Math.round(v * 1e8) / 1e8;
        } else if (DATE_FIELDS.has(f)) {
          const d = P.excelSerialToISO(cell);
          if (d) rec.data[f] = d; else rec.problems.push({ field: f, value: cell, reason: 'Dates are YYYY-MM-DD.' });
        } else if (f === 'ytd_as_of') {
          const d = typeof cell === 'number' ? P.excelSerialToISO(cell) : String(cell).trim(); rec.data[f] = d;
        } else rec.data[f] = typeof cell === 'string' ? cell.trim() : String(cell);
      }
      // v3: the "Different fund" column is the person's reason, not a field of the fund: kept on the record, not sent
      const differentFund = rec.data.different_fund ? String(rec.data.different_fund).trim() : '';
      delete rec.data.different_fund;
      if (differentFund) rec.differentFund = differentFund;
      const std = P.standardize(rec.data);
      rec.data = Object.fromEntries(Object.entries(std.row).filter(([, v]) => v !== null && v !== undefined));
      const chk = P.checkPeer(rec.data);
      // a value the standard refuses is not sent (the database would ignore it): it is listed instead
      for (const x of chk.problems) { if (!rec.problems.some(y => y.field === x.field)) rec.problems.push(x); if (x.field !== 'name') delete rec.data[x.field]; }
      rec.gaps = chk.gaps;
      // Taranis's own row: only its monthly returns are taken
      rec.taranis = /^taranis\b/i.test(String(rec.data.name || '').trim());
      if (rec.taranis) { rec.match = { action: 'taranis' }; records.push(rec); return; }
      if (blank(rec.data.name)) { rec.problems.push({ field: 'name', reason: 'No fund name: row not imported.' }); rec.match = { action: 'skip' }; records.push(rec); return; }
      // duplicates inside the file (16 Dec 2026): the same WI id, id or identifier, or the same fund name with the same manager
      // (a row without a manager matches the name with any manager). The first row is kept; the others are listed, not imported.
      const nn = P.normName(rec.data.name), nm = P.normName(rec.data.manager);
      const keys = [rec.data.wi_id && 'wi:' + String(rec.data.wi_id).trim(), rec.data.id && 'id:' + String(rec.data.id).trim(),
        rec.data.identifier && 'ident:' + String(rec.data.identifier).replace(/\s+/g, '').toUpperCase()].filter(Boolean);
      let dupOf = null, dupWhy = null;
      for (const k of keys) if (seen.has(k)) { dupOf = seen.get(k); dupWhy = k.startsWith('ident') ? 'same identifier' : 'same With Intelligence id'; break; }
      if (!dupOf && nn) { const hit = (seenName.get(nn) || []).find(x => !nm || !x.m || x.m === nm); if (hit) { dupOf = hit.row; dupWhy = 'same fund name' + (nm && hit.m ? ' and manager' : ''); } }
      if (dupOf) { rec.duplicateOf = dupOf; rec.match = { action: 'duplicate', reason: 'Same fund as row ' + dupOf + ' (' + dupWhy + '): not imported.' }; records.push(rec); return; }
      for (const k of keys) seen.set(k, rowNo);
      if (nn) { if (!seenName.has(nn)) seenName.set(nn, []); seenName.get(nn).push({ m: nm, row: rowNo }); }
      // 16 Dec 2026: a new id that is a numbered copy of a stored id (<id>-2, ...; wi-<n> excluded) is refused: it would store the
      // fund twice under an artificial id. The row is listed, not imported; a person matches it (or the sender gives it a real id).
      const copyOf = rec.data.id && !byId.has(rec.data.id) ? P.suffixCopyOf(rec.data.id, byId) : null;
      if (copyOf) { rec.match = { action: 'duplicate', copyOf, reason: 'Its id ' + rec.data.id + ' is a numbered copy of the stored fund ' + copyOf + ': not imported. If it is that fund, use id ' + copyOf + '; if it is a different fund, give it its own id.' }; records.push(rec); return; }
      // matching: id, then the server's rules (wi_id, identifier), then the exact fund name
      let match = null;
      if (rec.data.id && byId.has(rec.data.id)) match = { action: 'update', by: 'id', peerId: rec.data.id };
      if (!match) { const m = P.matchPeer(rec.data, index); if (m.action === 'update') match = m; else if (m.action === 'review' && m.by === 'identifier') match = m; }
      if (!match) {
        const same = (byName.get(P.normName(rec.data.name)) || []).filter(p => blank(rec.data.manager) || blank(p.manager) || P.normName(p.manager) === P.normName(rec.data.manager));
        if (same.length === 1) match = { action: 'update', by: 'fund name', peerId: same[0].id };
        else if (same.length > 1) match = { action: 'review', by: 'fund name', reason: same.length + ' stored funds have this name.', candidates: same.map(p => p.id) };
      }
      if (!match) { const m = P.matchPeer(rec.data, index); match = m.action === 'review' ? m : { action: 'insert' }; }
      // two rows of the file that land on the same stored fund: the first updates it, the next is a duplicate
      if (match.action === 'update' && match.peerId) {
        if (targeted.has(match.peerId)) { rec.duplicateOf = targeted.get(match.peerId); rec.match = { action: 'duplicate', reason: 'Matches the same stored fund as row ' + rec.duplicateOf + ': not imported.' }; records.push(rec); return; }
        targeted.set(match.peerId, rowNo);
      }
      rec.match = match;
      // v3 (16 Dec 2026): the Match review duplicate check also runs on every NEW fund of the file, against the stored funds.
      //   blocked (an active fund's ISIN, from peer_identifiers): not imported ('duplicate').
      //   to check (a share class's WI ID, the same or a similar name, a legal-fund name of a one-fund manager): held, not sent,
      //   unless the row carries a written reason in a "Different fund" column (then imported as new, the reason listed).
      //   The display-only hint (possibly the same fund) is listed and changes nothing.
      if (match.action === 'insert') {
        const g = P.dupCheck(rec.data, gix);
        rec.guard = g;
        rec.related = P.relatedForIncoming(rec.data, gix, g.hits, undefined, opts.notSame);
        const why = (h) => guardWhy(h, gix);
        if (g.outcome === 'blocked') {
          rec.match = match = { action: 'duplicate', guard: 'blocked', storedId: g.hits[0].peerId, reason: why(g.hits[0]) + ' Not imported: the fund is already stored.' };
        } else if (g.outcome === 'review') {
          if (P.overrideReasonOk(rec.differentFund)) rec.notes.push('Marked a different fund in the file ("' + rec.differentFund + '"), although ' + g.hits.map(why).join(' ') + ' Imported as a new fund.');
          else rec.match = match = { action: 'held', guard: 'review', storedId: g.hits[0].peerId, candidates: g.hits.map(h => h.peerId),
            reason: 'May already be stored: ' + why(g.hits[0]) + (g.hits.length > 1 ? ' (' + (g.hits.length - 1) + ' more possible match' + (g.hits.length === 2 ? '' : 'es') + ')' : '')
              + ' Not imported. Same fund: put that fund\'s id or WI ID in the row and import again (the row then updates it). A different fund: write why in a "Different fund" column (a short sentence) and import again.' };
        }
        for (const x of rec.related) rec.notes.push('Hint (display only): possibly the same fund as ' + ((byId.get(x.peerId) || {}).name || x.peerId) + ' (' + x.peerId + '), '
          + (x.kind === 'tms_tms' ? 'two TMS strategy records of the same manager' : 'same manager, TMS strategy record vs With Intelligence legal fund') + '. Needs evidence before any merge.');
      }
      if (match.action === 'update') {
        const cur = byId.get(match.peerId) || {};
        rec.changes = [];
        for (const [k, v] of Object.entries(rec.data)) {
          if (k === 'id' || k === 'name') continue;
          const old = cur[k];
          if (blank(old)) rec.changes.push({ field: k, kind: 'fill', old: null, value: v });
          else if (P.isNum(old) && P.isNum(v) ? Math.abs(Number(old) - Number(v)) < 1e-9 : String(old) === String(v)) continue;
          else rec.changes.push({ field: k, kind: k === 'bucket' ? 'classification' : 'conflict', old, value: v });
        }
        const hist = (opts.history && opts.history.get(match.peerId)) || new Map();
        rec.monthlyDiff = rec.monthly.map(m => { const s = hist.get(m.period); return { ...m, kind: !P.isNum(s) ? 'add' : Math.abs(s - m.value) < 1e-9 ? 'same' : 'conflict', stored: P.isNum(s) ? s : null }; });
      } else if (rec.monthly.length && match.action === 'insert') rec.notes.push('Monthly returns of a new fund are stored by a second import of this file, once the fund exists.');
      records.push(rec);
    });
    const cnt = (f) => records.filter(f).length;
    const tar = records.find(r => r.taranis);
    const summary = {
      rows: records.length, new: cnt(r => r.match.action === 'insert'), existing: cnt(r => r.match.action === 'update'), review: cnt(r => r.match.action === 'review'),
      held: cnt(r => r.match.action === 'held'), hints: cnt(r => (r.related || []).length > 0),
      duplicates: cnt(r => r.match.action === 'duplicate'), skipped: cnt(r => r.match.action === 'skip'),
      changed: cnt(r => (r.changes || []).some(c => c.kind !== 'fill')), filled: cnt(r => (r.changes || []).some(c => c.kind === 'fill')),
      unchanged: cnt(r => r.match.action === 'update' && !(r.changes || []).length && !(r.monthlyDiff || []).some(m => m.kind !== 'same')),
      withProblems: cnt(r => r.problems.length > 0), withGaps: cnt(r => (r.gaps || []).length > 0),
      classificationChanges: cnt(r => (r.changes || []).some(c => c.kind === 'classification')),
      months: records.reduce((a, r) => a + (r.match.action === 'update' ? r.monthly.length : 0), 0), taranisMonths: tar ? tar.monthly.length : 0
    };
    return { headers, headerIndex, mapping, records, summary, errors };
  }
  // The header row: the first of the first 10 rows that has a fund-name header.
  function findHeaderRow(rows) {
    for (let i = 0; i < Math.min(10, rows.length); i++) if (mapColumns((rows[i] || []).map(c => (c == null ? '' : c))).some(m => m.field === 'name')) return i;
    return 0;
  }
  // opts: { runName, fileName, asOf (YYYY-MM-DD or null), period (Taranis benchmark period), basis }
  function buildPayload(plan, opts) {
    const peers = [], monthly = [];
    for (const r of plan.records) {
      if (r.match.action === 'insert' || r.match.action === 'review') peers.push(r.data);
      if (r.match.action === 'update') {
        peers.push(Object.assign({}, r.data, { id: r.match.peerId }));
        for (const m of r.monthly) monthly.push({ peer_id: r.match.peerId, period: m.period, value: m.value, basis: 'Excel import' + (opts.fileName ? ' (' + opts.fileName + ')' : '') });
      }
    }
    const p = { run_name: opts.runName, file_name: opts.fileName || null, as_of: opts.asOf || null, peers, monthly };
    const tar = plan.records.find(r => r.taranis);
    if (tar && tar.monthly.length) {
      const last = tar.monthly.map(m => m.period).sort().pop();
      p.benchmark = { period: opts.period || last, monthly: Object.fromEntries(tar.monthly.map(m => [m.period, m.value])), monthly_basis: opts.basis || ('Excel import' + (opts.fileName ? ' (' + opts.fileName + ')' : '')) };
    }
    return p;
  }

  return { COVERAGE, coverage, ISSUES, issuesOf, mapColumns, monthOf, readNumber, importPlan, findHeaderRow, buildPayload };
});
