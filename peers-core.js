/* Taranis's Peers: shared core (14 Dec 2026). Pure functions, no DOM and no network, used by the console (window.PeersCore),
   the seed / import scripts and the tests (module.exports). Rules from the user's brief:
   - Returns are decimals (0.0412 = +4.12%). null means no figure: shown "n/a", never estimated, interpolated or filled.
   - Matching: wi_id, then an identifier (ISIN, CRD, SFC CE, CIK, MAS UEN, LEI), then normalised manager name + strategy keywords.
     wi_id or identifier with exactly one candidate -> update; name-only or several candidates -> review queue; never auto-merge.
   - Never overwrite a non-null value with null; a differing non-null value keeps the newer dated one and records a conflict.
   Field names live in F: they follow meta.keys of taranis_peers_master.json, so a rename there is a change here only. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.PeersCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Logical name -> field name. PROVISIONAL until meta.keys of the JSON is read; only this map changes then.
  const F = {
    id: 'id', name: 'name', manager: 'manager', src: 'src', bucket: 'bucket', wiGroup: 'wi_grp', style: 'style', vehicle: 'veh',
    geo: 'geo', status: 'status', liquidity: 'liquidity', aumWi: 'aum_wi', aumTms: 'aum_tms', aumTmsLevel: 'aum_tms_level',
    nov: 'nov', sepNov: 'sep_nov', ytd: 'ytd', ytdBasis: 'ytd_basis', y2025: 'r2025', ann3y: 'ann3y', maxDd: 'max_dd',
    identifier: 'identifier', url: 'url', wiId: 'wi_id', wiUrl: 'wi_url', notes: 'notes', asOf: 'as_of'
  };

  const isNum = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  const num = (v) => (isNum(v) ? Number(v) : null);

  // ---- display: null is "n/a", never 0 --------------------------------------------------------------------------------
  function fmtPct(v, digits) {
    const n = num(v); if (n === null) return 'n/a';
    const d = digits === undefined ? 2 : digits, s = (n * 100).toFixed(d);
    return (n > 0 && Number(s) !== 0 ? '+' : '') + s + '%';
  }
  // AUM in millions as stored in the files ("16.6m", "1.2bn").
  function fmtAumM(v) {
    const n = num(v); if (n === null) return 'n/a';
    if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'bn';
    return (n >= 100 ? n.toFixed(0) : n.toFixed(1)) + 'm';
  }
  const text = (v) => (v === null || v === undefined || String(v).trim() === '' ? 'n/a' : String(v));

  // ---- identifiers -----------------------------------------------------------------------------------------------------
  // A cell may hold several identifiers ("ISIN LU2077746936; IAPD CRD 155215"). Labelled values first, then bare ISIN / LEI.
  const ID_LABELS = [
    ['CRD', /\b(?:IAPD\s+)?CRD\s*(?:#|no\.?|:)?\s*(\d{3,8})\b/gi],
    ['SFC_CE', /\bSFC(?:\s+CE)?\s*(?:#|no\.?|:)?\s*([A-Z]{3}\s?\d{3})\b/gi],
    ['CIK', /\bCIK\s*(?:#|no\.?|:)?\s*(\d{4,10})\b/gi],
    ['MAS_UEN', /\b(?:MAS\s+)?UEN\s*(?:#|no\.?|:)?\s*([0-9]{8,9}[A-Z]|[STR]\d{2}[A-Z]{2}\d{4}[A-Z])\b/gi],
    ['LEI', /\bLEI\s*(?:#|no\.?|:)?\s*([A-Z0-9]{20})\b/gi],
    ['ISIN', /\bISIN\s*(?:#|no\.?|:)?\s*([A-Z]{2}[A-Z0-9]{9}\d)\b/gi]
  ];
  const BARE_ISIN = /\b([A-Z]{2}[A-Z0-9]{9}\d)\b/g, BARE_LEI = /\b([A-Z0-9]{18}\d{2})\b/g;
  function parseIdentifiers(cell) {
    if (cell === null || cell === undefined) return [];
    const s = String(cell).toUpperCase(), out = [], seen = new Set();
    const add = (type, value) => { const v = String(value).replace(/\s+/g, ''); const k = type + ':' + v; if (!seen.has(k)) { seen.add(k); out.push({ type, value: v }); } };
    let rest = s;
    for (const [type, re] of ID_LABELS) { re.lastIndex = 0; rest = rest.replace(re, (m, v) => { add(type, v); return ' '; }); }
    let m;
    BARE_ISIN.lastIndex = 0; while ((m = BARE_ISIN.exec(rest))) if (/^[A-Z]{2}/.test(m[1]) && /\d/.test(m[1].slice(2))) add('ISIN', m[1]);
    BARE_LEI.lastIndex = 0; while ((m = BARE_LEI.exec(rest))) if (!seen.has('ISIN:' + m[1])) add('LEI', m[1]);
    return out;
  }
  const idKey = (t) => t.type + ':' + t.value;

  // ---- names ----------------------------------------------------------------------------------------------------------
  const LEGAL = /\b(l\.?l\.?c|l\.?l\.?p|l\.?p|ltd|limited|inc|incorporated|plc|s\.?a|s\.?a\.?r\.?l|ag|gmbh|co|corp|corporation|company|pte|bv|nv|sicav|icav)\b\.?/g;
  function normName(s) {
    if (!s) return '';
    return String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\(.*?\)/g, ' ')
      .replace(/&/g, ' and ').replace(LEGAL, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const STRAT_WORDS = ['tech', 'technology', 'tmt', 'growth', 'long short', 'l s', 'equity', 'ai', 'semis', 'semiconductor', 'internet', 'software', 'global', 'asia', 'europe', 'us', 'crossover', 'value', 'opportunities', 'innovation'];
  function strategyKeywords(s) {
    const n = ' ' + normName(s) + ' ';
    return STRAT_WORDS.filter(w => n.includes(' ' + w + ' ')).sort();
  }

  // ---- matching ---------------------------------------------------------------------------------------------------------
  // index: built once from existing peers. Returns { action: 'update'|'review'|'insert', by, peerId?, candidates }.
  function buildIndex(peers) {
    const byWi = new Map(), byId = new Map(), byName = new Map();
    for (const p of peers) {
      if (p[F.wiId]) byWi.set(String(p[F.wiId]).trim(), p[F.id]);
      for (const t of parseIdentifiers(p[F.identifier])) { const k = idKey(t); if (!byId.has(k)) byId.set(k, new Set()); byId.get(k).add(p[F.id]); }
      const nk = normName(p[F.manager] || p[F.name]);
      if (nk) { if (!byName.has(nk)) byName.set(nk, []); byName.get(nk).push({ id: p[F.id], kw: strategyKeywords(p[F.name]) }); }
    }
    return { byWi, byId, byName };
  }
  function matchPeer(row, index) {
    const wi = row[F.wiId] ? String(row[F.wiId]).trim() : '';
    if (wi && index.byWi.has(wi)) return { action: 'update', by: 'wi_id', peerId: index.byWi.get(wi), candidates: [index.byWi.get(wi)] };
    const hits = new Set();
    for (const t of parseIdentifiers(row[F.identifier])) for (const id of (index.byId.get(idKey(t)) || [])) hits.add(id);
    if (hits.size === 1) { const id = [...hits][0]; return { action: 'update', by: 'identifier', peerId: id, candidates: [id] }; }
    if (hits.size > 1) return { action: 'review', by: 'identifier', reason: 'Identifiers point at ' + hits.size + ' different peers.', candidates: [...hits] };
    const nk = normName(row[F.manager] || row[F.name]);
    const same = nk ? (index.byName.get(nk) || []) : [];
    if (same.length) {
      const kw = strategyKeywords(row[F.name]);
      const close = same.filter(c => !kw.length || !c.kw.length || c.kw.some(w => kw.includes(w)));
      const list = (close.length ? close : same).map(c => c.id);
      return { action: 'review', by: 'name', reason: 'Matched on manager name' + (close.length ? ' and strategy words' : '') + ' only: never merged without a person.', candidates: list };
    }
    return { action: 'insert', by: null, candidates: [] };
  }

  // ---- merging: no null overwrite, conflicts kept --------------------------------------------------------------------
  // dates: { existing, incoming } as ISO strings (the as-of of each side). Returns the patch, conflicts and history entries.
  function mergeValues(existing, incoming, dates) {
    const patch = {}, conflicts = [], history = [];
    const dOld = dates && dates.existing ? String(dates.existing) : '', dNew = dates && dates.incoming ? String(dates.incoming) : '';
    for (const [k, v] of Object.entries(incoming)) {
      if (k === F.id) continue;
      if (v === null || v === undefined || v === '') continue;                         // never overwrite with null
      const old = existing ? existing[k] : undefined;
      if (old === null || old === undefined || old === '') { patch[k] = v; continue; }
      const same = isNum(old) && isNum(v) ? Math.abs(Number(old) - Number(v)) < 1e-9 : String(old) === String(v);
      if (same) continue;
      const incomingNewer = !dOld || (dNew && dNew >= dOld);
      conflicts.push({ field: k, old, new: v, kept: incomingNewer ? 'new' : 'old' });
      if (incomingNewer) { patch[k] = v; history.push({ metric: k, value: old, as_of: dOld || null }); }
      else history.push({ metric: k, value: v, as_of: dNew || null });
    }
    return { patch, conflicts, history };
  }

  // ---- data-quality badges (derived only from fields) ------------------------------------------------------------------
  const DAY = 86400000;
  function badges(p, latestPeriodIso) {
    const out = [], basis = String(p[F.ytdBasis] || ''), notes = String(p[F.notes] || '');
    if (/^firm/i.test(String(p[F.aumTmsLevel] || ''))) out.push('Firm AUM');
    if (/gross/i.test(basis) || /\bGROSS\b/.test(notes)) out.push('Gross');
    let stale = /stale/i.test(basis);
    if (!stale && p[F.asOf] && latestPeriodIso) {
      const a = Date.parse(String(p[F.asOf]).slice(0, 10)), l = Date.parse(String(latestPeriodIso).slice(0, 10));
      if (Number.isFinite(a) && Number.isFinite(l) && l - a > 60 * DAY) stale = true;
    }
    if (stale) out.push('Stale');
    if (/press/i.test(basis)) out.push('Press est.');
    if (/worst\s+month/i.test(notes)) out.push('Worst month');
    if (/conflict/i.test(notes)) out.push('Conflict');
    if (String(p[F.status] || '').toLowerCase() === 'check') out.push('Check');
    return out;
  }

  // ---- links ------------------------------------------------------------------------------------------------------------
  const safeHttp = (u) => { try { const x = new URL(String(u)); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null; } catch (_) { return null; } };
  function links(p) {
    const out = [];
    const src = p[F.url] ? safeHttp(p[F.url]) : null;
    if (src) out.push({ kind: 'source', label: 'Source', href: src });
    if (!src) {
      const crd = parseIdentifiers(p[F.identifier]).find(t => t.type === 'CRD');
      if (crd) out.push({ kind: 'crd', label: 'SEC adviser (CRD ' + crd.value + ')', href: 'https://adviserinfo.sec.gov/firm/summary/' + crd.value });
    }
    const wi = p[F.wiUrl] ? safeHttp(p[F.wiUrl]) : null;
    if (wi) out.push({ kind: 'wi', label: 'With Intelligence', href: wi });
    else if (p[F.wiId]) out.push({ kind: 'wi_id', label: 'WI ID ' + p[F.wiId], copy: String(p[F.wiId]) });   // never a guessed URL
    return out;
  }

  // ---- exposure type, from the profile's exposure text (English and French) ----------------------------------------------
  function exposureTypes(s) {
    const t = String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
    const out = [];
    if (/low net|faible net|net faible|net bas/.test(t)) out.push('low net');
    if (/net long|long net|biais long|long bias|long-biased/.test(t)) out.push('net long');
    if (/market[- ]neutral|neutre/.test(t)) out.push('market-neutral');
    if (/concentr/.test(t)) out.push('concentrated');
    return out;
  }

  // ---- filters <-> URL --------------------------------------------------------------------------------------------------
  const MULTI = ['src', 'bucket', 'grp', 'style', 'veh', 'geo', 'status', 'liq', 'level', 'badge'];
  const RANGE = ['aum', 'nov', 'ytd'];
  const FLAGS = ['hasYtd', 'has3y', 'hasWi'];
  function filtersToQuery(f) {
    const q = new URLSearchParams();
    for (const k of MULTI) if (f[k] && f[k].length) q.set(k, [...f[k]].join(','));
    for (const k of RANGE) { const r = f[k] || {}; if (isNum(r.min) || isNum(r.max)) q.set(k, (isNum(r.min) ? r.min : '') + '..' + (isNum(r.max) ? r.max : '')); }
    for (const k of FLAGS) if (f[k]) q.set(k, '1');
    if (f.q) q.set('q', f.q);
    if (f.tab) q.set('tab', f.tab);
    return q.toString();
  }
  function queryToFilters(qs) {
    const q = new URLSearchParams(qs || ''), f = {};
    for (const k of MULTI) f[k] = q.get(k) ? q.get(k).split(',').filter(Boolean) : [];
    for (const k of RANGE) { const v = q.get(k); if (v && v.includes('..')) { const [a, b] = v.split('..'); f[k] = { min: isNum(a) ? Number(a) : null, max: isNum(b) ? Number(b) : null }; } else f[k] = { min: null, max: null }; }
    for (const k of FLAGS) f[k] = q.get(k) === '1';
    f.q = q.get('q') || ''; f.tab = q.get('tab') || '';
    return f;
  }

  // ---- Excel: serial dates, header mapping, percent scale -------------------------------------------------------------
  function excelSerialToISO(v) {
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if (!isNum(v)) { const s = String(v || '').trim(); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null; }
    const n = Number(v); if (n < 1 || n > 2958465) return null;
    return new Date(Math.round((n - 25569) * DAY)).toISOString().slice(0, 10);
  }
  // header text (any language) -> logical field. First matching pattern wins; unknown headers stay unmapped for the user.
  const HEADER_MAP = [
    ['wiId', /^wi\s*fund\s*id$/], ['name', /^(fund|fonds|name|nom)(\s*\(.*\))?$/], ['manager', /^(manager|manager\s*\/\s*gp|gerant(\s*\/\s*origine)?)$/],
    ['nov', /^nov(ember)?\s*(20\d\d)?\s*%?$/], ['sepNov', /^sep\s*-\s*nov\s*(20\d\d)?\s*%?$/], ['ytd', /^(ytd|perf\.?\s*20\d\d\s*ytd|ytd\s*20\d\d)\s*%?$/],
    ['ytdBasis', /^(ytd\s*basis|precision\s*ytd)$/], ['asOf', /^(ytd as of|perf as of|as of)$/], ['aumWi', /^fund\s*aum(\s*\(m\))?$/],
    ['aumTms', /^aum\s*\((usd\s*mn|md\s*usd)\)$/], ['aumTmsLevel', /^aum\s*level$/], ['aumNote', /^(aum\s*note|precision\s*aum)$/],
    ['bucket', /^bucket$/], ['style', /^style$/], ['vehicle', /^vehicle$/], ['geo', /^(geography|investment\s*region)$/],
    ['identifier', /^(bloomberg ticker\s*\/\s*isin|isin(\s*\/\s*crd)?|identifier)$/], ['liquidity', /^liquidity$/],
    ['y2025', /^(2025|perf\.?\s*2025)\s*%?$/], ['ann3y', /^3y\s*ann\.?\s*%?$/], ['maxDd', /^max\s*dd\s*%?$/],
    ['inception', /^inception(\s*date)?$/], ['domicile', /^domicile$/], ['strategy', /^(strategy|strategie|primary strategy)$/],
    ['exposure', /^(exposure|profil d'exposition)$/], ['worstLoss', /^(worst loss|pire perte connue(\s*\(periode\))?)$/],
    ['universe', /^(universe|univers)$/], ['watch', /^(watch points|points d'attention)$/], ['notes', /^(notes?(\s*perfs)?|perf\s*note)$/], ['url', /^(source\s*url|url)$/]
  ];
  // Money columns carry their unit in the header: "AUM (USD mn)" is millions, "AUM (Md USD)" (milliards) is billions.
  // Peers store AUM in millions, so a billions column is multiplied by 1000; the preview shows it before anything is written.
  function headerUnit(t) {
    if (/\b(md|mrd|bn|billions?|milliards?)\b/.test(t)) return { unit: 'bn', toMillions: 1000 };
    if (/\b(mn|mio|m|millions?)\b/.test(t)) return { unit: 'm', toMillions: 1 };
    return null;
  }
  const fold = (h) => String(h || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[’]/g, "'").replace(/\s+/g, ' ').trim();
  function detectMapping(headers) {
    const map = {}, units = {}, used = new Set();
    headers.forEach((h, i) => {
      const t = fold(h);
      for (const [field, re] of HEADER_MAP) if (!used.has(field) && re.test(t)) {
        map[i] = field; used.add(field);
        if (/^aum/.test(field)) { const u = headerUnit(t); if (u) units[i] = u; }
        break;
      }
    });
    return { map, units, unmapped: headers.map((h, i) => (map[i] === undefined && String(h || '').trim() ? { col: i, header: String(h) } : null)).filter(Boolean) };
  }
  // A return column whose numbers look like whole percents (4.12 for 4.12%) needs the user's say before dividing by 100.
  function percentScale(values) {
    const ns = values.filter(isNum).map(Number);
    if (!ns.length) return 'empty';
    const big = ns.filter(n => Math.abs(n) > 1.5).length;
    return big === 0 ? 'decimal' : big === ns.length ? 'percent' : 'mixed';
  }

  // ---- charts helpers: nulls are dropped and counted, never plotted as 0 ------------------------------------------------
  function plottable(rows, ...keys) {
    const kept = [], dropped = [];
    for (const r of rows) (keys.every(k => isNum(r[k])) ? kept : dropped).push(r);
    return { kept, dropped: dropped.length };
  }
  function median(values) {
    const ns = values.filter(isNum).map(Number).sort((a, b) => a - b);
    if (!ns.length) return null;
    const m = ns.length >> 1;
    return ns.length % 2 ? ns[m] : (ns[m - 1] + ns[m]) / 2;
  }

  return { F, isNum, num, fmtPct, fmtAumM, text, parseIdentifiers, normName, strategyKeywords, buildIndex, matchPeer, mergeValues,
    badges, links, exposureTypes, filtersToQuery, queryToFilters, excelSerialToISO, detectMapping, percentScale, plottable, median };
});
