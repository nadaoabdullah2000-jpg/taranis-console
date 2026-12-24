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
    const d = digits === undefined ? 2 : digits, t = (n * 100).toFixed(d), s = Number(t) === 0 ? t.replace('-', '') : t;   // a value that rounds to zero carries no sign
    return (n > 0 && Number(s) !== 0 ? '+' : '') + s + '%';
  }
  // AUM in millions as stored in the files ("21.4m", "1.2bn").
  function fmtAumM(v) {
    const n = num(v); if (n === null) return 'n/a';
    if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'bn';
    return (n >= 100 ? n.toFixed(0) : n.toFixed(1)) + 'm';
  }
  const text = (v) => (v === null || v === undefined || String(v).trim() === '' ? 'n/a' : String(v));

  // ---- fund AUM (16 Dec 2026) ------------------------------------------------------------------------------------------
  // The fund's own assets: With Intelligence fund AUM first, else the TMS AUM only when its level is exactly "Fund".
  // Firm AUM (and any other stated level, e.g. "Fund (flagship)", which is another fund's size) is never the fund's AUM:
  // it is returned as `other` to show, muted, and is left out of sorting, filters, ranks and charts.
  function fundAum(p) {
    p = p || {};
    const tmsV = num(p.aum_tms), lvl = String(p.aum_tms_level || '').trim();
    const other = tmsV !== null && !/^fund$/i.test(lvl) ? { value: tmsV, level: lvl || 'Level not stated', date: p.aum_as_of || null } : null;
    if (num(p.aum_wi) !== null) return { value: num(p.aum_wi), date: p.aum_wi_as_of || null, source: 'With Intelligence', level: 'Fund', other };
    if (tmsV !== null && !other) return { value: tmsV, date: p.aum_as_of || null, source: 'TMS', level: 'Fund', other: null };
    return { value: null, date: null, source: null, level: other ? (/^firm/i.test(lvl) ? 'Firm' : 'Other') : null, other,
      why: other ? (/^firm/i.test(lvl) ? 'Only firm AUM (not fund AUM)' : 'Only AUM at level "' + other.level + '" (not this fund\'s AUM)') : 'No fund AUM' };
  }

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

  // ---- Match review: "Add as a new peer" guard (16 Dec 2026, v2) ---------------------------------------------------------
  // Every pending `peer` item gets one of three outcomes. Nothing is merged or rejected automatically: the page only decides
  // whether "Add as a new peer" is a one-click action.
  //   blocked  the row IS a stored fund or would create an artificial id: Add is off (the item is merged or closed instead).
  //            'id'        the incoming id is already a stored fund's id
  //            'suffix_id' the incoming id is <base>-<n> and <base> is a stored fund (a numbered copy, e.g. "-2"; wi-<n> excluded)
  //            'wi_id'     its With Intelligence ID is an active fund's WI ID
  //            'isin'      its ISIN belongs to an active fund (the fund's identifier text or peer_identifiers)
  //   review   the row MAY be a stored fund: Add needs a person's reasoned override ("This is a different fund: <reason>").
  //            'share_class' its WI ID is a share class of an active fund (a class can be a separate vehicle, e.g. a UCITS class
  //                          filed under an offshore fund)
  //            'name'        its name equals an active fund's name (case and spaces ignored)
  //            'similar'     the similar-name rule below, unless the pair is on the known-different list
  //            'legal_name'  (v3) a legal-fund name that only names the manager, and the manager has one stored fund (legalNameMatch)
  //   clear    none of the above: normal Add.
  // v3: hits on a numbered copy ("<id>-2") of a hit fund are folded into that fund's hit, which lists the copies (copies: [...]).
  // A separate, display-only hint (relatedIndex / relatedForIncoming) never changes the outcome.
  // Active = not deleted, merged_into empty and status not 'merged'. An 'inactive' (liquidated) fund is still active here: the
  // same fund added again would still be a duplicate.
  //
  // Similar-name rule (approved proposal, guard-tests 16 Dec 2026; the same rule as soft rule S there). All three must hold:
  //   1. core names: equal, or one contains the other, or trigram similarity >= 0.6. The core name is the name cut at
  //      " - Class", lower case, without the words in CORE_DROP, punctuation as spaces; it must be at least 6 characters.
  //      Trigram similarity is pg_trgm's: each word padded "  word ", the set of 3-character pieces of all words, and
  //      |shared| / |union|. (So the console and a later database check give the same number.)
  //   2. manager: the first word of each manager (after "the") is equal, or appears as a whole word (3+ characters) in the
  //      other side's name and manager text. A side without a manager cannot tell the funds apart, so it counts as matching.
  //   3. vehicle: equal, or one side unknown. "ETF" in the name means ETF; else the vehicle field; if that is empty or "Other",
  //      "UCITS" in the name means UCITS, otherwise unknown. This keeps
  //      an offshore fund and its UCITS twin (same manager, near-same name) apart.
  //   4. (v2.1) no distinguishing word, see distinguishingWord: two sub-funds of one manager whose core names differ by a
  //      region (European vs UK) or a variant (Absolute vs Extended) are not raised; nor is a pair where only one side names a
  //      variant of its own (Adaptive, Delphi, ...).
  const CORE_DROP = /\b(ucits|fund|funds|sicav|plc|ltd|limited|the|class|acc|dis|inst|institutional|usd|eur|gbp|chf|sek|nok|jpy|hedged|portfolio|equities|equity)\b/g;
  const SIMILAR_MIN = 0.6, CORE_MIN = 6;
  // Pairs a person ruled different funds (peers proposals 16 Dec 2026, section 4a): the similar-name review is not raised between
  // them. Fund ids only. A server-side table (peer_distinct_pairs) is the proposed long-term home; this list is its seed.
  const KNOWN_DIFFERENT = [
    ['tms-man-glg-european-equity-alternative', 'tms-man-glg-european-mid-cap-equity-alternative'],
    ['tms-bsf-blackrock-systematic-global-equity-absolute-return-fund', 'wi-57708'],
    ['tms-bsf-blackrock-systematic-global-equity-absolute-return-fund', 'wi-36550'],
    ['wi-36550', 'wi-57708'],
    ['wi-34745', 'wi-34746'],
    ['wi-29038', 'wi-47653'],
    ['tms-janus-henderson-absolute-return-fund', 'tms-janus-henderson-horizon-pan-european-absolute-return-fund'],
    ['tms-eleva-absolute-return-europe', 'wi-551061'],
    ['tms-lumyna-mw-tops-market-neutral-ucits', 'wi-86830']];
  const sameName = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const isinsOf = (o) => {
    const out = new Set();
    if (!o) return out;
    if (o.isin) for (const v of String(o.isin).toUpperCase().split(/[\s,;]+/)) if (/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(v)) out.add(v);
    for (const t of parseIdentifiers(o.identifier)) if (t.type === 'ISIN') out.add(t.value);
    return out;
  };
  const str = (v) => (v === null || v === undefined ? '' : String(v).trim());
  const push = (m, k, v) => { if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  function coreName(name) {
    const cut = String(name || '').split(/ - class/i)[0].toLowerCase();
    return cut.replace(CORE_DROP, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function trigrams(s) {
    const out = new Set();
    for (const w of String(s || '').toLowerCase().split(/[^a-z0-9]+/)) {
      if (!w) continue;
      const p = '  ' + w + ' ';
      for (let i = 0; i + 3 <= p.length; i++) out.add(p.slice(i, i + 3));
    }
    return out;
  }
  function trigramSimilarity(a, b) {
    const A = a instanceof Set ? a : trigrams(a), B = b instanceof Set ? b : trigrams(b);
    if (!A.size || !B.size) return 0;
    let n = 0; for (const t of A) if (B.has(t)) n++;
    return n / (A.size + B.size - n);
  }
  function managerToken(manager) {
    const m = String(manager || '').toLowerCase().replace(/^\s*the\s+/, '').match(/[a-z0-9]+/);
    return m ? m[0] : '';
  }
  function vehicleOf(veh, name) {
    const v = str(veh), n = String(name || '').toLowerCase();
    if (/\betf\b/.test(n)) return 'ETF';                       // a "UCITS ETF" is an ETF, whatever the vehicle field says
    if (v && !/^other$/i.test(v)) return v;
    if (/\bucits\b/.test(n)) return 'UCITS';
    return '';
  }
  // Distinguishing words (16 Dec 2026, v2.1): words that name a different sub-fund of the same manager. Two groups, each word
  // mapped to one spelling. A pair is told apart when
  //   - each core name has a word of the same group that the other lacks (European vs UK; Absolute vs Extended), or
  //   - only one core name has a NAMED_VARIANT word (AQR Adaptive Equity Market Neutral vs AQR Equity Market Neutral).
  // A word the two names share does not count, and a region on one side only does not count (WI names often leave it out).
  const DISTINCT_WORDS = {
    region: { europe: 'europe', european: 'europe', eurozone: 'europe', uk: 'uk', british: 'uk', us: 'us', usa: 'us', america: 'us', american: 'us',
      asia: 'asia', asian: 'asia', pacific: 'pacific', japan: 'japan', japanese: 'japan', china: 'china', chinese: 'china', india: 'india',
      emerging: 'emerging', global: 'global', world: 'global', nordic: 'nordic', italia: 'italy', italy: 'italy', german: 'germany', germany: 'germany',
      swiss: 'switzerland', switzerland: 'switzerland', france: 'france', french: 'france' },
    variant: { absolute: 'absolute', extended: 'extended', adaptive: 'adaptive', aggressive: 'aggressive', dynamic: 'dynamic', delphi: 'delphi', enhanced: 'enhanced' }
  };
  const NAMED_VARIANT = new Set(['extended', 'adaptive', 'aggressive', 'dynamic', 'delphi', 'enhanced']);
  // the word that tells two core names apart, or null
  function distinguishingWord(coreA, coreB) {
    const words = (c, g) => new Set(String(c || '').split(' ').map(w => DISTINCT_WORDS[g][w]).filter(Boolean));
    for (const g of Object.keys(DISTINCT_WORDS)) {
      const A = words(coreA, g), B = words(coreB, g);
      const onlyA = [...A].filter(w => !B.has(w)), onlyB = [...B].filter(w => !A.has(w));
      if (onlyA.length && onlyB.length) return onlyA[0] + ' / ' + onlyB[0];
      const named = onlyA.concat(onlyB).find(w => NAMED_VARIANT.has(w));
      if (named) return named;
    }
    return null;
  }
  // the facts the similar-name rule compares, for one fund or one incoming row
  function nameFacts(o) {
    o = o || {};
    const core = coreName(o.name);
    return { core, tri: trigrams(core), mtok: managerToken(o.manager), txt: ' ' + (String(o.name || '') + ' ' + String(o.manager || '')).toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ',
      veh: vehicleOf(o.veh, o.name) };
  }
  // null when the rule does not hold; else the evidence: { how: 'same'|'contains'|'similar', similarity, manager, vehicle }
  function similarName(a, b) {
    const x = a && a.tri ? a : nameFacts(a), y = b && b.tri ? b : nameFacts(b);
    if (x.core.length < CORE_MIN || y.core.length < CORE_MIN) return null;
    const sim = trigramSimilarity(x.tri, y.tri);
    const how = x.core === y.core ? 'same' : (x.core.includes(y.core) || y.core.includes(x.core)) ? 'contains' : sim >= SIMILAR_MIN ? 'similar' : null;
    if (!how) return null;
    if (how !== 'same' && distinguishingWord(x.core, y.core)) return null;   // a different sub-fund of the same manager
    const inText = (tok, txt) => tok.length >= 3 && txt.includes(' ' + tok + ' ');
    const manager = !x.mtok || !y.mtok ? 'unknown' : x.mtok === y.mtok ? 'same' : (inText(x.mtok, y.txt) || inText(y.mtok, x.txt)) ? 'related' : null;
    if (!manager) return null;
    const vehicle = !x.veh || !y.veh ? 'unknown' : x.veh === y.veh ? 'same' : null;
    if (!vehicle) return null;
    return { how, similarity: Math.round(sim * 100) / 100, manager, vehicle };
  }
  const SUFFIX = /^(.*\S)-(\d+)$/;
  // The known-different pairs, from the database table peer_distinct_pairs ({ a, b } rows) when it can be read, else the list
  // above. null / undefined means "not readable": the list is used. (The page treats an empty read as not readable; a test may
  // pass [] to switch the list off.)
  function distinctPairs(rows) {
    if (!Array.isArray(rows)) return KNOWN_DIFFERENT.map(x => x.slice());
    return rows.map(r => (Array.isArray(r) ? [str(r[0]), str(r[1])] : [str(r && r.a), str(r && r.b)])).filter(([a, b]) => a && b && a !== b);
  }
  // built once per page load; the check functions also accept the raw lists and build it themselves.
  // known: [[a, b], ...] or peer_distinct_pairs rows ({ a, b }); omitted = the in-code list.
  function dupIndex(peers, shareClasses, isinRows, known) {
    const active = new Set(), all = new Set(), wi = new Map(), cls = new Map(), isin = new Map(), name = new Map(), facts = new Map(), byId = new Map(), byMgr = new Map();
    for (const p of peers || []) {
      if (!p || !p.id) continue;
      if (!p.deleted_at) all.add(p.id);
      if (p.deleted_at || p.merged_into || String(p.status || '').toLowerCase() === 'merged') continue;
      active.add(p.id); byId.set(p.id, p);
      push(wi, str(p.wi_id), p.id);
      for (const v of isinsOf(p)) push(isin, v, p.id);
      push(name, sameName(p.name), p.id);
      facts.set(p.id, nameFacts(p));
      push(byMgr, managerToken(p.manager), p.id);
    }
    // v3: an active fund whose id is a numbered copy ("<id>-2") of another active fund's id: the same fund stored twice (the
    // seed's Oxbow row). Hits on the copy are folded into the main record's hit, and every hit names the copies of its fund.
    const copyOf = new Map(), copies = new Map();
    for (const id of active) { const m = /^wi-\d+$/i.test(id) ? null : id.match(SUFFIX); if (m && active.has(m[1])) { copyOf.set(id, m[1]); push(copies, m[1], id); } }
    for (const c of shareClasses || []) if (c) push(cls, str(c.wi_id), { peerId: c.peer_id, className: c.name || null });
    for (const r of isinRows || []) if (r && String(r.id_type || '').toUpperCase() === 'ISIN') push(isin, String(r.id_value || '').toUpperCase().replace(/\s+/g, ''), r.peer_id);
    const distinct = new Set(), pairs = distinctPairs(known === undefined ? undefined : known);
    for (const [a, b] of pairs) { distinct.add(a + '|' + b); distinct.add(b + '|' + a); }
    return { _dupIndex: true, active, all, byId, wi, cls, isin, name, facts, distinct, byMgr, copyOf, copies, pairsFrom: Array.isArray(known) && known !== KNOWN_DIFFERENT ? 'given' : 'code' };
  }
  // ---- v3 (16 Dec 2026): a legal-fund name that only names the manager ------------------------------------------------------
  // "Oxbow Master Fund Limited" (WI 47458) against "Oxbow Capital Asia Equity L/S" (TMS): the names share no strategy words, so the
  // similar-name rule cannot see it; but the incoming name says nothing beyond who the manager is (brand + legal words such as
  // Master, Fund, Partners, LP), its manager is the stored fund's manager, and that manager has ONE stored fund (a numbered copy
  // of it counts as the same fund). That is "to check" against the one fund: a person decides (merge, close, or a reasoned add).
  // A manager with several stored funds is not raised (which one?): the display-only hint below may name a candidate.
  const LEGAL_WORDS = new Set(('master feeder fund funds limited ltd lp l p llc llp inc offshore onshore partners partnership capital management investors investor '
    + 'investment investments international intl holdings holding company co spc sp segregated portfolio trust i ii iii iv class the plc sicav icav cayman bvi '
    + 'usd eur gbp chf jpy acc dis inst institutional a b c').split(' '));
  function brandOf(name) {
    const words = String(name || '').split(/ - class/i)[0].toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const brand = words.filter(w => !LEGAL_WORDS.has(w)), legal = words.filter(w => LEGAL_WORDS.has(w));
    return { brand, legal };
  }
  const wordsOf = (s) => new Set(String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  // the stored funds of a manager token with numbered copies folded into their main record (the main ids)
  function managerFunds(ix, tok) {
    if (!tok) return [];
    return [...new Set((ix.byMgr.get(tok) || []).map(id => ix.copyOf.get(id) || id))].filter(id => ix.active.has(id));
  }
  function legalNameMatch(inc, ix) {
    const { brand, legal } = brandOf(inc.name);
    if (!brand.length || !legal.length || brand.join('').length < 3) return null;
    const incTok = managerToken(inc.manager);
    const tok = incTok || brand[0];
    if (tok !== brand[0]) return null;                                      // the name must start with the manager's first word
    const funds = managerFunds(ix, tok);
    if (funds.length !== 1) return null;
    const p = ix.byId.get(funds[0]);
    if (!p || managerToken(p.manager) !== tok) return null;
    const mw = wordsOf((inc.manager || '') + ' ' + (p.manager || ''));
    if (!brand.every(w => mw.has(w))) return null;                          // every brand word is a word of the manager's name
    const vi = vehicleOf(inc.veh, inc.name), vp = vehicleOf(p.veh, p.name);
    if (vi && vp && vi !== vp) return null;
    return { peerId: funds[0], evidence: { how: 'legal_name', brand: brand.join(' '), legalWords: legal.join(' '), manager: incTok ? 'same' : 'unknown', vehicle: vi && vp ? 'same' : 'unknown', fundsOfManager: 1 } };
  }
  // ---- v3: display-only hint "possibly the same fund" (TMS strategy record vs With Intelligence legal fund) ---------------------
  // Never blocks, never changes an outcome, never writes. Two sources:
  //   'rule'     same manager (first word), the manager has exactly ONE TMS-only strategy record (no WI ID) and exactly ONE With
  //              Intelligence record (a WI ID), compatible vehicles, not a known-different pair, and the similar-name rule does not
  //              already raise them. For a pending WI item: the manager has one TMS-only record and no WI record yet.
  //   'reviewed' a small list a person reviewed (peers proposals 16 Dec 2026, the 12 pairs a name rule misses: N4, N5, N10-N14,
  //              N16, N17 a/b/c, N18). A merge still needs individual evidence and approval.
  const RELATED_REVIEWED = [
    ['wi-78745', 'tms-gim-technology-long-short-fund'],
    ['tms-tensor-edge-capital-semis-software-l-s', 'tms-tensor-edge-semiconductor-software-l-s'],
    ['wi-17630', 'tms-dorsal-capital-tech-media-l-s'],
    ['wi-22508', 'tms-hawk-ridge-capital-smid-tech-media-l-s'],
    ['wi-36472', 'tms-whetstone-capital-software-internet-equity-l-s'],
    ['wi-35981', 'tms-tenzing-global-tech-consumer-equity-l-s'],
    ['wi-54946', 'tms-apis-capital-global-equity-l-s'],
    ['wi-507455', 'tms-rpd-fund-management-information-technology-equity-l-s'],
    ['wi-584776', 'tms-grand-alliance-semis-hardware-l-s'],
    ['wi-584776', 'tms-grand-alliance-tech-infrastructure-equity-l-s'],
    ['tms-grand-alliance-semis-hardware-l-s', 'tms-grand-alliance-tech-infrastructure-equity-l-s'],
    ['tms-cloudalpha-global-tech-equity-l-s', 'tms-cloudalpha-tech-semiconductor-l-s']];
  const isTmsOnly = (p) => !!p && !str(p.wi_id) && (String(p.src || '').toUpperCase() === 'TMS' || /^tms-/i.test(String(p.id || '')));
  const isWiRecord = (p) => !!p && !!str(p.wi_id);
  function relatedKind(a, b) { return isTmsOnly(a) && isTmsOnly(b) ? 'tms_tms' : 'tms_wi'; }
  // pairs a person decided are NOT the same fund outside the known-different list: rejected proposed_merge items of the review
  // queue (the WI row and each of its candidates), e.g. Sphera Biotech vs Sphera Tech (item 7). The hint never names such a pair.
  function notSamePairs(queue) {
    const out = [];
    for (const q of queue || []) {
      if (!q || q.kind !== 'proposed_merge' || q.status !== 'rejected') continue;
      const w0 = str(q.incoming && q.incoming.wi_id), w = /^\d+$/.test(w0) ? 'wi-' + w0 : w0;   // the WI row's id (wi-<WI ID>)
      if (w) for (const c of q.candidates || []) out.push([w, str(c)]);
    }
    return out;
  }
  const pairSet = (pairs) => { const s = new Set(); for (const [a, b] of pairs || []) { s.add(a + '|' + b); s.add(b + '|' + a); } return s; };
  // every stored fund -> [{ peerId, basis: 'rule'|'reviewed', kind: 'tms_wi'|'tms_tms' }]
  // reviewed: the reviewed list (default RELATED_REVIEWED); notSame: pairs a person ruled different (see notSamePairs)
  function relatedIndex(ix, reviewed, notSame) {
    const out = new Map(), seen = new Set(), ns = pairSet(notSame);
    const add = (a, b, basis) => {
      if (a === b || !ix.active.has(a) || !ix.active.has(b) || ix.distinct.has(a + '|' + b) || ns.has(a + '|' + b)) return;
      const k = a < b ? a + '|' + b : b + '|' + a; if (seen.has(k)) return; seen.add(k);
      const kind = relatedKind(ix.byId.get(a), ix.byId.get(b));
      push(out, a, { peerId: b, basis, kind }); push(out, b, { peerId: a, basis, kind });
    };
    for (const [tok] of ix.byMgr) {
      const funds = managerFunds(ix, tok).map(id => ix.byId.get(id));
      const tms = funds.filter(isTmsOnly), wis = funds.filter(isWiRecord);
      if (tms.length !== 1 || wis.length !== 1) continue;
      const [t, w] = [tms[0], wis[0]];
      const vt = vehicleOf(t.veh, t.name), vw = vehicleOf(w.veh, w.name);
      if (vt && vw && vt !== vw) continue;
      if (similarName(ix.facts.get(t.id), ix.facts.get(w.id))) continue;    // already raised as a similar name
      add(t.id, w.id, 'rule');
    }
    for (const [a, b] of reviewed || RELATED_REVIEWED) add(ix.copyOf.get(a) || a, ix.copyOf.get(b) || b, 'reviewed');
    return out;
  }
  // a pending item (an incoming row) -> the same kind of hint, for stored funds the duplicate check did not already raise
  function relatedForIncoming(inc, ix, hits, reviewed, notSame) {
    inc = inc || {};
    const out = [], raised = new Set((hits || []).map(h => h.peerId)), me = [str(inc.id), str(inc.wi_id) ? 'wi-' + str(inc.wi_id) : ''].filter(Boolean), ns = pairSet(notSame);
    const ok = (id) => ix.active.has(id) && !raised.has(id) && !me.some(m => ix.distinct.has(m + '|' + id) || ns.has(m + '|' + id)) && !out.some(x => x.peerId === id);
    for (const [a, b] of reviewed || RELATED_REVIEWED) {
      if (me.includes(a) && ok(ix.copyOf.get(b) || b)) out.push({ peerId: ix.copyOf.get(b) || b, basis: 'reviewed', kind: 'tms_wi' });
      if (me.includes(b) && ok(ix.copyOf.get(a) || a)) out.push({ peerId: ix.copyOf.get(a) || a, basis: 'reviewed', kind: 'tms_wi' });
    }
    const tok = managerToken(inc.manager);
    if (str(inc.wi_id) && tok) {
      const funds = managerFunds(ix, tok).map(id => ix.byId.get(id));
      const tms = funds.filter(isTmsOnly), wis = funds.filter(isWiRecord);
      if (tms.length === 1 && !wis.length) {
        const vi = vehicleOf(inc.veh, inc.name), vt = vehicleOf(tms[0].veh, tms[0].name);
        if (!(vi && vt && vi !== vt) && ok(tms[0].id)) out.push({ peerId: tms[0].id, basis: 'rule', kind: 'tms_wi' });
      }
    }
    return out;
  }
  // every hit, one per stored fund, blocking rules first: { rule, level: 'block'|'review', peerId, value, className?, evidence? }
  function newPeerDuplicates(incoming, peers, shareClasses, isinRows) {
    const ix = peers && peers._dupIndex ? peers : dupIndex(peers, shareClasses, isinRows);
    const inc = incoming || {}, hits = [], seen = new Set();
    const add = (level, rule, peerId, value, extra) => {
      if (!ix.active.has(peerId) || seen.has(peerId)) return;
      seen.add(peerId); hits.push(Object.assign({ rule, level, peerId, value }, extra || {}));
    };
    const id = str(inc.id), wi = str(inc.wi_id);
    // blocked
    if (id && ix.all.has(id)) { hits.push({ rule: 'id', level: 'block', peerId: id, value: id }); seen.add(id); }
    const sx = id && !/^wi-\d+$/i.test(id) ? id.match(SUFFIX) : null;
    if (sx && ix.all.has(sx[1]) && !seen.has(sx[1])) { hits.push({ rule: 'suffix_id', level: 'block', peerId: sx[1], value: id }); seen.add(sx[1]); }
    if (wi) for (const pid of ix.wi.get(wi) || []) add('block', 'wi_id', pid, wi);
    for (const v of isinsOf(inc)) for (const pid of ix.isin.get(v) || []) add('block', 'isin', pid, v);
    // needs review
    if (wi) for (const c of ix.cls.get(wi) || []) add('review', 'share_class', c.peerId, wi, { className: c.className });
    const nm = sameName(inc.name);
    if (nm) for (const pid of ix.name.get(nm) || []) add('review', 'name', pid, str(inc.name));
    const me = [id, wi ? 'wi-' + wi : ''].filter(Boolean), f = nameFacts(inc);
    if (f.core.length >= CORE_MIN) {
      const sims = [];
      for (const [pid, pf] of ix.facts) {
        if (seen.has(pid)) continue;
        const p = ix.byId.get(pid), them = [pid, p && str(p.wi_id) ? 'wi-' + str(p.wi_id) : ''].filter(Boolean);
        if (me.some(a => them.some(b => ix.distinct.has(a + '|' + b)))) continue;   // a person ruled them different funds
        const ev = similarName(f, pf);
        if (ev) sims.push([pid, ev]);
      }
      sims.sort((a, b) => b[1].similarity - a[1].similarity || String(a[0]).localeCompare(String(b[0])));
      for (const [pid, ev] of sims) add('review', 'similar', pid, str(inc.name), { evidence: ev });
    }
    // v3: a legal-fund name that only names the manager, whose manager has one stored fund (see legalNameMatch)
    if (ix.byMgr) {
      const lg = legalNameMatch(inc, ix);
      if (lg && !me.some(a => ix.distinct.has(a + '|' + lg.peerId))) add('review', 'legal_name', lg.peerId, str(inc.name), { evidence: lg.evidence });
    }
    return foldCopies(hits, ix);
  }
  // v3: a hit on a numbered copy ("<id>-2") of a fund that is itself hit is folded into that hit; every hit lists the copies of
  // its fund (copies: [...]); a hit left on a copy names its main record (copyOf).
  function foldCopies(hits, ix) {
    if (!ix.copyOf) return hits;
    const byPeer = new Map(hits.map(h => [h.peerId, h])), out = [];
    for (const h of hits) {
      const base = ix.copyOf.get(h.peerId);
      if (base && byPeer.has(base) && h.rule !== 'id' && h.rule !== 'suffix_id') continue;   // folded into the main record's hit
      const c = (ix.copies.get(h.peerId) || []).slice();
      out.push(Object.assign({}, h, c.length ? { copies: c } : null, base ? { copyOf: base } : null));
    }
    return out;
  }
  // the outcome for one incoming row: { outcome: 'blocked'|'review'|'clear', hits }
  function dupCheck(incoming, ix) {
    const hits = newPeerDuplicates(incoming, ix);
    return { outcome: hits.some(h => h.level === 'block') ? 'blocked' : hits.length ? 'review' : 'clear', hits };
  }
  // an override of a review outcome needs a written reason (at least 10 characters and 2 words)
  function overrideReasonOk(s) {
    const t = String(s || '').trim();
    return t.length >= 10 && t.split(/\s+/).length >= 2;
  }
  // a new fund id that is a numbered copy of a stored id ("<base>-<n>", wi-<n> excluded): the base id, else null
  function suffixCopyOf(id, ids) {
    const s = str(id); if (!s || /^wi-\d+$/i.test(s)) return null;
    const m = s.match(SUFFIX); if (!m) return null;
    return (ids && typeof ids.has === 'function' ? ids.has(m[1]) : (ids || []).includes(m[1])) ? m[1] : null;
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
    if (bucketCheck(p).status === 'check') out.push('Bucket to check');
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
    // standard links (14 Dec 2026): the console draws each with its platform icon (platformLink in app.js)
    const ic = p.iconn_url ? safeHttp(p.iconn_url) : null;
    if (ic && !/\/list\/external\b/i.test(ic)) out.push({ kind: 'iconnections', label: 'iConnections profile', href: ic });
    const web = p.website_url ? safeHttp(p.website_url) : null;
    if (web) out.push({ kind: 'website', label: 'Website', href: web });
    const li = p.linkedin_url ? safeHttp(p.linkedin_url) : null;
    if (li) out.push({ kind: 'linkedin', label: 'LinkedIn page', href: li });
    return out;
  }

  // ---- the Funds table's Links cell (16 Dec 2026) ----------------------------------------------------------------------------
  // One fixed local icon per stored link field, always in this order: WI profile, Website, LinkedIn, iConnections, Source.
  // Only stored http(s) URLs: an empty field shows nothing, a WI URL is never built from an ID, an iConnections comment or an
  // External Allocators list link is not a profile link. checks: Map url -> { status, note, checked_at } from the Link check.
  const LINK_TYPES = [
    { kind: 'wi', field: 'wi_url', label: 'WI profile', icon: 'wi' },
    { kind: 'website', field: 'website_url', label: 'Website', icon: 'web' },
    { kind: 'linkedin', field: 'linkedin_url', label: 'LinkedIn', icon: 'linkedin' },
    { kind: 'iconnections', field: 'iconn_url', label: 'iConnections', icon: 'iconn' },
    { kind: 'source', field: 'url', label: 'Source', icon: 'doc' }];
  const LINK_WARN = { broken: 'Broken link', redirected: 'Link moved', error: 'Link not answering' };
  function linkDomain(href, max) {
    let x; try { x = new URL(href); } catch (_) { return ''; }
    const s = x.hostname.replace(/^www\./i, '') + x.pathname.replace(/\/$/, '');
    const m = max || 56;
    return s.length > m ? s.slice(0, m - 1) + '…' : s;
  }
  function linkIcons(p, checks) {
    const out = [];
    for (const t of LINK_TYPES) {
      const href = p && p[t.field] ? safeHttp(String(p[t.field]).trim()) : null;
      if (!href) continue;
      if (t.kind === 'iconnections' && /\/list\/external\b/i.test(href)) continue;
      const c = checks && typeof checks.get === 'function' ? checks.get(String(p[t.field]).trim()) || checks.get(href) : null;
      const warn = c && LINK_WARN[c.status] ? c.status : null;
      let tip = t.label + ' · ' + linkDomain(href);
      if (warn) tip += ' · ' + LINK_WARN[warn] + (c.note ? ': ' + c.note : '');
      else if (c && c.status === 'blocked') tip += ' · not checkable automatically';
      out.push({ kind: t.kind, field: t.field, icon: t.icon, label: t.label, href, domain: linkDomain(href), tip, warn });
    }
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
  const MULTI = ['src', 'bucket', 'grp', 'style', 'veh', 'geo', 'status', 'liq', 'badge', 'cmp', 'issue', 'cls', 'an', 'per', 'cper', 'sel', 'ax', 'cview', 'ov', 'strat', 'cb', 'cf', 'ovgeo', 'ovstrat', 'ageo', 'astrat', 'pitype', 'pibeat'];   // pitype / pibeat: Peer's information filters (investor type, against benchmark; 24 Dec 2026)   // ageo / astrat: Geography and Strategy groups of Analytics and Compare (18 Dec 2026)   // ovgeo / ovstrat: the Overview's Geography and Strategy filters (display groups, Overview filters)   // strat: Strategy group (Funds); cb: Compare bucket buttons   // ov: the Overview selection (bucket names, 'n/a', 'fund:<id>'; 16 Dec 2026)   // ax: funds left out of the Analytics universe by the user (16 Dec 2026)   // an: Analytics section; per / cper: periods (Analytics / Compare); sel: selected funds only   // issue: data-quality issue; cls: classification view   // cmp: peers compared with Taranis
  // 20 Dec 2026: the AUM filters ("AUM level", the AUM range) and the "Firm AUM" badge are gone; an older saved or shared
  // address that still carries level=, aum= or badge=Firm AUM opens the page with those ignored.
  const GONE = { badge: ['Firm AUM'] };
  const RANGE = ['nov', 'ytd'];
  const FLAGS = ['hasYtd', 'has3y', 'hasWi'];
  function filtersToQuery(f) {
    const q = new URLSearchParams();
    for (const k of MULTI) if (f[k] && f[k].length) q.set(k, [...f[k]].join(','));
    for (const k of RANGE) { const r = f[k] || {}; if (isNum(r.min) || isNum(r.max)) q.set(k, (isNum(r.min) ? r.min : '') + '..' + (isNum(r.max) ? r.max : '')); }
    for (const k of FLAGS) if (f[k]) q.set(k, '1');
    if (f.q) q.set('q', f.q);
    if (f.piq) q.set('piq', f.piq);   // Peer's information search (24 Dec 2026)
    if (f.tab) q.set('tab', f.tab);
    return q.toString();
  }
  function queryToFilters(qs) {
    const q = new URLSearchParams(qs || ''), f = {};
    for (const k of MULTI) f[k] = q.get(k) ? q.get(k).split(',').filter(v => v && !(GONE[k] || []).includes(v)) : [];
    for (const k of RANGE) { const v = q.get(k); if (v && v.includes('..')) { const [a, b] = v.split('..'); f[k] = { min: isNum(a) ? Number(a) : null, max: isNum(b) ? Number(b) : null }; } else f[k] = { min: null, max: null }; }
    for (const k of FLAGS) f[k] = q.get(k) === '1';
    f.q = q.get('q') || ''; f.piq = q.get('piq') || ''; f.tab = q.get('tab') || '';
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

  // ---- the peer record standard (14 Dec 2026) ---------------------------------------------------------------------------
  // One structure for every peer, from the seed, the Excel import and Grok Bot (docs/peers-standard.md). The same lists are
  // in schema-49-peers-standard.sql (peers_fn.canon), which is the final check on every write; a test keeps them equal.
  const ENUMS = {
    style: ['Growth L/S', 'Tech L/S', 'TMT L/S', 'Quant Tech', 'Other'],
    bucket: ['High', 'Medium', 'Low'],
    veh: ['HF / LP', 'UCITS', 'Mutual Fund', 'SMA / Separate', 'ETF', 'Other'],
    liquidity: ['Daily', 'Monthly', 'Quarterly', 'n/a'],
    data_quality: ['Verified public', 'Estimate / partial', 'Unverified']
  };
  const PERF = ['nov', 'sep_nov', 'ytd', 'r2025', 'ann3y', 'max_dd', 'since_inception', 'return_1y'];
  const MONEY = ['aum_wi', 'strategy_aum_wi', 'aum_tms'];
  const NUMERIC = PERF.concat(['vol_ann'], MONEY);
  const DATES = ['as_of', 'aum_wi_as_of', 'aum_as_of', 'last_reviewed', 'inception'];
  // link fields: the host each one must be on (null = any http(s) site)
  const LINKS = { wi_url: /(^|\.)withintelligence\.com$/, iconn_url: /(^|\.)iconnections\.io$/, linkedin_url: /(^|\.)linkedin\.com$/, website_url: null, url: null };
  const LINK_SITE = { wi_url: 'withintelligence.com', iconn_url: 'iconnections.io', linkedin_url: 'linkedin.com' };
  const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
  const foldEnum = (s) => String(s).toLowerCase().replace(/\s+/g, ' ').replace(/\s*\/\s*/g, ' / ').trim();
  // "quant tech", "Mutual fund", "SMA/separate" -> the standard spelling; anything else -> null (never guessed).
  function canon(field, value) {
    if (value === null || value === undefined || String(value).trim() === '') return null;
    const list = ENUMS[field]; if (!list) return value;
    return list.find(x => foldEnum(x) === foldEnum(value)) || null;
  }
  const blank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  const hostOf = (u) => { try { const x = new URL(String(u)); return x.protocol === 'https:' || x.protocol === 'http:' ? x.hostname.toLowerCase() : null; } catch (_) { return null; } };

  // Spelling only: trims text, "" -> null, enum case -> the standard. Never fills, estimates or rescales a value.
  function standardize(p) {
    const row = {}, changes = [];
    for (const [k, v] of Object.entries(p || {})) {
      let nv = typeof v === 'string' ? v.trim() : v;
      if (nv === '') nv = null;
      if (ENUMS[k] && nv !== null) { const c = canon(k, nv); if (c) nv = c; }
      if (nv !== v) changes.push({ field: k, old: v, new: nv });
      row[k] = nv;
    }
    return { row, changes };
  }

  // problems: the record breaks the standard (the database refuses those values). gaps: allowed, but a figure is not traceable.
  function checkPeer(p) {
    const problems = [], gaps = [];
    if (blank(p.name)) problems.push({ field: 'name', reason: 'Name is required.' });
    for (const k of Object.keys(ENUMS)) if (!blank(p[k]) && !canon(k, p[k])) problems.push({ field: k, value: p[k], reason: 'Not one of: ' + ENUMS[k].join(', ') + '.' });
    for (const k of NUMERIC) if (!blank(p[k]) && typeof p[k] !== 'number') problems.push({ field: k, value: p[k], reason: 'Must be a number or null.' });
    for (const k of PERF) if (typeof p[k] === 'number' && Math.abs(p[k]) > 10) problems.push({ field: k, value: p[k], reason: 'Looks like a percent: send decimals (0.0412 = +4.12%).' });
    for (const k of MONEY) if (typeof p[k] === 'number' && p[k] <= 0) problems.push({ field: k, value: p[k], reason: 'AUM must be above 0 (millions of USD); leave it null when unknown.' });
    for (const k of DATES) if (!blank(p[k]) && !ISO_DATE.test(String(p[k]))) problems.push({ field: k, value: p[k], reason: 'Dates are YYYY-MM-DD.' });
    for (const [k, host] of Object.entries(LINKS)) {
      if (blank(p[k])) continue;
      const h = hostOf(p[k]);
      if (!h) problems.push({ field: k, value: p[k], reason: 'Not an http(s) link.' });
      else if (host && !host.test(h)) problems.push({ field: k, value: p[k], reason: 'Must be a link on ' + LINK_SITE[k] + '.' });
    }
    if (!blank(p.iconn_url) && /\/list\/external\b/i.test(String(p.iconn_url)))
      problems.push({ field: 'iconn_url', value: p.iconn_url, reason: 'An External Allocators (Preqin data) link, not an iConnections profile.' });
    if (!blank(p.field_sources) && (typeof p.field_sources !== 'object' || Array.isArray(p.field_sources)))
      problems.push({ field: 'field_sources', reason: 'Must be an object: { "<field>": { "url", "source_name", "as_of", "data_quality" } }.' });
    // traceability: every figure needs a date and a source (its own in field_sources, or the record's url / source_name)
    const fs = p.field_sources && typeof p.field_sources === 'object' ? p.field_sources : {};
    const recSource = !blank(p.url) || !blank(p.source_name);
    for (const k of PERF.concat(MONEY)) {
      if (blank(p[k])) continue;
      const own = fs[k] || {};
      const date = own.as_of || (k === 'aum_wi' || k === 'strategy_aum_wi' ? p.aum_wi_as_of : k === 'aum_tms' ? p.aum_as_of : p.as_of);
      if (blank(date)) gaps.push({ field: k, reason: 'No reporting date.' });
      const wiOwn = (k === 'aum_wi' || k === 'strategy_aum_wi') && !blank(p.wi_url);   // With Intelligence's own figure: its profile is the source
      if (blank(own.url) && blank(own.source_name) && !recSource && !wiOwn) gaps.push({ field: k, reason: 'No source.' });
    }
    // ytd_as_of is free text in older files ("Nov 2026"): which day it means is for a person to say, so it is flagged, not converted
    if (!blank(p.ytd_as_of) && !ISO_DATE.test(String(p.ytd_as_of))) gaps.push({ field: 'ytd_as_of', value: p.ytd_as_of, reason: 'Not YYYY-MM-DD (a person picks the date).' });
    if (!blank(p.ytd) && blank(p.ytd_basis)) gaps.push({ field: 'ytd_basis', reason: 'YTD without its basis (source and period).' });
    if (!blank(p.aum_tms) && blank(p.aum_tms_level)) gaps.push({ field: 'aum_tms_level', reason: 'TMS AUM without its level (Fund, Firm, ...).' });
    if (!blank(p.wi_id) && blank(p.wi_url)) gaps.push({ field: 'wi_url', reason: 'WI ID without the link as shown on With Intelligence (never built from the ID).' });
    if (PERF.concat(MONEY).some(k => !blank(p[k])) && blank(p.data_quality)) gaps.push({ field: 'data_quality', reason: 'Figures without a data-quality class.' });
    for (const k of ['manager', 'style', 'bucket', 'veh', 'liquidity', 'website_url']) if (blank(p[k])) gaps.push({ field: k, reason: 'Missing.' });
    return { problems, gaps };
  }

  // ---- bucket check (15 Dec 2026) -----------------------------------------------------------------------------------------
  // The TMS buckets, as the peers file defines them:
  //   High   = dedicated tech or TMT long/short funds whose book is mostly technology;
  //   Medium = long/short broader than pure tech with a real tech sleeve, and systematic or market-neutral funds kept as process peers;
  //   Low    = generalist or value long/short where tech is incidental.
  // bucketCheck compares a fund's bucket with its own style, peer model and strategy text against those definitions. It only
  // flags (with the reason and the bucket the definitions point to); it never changes a bucket: a person decides.
  const BUCKET_DEF = {
    High: 'Dedicated tech or TMT long/short funds whose book is mostly technology',
    Medium: 'Long/short broader than pure tech but with a real tech sleeve; also systematic or market-neutral funds kept as process peers',
    Low: 'Generalist or value long/short funds where tech is incidental'
  };
  const RE_PROCESS = /market[\s-]*neutral|systematic|\bquant/i;
  const RE_BROAD = /multi[\s-]*sector|generalist|diversified|all sectors|sector[\s-]*agnostic/i;
  const RE_TECH = /\b(tech|technology|tmt|software|semiconductors?|internet|ai|digital|innovation)\b/i;
  function bucketCheck(p) {
    const style = String(p.style || '').toLowerCase(), model = String(p.peer_model || '').toLowerCase();
    const text = [p.name, p.style, p.peer_model, p.strategy_blurb, p.strategy_primary, p.strategy_secondary].filter(Boolean).join(' ');
    const dedicated = /^(tech|tmt) l\/s$/.test(style) || model === 'core tech l/s';
    const process = RE_PROCESS.test(text) || /quant/.test(style) || /quant|systematic/.test(model);
    if (!p.bucket) return { status: 'unclassified', suggest: null, reason: 'No TMS bucket yet.' };
    if (p.bucket === 'High' && process)
      return { status: 'check', suggest: 'Medium', reason: 'In High, but systematic or market-neutral: the definitions keep those in Medium as process peers.' };
    if (p.bucket === 'High' && !dedicated && !RE_TECH.test(text))
      return { status: 'check', suggest: null, reason: 'In High, but neither its style nor its strategy text shows a mostly-tech book.' };
    if (p.bucket === 'Medium' && dedicated && !process && !RE_BROAD.test(text))
      return { status: 'check', suggest: 'High', reason: 'In Medium, but its style (' + (p.style || p.peer_model) + ') reads as a dedicated tech/TMT long/short fund: the High definition.' };
    if (p.bucket === 'Low' && dedicated)
      return { status: 'check', suggest: process ? 'Medium' : 'High', reason: 'In Low, but its style (' + (p.style || p.peer_model) + ') is tech: tech is not incidental.' };
    return { status: 'ok', suggest: null, reason: null };
  }

  /* ---- closeness to Taranis's strategy (20 Dec 2026) ------------------------------------------------------------------------
     strategyFit(p): how closely the strategy information a fund shows matches Taranis's own: a long/short equity fund, technology
     focused, systematic / quantitative, long-biased and global. Read only from what the page shows: strategy_primary,
     strategy_secondary, style and strategy_blurb (the With Intelligence strategy text); the fund name only when none of those is
     stored (half weight: a name is a weak hint). Uses the same words as the bucket definitions above (RE_TECH, the systematic part of
     RE_PROCESS) and the Strategy groups below (long/short, long-biased). Display only: it never changes a bucket or a figure.
     -> { score 0..100, or null when the fund shows no strategy information (never read as 0 or as a poor match), traits: [labels],
          reason: 'L/S equity · technology · systematic' | 'No Taranis trait in the strategy shown' | 'No strategy information',
          from: 'strategy' | 'name' | null } */
  const FIT_TRAITS = [
    ['L/S equity', 40, /long\s*[/-]\s*short|\blong short\b|\bl\s*\/\s*s\b|equity hedge/i],
    ['technology', 30, RE_TECH],
    ['systematic', 15, /systematic|\bquant/i],
    ['long-biased', 10, /long[\s-]*bias/i],
    ['global', 5, /\bglobal\b|\bworldwide\b/i]];
  const FIT_FIELDS = ['strategy_primary', 'strategy_secondary', 'style', 'strategy_blurb'];
  function strategyFit(p) {
    const has = (v) => v !== null && v !== undefined && String(v).trim() !== '';
    const fields = FIT_FIELDS.filter(k => p && has(p[k]));
    const from = fields.length ? 'strategy' : p && has(p.name) ? 'name' : null;
    const text = from === 'strategy' ? fields.map(k => String(p[k])).join(' \n ') : from === 'name' ? String(p.name) : '';
    const hit = FIT_TRAITS.filter(([, , re]) => re.test(text));
    if (from === 'name' && !hit.length) return { score: null, traits: [], reason: 'No strategy information', from: null };
    if (!from) return { score: null, traits: [], reason: 'No strategy information', from: null };
    const w = from === 'name' ? 0.5 : 1, traits = hit.map(t => t[0]);
    const score = Math.round(hit.reduce((s, t) => s + t[1], 0) * w);
    return { score, traits, from,
      reason: !traits.length ? 'No Taranis trait in the strategy shown' : traits.join(' · ') + (from === 'name' ? ' (from the name only)' : '') };
  }
  /* strategyOrder(rows, o): High, Medium, Low, then Not classified; inside each bucket the closest to Taranis's strategy first,
     funds without strategy information last, ties by name. o: { bucketOf, nameOf, dir (1 closest first, -1 the reverse; the
     buckets and the funds without information keep their place either way) }. -> rows (a new array). */
  function strategyOrder(rows, o) {
    o = o || {};
    const bucketOf = o.bucketOf || ((r) => r.bucket), nameOf = o.nameOf || ((r) => String(r.name || '')), dir = o.dir === -1 ? -1 : 1;
    const keyed = (rows || []).map(r => { const b = bucketOf(r), f = strategyFit(r);
      return { r, rank: b in TMS_RANK ? TMS_RANK[b] : 3, none: f.score === null ? 1 : 0, score: f.score === null ? 0 : f.score }; });
    keyed.sort((a, b) => a.rank - b.rank || a.none - b.none || (b.score - a.score) * dir
      || nameOf(a.r).localeCompare(nameOf(b.r), undefined, { sensitivity: 'base', numeric: true }));
    return keyed.map(k => k.r);
  }

  // ---- Taranis's own series (14 Dec 2026) ---------------------------------------------------------------------------------
  // The benchmark row holds Taranis's figures: monthly returns in data.monthly ({ "2026-01": 0.003, ... }, decimals) and the
  // stated sep / oct / nov / sep_nov / ytd. Months come from data.monthly first, then sep / oct / nov of the benchmark period.
  // A month without a figure is left out (a gap), never 0.
  const MONTH = /^\d{4}-\d{2}$/;
  function taranisMonthly(data, period) {
    const out = new Map();
    const per = String(period || (data && data.period) || '');
    if (/^\d{4}-\d{2}$/.test(per)) {
      const y = per.slice(0, 4);
      for (const [k, m] of [['sep', '09'], ['oct', '10'], ['nov', '11']]) if (isNum(data && data[k]) && y + '-' + m <= per) out.set(y + '-' + m, Number(data[k]));
    }
    for (const [k, v] of Object.entries((data && data.monthly) || {})) if (MONTH.test(k) && isNum(v)) out.set(k, Number(v));
    return [...out.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([period, value]) => ({ period, value }));
  }
  // Compounded return of consecutive months: (1+r1)(1+r2)... - 1. null when a month in the run is missing.
  function compound(values) {
    if (!values.length || values.some(v => !isNum(v))) return null;
    return values.reduce((a, v) => a * (1 + Number(v)), 1) - 1;
  }
  // Running compounded return, month by month; it restarts after a gap so a missing month is never read as 0.
  function cumulative(series) {
    let w = 1, prev = null;
    return series.map(p => {
      if (prev && monthsApart(prev, p.period) !== 1) w = 1;
      w *= 1 + Number(p.value); prev = p.period;
      return { period: p.period, value: w - 1 };
    });
  }
  function monthsApart(a, b) { return (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)); }
  // Largest fall from a peak of the compounded value (start = 1), over consecutive months only.
  function maxDrawdown(series) {
    if (!series.length) return null;
    let w = 1, peak = 1, peakAt = null, dd = 0, from = null, to = null, prev = null;
    for (const p of series) {
      if (prev && monthsApart(prev, p.period) !== 1) return null;
      w *= 1 + Number(p.value); prev = p.period;
      if (w > peak) { peak = w; peakAt = p.period; }
      const d = w / peak - 1;
      if (d < dd) { dd = d; from = peakAt; to = p.period; }
    }
    return { value: dd, from, to };
  }
  // Where a value stands among peers: rank 1 = best. lowerIsBetter for nothing here (drawdowns are negative: higher is better).
  function rankAmong(value, values) {
    const ns = values.filter(isNum).map(Number);
    if (!isNum(value) || !ns.length) return null;
    const v = Number(value), above = ns.filter(n => n > v).length, below = ns.filter(n => n < v).length;
    return { rank: above + 1, of: ns.length + 1, beats: below, share: below / ns.length };
  }
  function quartiles(values) {
    const ns = values.filter(isNum).map(Number).sort((a, b) => a - b);
    if (!ns.length) return null;
    const at = (q) => { const i = (ns.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return ns[lo] + (ns[hi] - ns[lo]) * (i - lo); };
    return { min: ns[0], q1: at(0.25), median: at(0.5), q3: at(0.75), max: ns[ns.length - 1], n: ns.length };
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

  // ---- Strategy, for display (16 Dec 2026) -----------------------------------------------------------------------------------
  // The stored strategy text is kept as it is; equivalent spellings are grouped for the filter and the cards only:
  // "Equity | Long/Short Equity" and "Long/Short Equity" are one group. When several are listed, the first names the group
  // (the full text stays on hover). A bare "Equity" says too little: "To check". Nothing stated: "Not stated".
  const STRATEGY_GROUPS = [[/long\s*\/\s*short/i, 'Long/short equity'], [/long[\s-]*bias/i, 'Long-biased equity'],
    [/market[\s-]*neutral|statistical arbitrage/i, 'Market neutral'], [/short[\s-]*bias/i, 'Short-biased'], [/global macro/i, 'Global macro']];
  function strategyGroup(p) {
    const raw = String((p && p.strategy_primary) || '').trim();
    if (!raw) return { group: 'Not stated', raw: '' };
    const detail = raw.includes('|') ? raw.split('|').slice(1).join('|').trim() : raw;
    const first = detail.split(',')[0].trim();
    for (const [re, g] of STRATEGY_GROUPS) if (re.test(first)) return { group: g, raw };
    if (/^equity$/i.test(detail)) return { group: 'To check', raw };
    return { group: first || 'To check', raw };
  }

  // ---- fund profile helpers (16 Dec 2026) ---------------------------------------------------------------------------------
  // A share class's stored monthly returns as one line: "2026: Jan +1.20% · Feb -0.40% ...". null when none is stored.
  const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function classMonthsLine(rows, classId) {
    const ms = (rows || []).filter(r => String(r.share_class_id) === String(classId) && /^\d{4}-\d{2}/.test(String(r.period || '')) && isNum(r.value))
      .map(r => ({ period: String(r.period).slice(0, 7), value: Number(r.value) })).sort((a, b) => a.period.localeCompare(b.period));
    if (!ms.length) return null;
    const byYear = new Map();
    for (const m of ms) { const y = m.period.slice(0, 4); if (!byYear.has(y)) byYear.set(y, []); byYear.get(y).push(MON3[Number(m.period.slice(5, 7)) - 1] + ' ' + fmtPct(m.value, 2)); }
    return [...byYear.entries()].map(([y, list]) => y + ': ' + list.join(' · ')).join('; ');
  }
  // One logged field change, readable: a blank old value reads "blank"; a source record reads as its source name.
  function logChange(d, label) {
    const lab = (k) => (typeof label === 'function' ? label(k) : k);
    const show = (v) => (v === null || v === undefined || v === '' ? 'blank' : typeof v === 'object' ? (v.source_name || v.url || 'source record') : String(v));
    const f = String(d.field || '');
    const name = f.startsWith('field_sources.') ? 'source of ' + lab(f.slice(14)) : lab(f);
    return name + ': ' + show(d.old) + ' → ' + show(d.new);
  }

  /* tmsOrder(rows, o) (18 Dec 2026): the one order for fund lists, by TMS bucket and how complete the figures are:
     High with every relevant value, High with some missing, Medium all, Medium some, Low all, Low some, Not classified (all,
     then some). Inside a group: the performance figure, best first (o.perf; a missing figure goes last and is never read as 0),
     then the name. o: { bucketOf(r) (default r.bucket), values(r) -> the relevant values (array), perf(r) -> a number or an array of numbers (compared in turn), null when missing,
     nameOf(r) }. -> { rows (sorted), groups: [{ key, bucket, complete, label, rows }] } (empty groups left out). */
  const TMS_RANK = { High: 0, Medium: 1, Low: 2 };
  function tmsOrder(rows, o) {
    o = o || {};
    const bucketOf = o.bucketOf || ((r) => r.bucket), values = o.values || (() => []), perf = o.perf || (() => null);
    const nameOf = o.nameOf || ((r) => String(r.name || ''));
    const keyed = (rows || []).map(r => { const b = bucketOf(r), bk = b in TMS_RANK ? b : null, vals = values(r) || [];
      const complete = vals.every(isNum), pv = [].concat(perf(r));
      return { r, bk, complete, rank: (bk ? TMS_RANK[bk] : 3) * 2 + (complete ? 0 : 1), pv: pv.map(v => (isNum(v) ? Number(v) : null)) }; });
    const byPerf = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const x = a[i] === undefined ? null : a[i], y = b[i] === undefined ? null : b[i];
      if (x === null && y === null) continue; if (x === null) return 1; if (y === null) return -1; if (x !== y) return y - x; } return 0; };
    keyed.sort((a, b) => a.rank - b.rank || byPerf(a.pv, b.pv)
      || nameOf(a.r).localeCompare(nameOf(b.r), undefined, { sensitivity: 'base', numeric: true }));
    const groups = [];
    for (const k of keyed) {
      let g = groups[groups.length - 1];
      if (!g || g.rank !== k.rank) { g = { rank: k.rank, key: (k.bk || 'none') + (k.complete ? '-all' : '-some'), bucket: k.bk, complete: k.complete,
        label: (k.bk || 'Not classified') + (k.complete ? ': all figures available' : ': some figures missing'), rows: [] }; groups.push(g); }
      g.rows.push(k.r);
    }
    return { rows: keyed.map(k => k.r), groups };
  }

  return { TMS_RANK, tmsOrder, F, isNum, num, fmtPct, fmtAumM, fundAum, text, parseIdentifiers, normName, strategyKeywords, buildIndex, matchPeer, dupIndex, newPeerDuplicates, dupCheck, coreName, trigramSimilarity, managerToken, vehicleOf, similarName, distinguishingWord, overrideReasonOk, suffixCopyOf, KNOWN_DIFFERENT, distinctPairs, legalNameMatch, brandOf, relatedIndex, relatedForIncoming, notSamePairs, RELATED_REVIEWED, mergeValues, strategyGroup,
    badges, links, linkIcons, LINK_TYPES, linkDomain, exposureTypes, filtersToQuery, queryToFilters, excelSerialToISO, detectMapping, percentScale, plottable, median,
    ENUMS, PERF, MONEY, LINKS, canon, standardize, checkPeer, BUCKET_DEF, bucketCheck, strategyFit, strategyOrder, FIT_TRAITS, taranisMonthly, compound, cumulative, maxDrawdown, rankAmong, quartiles, classMonthsLine, logChange };
});
