/* Run with: npm test
   Taranis's Peers: AuM bands card and AuM heatmap (peers-aum.js, 17 Dec 2026). Synthetic funds only, no data files. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const PA = createRequire(import.meta.url)('../peers-aum.js');

const fund = (id, o) => Object.assign({ id, name: 'Fund ' + id, manager: 'Mgr ' + id, bucket: 'High', aum_tms: null, aum_as_of: null, aum_wi: null, aum_wi_as_of: null }, o || {});
const tms = (id, v, o) => fund(id, Object.assign({ aum_tms: v, aum_tms_level: 'Fund', aum_as_of: '2026-10-31' }, o || {}));
const wi = (id, v, o) => fund(id, Object.assign({ aum_wi: v, aum_wi_as_of: '2026-09-30' }, o || {}));
const noNaN = (svg) => assert.ok(!/NaN|undefined|Infinity/.test(svg), 'svg has NaN/undefined/Infinity');
const countPeers = (svg) => (svg.match(/data-peer="/g) || []).length;
// the card's rule, copied from peers-admin.js (Overview "AuM"): a >= lo && a < hi
const CARD = [['Under 100m', 0, 100], ['100m to 500m', 100, 500], ['500m to 1bn', 500, 1000], ['1bn to 5bn', 1000, 5000], ['5bn and more', 5000, Infinity]];
const cardBand = (a) => (CARD.find(([, lo, hi]) => a >= lo && a < hi) || [null])[0];
const labelOf = (k) => (k ? PA.BANDS.find(b => b.key === k).label : null);

const PEERS = [tms('a', 16), tms('b', 100), wi('c', 499.9), tms('d', 500, { bucket: 'Low' }), wi('e', 999), tms('f', 1000, { bucket: null }),
  wi('g', 4999), tms('h', 5000), wi('i', 12000, { bucket: 'Medium' }), fund('j'), fund('k', { bucket: 'Low' }), tms('l', 250, { aum_wi: 900, aum_wi_as_of: '2026-11-30' })];

test('band edges 100 / 500 / 1000 / 5000 land in exactly one band, the card\'s rule', () => {
  for (const v of [0, 0.1, 21.4, 99.999, 100, 100.001, 499.99, 500, 999.99, 1000, 4999.99, 5000, 5000.01, 250000]) {
    const inBands = PA.BANDS.filter(b => v >= b.lo && v < b.hi);
    assert.equal(inBands.length, 1, 'value ' + v);
    assert.equal(labelOf(PA.bandOf(v)), cardBand(v), 'value ' + v);
  }
  assert.equal(labelOf(PA.bandOf(100)), '100m to 500m');
  assert.equal(labelOf(PA.bandOf(500)), '500m to 1bn');
  assert.equal(labelOf(PA.bandOf(1000)), '1bn to 5bn');
  assert.equal(labelOf(PA.bandOf(5000)), '5bn and more');
  for (const v of [null, undefined, '', 'abc', NaN, -1]) assert.equal(PA.bandOf(v), null);
  assert.deepEqual(PA.BANDS.map(b => b.label), CARD.map(c => c[0]));
  assert.equal(new Set(PA.BANDS.map(b => b.colour)).size, 5);
});

test('fund AUM (16 Dec 2026): With Intelligence first, TMS only at level "Fund", firm AUM never', () => {
  assert.deepEqual(PA.aumSource(tms('x', 250, { aum_wi: 900, aum_wi_as_of: '2026-11-30' })), { value: 900, date: '2026-11-30', source: 'With Intelligence' });
  assert.deepEqual(PA.aumSource(tms('t', 250)), { value: 250, date: '2026-10-31', source: 'TMS' });
  assert.deepEqual(PA.aumSource(wi('y', 900)), { value: 900, date: '2026-09-30', source: 'With Intelligence' });
  assert.deepEqual(PA.aumSource(fund('z')), { value: null, date: null, source: null });
  assert.equal(PA.aumSource(tms('f', 25000, { aum_tms_level: 'Firm' })).value, null);
  assert.equal(PA.aumSource(tms('f', 25000, { aum_tms_level: 'Firm' })).other, 'firm');
  assert.equal(PA.aumSource(tms('g', 800, { aum_tms_level: 'Fund (flagship)' })).value, null);
  assert.equal(PA.aumSource(tms('h', 800, { aum_tms_level: null })).value, null, 'a level not stated is not fund-level');
  const r = PA.aumRows(PEERS, {}).rows.find(x => x.id === 'l');
  assert.equal(r.aum, 900); assert.equal(r.source, 'With Intelligence'); assert.equal(r.band, '500-1000');
  const res = PA.aumRows(PEERS.concat([tms('firm', 25000, { aum_tms_level: 'Firm' })]), {});
  assert.ok(!res.rows.some(x => x.id === 'firm'), 'firm AUM is never banded or drawn');
  const na = res.noAum.find(x => x.id === 'firm'); assert.match(na.why, /firm AUM/); assert.equal(na.firmOnly, true);
});

test('no AUM -> noAum list, never in a band, never drawn', () => {
  const { rows, noAum } = PA.aumRows(PEERS.concat([tms('neg', -5)]), {});
  assert.deepEqual(noAum.map(x => x.id).sort(), ['j', 'k', 'neg']);
  assert.ok(!rows.some(r => ['j', 'k', 'neg'].includes(r.id)));
  const bc = PA.bandCounts(rows);
  assert.equal(bc.n, rows.length);
  assert.equal(Object.values(bc.counts).reduce((a, b) => a + b, 0), rows.length);
  const svg = PA.aumTiles({ rows, dropped: noAum.length }).svg;
  for (const id of ['j', 'k', 'neg']) assert.ok(!svg.includes('data-peer="' + id + '"'));
  noNaN(svg);
});

test('card counts always equal the tiles per band (and Taranis is drawn but not counted)', () => {
  const taranis = { aum: 21.4, aumAsOf: '2024-06-30' };
  for (const opts of [{}, { buckets: ['High'] }, { sources: 'TMS' }, { sources: ['WI'] }, { buckets: ['n/a', 'Low'], sources: 'TMS' }]) {
    const { rows } = PA.aumRows(PEERS, opts), bc = PA.bandCounts(rows);
    let total = 0;
    for (const b of PA.BANDS) {
      const res = PA.aumTiles({ rows, taranis, band: b.key, refDate: '2026-11' });
      const tInBand = PA.bandOf(21.4) === b.key ? 1 : 0;
      assert.equal(countPeers(res.svg) - tInBand, bc.counts[b.key], JSON.stringify(opts) + ' ' + b.key);
      assert.equal(res.svg.includes('data-peer="taranis"'), !!tInBand);
      total += bc.counts[b.key];
      noNaN(res.svg);
    }
    const all = PA.aumTiles({ rows, taranis, refDate: '2026-11' });
    assert.equal(countPeers(all.svg), total + 1);
    assert.equal(all.plotted, total + 1);
    noNaN(all.svg);
  }
});

test('the heatmap: largest first, band colours, short AUM text, dated mark, highlight dims the rest', () => {
  const { rows } = PA.aumRows(PEERS, { refDate: '2026-11' });
  assert.deepEqual(rows.slice(0, 3).map(r => r.id), ['i', 'h', 'g']);
  const old = PA.aumRows([tms('o', 507, { aum_as_of: '2025-09-30' }), tms('p', 1200, { aum_as_of: '2025-11-30' })], { refDate: '2026-11' }).rows;
  assert.equal(old.find(r => r.id === 'o').dated, true);
  assert.equal(old.find(r => r.id === 'p').dated, false);          // exactly 12 months: not older
  const svg = PA.aumTiles({ rows: old, highlight: new Set(['o']) }).svg;
  assert.ok(svg.includes('>507m<')); assert.ok(svg.includes('>1.2bn<'));
  assert.ok(svg.includes(PA.BANDS[2].colour)); assert.ok(svg.includes(PA.BANDS[3].colour));
  assert.ok(svg.includes('AUM older than 12 months'));
  assert.equal((svg.match(/py-dim/g) || []).length, 1);
  assert.ok(svg.includes('Source: TMS'));
  assert.ok(svg.includes('(R, reported)'));
  noNaN(svg);
});

test('isDated: older than 12 months before the reference; unknown dates are not marked', () => {
  assert.equal(PA.isDated('2025-10-31', '2026-11'), true);
  assert.equal(PA.isDated('2025-11-30', '2026-11-30'), false);
  assert.equal(PA.isDated('2023-12-31', 'Nov 2026'), true);
  assert.equal(PA.isDated(null, '2026-11'), false);
  assert.equal(PA.isDated('2020-01-01', null), false);
});

test('source and bucket filters change counts and median', () => {
  const all = PA.bandCounts(PA.aumRows(PEERS, {}).rows);
  const t = PA.bandCounts(PA.aumRows(PEERS, { sources: 'TMS' }).rows);
  const w = PA.bandCounts(PA.aumRows(PEERS, { sources: ['With Intelligence'] }).rows);
  const hi = PA.bandCounts(PA.aumRows(PEERS, { buckets: ['High'] }).rows);
  assert.equal(all.n, 10); assert.equal(t.n + w.n, all.n);
  // fund 'l' has both: With Intelligence fund AUM (900) is used (16 Dec 2026)
  assert.equal(t.n, 5); assert.equal(w.n, 5);
  assert.equal(all.median, (900 + 999) / 2);
  assert.equal(t.median, 500);
  assert.equal(w.median, 999);
  assert.notEqual(hi.n, all.n);
  assert.deepEqual(PA.aumRows(PEERS, { buckets: ['n/a'] }).rows.map(r => r.id), ['f']);
  // noAum honours the bucket filter only
  assert.deepEqual(PA.aumRows(PEERS, { buckets: ['Low'], sources: 'TMS' }).noAum.map(r => r.id), ['k']);
  assert.equal(PA.bandCounts([]).median, null);
});

test('Taranis line: computed rank and percentile, or null with a reason', () => {
  const { rows } = PA.aumRows(PEERS, {});
  const tl = PA.taranisLine(21.4, rows);
  assert.deepEqual(tl.standing, { rank: 10, of: 11, n: 10, percentile: 10, band: 'u100' });
  assert.match(PA.taranisText(21.4, tl), /^Taranis: 21\.4m, 10 of 11 .*10th percentile/);
  const none = PA.taranisLine(null, rows);
  assert.equal(none.standing, null); assert.match(none.why, /no AUM/);
  const empty = PA.taranisLine(21.4, []);
  assert.equal(empty.standing, null); assert.match(empty.why, /No fund/);
  assert.match(PA.taranisText(null, none), /^Taranis: not placed\./);
  // Taranis without AUM: no Taranis tile
  assert.ok(!PA.aumTiles({ rows, taranis: { aum: null } }).svg.includes('data-peer="taranis"'));
});

test('CSV of the view: the columns asked for', async () => {
  const Y = createRequire(import.meta.url)('../peers-ytd.js');
  const { rows } = PA.aumRows([tms('a', 507, { name: '=Evil, Fund' })], {});
  const csv = Y.toCsv(rows, PA.CSV_COLUMNS).split('\r\n');
  assert.equal(csv[0], 'Fund,Manager,TMS bucket,AUM (USD m),AUM date,Source,Band');
  assert.equal(csv[1], '"\'=Evil, Fund",Mgr a,High,507,2026-10-31,TMS,500m to 1bn');
});

// 17 Dec 2026 (AUM -> YTD): the Overview card shows YTD bands; each band includes its lower boundary and excludes its upper one
test('YTD bands: boundaries, labels in order, palette colours, counts and median', () => {
  assert.deepEqual(PA.YTD_BANDS.map(b => b.label), ['Below −10%', '−10% to 0%', '0% to +10%', '+10% to +25%', '+25% and more']);
  const cases = [[-0.5, 'y1'], [-0.1, 'y2'], [-0.0001, 'y2'], [0, 'y3'], [0.0999, 'y3'], [0.1, 'y4'], [0.2499, 'y4'], [0.25, 'y5'], [3, 'y5'], [null, null], [undefined, null], ['x', null]];
  for (const [v, k] of cases) assert.equal(PA.ytdBandOf(v), k, String(v));
  const PAL8 = ['#00A1C4', '#C48500', '#F6FBFC', '#14131B', '#9FDCE9', '#00657B', '#DAB360', '#936400'];
  for (const b of PA.YTD_BANDS) { const hex = (String(b.colour).match(/#[0-9A-Fa-f]{6}/) || [''])[0].toUpperCase(); assert.ok(PAL8.includes(hex), b.key + ' ' + b.colour); assert.notEqual(hex, '#C48500', 'the Taranis gold is not a band colour'); }
  const c = PA.ytdBandCounts([{ ytd: -0.2 }, { ytd: 0.05 }, { ytd: 0.05 }, { ytd: 0.3 }, { ytd: null }]);
  assert.equal(c.n, 4); assert.deepEqual(c.bands.map(b => b.n), [1, 0, 2, 0, 1]);
  assert.ok(Math.abs(c.median - 0.05) < 1e-12); assert.ok(Math.abs(c.bands.reduce((a, b) => a + b.share, 0) - 1) < 1e-12);
});
