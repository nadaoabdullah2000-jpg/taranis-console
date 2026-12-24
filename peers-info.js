/* Taranis's Peers: "Peer's information" (24 Dec 2026). Allocators' notes on how their own hedge fund (or total-fund) portfolio
   performed, as With Intelligence reports them ("<investor>'s hedge funds portfolio returned x% for the 1-year period ending Q3,
   outperforming its y% benchmark"). Display only: it reads the alerts already stored in wi_mandates (investor_tag "Investor
   information" or "Performance") through the console's own read path (readAllRows, row-level security), and never writes.
   Which notes are kept (qualifies): a stated return of a portfolio of the INVESTOR, in a hedge fund portfolio or a hedge fund
   strategy portfolio (absolute return, diversifying, trend following, ...) or the total fund. A manager's own fund performance
   (investor type "hedge fund", a "View manager" link, no portfolio) is left out. One alert may hold several notes ("•"): each
   is read on its own. Return, benchmark and period are read from the text only where they are clear; the text is always kept.
   Pure parts (splitNotes, parseNote, qualifies, buildItems, filterItems) run in node for the tests; the tab is drawn in the
   browser through PeersPage.registerTab. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PeersInfo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const isNum = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  const r1 = (v) => Math.round(v * 10) / 10;
  const clean = (s) => String(s === null || s === undefined ? '' : s).replace(/\s+/g, ' ').trim();
  const NUM = '([-+−–]?\\d+(?:\\.\\d+)?)';

  // ---- the parts of an alert --------------------------------------------------------------------------------------------
  // the link labels of an alert: [{label}] (source_links:link_labels) or the stored [{label,url}]
  const labelsOf = (row) => (Array.isArray(row && row.source_links) ? row.source_links : []).map(l => clean(l && (l.label || l.text))).filter(Boolean);
  const NAV_LABEL = /^(view (investor|article|manager|intention|fund)|log in|update email|privacy|terms of use|unsubscribe)/i;
  // the subject With Intelligence links before the note ("San Joaquin's"), the first label that is not a navigation link
  function subjectOf(row) {
    const l = labelsOf(row).find(x => !NAV_LABEL.test(x) && x.length <= 80);
    return l || '';
  }
  // one alert may list several notes, separated by "•"
  function splitNotes(summary) {
    return String(summary || '').split(/\s*•\s*/).map(clean).filter(Boolean);
  }

  // ---- reading one note -------------------------------------------------------------------------------------------------
  const RET_RE = new RegExp('\\b(returned|was (up|down)|gained|lost|posted (?:a )?(?:return|gain|loss) of|delivered|generated)\\s+(?:a\\s+)?(?:(?:net\\s+)?return\\s+of\\s+)?' + NUM + '\\s?%', 'i');
  const BENCH_RE = [new RegExp(NUM + '\\s?%\\s+(?:policy\\s+|custom\\s+)?benchmark', 'i'), new RegExp('benchmark(?:\\s+return)?\\s+(?:of|at)\\s+' + NUM + '\\s?%', 'i')];
  const num = (s) => Number(String(s).replace(/[−–]/g, '-').replace(/^\+/, ''));
  const QEND = { Q1: 3, Q2: 6, Q3: 9, Q4: 12 };
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const MON_LABEL = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monIdx = (w) => MONTHS.indexOf(String(w || '').slice(0, 3).toLowerCase());

  // the period: "1-year period ending Q3" (the year from the note's date when the text has none), "fiscal year ended June 30,
  // 2026", "FY2026", "year-to-date", "calendar year 2025". Blank when unclear.
  function periodOf(text, noteDate) {
    const t = String(text || '');
    const d = /^\d{4}-\d{2}/.test(String(noteDate || '')) ? { y: Number(String(noteDate).slice(0, 4)), m: Number(String(noteDate).slice(5, 7)) } : null;
    let m = t.match(/\b(\d+|one|three|five|ten)[- ]years?(?:[- ]period)?\s+(?:ending|ended|to|through)\s+(Q[1-4])(?:\s*[' ]?(\d{4}|\d{2}))?/i);
    if (m) {
      const n = { one: 1, three: 3, five: 5, ten: 10 }[m[1].toLowerCase()] || Number(m[1]);
      const q = m[2].toUpperCase();
      let y = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : null, inferred = false;
      if (!y && d) { y = QEND[q] < d.m ? d.y : d.y - 1; inferred = true; }
      return { label: n + '-year to ' + q + (y ? ' ' + y : ''), years: n, end: y ? y + '-' + String(QEND[q]).padStart(2, '0') : null, inferred };
    }
    m = t.match(/\b(\d+|one|three|five|ten)[- ]years?(?:[- ]period)?\s+(?:ending|ended|to|through)\s+([A-Za-z]{3,9})\.?\s+(?:\d{1,2},?\s+)?(\d{4})/i);
    if (m && monIdx(m[2]) >= 0) {
      const n = { one: 1, three: 3, five: 5, ten: 10 }[m[1].toLowerCase()] || Number(m[1]);
      return { label: n + '-year to ' + MON_LABEL[monIdx(m[2])] + ' ' + m[3], years: n, end: m[3] + '-' + String(monIdx(m[2]) + 1).padStart(2, '0'), inferred: false };
    }
    m = t.match(/\bfiscal year\s+(?:ended|ending)\s+([A-Za-z]{3,9})\.?\s+(?:\d{1,2},?\s+)?(\d{4})/i);
    if (m && monIdx(m[1]) >= 0) return { label: 'Fiscal year to ' + MON_LABEL[monIdx(m[1])] + ' ' + m[2], years: 1, end: m[2] + '-' + String(monIdx(m[1]) + 1).padStart(2, '0'), inferred: false };
    m = t.match(/\b(?:for|in|during)\s+(?:the\s+)?(?:fiscal year\s+|FY\s?)(20\d{2})\b/i) || t.match(/\bFY\s?(20\d{2})\b/);
    if (m) return { label: 'FY' + m[1], years: 1, end: null, inferred: false };
    m = t.match(/\bcalendar year\s+(20\d{2})\b/i) || t.match(/\b(?:in|for)\s+(20\d{2})\b(?!\s*%)/);
    if (m) return { label: 'Calendar year ' + m[1], years: 1, end: m[1] + '-12', inferred: false };
    if (/\b(year[- ]to[- ]date|YTD)\b/i.test(t)) return { label: 'Year to date', years: null, end: null, inferred: false };
    return { label: '', years: null, end: null, inferred: false };
  }

  // the portfolio named before the verb ("liquid absolute return hedge fund portfolio")
  function portfolioOf(text) {
    const m = String(text || '').match(RET_RE);
    if (!m) return '';
    let p = clean(String(text).slice(0, m.index)).replace(/[,;]+$/, '');
    p = p.replace(/\s+and$/i, '');
    return p.length > 140 ? p.slice(0, 137) + '…' : p;
  }

  // what the portfolio is: hedge funds, a hedge fund strategy, or the total fund
  const SCOPE_HF = /\bhedge[- ]funds?\b|\bHFs?\b/i;
  const SCOPE_TOTAL = /\b(total|overall|entire|whole)\s+(fund|portfolio|plan|pension fund|trust)\b|\btotal[- ]fund\b/i;
  const SCOPE_STRAT = /\b(absolute[- ]return|diversif(?:ying|ied) (?:assets|strateg\w*|portfolio)|risk parity|trend[- ]following|managed futures|risk premia|long[- ]volatility|multi[- ]strateg\w*|global macro|crisis risk offset|tail[- ]risk|liquid alternatives?|liquid alts|opportunistic)\b/i;
  function scopeOf(text) {
    const t = String(text || '');
    if (SCOPE_HF.test(t)) return 'Hedge funds';
    if (SCOPE_TOTAL.test(t)) return 'Total fund';
    if (SCOPE_STRAT.test(t)) return 'Hedge fund strategy';
    return '';
  }

  // one note -> its figures. Numbers are percentage points (16.6 for "16.6%"); diff is return minus benchmark in points.
  function parseNote(text, noteDate) {
    const t = clean(text);
    const out = { text: t, ret: null, bench: null, diff: null, result: 'none', relation: '', period: periodOf(t, noteDate), portfolio: portfolioOf(t), scope: scopeOf(t) };
    const m = t.match(RET_RE);
    if (m) {
      let v = num(m[3]);
      if ((/down|lost|loss/i.test(m[1])) && v > 0) v = -v;   // "was down 6.3%", "lost 2%": a loss even without a minus sign
      out.ret = v;
    }
    for (const re of BENCH_RE) { const b = t.match(re); if (b) { out.bench = num(b[1]); break; } }
    const rel = t.match(/\b(outperform\w*|underperform\w*|beat(?:ing)?|trail\w*|lagg?\w*|match\w*|in line with)\b[^.]*?\bbenchmark/i);
    if (rel) out.relation = /^(outperform|beat)/i.test(rel[1]) ? 'beat' : /^(underperform|trail|lag)/i.test(rel[1]) ? 'missed' : 'matched';
    if (out.bench === null && out.relation === 'matched' && out.ret !== null) out.bench = out.ret;   // "matching its benchmark"
    if (out.ret !== null && out.bench !== null) {
      out.diff = r1(out.ret - out.bench);
      out.result = out.diff > 0 ? 'beat' : out.diff < 0 ? 'missed' : 'matched';
    } else if (out.relation) out.result = out.relation;   // a stated out/under-performance without a figure
    // the text says one thing and the figures another: the figures are shown, the note is flagged for a person
    out.conflict = !!(out.relation && out.diff !== null && out.relation !== out.result);
    return out;
  }

  // ---- which notes are kept ---------------------------------------------------------------------------------------------
  const MANAGER_TYPE = /^(hedge funds?|fund manager|asset manager|manager)$/i;
  function isManagerRow(row) {
    if (MANAGER_TYPE.test(clean(row && row.investor_type))) return true;
    return labelsOf(row).some(l => /^view manager$/i.test(l)) && !labelsOf(row).some(l => /^view investor$/i.test(l));
  }
  // why a note is left out ('' when it is kept)
  function whyOut(note, row) {
    if (isManagerRow(row)) return 'manager';
    if (note.ret === null) return 'no-return';
    if (!/\b(portfolio|program(?:me)?|allocation|asset class|total fund|plan)\b/i.test(note.text)) return 'no-portfolio';
    if (!note.scope) return 'not-hedge-fund';
    return '';
  }
  function qualifies(text, row, noteDate) { return !whyOut(parseNote(text, noteDate), row || {}); }

  // ---- the list ---------------------------------------------------------------------------------------------------------
  const dateOf = (row) => { for (const k of ['alert_date', 'source_email_date', 'created_at']) { const v = row && row[k]; if (v && /^\d{4}-\d{2}-\d{2}/.test(String(v))) return String(v).slice(0, 10); } return null; };
  const normKey = (s) => clean(s).toLowerCase().replace(/[’']/g, "'").replace(/[.;,\s]+$/, '');
  // rows -> items: one per kept note, newest first. The same note stored twice (a merged copy, or sent again later) is shown
  // once, on the date it was first noted; its later dates are kept in `seen`.
  function buildItems(rows) {
    const byKey = new Map();
    for (const row of (rows || [])) {
      if (!row || row.validation_status === 'pending') continue;
      const date = dateOf(row), subject = subjectOf(row);
      for (const part of splitNotes(row.intention_summary)) {
        const lead = subject && !normKey(part).startsWith(normKey(subject)) ? subject + ' ' : '';
        const text = lead + part.replace(/^[a-z]/, (c) => (lead ? c : c.toUpperCase()));
        const note = parseNote(text, date);
        if (whyOut(note, row)) continue;
        const key = normKey(row.investor_name || subject) + '|' + normKey(part);
        const item = { key, id: row.id, investor: clean(row.investor_name) || subject.replace(/['’]s?$/, '') || 'Not stated', type: clean(row.investor_type), country: clean(row.investor_country),
          date, url: /^https?:\/\//i.test(String(row.view_investor_url || '')) ? String(row.view_investor_url) : null, ...note, seen: date ? [date] : [] };
        const had = byKey.get(key);
        if (!had) { byKey.set(key, item); continue; }
        const seen = [...new Set(had.seen.concat(item.seen))].sort();
        const first = (item.date && (!had.date || item.date < had.date)) ? item : had;
        byKey.set(key, Object.assign({}, first, { url: first.url || had.url || item.url, type: first.type || had.type || item.type, country: first.country || had.country || item.country, seen }));
      }
    }
    return [...byKey.values()].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(a.investor).localeCompare(String(b.investor)) || (a.ret === null) - (b.ret === null));
  }

  const RESULT_WORD = { beat: 'Beat benchmark', missed: 'Missed benchmark', matched: 'Matched benchmark', none: 'No benchmark' };
  // filters: q (free text), types (investor types; 'n/a' for none stated), results (beat / missed / matched / none)
  function filterItems(items, f) {
    f = f || {};
    const q = clean(f.q).toLowerCase(), types = f.types || [], results = f.results || [];
    return (items || []).filter(it => {
      if (types.length && !types.includes(it.type || 'n/a')) return false;
      if (results.length && !results.includes(it.result)) return false;
      if (q && ![it.investor, it.type, it.country, it.portfolio, it.text, it.period && it.period.label].join(' ').toLowerCase().includes(q)) return false;
      return true;
    });
  }
  function facets(items) {
    const t = new Map(), r = new Map();
    for (const it of items || []) { const k = it.type || 'n/a'; t.set(k, (t.get(k) || 0) + 1); r.set(it.result, (r.get(it.result) || 0) + 1); }
    return { types: [...t.entries()].sort((a, b) => (a[0] === 'n/a') - (b[0] === 'n/a') || b[1] - a[1] || a[0].localeCompare(b[0])).map(([key, n]) => ({ key, n })),
      results: ['beat', 'missed', 'matched', 'none'].map(key => ({ key, n: r.get(key) || 0 })) };
  }
  const fmtPts = (v) => (isNum(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + ' pts' : '');
  const fmtPctTxt = (v) => (isNum(v) ? (v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%' : '');

  // the PostgREST query: both tags (any case), every row that is not waiting for validation, newest first with a tiebreaker
  const SELECT = 'id,investor_name,investor_type,investor_country,investor_tag,intention_summary,view_investor_url,alert_date,source_email_date,created_at,validation_status,source_links:link_labels';
  const QUERY = 'select=' + SELECT + '&and=(or(investor_tag.ilike.investor*information,investor_tag.ilike.performance),or(validation_status.is.null,validation_status.neq.pending))&order=id.desc';

  const api = { splitNotes, parseNote, periodOf, portfolioOf, scopeOf, qualifies, whyOut, buildItems, filterItems, facets, subjectOf, fmtPts, fmtPctTxt, RESULT_WORD, QUERY };

  // ---- the tab (browser only) -------------------------------------------------------------------------------------------
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const boot = () => {
      const PP = window.PeersPage;
      if (!PP || !PP.registerTab || typeof el !== 'function') return;
      const A = PP.api;
      const ST = { status: 'idle', items: null, error: null, at: null };
      async function load() {
        ST.status = 'loading'; ST.error = null;
        try { ST.items = buildItems(await readAllRows('wi_mandates', QUERY, 'peers.info', {})); ST.status = 'ready'; ST.at = new Date(); }
        catch (e) { ST.status = 'error'; ST.error = String((e && e.message) || e || 'Unknown error'); }
      }
      const F = () => { const f = A.filters(); return { q: f.piq || '', types: f.pitype || [], results: f.pibeat || [] }; };
      ensureCss();

      function draw(host) {
        clear(host);
        host.appendChild(el('h3', { class: 'pz-h3 pz-h3-0', id: 'pi-title' }, "Peer's information"));
        host.appendChild(el('p', { class: 'pz-intro' }, 'How allocators\' own hedge fund portfolios performed, from With Intelligence\'s investor notes stored with the alerts. '
          + 'Return, benchmark and period are read from the note where it states them clearly; otherwise the cell is blank and the full note is under "Full note". '
          + 'Notes about a manager\'s own fund are left out.'));
        const box = el('div', { class: 'pi-box' });
        host.appendChild(box);
        // on a narrow screen the tab row scrolls: bring this tab into view (the row only, never the page)
        requestAnimationFrame(() => { const t = document.querySelector('.pz-navtab[data-tab="info"]'), row = t && t.parentNode;
          if (row && row.scrollWidth > row.clientWidth) row.scrollLeft = Math.max(0, t.offsetLeft - row.offsetLeft - 8); });
        if (ST.status === 'ready') return drawReady(box);
        if (ST.status === 'error') return drawError(box);
        box.appendChild(el('p', { class: 'pi-state', role: 'status', 'aria-live': 'polite' }, el('span', { class: 'pi-spin', 'aria-hidden': 'true' }), 'Loading the investor notes…'));
        if (ST.status !== 'loading') load().then(() => { if (box.isConnected) draw(host); });
        else { const wait = setInterval(() => { if (ST.status !== 'loading') { clearInterval(wait); if (box.isConnected) draw(host); } }, 150); }
      }
      function drawError(box) {
        box.appendChild(el('div', { class: 'pi-state pi-err', role: 'alert' },
          el('b', null, 'The investor notes could not be read.'), ' ', ST.error || '',
          el('div', null, el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { ST.status = 'idle'; draw(box.parentNode); } }, 'Try again'))));
      }
      function drawReady(box) {
        const all = ST.items || [];
        if (!all.length) {
          box.appendChild(el('div', { class: 'empty pi-state' }, el('div', { class: 'big' }, 'No portfolio notes yet'),
            el('p', null, 'No stored With Intelligence investor note states how an allocator\'s hedge fund portfolio performed. They appear here as alerts arrive.')));
          return;
        }
        const f = F(), fc = facets(all);
        const qIn = el('input', { type: 'search', class: 'search', id: 'pi-q', placeholder: 'Investor, portfolio, country or words in the note', value: f.q, 'aria-describedby': 'pi-count' });
        const typeSel = el('select', { id: 'pi-type', class: 'pz-sortsel' }, el('option', { value: '' }, 'All investor types (' + all.length + ')'),
          ...fc.types.map(o => el('option', { value: o.key }, (o.key === 'n/a' ? 'Type not stated' : o.key) + ' (' + o.n + ')')));
        typeSel.value = f.types[0] || '';
        const resSel = el('select', { id: 'pi-res', class: 'pz-sortsel' }, el('option', { value: '' }, 'Any result'),
          ...fc.results.filter(o => o.n || f.results.includes(o.key)).map(o => el('option', { value: o.key }, RESULT_WORD[o.key] + ' (' + o.n + ')')));
        resSel.value = f.results[0] || '';
        const reset = el('button', { class: 'btn btn-sm', type: 'button', onclick: () => { A.setFilter('piq', ''); A.setFilter('pitype', []); A.setFilter('pibeat', []); qIn.value = ''; typeSel.value = ''; resSel.value = ''; upd(); } }, 'Clear filters');
        const bar = el('div', { class: 'pi-bar', role: 'search', 'aria-label': 'Filter the investor notes' },
          el('label', { class: 'pi-f pi-fq' }, el('span', { class: 'find-lab' }, 'Search'), qIn),
          el('label', { class: 'pi-f' }, el('span', { class: 'find-lab' }, 'Investor type'), typeSel),
          el('label', { class: 'pi-f' }, el('span', { class: 'find-lab' }, 'Against benchmark'), resSel), reset);
        const count = el('p', { class: 'pz-muted', id: 'pi-count', role: 'status', 'aria-live': 'polite' });
        const out = el('div', { class: 'pi-out' });
        box.append(bar, count, out);
        let tm = null;
        qIn.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { A.setFilter('piq', qIn.value.trim()); upd(); }, 200); });
        typeSel.addEventListener('change', () => { A.setFilter('pitype', typeSel.value ? [typeSel.value] : []); upd(); });
        resSel.addEventListener('change', () => { A.setFilter('pibeat', resSel.value ? [resSel.value] : []); upd(); });
        function upd() {
          const g = F(), list = filterItems(all, g), filtered = !!(g.q || g.types.length || g.results.length);
          reset.hidden = !filtered;
          count.textContent = filtered ? list.length + ' of ' + all.length + ' notes' : all.length + ' notes, newest first';
          clear(out);
          if (!list.length) { out.appendChild(el('div', { class: 'empty pi-state' }, el('div', { class: 'big' }, 'No note matches these filters'), el('p', null, 'Change the search or the filters, or clear them.'))); return; }
          out.appendChild(table(list));
        }
        upd();
        box.appendChild(el('p', { class: 'pz-updated' }, 'Read ' + (ST.at ? ST.at.toLocaleString() : '') + ' from the stored alerts. "Points" is the portfolio\'s return minus its benchmark. '
          + 'A year shown without one in the note is taken from the note\'s date (marked *).'));
      }
      const cellPct = (v) => el('td', { class: 'num' + (isNum(v) ? (v < 0 ? ' neg' : '') : ' na') }, isNum(v) ? fmtPctTxt(v) : el('span', { title: 'Not stated clearly in the note' }, '–'));
      function table(list) {
        const th = (t, cls) => el('th', { scope: 'col', class: cls || null }, t);
        const t = el('table', { class: 'pz-table pi-table', 'aria-labelledby': 'pi-title' },
          el('caption', { class: 'pi-cap' }, 'Investor notes on hedge fund portfolio performance, newest first'),
          el('thead', null, el('tr', null, th('Investor'), th('Type'), th('Country'), th('Portfolio and note'), th('Period'), th('Return', 'num'), th('Benchmark', 'num'), th('Against benchmark', 'num'), th('Note date'), th('With Intelligence'))),
          el('tbody', null, ...list.map(row)));
        return A.scrollTable ? A.scrollTable(t) : el('div', { class: 'pz-scroll' }, t);
      }
      function row(it) {
        const res = it.result, diffTxt = isNum(it.diff) ? fmtPts(it.diff) : '';
        const vs = el('td', { class: 'num' }, el('span', { class: 'pi-res pi-res-' + res }, res === 'none' ? 'No benchmark' : (diffTxt && it.diff !== 0 ? diffTxt + ' ' : '') + (res === 'beat' ? 'beat' : res === 'missed' ? 'missed' : 'matched')),
          it.conflict ? el('span', { class: 'pi-flag', title: 'The note\'s words and its figures disagree: check the note' }, ' check') : null);
        const link = it.url ? (typeof siteLink === 'function' ? siteLink(it.url, 'Investor', { cls: 'pz-link' }) : null) || el('a', { class: 'pz-link', href: it.url, target: '_blank', rel: 'noopener noreferrer' }, 'Investor ↗') : el('span', { class: 'na' }, 'No link');
        return el('tr', null,
          el('th', { scope: 'row', class: 'pi-inv' }, it.investor),
          el('td', null, it.type || el('span', { class: 'na' }, 'Not stated')),
          el('td', null, it.country || el('span', { class: 'na' }, 'Not stated')),
          el('td', { class: 'pi-port' }, el('span', null, it.portfolio || it.scope || 'Portfolio'), it.scope ? el('span', { class: 'pz-badge' }, it.scope) : null,
            el('details', { class: 'pi-note' }, el('summary', null, 'Full note'), el('p', null, it.text), it.seen && it.seen.length > 1 ? el('p', { class: 'pz-muted' }, 'Also noted on ' + it.seen.slice(1).join(', ')) : null)),
          el('td', { class: 'pi-per' }, it.period && it.period.label ? it.period.label + (it.period.inferred ? ' *' : '') : el('span', { class: 'na', title: 'Not stated clearly in the note' }, '–')),
          cellPct(it.ret), cellPct(it.bench), vs,
          el('td', { class: 'pi-date' }, it.date || '–'),
          el('td', null, link));
      }
      function ensureCss() {
        if (document.getElementById('pi-css')) return;
        const st = document.createElement('style'); st.id = 'pi-css';
        st.textContent = '.pi-bar{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:flex-end;margin:0 0 6px}.pi-f{display:flex;flex-direction:column;gap:2px}.pi-fq{flex:1 1 260px;min-width:0}.pi-fq input{width:100%;box-sizing:border-box}'
          + '.pi-state{padding:14px;border:1px dashed var(--rule,#9FDCE9);border-radius:10px;margin:6px 0}.pi-err{border-style:solid;border-color:var(--bad,#936400);color:var(--ink,#14131B)}.pi-err .btn{margin-top:8px}'
          + '.pi-spin{display:inline-block;width:12px;height:12px;margin-right:8px;border:2px solid var(--rule,#9FDCE9);border-top-color:var(--accent,#00657B);border-radius:50%;animation:pi-spin 1s linear infinite;vertical-align:-2px}@keyframes pi-spin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.pi-spin{animation:none}}'
          + '.pi-cap{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}.pi-table tbody th[scope=row]{font-weight:600;text-align:left;min-width:160px;vertical-align:top;font-size:11.5px;padding:8px 10px}.pi-bar input,.pi-bar select{min-height:32px;box-sizing:border-box}.pi-port{min-width:220px;max-width:360px}.pi-port .pz-badge{margin-left:6px}'
          + '.pi-note summary{cursor:pointer;font-size:10.5px;color:var(--accent,#00657B);margin-top:3px}.pi-note p{margin:4px 0 0;font-size:11px;line-height:1.45;overflow-wrap:anywhere}.pi-per,.pi-date{white-space:nowrap}'
          + '.pi-res{display:inline-block;font-size:10.5px;font-weight:600;padding:1px 7px;border-radius:999px;white-space:nowrap;border:1px solid var(--rule,#9FDCE9)}.pi-res-beat{color:var(--good,#00657B);border-color:currentColor}.pi-res-missed{color:var(--bad,#936400);border-color:currentColor}.pi-res-matched{color:var(--ink-2,#00657B)}.pi-res-none{color:var(--ink-3,#00657B);border-style:dashed;font-weight:400}'
          + '.pi-flag{font-size:10px;color:var(--signal,#936400)}.pi-table .na{color:var(--ink-3,#00657B)}'
          + '@media (max-width:640px){.pi-bar{flex-direction:column;align-items:stretch}.pi-fq{flex:none}.pi-f select{width:100%}.pi-port{min-width:180px}.pi-table tbody th[scope=row]{min-width:120px}}';
        document.head.appendChild(st);
      }
      PP.registerTab('info', "Peer's information", draw, { before: 'profiles' });
    };
    boot();
  }
  return api;
});
