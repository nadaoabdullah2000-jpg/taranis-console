/* Run with: npm test
   Taranis's Peers: YTD ranking and heatmap (peers-ytd.js, 17 Dec 2026). Synthetic funds only, no data files. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const Y = createRequire(import.meta.url)('../peers-ytd.js');

const fund = (id, ytd, o) => Object.assign({ id, name: 'Fund ' + id, manager: 'Mgr ' + id, bucket: 'High', ytd, ytd_as_of: '2026-11-30', aum_tms: 100, aum_tms_level: 'Fund', aum_as_of: '2026-11-30', source_name: 'Factsheet' }, o || {});
const TARANIS = { name: 'Taranis', ytd: -0.0618, month: '2026-11', aum: 21.4, aumAsOf: '2024-06-30' };   // invented (release 2026-12: no real Taranis figure here)
const noNaN = (svg) => assert.ok(!/NaN|undefined|Infinity/.test(svg), 'svg has NaN/undefined/Infinity');

test('different YTD months: sameMonth on leaves them out with reasons, off keeps them', () => {
  const peers = [fund('a', 0.10), fund('b', 0.05, { ytd_as_of: '2026-10-31' }), fund('c', -0.02, { ytd_as_of: '2026-09-30' }),
    fund('d', 0.01, { ytd_as_of: null, as_of: null }), fund('e', 0.03, { ytd_as_of: '2026-10-31' })];
  const off = Y.ytdRows(peers, { sameMonth: null });
  assert.equal(off.rows.length, 5); assert.equal(off.leftOut.length, 0);
  assert.deepEqual(off.rows.map(r => r.id), ['a', 'b', 'e', 'd', 'c']);
  const on = Y.ytdRows(peers, { sameMonth: '2026-11' });
  assert.deepEqual(on.rows.map(r => r.id), ['a']);
  assert.equal(on.leftOut.length, 4);
  assert.equal(on.leftOut.find(r => r.id === 'b').why, 'YTD to Oct 2026, not Nov 2026');
  assert.equal(on.leftOut.find(r => r.id === 'd').why, 'YTD month unknown');
  assert.deepEqual(Y.leftOutSummary(on.leftOut).map(x => [x.label, x.n]), [['YTD to Oct 2026', 2], ['YTD to Sep 2026', 1], ['month unknown', 1]]);
});

test('bucket filter: empty = all, n/a = not classified', () => {
  const peers = [fund('a', 0.1), fund('b', 0.2, { bucket: 'Low' }), fund('c', 0.3, { bucket: null })];
  assert.equal(Y.ytdRows(peers, { buckets: [] }).rows.length, 3);
  assert.deepEqual(Y.ytdRows(peers, { buckets: ['n/a'] }).rows.map(r => r.id), ['c']);
  assert.deepEqual(Y.ytdRows(peers, { buckets: ['High', 'Low'] }).rows.map(r => r.id), ['b', 'a']);
});

test('a fund with no YTD goes to noYtd and is never ranked or drawn', () => {
  const peers = [fund('a', 0.1), fund('b', null), fund('c', ''), fund('d', -0.05)];
  const r = Y.ytdRows(peers, {});
  assert.deepEqual(r.noYtd.map(x => x.id), ['b', 'c']);
  assert.ok(!r.rows.some(x => x.id === 'b' || x.id === 'c'));
  const st = Y.taranisStanding(-0.0618, r.rows);
  assert.deepEqual(st, { rank: 3, of: 3, percentile: 0, n: 2 });       // ranked among the 2 funds with a YTD only
  const t = Y.ytdTiles({ items: r.rows, taranis: TARANIS, dropped: r.noYtd.length });
  assert.equal(t.plotted, 3); assert.equal(t.dropped, 2);
  assert.ok(!t.svg.includes('data-peer="b"') && !t.svg.includes('data-peer="c"'));
  noNaN(t.svg);
});

test('AUM: the date of the figure used; dated when older than the YTD month', () => {
  const r = Y.ytdRows([fund('a', 0.1, { aum_tms: null, aum_wi: 250, aum_wi_as_of: '2025-06-30' }), fund('b', 0.1, { aum_tms: 0 })], {}).rows;
  const a = r.find(x => x.id === 'a'), b = r.find(x => x.id === 'b');
  assert.equal(a.aum, 250); assert.equal(a.aumAsOf, '2025-06-30'); assert.equal(a.aumDated, true);
  assert.equal(b.aum, null);                                           // 0 is not a size
});

test('a fund with no AUM sits in the "No AUM" strip, never sized 0', () => {
  const rows = Y.ytdRows([fund('a', 0.1, { aum_tms: 500 }), fund('b', 0.05, { aum_tms: 50 }), fund('x', 0.02, { aum_tms: null })], {}).rows;
  const t = Y.ytdTiles({ items: rows, sizeBy: 'aum', colourBy: 'aum', taranis: TARANIS });
  assert.equal(t.plotted, 4);
  assert.match(t.svg, /No AUM \(1\): not sized/);
  const m = t.svg.match(/data-peer="x"[^>]*><rect x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="([\d.]+)"/);
  assert.ok(m && Number(m[1]) > 50 && Number(m[2]) > 20, 'the no-AUM fund keeps a full tile');
  const strip = t.svg.indexOf('class="py-nosize"'), xAt = t.svg.indexOf('data-peer="x"');
  assert.ok(strip > 0 && xAt > strip, 'drawn inside the strip');
  noNaN(t.svg);
});

test('treemap: one huge AUM, the others still have positive, proportional area, all inside the box', () => {
  const items = [{ id: 'big', value: 500000 }].concat(Array.from({ length: 30 }, (_, i) => ({ id: 's' + i, value: 5 + i * 3 })));
  const w = 704, h = 300, rects = Y.treemap(items, w, h), total = items.reduce((a, x) => a + x.value, 0);
  assert.equal(rects.length, items.length);
  for (const r of rects) {
    assert.ok(r.w > 0 && r.h > 0, r.item.id + ' has area');
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= w + 1e-6 && r.y + r.h <= h + 1e-6, r.item.id + ' inside');
    const want = r.item.value / total * w * h;
    assert.ok(Math.abs(r.w * r.h - want) / want < 1e-6, r.item.id + ' proportional');
  }
  const area = rects.reduce((a, r) => a + r.w * r.h, 0);
  assert.ok(Math.abs(area - w * h) < 1e-3);
  assert.deepEqual(Y.treemap([{ value: 0 }, { value: null }], 100, 100), []);
});

test('an extreme +80% outlier: colour capped at the 95th percentile, printed value +80.0%', () => {
  const peers = Array.from({ length: 30 }, (_, i) => fund('f' + i, -0.15 + i * 0.01)).concat(fund('moon', 0.80));
  const rows = Y.ytdRows(peers, {}).rows, cs = Y.colourScale(rows.map(r => r.ytd), { centre: 0 });
  const top = cs.colour(0.80), p95 = cs.colour(cs.hi);
  assert.equal(top.capped, true); assert.equal(top.intensity, 1);
  assert.equal(top.fill, p95.fill);                                    // the same strongest shade
  assert.ok(cs.colour(0.10).intensity > 0.3, 'the rest is not washed out');
  assert.ok(cs.colour(-0.05).fill.includes('#936400') && cs.colour(0.05).fill.includes('#00657B'));   // 17 Dec 2026: gains Accent 2, losses Accent 4 (Taranis palette)
  const t = Y.ytdTiles({ items: rows, taranis: TARANIS });
  assert.match(t.svg, />\+80\.0%</);
  noNaN(t.svg);
  // centred on Taranis: a fund at -5% is above Taranis (-6.18%), so green
  const ct = Y.colourScale(rows.map(r => r.ytd), { centre: -0.0618 });
  assert.equal(ct.colour(-0.05).side, 'above');
});

test('Taranis is outlined, its tile carries data-peer, tooltips carry the details', () => {
  const rows = Y.ytdRows([fund('a', 0.1, { name: 'Alpha Tech Fund LP', aum_tms: 1200 })], {}).rows;
  const t = Y.ytdTiles({ items: rows, taranis: TARANIS, centre: 'taranis', colourBy: 'aum' });
  assert.match(t.svg, /class="py-tile py-taranis" data-peer="taranis"/);
  assert.match(t.svg, /class="py-t-outline"[^>]*stroke="var\(--pc-taranis, #C48500\)" stroke-width="3.5"/);
  assert.match(t.svg, /Manager: Mgr a/); assert.match(t.svg, /TMS bucket: High/);
  assert.match(t.svg, /YTD: \+10\.00% \(R, reported\) to Nov 2026/); assert.match(t.svg, /AUM: \$1\.2bn as of 2026-11-30/);
  assert.match(t.svg, /Source: Factsheet/);
  assert.match(t.svg, /\$21\.4m as of 2024-06-30 \(older than the YTD month\)/);
  assert.match(t.svg, />\*</);                                          // the dated mark on Taranis's tile
  assert.match(t.svg, /viewBox="0 0 720 \d+"/);
  noNaN(t.svg);
});

test('order by bucket: one header per bucket in order', () => {
  const rows = Y.ytdRows([fund('a', 0.1, { bucket: 'Low' }), fund('b', 0.2), fund('c', 0.0, { bucket: null }), fund('d', 0.05, { bucket: 'Medium' })], {}).rows;
  const svg = Y.ytdTiles({ items: rows, orderBy: 'bucket', taranis: TARANIS }).svg;
  const pos = ['>Taranis<tspan', '>High<tspan', '>Medium<tspan', '>Low<tspan', '>Not classified<tspan'].map(s => svg.indexOf(s));
  assert.ok(pos.every(p => p > 0) && pos.every((p, i) => !i || p > pos[i - 1]), JSON.stringify(pos));
  noNaN(svg);
});

test('Taranis missing a YTD: standing null with a reason, tiles still draw', () => {
  const rows = Y.ytdRows([fund('a', 0.1)], {}).rows;
  assert.equal(Y.taranisStanding(null, rows), null);
  assert.match(Y.standingWhy(null, rows), /no YTD/);
  assert.equal(Y.taranisStanding(0.05, []), null);
  assert.match(Y.standingWhy(0.05, []), /No fund/);
  assert.equal(Y.standingWhy(0.05, rows), null);
  const t = Y.ytdTiles({ items: rows, centre: 'taranis', taranis: { ytd: null } });
  assert.equal(t.plotted, 1); assert.equal(t.centreUsed, 0); assert.match(t.note, /centred on 0%/);
  noNaN(t.svg);
});

test('generic tiles: groups, filterGroup, highlight, custom colour / value / tip', () => {
  const items = [{ id: 'a', label: 'A', size: 50 }, { id: 'b', label: 'B', size: 700 }, { id: 'c', label: 'C', size: 2000, dated: true }];
  const band = (it) => (it.size < 100 ? 'u100' : it.size < 1000 ? '100-1bn' : 'big');
  const o = { items, title: 'AUM', groups: [{ key: 'u100', label: 'Under 100m', colour: '#ccc' }, { key: '100-1bn', label: '100m–1bn' }, { key: 'big', label: '1bn and more' }],
    groupOf: band, colourOf: () => '#123456', valueText: (it) => Y.fmtAum(it.size), tipOf: (it) => 'tip ' + it.id, highlight: ['b'], sizeBy: 'size', legend: [{ fill: '#123456', label: 'x' }] };
  const t = Y.tiles(o);
  assert.equal(t.plotted, 3);
  assert.match(t.svg, />2\.0bn</); assert.match(t.svg, />700m</); assert.match(t.svg, /<title>tip a<\/title>/);
  assert.match(t.svg, /class="py-tile py-dim" data-peer="a" tabindex="0" opacity="0.3"/);
  assert.match(t.svg, /class="py-tile" data-peer="b"/);
  assert.match(t.svg, /AUM older than the YTD month/);
  const one = Y.tiles(Object.assign({}, o, { filterGroup: 'big' }));
  assert.equal(one.plotted, 1); assert.ok(!one.svg.includes('Under 100m'));
  noNaN(t.svg); noNaN(one.svg);
  assert.deepEqual([Y.fmtAum(21.4), Y.fmtAum(507), Y.fmtAum(1234), Y.fmtAum(12000), Y.fmtAum(null)], ['21.4m', '507m', '1.2bn', '12bn', 'n/a']);
});

test('aumScale: log, ticks in $m / $bn, no AUM -> null', () => {
  const s = Y.aumScale([5, 50, 500, 5000, null, 0]);
  assert.equal(s.colour(null), null); assert.equal(s.colour(0), null);
  assert.ok(s.colour(5000).intensity === 1 && s.colour(5).intensity === 0);
  assert.ok(Math.abs(s.colour(158.1).intensity - 0.5) < 0.01);       // geometric middle
  assert.ok(s.ticks.length >= 2 && s.ticks.every(t => /^\$[\d.]+(m|bn)$/.test(t.label)), JSON.stringify(s.ticks.map(t => t.label)));
});

test('CSV: hover columns, escaping, no formula, missing stays empty', () => {
  const rows = [{ name: 'Fund "A", Ltd', manager: '=HYPERLINK("x")', bucket: null, ytd: -0.0618, month: '2026-11', aum: null, aumAsOf: null, source: 'Line1\nLine2' }];
  const csv = Y.toCsv(rows);
  const [head, line] = csv.split('\r\n');
  assert.equal(head, 'Fund,Manager,TMS bucket,YTD (%),YTD month,Source');   // 17 Dec 2026 (AUM -> YTD): no AUM columns
  assert.ok(line.startsWith('"Fund ""A"", Ltd","\'=HYPERLINK(""x"")",Not classified,-6.18,2026-11,"Line1'));
  assert.ok(csv.includes('Line1\nLine2"'));
  assert.equal(Y.toCsv([{ k: 'a;b' }], [['K', 'k'], ['Twice', r => r.k + r.k]]), 'K,Twice\r\n"a;b","a;ba;b"\r\n');
});

test('formatting: true minus, sign, no negative zero', () => {
  assert.equal(Y.fmtPct(-0.0618, 2), '−6.18%'); assert.equal(Y.fmtPct(0.8, 1), '+80.0%');
  assert.equal(Y.fmtPct(-0.00001, 1), '0.0%'); assert.equal(Y.fmtPct(null), 'n/a');
  assert.equal(Y.shortName('Alpha Tech Fund LP (USD)'), 'Alpha Tech');
});
