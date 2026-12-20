/* Run with: npm test
   Taranis's Peers: Peer universe (peers-universe.js, 15 Dec 2026): geography grouped for display, each fund counted once;
   donut percentages add to exactly 100%; strategy top 7 + Other; no NaN; long legend labels wrap with the full name in <title>.
   Invented funds only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const U = createRequire(import.meta.url)('../peers-universe.js');

const noNaN = (svg) => assert.ok(!/NaN|undefined|Infinity/.test(svg), 'svg has NaN/undefined/Infinity');
const fund = (id, o) => Object.assign({ id, name: 'Fund ' + id, aum_tms_level: 'Fund' }, o || {});   // TMS AUM in fixtures is fund-level
const printed = (svg) => (svg.match(/>(\d+)%</g) || []).map(s => Number(s.slice(1, -2)));

test('geography: US and United States in one slice (North America), each fund counted once', () => {
  const rows = [fund('a', { geo: 'US' }), fund('b', { geo: 'United States' }), fund('c', { geo: 'u.s.' }), fund('d', { geo: 'North America, Canada' })];
  const g = U.geography(rows);
  assert.deepEqual(g.slices.map(s => [s.label, s.n]), [['North America', 4]]);
  assert.deepEqual(g.unmapped, []);
});

test('geography: Global + US -> Global once; US + Europe -> Multi-region; unmapped -> Other and listed; blank -> Not available', () => {
  const rows = [fund('g', { geo: 'Global, US' }), fund('m', { geo: 'US, Europe' }), fund('u', { geo: 'Atlantis' }), fund('u2', { geo: 'US, Atlantis' }),
    fund('b', { geo: '' }), fund('n', { geo: null }), fund('e', { geo: 'United Kingdom' }), fund('x', { geo: 'Japan;India' })];
  assert.equal(U.geoOf('Global, US').group, 'Global');
  assert.equal(U.geoOf('US, Europe').group, 'Multi-region');
  assert.equal(U.geoOf('Atlantis').group, 'Other');
  assert.equal(U.geoOf('').group, 'Not available');
  assert.equal(U.geoOf('Japan;India').group, 'Emerging markets & Asia', 'two values in the same region are one region');
  const g = U.geography(rows), by = Object.fromEntries(g.slices.map(s => [s.label, s.n]));
  assert.deepEqual(by, { 'Europe': 1, 'Emerging markets & Asia': 1, 'Global': 1, 'Multi-region': 1, 'Other (not yet mapped)': 2, 'Not available': 2 });
  assert.equal(g.slices.reduce((a, s) => a + s.n, 0), rows.length, 'each fund once');
  assert.deepEqual(g.unmapped, [{ value: 'Atlantis', n: 2 }]);
  assert.equal(g.byFund.get('g'), 'Global');
  // the bars view keeps the per-value multi-count
  const vc = U.geoValueCounts(rows);
  assert.ok(vc.items.reduce((a, x) => a + x[1], 0) + vc.na > rows.length);
  // GEO_MAP is editable: assigning the value moves the funds out of Other
  U.GEO_MAP['Europe'].push('Atlantis');
  try { assert.equal(U.geoOf('Atlantis').group, 'Europe'); assert.deepEqual(U.geography(rows).unmapped, []); }
  finally { U.GEO_MAP['Europe'].pop(); }
});

test('largest remainder: integer percentages add to exactly 100', () => {
  for (const c of [[1, 1, 1], [2, 2, 2, 1], [7, 3, 1, 1, 1], [97, 1, 1, 1], [1], [5, 0, 5], [333, 333, 334], [1, 2, 3, 4, 5, 6, 7, 8, 9]]) {
    const p = U.largestRemainder(c, 100);
    assert.equal(p.reduce((a, b) => a + b, 0), 100, c.join(','));
    p.forEach((v, i) => assert.ok(Math.abs(v - c[i] * 100 / c.reduce((a, b) => a + b, 0)) < 1, 'within 1 point'));
  }
  assert.deepEqual(U.largestRemainder([0, 0]), [0, 0]);
});

test('donut: printed percentages total exactly 100%, counts total the fund count, no NaN', () => {
  const rows = [...'abcdefg'].map((id, i) => fund(id, { bucket: ['High', 'High', 'Medium', 'Low', null, 'Medium', 'High'][i] }));
  const slices = U.bucketSlices(rows);
  assert.deepEqual(slices.map(s => s.label), ['High', 'Medium', 'Low', 'Not classified']);
  for (const narrow of [false, true]) {
    const d = U.donut({ slices, total: rows.length, title: 'Mix by TMS bucket', subtitle: 'All peers · 7 funds', centreLabel: 'funds', narrow });
    noNaN(d.svg);
    assert.equal(d.total, 7); assert.equal(d.mismatch, false);
    assert.equal(d.slices.reduce((a, s) => a + s.n, 0), rows.length);
    assert.equal(d.slices.reduce((a, s) => a + s.pct, 0), 100);
    assert.match(d.svg, />7<\/text>/, 'centre = number of funds');
    assert.match(d.svg, /font-style="italic"/, 'italic subtitle');
    assert.match(d.svg, /class="pu-rule"/, 'rule under the title');
    // legend prints every slice's percentage; their sum is 100
    const legend = d.slices.map(s => s.pct);
    assert.equal(legend.reduce((a, b) => a + b, 0), 100);
    assert.ok(printed(d.svg).length >= d.slices.length);
  }
  // an awkward split still adds to 100
  const d3 = U.donut({ slices: [{ key: 'a', label: 'A', n: 1 }, { key: 'b', label: 'B', n: 1 }, { key: 'c', label: 'C', n: 1 }], title: 'Thirds' });
  assert.deepEqual(d3.slices.map(s => s.pct).sort(), [33, 33, 34]);
  // a total that does not match the slices is reported
  assert.equal(U.donut({ slices: [{ key: 'a', label: 'A', n: 2 }], total: 3, title: 'x' }).mismatch, true);
  // a single slice is a full ring, no NaN
  const one = U.donut({ slices: [{ key: 'a', label: 'All', n: 4 }], title: 'One' }); noNaN(one.svg); assert.equal(one.slices[0].pct, 100);
  // empty
  noNaN(U.donut({ slices: [], title: 'Empty' }).svg);
});

test('donut: tiny slices hide the printed percentage on the slice but keep it in the legend', () => {
  const d = U.donut({ slices: [{ key: 'big', label: 'Big', n: 98 }, { key: 'tiny', label: 'Tiny', n: 1 }, { key: 'n/a', label: 'Not available', n: 1 }], title: 'T' });
  const tiny = d.slices.find(s => s.key === 'tiny');
  assert.equal(tiny.shown, false);
  assert.match(d.svg, /data-key="tiny"[^]*?<title>Tiny: 1 fund, 1% of 100<\/title>/);
  assert.match(d.svg, /class="pu-leg" data-key="tiny"/);
  assert.match(d.svg, /url\(#pu\d+-na\)/, 'Not available is hatched');
});

test('strategy: top 7 + Other, whose hover lists its members; each fund once', () => {
  const names = ['Equity L/S', 'Tech', 'Macro', 'Quant', 'Credit', 'Event', 'Multi', 'Arb', 'Vol', 'CTA'];
  const rows = []; names.forEach((s, i) => { for (let k = 0; k < 10 - i; k++) rows.push(fund(s + k, { strategy_primary: s })); });
  rows.push(fund('blank', { strategy_primary: '' }));
  const sl = U.strategySlices(rows);
  assert.equal(sl.length, 9, '7 + Other + Not available');
  assert.deepEqual(sl.slice(0, 7).map(s => s.label), names.slice(0, 7));
  const other = sl.find(s => s.key === 'other');
  assert.deepEqual(other.members.map(m => m.label), ['Arb', 'Vol', 'CTA']);
  assert.equal(other.n, 3 + 2 + 1);
  assert.equal(sl.reduce((a, s) => a + s.n, 0), rows.length);
  const d = U.donut({ slices: sl, total: rows.length, title: 'Strategy (With Intelligence)', subtitle: 'All peers' });
  noNaN(d.svg);
  assert.match(d.svg, /Includes: Arb \(3\), Vol \(2\), CTA \(1\)/);
  assert.equal(d.slices.reduce((a, s) => a + s.pct, 0), 100);
  // a lone leftover value is shown as itself, not as an Other of one
  const eight = U.strategySlices(names.slice(0, 8).map((s, i) => fund('e' + i, { strategy_primary: s })));
  assert.equal(eight.length, 8); assert.ok(!eight.some(s => s.key === 'other'));
});

test('legend: a long label wraps to two lines with an ellipsis; the full name is in <title>', () => {
  const long = 'Global Long/Short Technology, Media and Telecommunications Opportunities Master Fund Class B';
  for (const narrow of [false, true]) {
    const d = U.donut({ slices: [{ key: 'l', label: long, n: 3 }, { key: 's', label: 'Short', n: 2 }], title: 'Long labels', narrow });
    noNaN(d.svg);
    const leg = d.svg.match(/<g class="pu-leg" data-key="l"[^]*?<\/g>/)[0];
    const lines = (leg.match(/<tspan[^>]*>([^<]*)<\/tspan>/g) || []).map(t => t.replace(/<[^>]+>/g, ''));
    assert.equal(lines.length, 2);
    assert.match(lines[1], /…$/);
    lines.forEach(l => assert.ok(l.length <= 34, l));
    assert.ok(leg.includes('<title>' + long.replace(/&/g, '&amp;') + ': 3 funds, 60% of 5</title>'));
  }
  assert.deepEqual(U.wrap('Short label', 30, 2), ['Short label']);
  assert.deepEqual(U.wrap('Supercalifragilisticexpialidocious', 10, 2), ['Supercalif', 'ragilisti…']);
});

// 17 Dec 2026 (Taranis palette): was "no orange-like hue"; gold is now the palette's contrast colour. Now every colour in the
// Universe palette and CSS must be one of the eight palette colours, and the donuts still never use the Taranis variable.
test('palette: every Universe colour is a Taranis palette colour; only Taranis marks use --pc-taranis', () => {
  const PAL8 = ['#00A1C4', '#C48500', '#F6FBFC', '#14131B', '#9FDCE9', '#00657B', '#DAB360', '#936400'];   // 17 Dec 2026: the Taranis palette
  const hexes = (U.PALETTE.join(' ') + ' ' + U.CSS).match(/#[0-9A-Fa-f]{6}\b/g);
  for (const h of hexes) assert.ok(PAL8.includes(h.toUpperCase()), h + ' is not a palette colour');
  const rows = [fund('a', { bucket: 'High', geo: 'US', veh: 'UCITS', strategy_primary: 'Tech' })];
  for (const svg of [U.donut({ slices: U.bucketSlices(rows), title: 'x' }).svg, U.donut({ slices: U.geography(rows).slices, title: 'x' }).svg]) assert.ok(!/pc-taranis/.test(svg));
});

test('size columns: band order and rule from PeersAum, No AUM hatched, Taranis marked, shares add to 100', () => {
  const rows = [fund('a', { aum_tms: 50 }), fund('b', { aum_wi: 100 }), fund('c', { aum_tms: 499.9 }), fund('d', { aum_wi: 5000 }), fund('e'), fund('f', { aum_tms: 1500 })];
  for (const narrow of [false, true]) {
    const r = U.sizeColumns({ rows, taranis: { aum: 1200 }, title: 'Funds by AUM band', subtitle: 'All peers', narrow });
    noNaN(r.svg);
    assert.deepEqual(r.cols.map(c => [c.label, c.n]), [['Under 100m', 1], ['100m to 500m', 2], ['500m to 1bn', 0], ['1bn to 5bn', 1], ['5bn and more', 1], ['No AUM', 1]]);
    assert.equal(r.cols.reduce((a, c) => a + c.pct, 0), 100);
    assert.equal(r.taranisBand, '1000-5000');
    assert.match(r.svg, /data-peer="taranis"/);
  }
});

test('AUM dot plot: log scale, top N + Taranis + median, dots carry data-peer, nulls dropped', () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({ id: 'p' + i, name: 'Peer fund number ' + i, aum: (i + 1) * 150 })).concat([{ id: 'z', name: 'No AUM', aum: null }, { id: 'neg', name: 'Zero', aum: 0 }]);
  const r = U.aumDots({ rows, taranis: { aum: 90 }, median: 1500, limit: 12, title: 'AUM: Taranis and the 12 largest funds', subtitle: 'All peers' });
  noNaN(r.svg);
  assert.equal(r.dropped, 2);
  const marks = (r.svg.match(/data-peer="([^"]+)"/g) || []).map(s => s.slice(11, -1));
  assert.equal(marks.length, 13); assert.equal(marks[0], 'p19'); assert.equal(marks[12], 'taranis');
  assert.match(r.svg, /⋯ 8 more funds/);
  assert.match(r.svg, /Median 1\.5bn/);
  assert.match(r.svg, /log scale/);
  noNaN(U.aumDots({ rows: [{ id: 'a', name: 'A', aum: 500 }], narrow: true, title: 'one' }).svg);
  noNaN(U.aumDots({ rows: [], title: 'none' }).svg);
});

test('data stored: one 100% bar per field, sorted by coverage; has + missing = 100%', () => {
  const rows = [fund('a', { ytd: 0.1, nov: 0.01 }), fund('b', { ytd: null, nov: 0.02 }), fund('c', { ytd: 0, nov: 0.03 })];
  const r = U.coverageBars({ rows, fields: [{ key: 'ytd', label: 'YTD' }, { key: 'nov', label: 'November' }, { key: 'r2025', label: '2025' }], title: 'What is stored' });
  noNaN(r.svg);
  assert.deepEqual(r.fields.map(f => [f.label, f.has]), [['November', 3], ['YTD', 2], ['2025', 0]], '0 is a figure, null is missing');
  r.fields.forEach(f => assert.equal(f.ph + f.pm, 100));
  noNaN(U.coverageBars({ rows, narrow: true, fields: [{ key: 'ytd', label: 'YTD' }], title: 't' }).svg);
});
