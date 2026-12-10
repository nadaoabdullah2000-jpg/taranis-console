/* Run with: npm test
   The list sort (every option, both directions, empties last) and the
   emerging-managers filter, on the functions as they stand in app.js. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const grab = (a, b) => {
  const i = src.indexOf(a);
  assert.ok(i > -1, 'not found: ' + a);
  return src.slice(i, src.indexOf(b, i));
};
const store = {};
const ctx = { Date, Number, JSON, Intl, Array, String, isFinite, URL,
  localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } },
  OPPS_COUNTRY_NAMES: { GB: 'United Kingdom', US: 'United States', CH: 'Switzerland' },
  techOf: () => false, techAlertOnly: (m) => !!(m && m._soft), cardTechAlertOnly: (m) => !!(m && m._soft), crit3Count: (m) => (m && m._c3) || 0, techFromProfile: () => false, TECH_QUOTE: /^With Intelligence profile \((Grok|theme line|Central Bot)\): "/, evidenceObj: (m) => (m && m.evidence && typeof m.evidence === 'object') ? m.evidence : {}, techSetByPerson: (m) => /^Set by a person/.test(String((m && m.tech_signal) || '')), asText: (v) => Array.isArray(v) ? v.join(' ') : String(v || ''),
  // The verdict as app.js reads it, and the criteria met (given on the test rows).
  bandOf: (m) => String((m && m.new_qualification) || (m && m.qualification) || 'uncertain').trim().toLowerCase(),
  // The test rows give their score and verdict directly; the calculated view (calcOf, 7 Dec 2026) is checked against the
  // real rule by the browser tests, so here it defers to the given values.
  calcOf: () => null,
  critOf: (m) => (m && m._crit) || [false, false, false],
  // Long/short evidence rank (lsTier, 13 Nov 2026): given on the test rows, 1 when not given.
  lsTier: (m) => (m && m._ls) || 1 };
vm.createContext(ctx);
vm.runInContext(grab('const SOURCE_ICONS = {', '// The icon: a small chip')
  + grab('function oppsSortNote(', '\n') + '\n'
  + grab('const RE_THEMES_LINE = ', 'function techOf(m, t) {')
  + grab('const LIST_SORTS = [', '// The Sort dropdown')
  + grab('function assetMatches(', '// A row\'s verdict is new_qualification')
  // The intention rank is given on the test rows (_ir); the classifier itself is tested in investment-intent.test.mjs.
  + '\nintentRank = (m) => (m && m._ir) || 0; intentLsPrimary = (m) => (m && m._lsp) || 0; intentThemesPrimary = (m) => (m && m._thp) || 0;'
  + '\nthis.sortMandates = sortMandates; this.LIST_SORTS = LIST_SORTS; this.emergingOf = emergingOf; this.listPasses = listPasses; this.assetOptsFor = assetOptsFor; this.ASSET_OPTS = ASSET_OPTS;'
  + ' this.platformKind = platformKind; this.iconnNative = iconnNative; this.platformLabel = platformLabel; this.hasPreqinInfo = hasPreqinInfo; this.oppsSortNote = oppsSortNote;', ctx);
const ids = (rows) => rows.map(r => r.id);

const ROWS = [
  { id: 1, investor_name: 'beta Capital',  investor_country: 'US', new_qualification: 'matched',   new_fit_score: '0.9',  fit_score: 1,   alert_date: '2026-10-02', ticket_max_usd: '10000000', aum_usd: 9e8 },
  { id: 2, investor_name: 'Alpha Fund',    investor_country: 'GB', new_qualification: 'needs_data', new_fit_score: null, fit_score: 1,   alert_date: '2026-11-01', ticket_min_usd: 500000,     aum_usd: '1200000000' },
  { id: 3, investor_name: 'Zeta Partners', investor_country: '',   new_qualification: 'uncertain',  new_fit_score: 0.65, alert_date: null, created_at: '2026-09-01T10:00:00Z' },
  { id: 4, investor_name: 'Ünder Trust',   investor_country: 'CH', new_qualification: 'low',        new_fit_score: 0.2,  alert_date: '2026-08-15', ticket_max_usd: 2000000, aum_usd: 0 },
  { id: 5, investor_name: '',              organization_name: '',  qualification: 'uncertain', fit_score: '0.75', alert_date: '2026-07-01',
    _intentions: [{ alert_date: '2026-07-01' }, { alert_date: '2026-11-03' }] }
];

test('every sort option is wired, and the dropdown keeps its keys', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.LIST_SORTS.map(([k]) => k))),
    ['best', 'score_asc', 'latest', 'oldest', 'ticket', 'ticket_asc', 'aum', 'aum_asc', 'name', 'name_desc', 'country', 'unread']);
});

test('score sorts as a number and follows the verdict, not the stale intake score', () => {
  // #2 has a verdict but no re-score: its old fit_score of 1 must not put it first. Best match first goes by the
  // effective score (6 Dec 2026): highest first, no score last.
  const best = ctx.sortMandates(ROWS, 'best');
  assert.notEqual(best[0].id, 2, 'the stale intake score never leads');
  const fits = best.map(m => m.new_qualification ? (m.new_fit_score == null ? -1 : Number(m.new_fit_score)) : Number(m.fit_score));
  for (let i = 1; i < fits.length; i++) assert.ok(fits[i - 1] >= fits[i], 'scores never rise down the list');
  assert.deepEqual(ids(ctx.sortMandates(ROWS, 'score_asc')), [4, 3, 5, 1, 2]);   // no score is last both ways
});

test('dates sort as dates; a folded card uses its newest alert', () => {
  assert.deepEqual(ids(ctx.sortMandates(ROWS, 'latest')), [5, 2, 1, 3, 4]);
  assert.deepEqual(ids(ctx.sortMandates(ROWS, 'oldest')), [4, 3, 1, 2, 5]);
});

test('ticket and AUM sort as numbers (text "10000000" is not below "2000000"), empties last', () => {
  assert.deepEqual(ids(ctx.sortMandates(ROWS, 'ticket')), [1, 4, 2, 5, 3]);
  assert.deepEqual(ids(ctx.sortMandates(ROWS, 'ticket_asc')), [2, 4, 1, 5, 3]);
  assert.deepEqual(ids(ctx.sortMandates(ROWS, 'aum')).slice(0, 2), [2, 1]);
  assert.deepEqual(ids(ctx.sortMandates(ROWS, 'aum_asc')).slice(0, 2), [1, 2]);
});

test('names sort A–Z / Z–A ignoring case and accents; blank names last', () => {
  assert.deepEqual(ids(ctx.sortMandates(ROWS, 'name')), [2, 1, 4, 3, 5]);
  assert.deepEqual(ids(ctx.sortMandates(ROWS, 'name_desc')), [3, 4, 1, 2, 5]);
  assert.deepEqual(ids(ctx.sortMandates(ROWS, 'country')).slice(0, 3), [4, 2, 1]);   // Switzerland, United Kingdom, United States
});

test('sorting does not change the rows it is given', () => {
  const copy = ROWS.slice();
  ctx.sortMandates(ROWS, 'name');
  assert.deepEqual(ids(ROWS), ids(copy));
  assert.equal(ctx.sortMandates(null, 'best').length, 0);
});

test('emerging managers: Yes / No / Unknown from the profile, never guessed', () => {
  assert.equal(ctx.emergingOf({ open_to_emerging_managers: true }), 'yes');
  assert.equal(ctx.emergingOf({ open_to_emerging_managers: false }), 'no');
  assert.equal(ctx.emergingOf({ open_to_emerging_managers: null }), 'unknown');
  assert.equal(ctx.emergingOf({}), 'unknown');
  // 4 Dec 2026: the record's own value, as the score uses it; another alert folded into the card does not change it.
  assert.equal(ctx.emergingOf({ open_to_emerging_managers: null, _intentions: [{ open_to_emerging_managers: false }] }), 'unknown');
  assert.equal(ctx.emergingOf({ open_to_emerging_managers: false, _intentions: [{ open_to_emerging_managers: true }] }), 'no');
  const F = { q: '', country: '', type: '', strategy: '', asset: '', tmin: '', emerging: 'unknown' };
  assert.equal(ctx.listPasses({ open_to_emerging_managers: null }, F), true);
  assert.equal(ctx.listPasses({ open_to_emerging_managers: true }, F), false);
  assert.equal(ctx.listPasses({ open_to_emerging_managers: true }, F, 'emerging'), true);
});

const vmArr = (x) => JSON.parse(JSON.stringify(x));
test('strategy -> asset class: a strategy lists and selects only its own asset classes', () => {
  const opts = vmArr(ctx.assetOptsFor('equity_long_short'));
  assert.deepEqual(opts.map(o => o[0]), ['', 'hedge', 'equity']);
  assert.equal(opts[0][1], 'All asset classes');
  assert.equal(vmArr(ctx.assetOptsFor('')).length, vmArr(ctx.ASSET_OPTS).length);
  const els = { strategies: ['equity_long_short'], asset_classes: ['Equity'] };
  const tech = { strategies: '["equity"]', asset_classes: '["Semiconductors"]' };
  const pe = { strategies: ['buyout'], asset_classes: ['Private Equity'] };
  const elsPE = { strategies: ['equity_long_short'], asset_classes: ['Private Equity'] };
  const noAssets = { strategies: ['Equity-Long/Short'], asset_classes: [] };
  const F = (s, a) => ({ q: '', country: '', type: '', strategy: s, asset: a || '', tmin: '', emerging: '' });
  assert.equal(ctx.listPasses(els, F('equity_long_short')), true);
  assert.equal(ctx.listPasses(tech, F('equity_long_short')), true);
  assert.equal(ctx.listPasses(tech, F('equity_long_short', 'equity')), true);    // sector equity is listed equity
  assert.equal(ctx.listPasses(tech, F('equity_long_short', 'hedge')), false);    // one class picked
  assert.equal(ctx.listPasses(elsPE, F('equity_long_short')), false);            // PE is not an ELS class
  assert.equal(ctx.listPasses(noAssets, F('equity_long_short')), true);          // nothing contradicts it
  assert.equal(ctx.listPasses(pe, F('equity_long_short')), false);
  assert.equal(ctx.listPasses(pe, F('private_equity')), true);
  assert.equal(ctx.listPasses(pe, F('', 'equity')), false);                       // private equity is not listed equity
  assert.equal(ctx.listPasses({ strategies: ['cta'], asset_classes: ['Hedge Funds'] }, F('cta')), true);
  assert.equal(ctx.listPasses({ strategies: ['credit'], asset_classes: ['Hedge Funds'] }, F('credit')), true);
});

test('Technology focus filter: Yes / Not stated / No', () => {
  const F = (t) => ({ q: '', country: '', type: '', strategy: '', asset: '', tmin: '', emerging: '', tech: t });
  assert.equal(ctx.listPasses({ is_tech_investor: null }, F('unknown')), true);
  assert.equal(ctx.listPasses({ is_tech_investor: false }, F('no')), true);
  assert.equal(ctx.listPasses({ is_tech_investor: false }, F('unknown')), false);
  assert.equal(ctx.listPasses({ is_tech_investor: null }, F('yes')), false);   // techOf is stubbed false here
  assert.equal(ctx.listPasses({ is_tech_investor: null }, F('')), true);
});

test('best match first (6 Dec 2026): score, then criteria met, then affirmative intention; IAS 100% above every 95%; Albacore below equal profiles with a positive theme', () => {
  const rows = [
    { id: 90, new_qualification: 'matched', new_fit_score: 0.95, _c3: 3, _ir: 14 },   // 95%, strong intention
    { id: 91, new_qualification: 'matched', new_fit_score: 1,    _c3: 3, _ir: 5 },    // IAS-like: 100%, weaker intention
    { id: 92, new_qualification: 'matched', new_fit_score: 0.95, _c3: 3, _ir: 0 },    // Albacore-like: AI restricted, counts 0
    { id: 93, new_qualification: 'matched', new_fit_score: 0.95, _c3: 3, _ir: 4 },    // same score, positive AI
    { id: 94, new_qualification: 'matched', new_fit_score: 0.95, _c3: 2, _ir: 15 },   // fewer criteria, same score
    { id: 95, new_qualification: 'uncertain', new_fit_score: 0.6, _c3: 3, _ir: 15 },  // lower score never above a higher one
    { id: 96, new_qualification: 'needs_data', new_fit_score: null, _c3: 0 }
  ];
  const want = [91, 90, 93, 92, 94, 95, 96];
  assert.deepEqual(ids(ctx.sortMandates(rows, 'best')), want);
  assert.deepEqual(ids(ctx.sortMandates(rows.slice().reverse(), 'best')), want);
});

test('best match first: within a verdict, a stated tech interest before a themes line, before alert text (12 Nov 2026)', () => {
  const grok = (q) => 'With Intelligence profile (Grok): "' + q + '"';
  const rows = [
    { id: 20, new_qualification: 'matched', new_fit_score: 1,    is_tech_investor: true, _crit: [true, true, true],
      tech_signal: 'With Intelligence profile (theme line): "primary investment themes over the next 12-18 months target artificial intelligence"' },  // AARP-like
    { id: 21, new_qualification: 'matched', new_fit_score: 0.9,  is_tech_investor: true, _crit: [true, true, false],
      tech_signal: grok('Plans to increase its investments in AI and other high-growth companies.') },
    { id: 22, new_qualification: 'matched', new_fit_score: 0.89, is_tech_investor: null, _crit: [true, true, false] },     // low match
    { id: 23, new_qualification: 'matched', new_fit_score: 1,    is_tech_investor: true, _crit: [true, true, false],
      tech_signal: grok('Key sectors of interest include AI and related technologies.') },
    { id: 24, new_qualification: 'uncertain', new_fit_score: 0.74, is_tech_investor: true, _crit: [true, true, false],
      tech_signal: grok('Key sectors of interest include AI.') }   // Review stays below every match
  ];
  // 17 Nov 2026: the score comes first within a verdict (100% above 90% above 89%), then the evidence tiers:
  // #23 (stated tech) before #20 (themes line) at 100%.
  assert.deepEqual(ids(ctx.sortMandates(rows, 'best')), [23, 20, 21, 22, 24]);
});

test('best match first: within Matched, long/short equity before equity hedge before plain equity (13 Nov 2026)', () => {
  const r = (id, ls, tier) => ({ id, new_qualification: 'matched', new_fit_score: 1, _ls: ls, is_tech_investor: true,
    tech_signal: 'Set by a person: x' });
  const out = ctx.sortMandates([r(1, 3), r(2, 1), r(3, 2)], 'best').map(m => m.id);
  assert.deepEqual(out, [2, 3, 1]);
});

test('best match first: criteria met first (3/3 > 2/3 > 1/3 > 0/3), then the verdict (Matched before Under review), then the fit score; alert-text-only technology last among equals (4 Dec 2026)', () => {
  const rows = [
    { id: 40, new_qualification: 'matched',   new_fit_score: 1,    _c3: 2 },
    { id: 41, new_qualification: 'matched',   new_fit_score: 0.95, _c3: 3 },
    { id: 42, new_qualification: 'uncertain', new_fit_score: 0.6,  _c3: 3 },   // 3/3 Review above 2/3 Matched
    { id: 43, new_qualification: 'matched',   new_fit_score: 0.95, _c3: 3, _soft: true },
    { id: 44, new_qualification: 'matched',   new_fit_score: 0.9,  _c3: 1 },
    { id: 45, new_qualification: 'uncertain', new_fit_score: 0.55, _c3: 2 },
    { id: 46, new_qualification: 'uncertain', new_fit_score: 0.45, _c3: 0 },
    { id: 47, new_qualification: 'matched',   new_fit_score: 1,    _c3: 3 }
  ];
  // Score first (6 Dec 2026): 100% (3/3 before 2/3), then 95% (alert-text-only technology last), 90%, 60%, 55%, 45%.
  assert.deepEqual(ids(ctx.sortMandates(rows, 'best')), [47, 40, 41, 43, 44, 42, 45, 46]);
});

test('best match first: criteria, then primary Long/Short Equity, then primary AI / FinTech / technology themes, then verdict, then effective score (4 Dec 2026)', () => {
  // _lsp primary L/S (1/0); _thp primary themes (AI 4 + FinTech 2 + technology 1); _ir all mentions (ties only).
  const rows = [
    { id: 60, new_qualification: 'matched',   new_fit_score: 1,    _c3: 3 },                          // no stated intention
    { id: 61, new_qualification: 'uncertain', new_fit_score: 0.6,  _c3: 3, _lsp: 1, _ir: 8 },         // primary L/S, Review
    { id: 62, new_qualification: 'matched',   new_fit_score: 0.95, _c3: 3, _thp: 6, _ir: 6 },         // primary AI + FinTech
    { id: 63, new_qualification: 'matched',   new_fit_score: 0.9,  _c3: 3, _thp: 6, _ir: 6 },         // same, lower score
    { id: 64, new_qualification: 'uncertain', new_fit_score: 0.7,  _c3: 3, _thp: 6, _ir: 6 },         // same, Review
    { id: 65, new_qualification: 'matched',   new_fit_score: 1,    _c3: 2, _lsp: 1, _thp: 7, _ir: 15 }, // 2/3 never above 3/3
    { id: 66, new_qualification: 'matched',   new_fit_score: 0.85, _c3: 3, _thp: 1, _ir: 1 },         // technology focus (primary)
    { id: 67, new_qualification: 'matched',   new_fit_score: 0.85, _c3: 3, _ir: 0.25 },               // technology on a themes line only
    { id: 69, new_qualification: 'matched',   new_fit_score: 0.95, _c3: 3 },                          // incidental AI mention: counts 0
    { id: 68, new_qualification: 'needs_data', new_fit_score: null, _c3: 0 }                           // missing intention data
  ];
  // Score first (6 Dec 2026): 100% (3/3 before 2/3), 95% (stronger intention first), 90%, 85% (technology focus before
  // a themes line), 70%, 60%, no score.
  const want = [60, 65, 62, 69, 63, 66, 67, 64, 61, 68];
  assert.deepEqual(ids(ctx.sortMandates(rows, 'best')), want);
});

test('equal criteria, intention, verdict and score: smaller ticket, then smaller fund minimum, then Switzerland > UK (London first) > UAE > others, then Preqin info; missing values last, never above a higher criteria count (6 Dec 2026)', () => {
  const r = (id, o) => ({ id, new_qualification: 'matched', new_fit_score: 0.95, _c3: 3, ...o });
  const rows = [
    r(70, { ticket_min_usd: 30e6, investor_country: 'CH' }),
    r(71, { ticket_min_usd: 10e6, investor_country: 'US' }),                              // smaller ticket wins
    r(72, { ticket_min_usd: null, investor_country: 'CH' }),                              // no ticket: after stated ones
    r(73, { ticket_min_usd: 30e6, min_manager_aum_usd: 5e8, investor_country: 'US' }),    // fund minimum 500m before 1bn
    r(74, { ticket_min_usd: 30e6, min_manager_aum_usd: 1e9, investor_country: 'CH' }),
    r(75, { ticket_min_usd: 30e6, min_manager_aum_usd: 1e9, investor_country: 'GB', investor_city: 'Manchester' }),
    r(76, { ticket_min_usd: 30e6, min_manager_aum_usd: 1e9, investor_country: 'GB', investor_city: 'London' }),
    r(77, { ticket_min_usd: 30e6, min_manager_aum_usd: 1e9, investor_country: 'AE' }),
    r(78, { ticket_min_usd: 30e6, min_manager_aum_usd: 1e9, investor_country: 'US', _allocs: [{ preqin_url: 'https://pro.preqin.com/x' }] }),
    r(79, { ticket_min_usd: 30e6, min_manager_aum_usd: 1e9, investor_country: 'US' }),
    { id: 80, new_qualification: 'matched', new_fit_score: 1, _c3: 2, ticket_min_usd: 1e6, investor_country: 'CH' }  // 100%: first (score leads)
  ];
  const want = [80, 71, 73, 74, 76, 75, 77, 78, 79, 70, 72];
  assert.deepEqual(ids(ctx.sortMandates(rows, 'best')), want);
  assert.deepEqual(ids(ctx.sortMandates(rows.slice().reverse(), 'best')), want);
});

test('best match first: a single record sorts to itself, in any input order', () => {
  const rows = [{ id: 1, new_qualification: 'matched', new_fit_score: 1, _c3: 3 }];
  const want = [1];
  assert.deepEqual(ids(ctx.sortMandates(rows, 'best')), want);
  // The same order whatever order the rows arrive in (load, refresh, filter).
  assert.deepEqual(ids(ctx.sortMandates(rows.slice().reverse(), 'best')), want);
});

// 9 Dec 2026: one URL classifier for every platform link (platformKind). iConnections' External Allocators list
// (/list/external/) shows Preqin data: it is never an iConnections profile and never counts as being on iConnections.
test('platform links are classified by their URL: With Intelligence, iConnections profile or person page, External Allocators (Preqin data)', () => {
  const k = ctx.platformKind;
  assert.equal(k('https://platform.withintelligence.com/explore/investors/1'), 'wi');
  assert.equal(k('https://app.iconnections.io/allocators/company/222/overview'), 'iconn');
  assert.equal(k('https://app.iconnections.io/user/45/profile'), 'iconn-person');
  assert.equal(k('https://app.iconnections.io/list/external/allocators/12345'), 'preqin-ext');
  assert.equal(k('https://app.iconnections.io/list/external/allocator-companies/77'), 'preqin-ext');
  assert.equal(k('https://grok.com/'), 'grok');
  for (const u of ['', null, 'not a url', 'javascript:alert(1)', 'https://example.com/list/external/1', 'https://iconnections.io.evil.example/allocators/company/1'])
    assert.equal(k(u), null, String(u));
  assert.equal(ctx.platformLabel('https://app.iconnections.io/list/external/allocators/1'), 'External Allocators (Preqin data)');
  assert.equal(ctx.platformLabel('https://app.iconnections.io/allocators/company/9/overview'), 'iConnections profile');
  assert.equal(ctx.platformLabel('https://app.iconnections.io/user/9'), 'iConnections person page');
  assert.equal(ctx.iconnNative('https://app.iconnections.io/list/external/allocators/1'), false);
  assert.equal(ctx.iconnNative('https://app.iconnections.io/allocators/company/9/overview'), true);
});

test('platform coverage (ranking tie-breaker): an External Allocators link counts as Preqin, only a native page as iConnections', () => {
  const h = ctx.hasPreqinInfo;
  assert.equal(h({ _alloc: { iconn_url: 'https://app.iconnections.io/list/external/allocators/1' } }), 1, 'Preqin only');
  assert.equal(h({ _alloc: { iconn_url: 'https://app.iconnections.io/allocators/company/9/overview' } }), 1, 'iConnections only');
  assert.equal(h({ _alloc: { iconn_url: 'https://app.iconnections.io/allocators/company/9/overview', preqin_url: 'https://app.iconnections.io/list/external/allocator-companies/2' } }), 2);
  assert.equal(h({ _alloc: { iconn_url: 'https://app.iconnections.io/list/external/allocators/1', preqin_url: 'https://app.iconnections.io/list/external/allocator-companies/2' } }), 1, 'two Preqin links are still one platform');
  assert.equal(h({}), 0);
});

test('the Opportunities sort note counts the investors listed, not every one in the section', () => {
  assert.equal(ctx.oppsSortNote(3), 'Sorts the 3 investors in this view, after the filters');
  assert.equal(ctx.oppsSortNote(1), 'Sorts the 1 investor in this view, after the filters');
  // The note is given the length of the list it sorts (this view, after the filters), not all.filter(inMode).
  assert.ok(/const inThisView = scoped\.filter\(m => inView\(m, oppsView\)\);\s+sortBar\.appendChild\(sortControl\('opps', \(\) => redrawOpps\(\), oppsSortNote\(inThisView\.length\)\)\);\s+const rows = sortMandates\(inThisView,/.test(src));
  assert.ok(!/all\.filter\(inMode\)\.length \+ ' investors in this view/.test(src));
});
