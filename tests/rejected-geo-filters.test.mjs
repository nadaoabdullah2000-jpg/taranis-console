/* Run with: npm test
   17 Dec 2026: the Geography filter of the Rejected tab (counts, "Country not stated", combined with the other filters
   and kept for the session), and the open / closed state of the iConnections and Preqin filters. On the functions as
   they stand in app.js. Invented names only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const grab = (a, b) => {
  const i = src.indexOf(a);
  assert.ok(i > -1, 'not found: ' + a);
  const j = src.indexOf(b, i);
  assert.ok(j > i, 'end not found: ' + b);
  return src.slice(i, j);
};
const memStore = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, _m: m }; };
const ctx = { Date, Number, JSON, Intl, Array, String, Object, Set, isFinite,
  sessionStorage: memStore(),
  techOf: (m) => !!(m && m._tech), asText: (v) => Array.isArray(v) ? v.join(' ') : String(v || ''), commentsText: () => '',
  countryName: (c) => ({ JP: 'Japan', SG: 'Singapore', BR: 'Brazil' })[c] || c };
vm.createContext(ctx);
vm.runInContext(
  grab('const NO_FILTERS = ', 'let oppsFilters')
  + grab('const OPPS_COUNTRY_NAMES = ', '// A row\'s verdict is new_qualification')
  + grab('const REJ_FILTERS_KEY = ', 'let rejFilters')
  + grab('const PF_OPEN_KEY = ', '// The panel: one dropdown per group')
  + '\nthis.NO_FILTERS = NO_FILTERS; this.listPasses = listPasses; this.geoPasses = geoPasses; this.geoOptions = geoOptions; this.GEO_NONE = GEO_NONE;'
  + ' this.geoLabel = geoLabel; this.readRejFilters = readRejFilters; this.saveRejFilters = saveRejFilters; this.REJ_FILTERS_KEY = REJ_FILTERS_KEY;'
  + ' this.pfActiveCount = pfActiveCount; this.pfIsOpen = pfIsOpen; this.pfSetOpen = pfSetOpen; this.pfToggleLabel = pfToggleLabel; this.PF_OPEN_KEY = PF_OPEN_KEY;', ctx);

// Invented rejected cards (one per investor) and set-aside items ("Not a mandate").
const CARDS = [
  { id: 1, investor_name: 'Alder Grove Trust', investor_country: 'US', strategies: '["equity_long_short"]', asset_classes: '["hedge funds"]', open_to_emerging_managers: true },
  { id: 2, investor_name: 'Birch Lane Capital', investor_country: ' us ', strategies: '["buyout"]', asset_classes: '["private equity"]', open_to_emerging_managers: false },
  { id: 3, investor_name: 'Cedar Point Office', investor_country: 'GB', strategies: '["macro"]', asset_classes: '["hedge funds"]', _tech: true },
  { id: 4, investor_name: 'Dune Ridge Partners', investor_country: '', strategies: '["equity_long_short"]', asset_classes: '["equities"]', open_to_emerging_managers: true },
  { id: 5, investor_name: 'Elm Harbour Fund', investor_country: null, strategies: '[]', asset_classes: '[]' },
  { id: 6, investor_name: 'Fjord Summit', investor_country: 'JP', strategies: '["equity_long_short"]', asset_classes: '["hedge funds"]', open_to_emerging_managers: true }
];
const NEWS = [
  { id: 7, investor_name: 'Glen Launch item', investor_country: 'SG', investor_tag: 'Launches' },
  { id: 8, investor_name: 'Hollow Trend piece', investor_country: '', investor_tag: 'Market trends' }
];
const F = (o) => Object.assign(ctx.NO_FILTERS(), o || {});
const ids = (rows, G) => rows.filter(m => ctx.listPasses(m, G)).map(m => m.id);
const countWith = (rows, base) => (v) => rows.filter(m => ctx.listPasses(m, Object.assign({}, base, { country: v }))).length;

test('a country picks its rows, read trimmed and upper-cased like Opportunities', () => {
  assert.deepEqual(ids(CARDS, F({ country: 'US' })), [1, 2]);
  assert.deepEqual(ids(CARDS, F({ country: 'GB' })), [3]);
  assert.deepEqual(ids(CARDS, F({ country: '' })), [1, 2, 3, 4, 5, 6]);
});

test('"Country not stated" picks the rows with no country (blank, spaces or null) and nothing else', () => {
  assert.deepEqual(ids(CARDS, F({ country: ctx.GEO_NONE })), [4, 5]);
  assert.deepEqual(ids(NEWS, F({ country: ctx.GEO_NONE })), [8], 'works on the Not a mandate items too');
  assert.deepEqual(ids(NEWS, F({ country: 'SG' })), [7]);
  assert.equal(ctx.geoPasses({ investor_country: 'NONE' }, ctx.GEO_NONE), false, 'a stored value is never read as not stated');
});

test('the options: countries on the rows plus GB / CH / US, most rows first, Not stated last, counts exact', () => {
  const opts = ctx.geoOptions(CARDS, countWith(CARDS, F()));
  const keys = JSON.parse(JSON.stringify(opts.map(o => o[0])));
  assert.equal(keys[0], '', 'Anywhere first');
  assert.equal(keys[keys.length - 1], ctx.GEO_NONE, 'Country not stated last');
  assert.equal(opts[opts.length - 1][1], 'Country not stated');
  assert.deepEqual(keys.slice(1, 4), ['US', 'JP', 'GB'], 'most rows first, ties A to Z by name (Japan, United Kingdom)');
  assert.ok(keys.includes('CH') && keys.includes('JP'));
  assert.equal(opts.find(o => o[0] === 'JP')[1], 'Japan');
  // Every count is what picking the option shows; together they add up to every row.
  const cw = countWith(CARDS, F());
  const total = keys.slice(1).reduce((n, k) => n + cw(k), 0);
  assert.equal(total, CARDS.length);
  assert.equal(cw(ctx.GEO_NONE), 2);
  assert.equal(cw('CH'), 0, 'GB / CH / US always listed, greyed out when empty');
});

test('no Not stated option when every row has a country; the picked value is always kept', () => {
  const rows = CARDS.filter(m => String(m.investor_country || '').trim());
  assert.ok(!ctx.geoOptions(rows, () => 1).some(o => o[0] === ctx.GEO_NONE));
  assert.ok(ctx.geoOptions(rows, () => 0, ctx.GEO_NONE).some(o => o[0] === ctx.GEO_NONE));
  assert.ok(ctx.geoOptions([], () => 0, 'BR').some(o => o[0] === 'BR'));
});

test('Geography combines with Strategy, Asset class, Technology, Emerging and the search', () => {
  assert.deepEqual(ids(CARDS, F({ country: 'US', strategy: 'equity_long_short' })), [1]);
  assert.deepEqual(ids(CARDS, F({ country: ctx.GEO_NONE, strategy: 'equity_long_short' })), [4]);
  assert.deepEqual(ids(CARDS, F({ country: 'US', emerging: 'no' })), [2]);
  assert.deepEqual(ids(CARDS, F({ country: 'GB', tech: 'yes' })), [3]);
  assert.deepEqual(ids(CARDS, F({ country: 'GB', tech: 'no' })), []);
  assert.deepEqual(ids(CARDS, F({ country: 'US', q: 'birch' })), [2]);
  // The counts under another filter: the strategy is applied, only the country changes.
  const base = F({ strategy: 'equity_long_short' });
  const cw = countWith(CARDS, base);
  assert.equal(cw('US'), 1);
  assert.equal(cw('JP'), 1);
  assert.equal(cw(ctx.GEO_NONE), 1);
  assert.equal(cw(''), 3);
});

test('the Rejected filters are kept for the session and survive a reload; bad values start clear', () => {
  const st = memStore();
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.readRejFilters(st))), JSON.parse(JSON.stringify(ctx.NO_FILTERS())));
  ctx.saveRejFilters(F({ country: ctx.GEO_NONE, strategy: 'macro' }), st);
  const back = ctx.readRejFilters(st);
  assert.equal(back.country, ctx.GEO_NONE);
  assert.equal(back.strategy, 'macro');
  assert.equal(back.asset, '');
  st.setItem(ctx.REJ_FILTERS_KEY, '{not json');
  assert.equal(ctx.readRejFilters(st).country, '');
  st.setItem(ctx.REJ_FILTERS_KEY, JSON.stringify({ country: 5, evil: 'x' }));
  const odd = ctx.readRejFilters(st);
  assert.equal(odd.country, '');
  assert.equal('evil' in odd, false);
  const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  assert.equal(ctx.readRejFilters(broken).country, '');
  assert.doesNotThrow(() => ctx.saveRejFilters(F(), broken));
});

test('the iConnections / Preqin toggle: open on a wide screen, closed on a phone, then as the person left it', () => {
  const st = memStore();
  assert.equal(ctx.pfIsOpen('preqin', st, false), true, 'desktop default: open, as before');
  assert.equal(ctx.pfIsOpen('preqin', st, true), false, 'phone default: closed');
  ctx.pfSetOpen('preqin', false, st);
  assert.equal(ctx.pfIsOpen('preqin', st, false), false, 'closed is remembered');
  ctx.pfSetOpen('iconn', true, st);
  assert.equal(ctx.pfIsOpen('iconn', st, true), true, 'open is remembered, even on a phone');
  assert.equal(ctx.pfIsOpen('preqin', st, true), false, 'each tab keeps its own state');
  assert.equal(st._m[ctx.PF_OPEN_KEY('preqin')], '0');
  assert.equal(ctx.pfIsOpen('iconn', null, false), true, 'no storage: the default');
});

test('the toggle summary counts the filters in use, the search included', () => {
  assert.equal(ctx.pfActiveCount({ tier: 'any', country: 'any', q: '' }), 0);
  assert.equal(ctx.pfActiveCount({ tier: '1', country: 'unk', contacts: 'any', q: '  ' }), 2);
  assert.equal(ctx.pfActiveCount({ tier: '1', country: 'any', q: 'oak' }), 2);
  assert.equal(ctx.pfToggleLabel(false, 2), '▸ Filters (2)');
  assert.equal(ctx.pfToggleLabel(true, 0), '▾ Filters');
});
