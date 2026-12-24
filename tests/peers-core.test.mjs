/* Run with: npm test
   Taranis's Peers shared core (peers-core.js, 14 Dec 2026): n/a display, identifiers, matching rules, no null overwrite and
   conflicts, badges, links, URL filters, Excel mapping (incl. French headers), serial dates and percent scale.
   Fund names below are invented; the header lists are the ones in the user's two workbooks. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../peers-core.js');
const F = P.F;

test('null shows "n/a", never 0; a real zero is shown; returns are decimals', () => {
  assert.equal(P.fmtPct(null), 'n/a');
  assert.equal(P.fmtPct(undefined), 'n/a');
  assert.equal(P.fmtPct(''), 'n/a');
  assert.equal(P.fmtPct(0), '0.00%');
  assert.equal(P.fmtPct(-0.0004, 1), '0.0%', 'a value that rounds to zero carries no sign');
  assert.equal(P.fmtPct(0.0412), '+4.12%');
  assert.equal(P.fmtPct(-0.131), '-13.10%');
  assert.equal(P.fmtAumM(null), 'n/a');
  assert.equal(P.fmtAumM(21.4), '21.4m');
  assert.equal(P.fmtAumM(14000), '14bn');
  assert.equal(P.text('  '), 'n/a');
});

test('identifiers: several per cell, labelled and bare, normalised for case and spaces', () => {
  const ids = P.parseIdentifiers('isin lu2077746936; IAPD CRD 155215 · LEI 5493001KJTIIGC8Y1R12 · CIK 0001234567 · SFC CE AAB 123');
  const got = ids.map(t => t.type + ':' + t.value).sort();
  assert.deepEqual(got, ['CIK:0001234567', 'CRD:155215', 'ISIN:LU2077746936', 'LEI:5493001KJTIIGC8Y1R12', 'SFC_CE:AAB123'].sort());
  assert.deepEqual(P.parseIdentifiers('IE00BGB6B160').map(t => t.type), ['ISIN']);
  assert.deepEqual(P.parseIdentifiers(null), []);
});

const existing = [
  { [F.id]: 'p1', [F.name]: 'Example Tech Long/Short', [F.manager]: 'Example Capital LLC', [F.wiId]: '1001', [F.identifier]: 'ISIN LU0000000011' },
  { [F.id]: 'p2', [F.name]: 'Other Growth Fund', [F.manager]: 'Other Partners Ltd', [F.identifier]: 'CRD 155215' },
  { [F.id]: 'p3', [F.name]: 'Twin Tech Fund', [F.manager]: 'Twin Advisors', [F.identifier]: 'ISIN LU0000000029' },
  { [F.id]: 'p4', [F.name]: 'Twin Tech Fund II', [F.manager]: 'Twin Advisors', [F.identifier]: 'ISIN LU0000000037' }
];
const idx = P.buildIndex(existing);

test('matching 1: an exact wi_id updates that peer', () => {
  const m = P.matchPeer({ [F.wiId]: '1001', [F.name]: 'Renamed fund' }, idx);
  assert.deepEqual([m.action, m.by, m.peerId], ['update', 'wi_id', 'p1']);
});
test('matching 2: one identifier hit updates; identifiers spread over two peers go to review', () => {
  const m = P.matchPeer({ [F.identifier]: 'crd 155215', [F.name]: 'Whatever' }, idx);
  assert.deepEqual([m.action, m.by, m.peerId], ['update', 'identifier', 'p2']);
  const two = P.matchPeer({ [F.identifier]: 'LU0000000029 / LU0000000037' }, idx);
  assert.equal(two.action, 'review'); assert.deepEqual(two.candidates.sort(), ['p3', 'p4']);
});
test('matching 3: a name-only match never merges; it goes to the review queue', () => {
  const m = P.matchPeer({ [F.manager]: 'Example Capital, L.L.C.', [F.name]: 'Example Tech fund' }, idx);
  assert.equal(m.action, 'review'); assert.equal(m.by, 'name'); assert.deepEqual(m.candidates, ['p1']);
  const twins = P.matchPeer({ [F.manager]: 'Twin Advisors', [F.name]: 'Twin Tech' }, idx);
  assert.equal(twins.action, 'review'); assert.equal(twins.candidates.length, 2);
  assert.equal(P.matchPeer({ [F.manager]: 'Nobody Known', [F.name]: 'New Fund' }, idx).action, 'insert');
});

test('merge: a null never overwrites a value; a newer differing value wins and the old one goes to history', () => {
  const old = { [F.ytd]: 0.05, [F.style]: 'Tech L/S', [F.notes]: 'kept' };
  const r = P.mergeValues(old, { [F.ytd]: 0.07, [F.style]: null, [F.notes]: '', [F.geo]: 'Global' }, { existing: '2026-10-31', incoming: '2026-11-30' });
  assert.deepEqual(r.patch, { [F.ytd]: 0.07, [F.geo]: 'Global' });
  assert.deepEqual(r.conflicts, [{ field: F.ytd, old: 0.05, new: 0.07, kept: 'new' }]);
  assert.deepEqual(r.history, [{ metric: F.ytd, value: 0.05, as_of: '2026-10-31' }]);
  const older = P.mergeValues(old, { [F.ytd]: 0.03 }, { existing: '2026-11-30', incoming: '2026-09-30' });
  assert.deepEqual(older.patch, {}); assert.equal(older.conflicts[0].kept, 'old');
  assert.deepEqual(P.mergeValues(old, { [F.ytd]: 0.05 }, {}).conflicts, [], 'the same value is no conflict');
});

test('badges come only from fields', () => {
  const b = P.badges({ [F.aumTmsLevel]: 'Firm (2026)', [F.ytdBasis]: 'GROSS, press estimate', [F.notes]: 'DD is the worst month. Conflict: two YTDs', [F.status]: 'check' }, '2026-11-30');
  assert.deepEqual(b, ['Gross', 'Press est.', 'Worst month', 'Conflict', 'Check'], 'no "Firm AUM" badge (20 Dec 2026), the others as before');
  assert.deepEqual(P.badges({ [F.asOf]: '2026-09-15' }, '2026-11-30'), ['Stale']);
  assert.deepEqual(P.badges({ [F.asOf]: '2026-10-15' }, '2026-11-30'), []);
  assert.deepEqual(P.badges({ [F.ytdBasis]: 'STALE (Q2)' }, null), ['Stale']);
});

test('links: source url, else the SEC page from a CRD; wi_url when stored, else the WI id to copy (never a guessed URL)', () => {
  assert.deepEqual(P.links({ [F.url]: 'https://example.org/a', [F.identifier]: 'CRD 1', [F.wiId]: '9' }).map(l => l.kind), ['source', 'wi_id']);
  const crd = P.links({ [F.identifier]: 'IAPD CRD 155215' });
  assert.equal(crd[0].href, 'https://adviserinfo.sec.gov/firm/summary/155215');
  const wi = P.links({ [F.wiId]: '42', [F.wiUrl]: 'https://platform.withintelligence.com/x/42' });
  assert.deepEqual(wi.map(l => l.kind), ['wi']);
  assert.equal(P.links({ [F.wiId]: '42' })[0].copy, '42');
  assert.deepEqual(P.links({ [F.url]: 'javascript:alert(1)' }), [], 'only http(s) links');
});

test('filters round-trip through the URL', () => {
  const f = { src: ['WI', 'TMS'], bucket: ['High'], grp: [], style: [], veh: [], geo: [], status: ['active'], liq: ['Monthly'], badge: ['Gross'], cmp: [], issue: [], cls: [], an: [], per: [], cper: [], sel: [], ax: [], cview: [], ov: [], strat: [], cb: [], cf: [], ovgeo: [], ovstrat: [], ageo: [], astrat: [], pitype: [], pibeat: [],
    nov: { min: -0.1, max: 0.05 }, ytd: { min: null, max: null }, hasYtd: true, has3y: false, hasWi: true, q: 'alkeon', piq: '', tab: 'charts' };
  const qs = P.filtersToQuery(f);
  assert.match(qs, /src=WI%2CTMS/); assert.match(qs, /liq=Monthly/); assert.match(qs, /nov=-0\.1\.\.0\.05/);
  assert.deepEqual(P.queryToFilters(qs), f);
});

test('an old address with the removed AUM filters opens with them ignored, the rest kept', () => {
  const f = P.queryToFilters('bucket=High&level=Fund,Firm&aum=100..500&badge=Firm%20AUM,Gross&ytd=1..5&tab=table');
  assert.ok(!('level' in f) && !('aum' in f)); assert.deepEqual(f.badge, ['Gross']);
  assert.deepEqual(f.bucket, ['High']); assert.deepEqual(f.ytd, { min: 1, max: 5 }); assert.equal(f.tab, 'table');
  assert.deepEqual(P.queryToFilters('badge=Firm%20AUM').badge, [], 'no filter left, so no fund is hidden');
  assert.doesNotMatch(P.filtersToQuery(Object.assign(f, { level: ['Fund'], aum: { min: 1, max: 2 } })), /level|aum/i, 'never written back');
});

test('Excel: serial dates to ISO; ISO kept; nonsense is null', () => {
  assert.equal(P.excelSerialToISO(46352), '2026-11-26');
  assert.equal(P.excelSerialToISO('2026-11-26 00:00:00'), '2026-11-26');
  assert.equal(P.excelSerialToISO('n.d.'), null);
});

test('Excel: header mapping for the WI export, the TMS fund list and the French profile sheet', () => {
  const wi = P.detectMapping(['Fund (WI profile link)', 'WI Fund ID', 'Manager', 'Nov 2026 %', 'Sep-Nov 2026 %', 'YTD 2026 %', 'YTD as of', 'YTD basis', 'Fund AuM (m)', 'Inception date', 'Domicile']);
  assert.deepEqual(Object.values(wi.map), ['name', 'wiId', 'manager', 'nov', 'sepNov', 'ytd', 'asOf', 'ytdBasis', 'aumWi', 'inception', 'domicile']);
  const tms = P.detectMapping(['Bucket', 'Fund', 'Manager / GP', 'Style', 'Vehicle', 'Geography', 'AUM (USD mn)', 'AUM note', 'AUM level', 'Bloomberg ticker / ISIN', 'YTD 2026 %', '2025 %', '3Y ann. %', 'Max DD %', 'Perf as of', 'Perf note', 'Liquidity']);
  assert.deepEqual(Object.values(tms.map), ['bucket', 'name', 'manager', 'style', 'vehicle', 'geo', 'aumTms', 'aumNote', 'aumTmsLevel', 'identifier', 'ytd', 'y2025', 'ann3y', 'maxDd', 'asOf', 'notes', 'liquidity']);
  const fr = P.detectMapping(['Fonds', 'AUM (Md USD)', 'Précision AUM', "Profil d'exposition", 'Perf. 2026 YTD', 'Précision YTD', 'Pire perte connue (période)', 'Univers', 'Stratégie', "Points d'attention"]);
  assert.deepEqual(Object.values(fr.map), ['name', 'aumTms', 'aumNote', 'exposure', 'ytd', 'ytdBasis', 'worstLoss', 'universe', 'strategy', 'watch']);
  // units: "AUM (Md USD)" is billions (milliards), "AUM (USD mn)" and "Fund AuM (m)" millions
  assert.deepEqual(fr.units[1], { unit: 'bn', toMillions: 1000 });
  assert.deepEqual(tms.units[6], { unit: 'm', toMillions: 1 });
  assert.deepEqual(wi.units[8], { unit: 'm', toMillions: 1 });
  assert.deepEqual(P.detectMapping(['Fund', 'Something new']).unmapped, [{ col: 1, header: 'Something new' }]);
});

test('Excel: a percent-looking return column is flagged for the user, never divided silently', () => {
  assert.equal(P.percentScale([0.041, -0.12, null]), 'decimal');
  assert.equal(P.percentScale([4.12, -12, 'n.d.']), 'percent');
  assert.equal(P.percentScale([0.04, 4.12]), 'mixed');
  assert.equal(P.percentScale([null, '']), 'empty');
});

test('exposure types from English and French exposure text', () => {
  assert.deepEqual(P.exposureTypes('Très concentré'), ['concentrated']);
  assert.deepEqual(P.exposureTypes('Low net, market-neutral book'), ['low net', 'market-neutral']);
  assert.deepEqual(P.exposureTypes('Net long, biais long'), ['net long']);
  assert.deepEqual(P.exposureTypes(null), []);
});

test('charts helpers: nulls are dropped and counted, the median ignores them', () => {
  const r = P.plottable([{ a: 1, b: 2 }, { a: null, b: 2 }, { a: 3, b: '' }], 'a', 'b');
  assert.equal(r.kept.length, 1); assert.equal(r.dropped, 2);
  assert.equal(P.median([0.1, null, -0.2, 0.3, undefined]), 0.1);
  assert.equal(P.median([null]), null);
});

test('a share class shows its own stored months in order; none stored gives null, a missing month is not filled', () => {
  const rows = [{ share_class_id: 7, period: '2026-10', value: 0.0607 }, { share_class_id: 7, period: '2026-08', value: -0.0324 },
    { share_class_id: 8, period: '2026-09', value: 0.5 }, { share_class_id: 7, period: '2026-11', value: null }];
  assert.equal(P.classMonthsLine(rows, 7), '2026: Aug -3.24% · Oct +6.07%');
  assert.equal(P.classMonthsLine(rows, 9), null);
  assert.equal(P.classMonthsLine([], 7), null);
});

test('a logged blank fill reads "blank -> value"; a source record reads as its source name', () => {
  assert.equal(P.logChange({ field: 'website_url', old: null, new: 'https://example.com' }), 'website_url: blank → https://example.com');
  assert.equal(P.logChange({ field: 'field_sources.ytd', old: null, new: { source_name: 'Fund profile', url: 'https://example.com' } }, (k) => k.toUpperCase()),
    'source of YTD: blank → Fund profile');
  assert.equal(P.logChange({ field: 'bucket', old: 'Low', new: 'High' }), 'bucket: Low → High');
});
