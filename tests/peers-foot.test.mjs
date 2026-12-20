/* Run with: npm test
   Peers footnotes, PNG export, label wrapping, round ticks, small groups and the reported risk view (17 Dec 2026).
   peers-charts.js is pure (strings), so most of this runs without a browser; the last tests open the Analytics tab on a stub
   page with invented funds (skipped when no browser is available). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { launchBrowser, browserAvailable } from './helpers/browser.mjs';
import { openPeers, stop } from './helpers/peers-stub.mjs';
const C = createRequire(import.meta.url)('../peers-charts.js');

const TN = 'Taranis: audited track record, net of management and performance fees. Source: Taranis SA.', PN = 'Peers: fee basis (gross or net) not stored.';
const ticksOf = (svg) => [...svg.matchAll(/class="pc-tick"[^>]*>([^<]+)</g)].map(m => m[1]);
const ROUND = /^[+-]?(\d+(\.5)?|0\.\d*[125])%$|^\d+(\.\d+)?(m|bn)$/;

test('footnote lines: As at, then * caveats (own markers kept), the Taranis fee notes, then Source', () => {
  const l = C.footLines({ asAt: 'Nov 2026', notes: ['Only 3 peers report both measures.', '*1 C = calculated.'], source: 'With Intelligence; TMS', taranis: true }, { taranisNote: TN, peerNote: PN });
  assert.deepEqual(l, ['As at Nov 2026', '* Only 3 peers report both measures.', '*1 C = calculated.', '* ' + TN, '* ' + PN, 'Source: With Intelligence; TMS']);
  assert.deepEqual(C.footLines('A plain note'), ['* A plain note'], 'a plain string (the old 3rd argument) is one caveat');
  assert.deepEqual(C.footLines({ notes: [null, ''] }), []);
});

test('PNG export source: title added when missing, every footnote line present, wrapped, CSS variables resolved', () => {
  const svg = C.rankedBars({ rows: [{ id: 'a', name: 'Fund A', v: 0.1 }], valueKey: 'v', labelKey: 'name', idKey: 'id', taranis: { value: -0.05 }, title: 'Ranked' }).svg;
  const long = 'A very long caveat '.repeat(12).trim();
  const out = C.exportSvg(svg, { title: 'Ranked', lines: ['As at Nov 2026', '* ' + long, 'Source: With Intelligence; TMS'] });
  assert.match(out, /As at Nov 2026/); assert.match(out, /Source: With Intelligence; TMS/);
  assert.ok((out.match(/class="pc-foot"/g) || []).length >= 4, 'the long caveat wraps onto more than one line');
  assert.doesNotMatch(out, /var\(--/, 'no CSS variable left');
  assert.match(out, /#C48500/, 'Taranis keeps its gold (Secondary, Taranis palette)');
  const bare = C.exportSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100"><rect/></svg>', { title: 'A table chart', lines: ['As at Nov 2026'] });
  assert.match(bare, />A table chart</, 'a drawing without its own title gets the card title');
});

// 17 Dec 2026 (Taranis palette): gold is the palette's contrast colour, so "no orange-like hue" no longer holds; the rule is now
// that every bucket and series colour is a palette colour and none is the Taranis gold, and the export colours are palette colours.
test('one reserved gold: every bucket and series colour is from the Taranis palette and none is the Taranis gold', () => {
  const PAL8 = ['#00A1C4', '#C48500', '#F6FBFC', '#14131B', '#9FDCE9', '#00657B', '#DAB360', '#936400'];   // 17 Dec 2026: the Taranis palette
  const hexes = Object.values(C.BUCKET_COLOURS).concat(C.SERIES).map(c => (c.match(/#[0-9A-Fa-f]{6}/) || [''])[0]);
  for (const h of hexes) { assert.ok(PAL8.includes(h.toUpperCase()), h + ' is not a palette colour'); assert.notEqual(h.toUpperCase(), '#C48500', 'the Taranis gold is reserved for Taranis'); }
  for (const v of Object.values(C.LIGHT)) assert.ok(PAL8.includes(v.toUpperCase()), 'export colour ' + v + ' is not a palette colour');
  assert.ok(!hexes.includes('#C2620E'));
});

test('long labels wrap onto two lines with the full name on hover; short names drop legal words', () => {
  const name = 'Extraordinarily Long Named Technology Opportunities Master Fund Ltd Class A';
  const lines = C.wrapLines(name, 28, 2);
  assert.equal(lines.length, 2); assert.ok(lines.every(l => l.length <= 29)); assert.match(lines[1], /…$/);
  const svg = C.rankedBars({ rows: [{ id: 'x', name, v: 0.1 }, { id: 'y', name: 'Short', v: 0.2 }], valueKey: 'v', labelKey: 'name', idKey: 'id', title: 'T' }).svg;
  assert.match(svg, /<tspan x="[\d.]+" dy="11">/, 'a second line');
  assert.ok(svg.includes('<title>' + name + '</title>'), 'the full name stays available');
  assert.equal(C.shortName('Alpha Tech Fund Ltd (USD)'), 'Alpha Tech');
  assert.ok(C.shortName(name).length <= 19);
});

test('round tick labels on ranked bars, scatter (linear and log) and histogram', () => {
  const rows = [0.111, 0.246, -0.031, 0.077].map((v, i) => ({ id: 'f' + i, name: 'F' + i, v, aum: [12, 340, 2900, 75][i] }));
  for (const svg of [C.rankedBars({ rows, valueKey: 'v', labelKey: 'name', idKey: 'id', title: 'R' }).svg,
    C.scatter({ rows, xKey: 'aum', yKey: 'v', idKey: 'id', labelKey: 'name', logX: true, xFmt: 'm', title: 'S' }).svg,
    C.histogram({ values: rows.map(r => r.v), taranis: -0.118, title: 'H' }).svg]) {
    const t = ticksOf(svg); assert.ok(t.length >= 3, 'ticks drawn');
    for (const x of t) assert.match(x, ROUND, 'not a round tick: ' + x);
  }
});

test('drawdown axis: negative values, 0 at the right end; quadrants, medians and the "Better" hint', () => {
  const rows = [-0.35, -0.12, -0.22, -0.05].map((x, i) => ({ id: 'f' + i, name: 'Fund ' + i, x, y: [0.1, 0.3, -0.05, 0.2][i], b: ['High', 'Low', 'High', 'Low'][i] }));
  const r = C.scatter({ rows, xKey: 'x', yKey: 'y', idKey: 'id', labelKey: 'name', colorKey: 'b', refX: -0.17, refY: 0.15, better: 'Better ↗', labels: 'auto',
    quadrants: { tr: 'Higher return, smaller drawdown', tl: 'Higher return, deeper drawdown', br: 'Lower return, smaller drawdown', bl: 'Lower return, deeper drawdown' },
    taranis: { x: -0.2752, y: -0.0542 }, title: 'YTD vs max drawdown' });
  const xt = [...r.svg.matchAll(/class="pc-tick" x="([\d.]+)" y="[\d.]+" font-size="9.5" text-anchor="middle"[^>]*>([^<]+)</g)].map(m => [Number(m[1]), m[2]]);
  const last = xt.reduce((a, b) => (b[0] > a[0] ? b : a));
  assert.equal(last[1], '0%', '0 is the right end of the drawdown axis');
  assert.ok(xt.filter(t => t[1] !== '0%').every(t => t[1].startsWith('-')), 'every other tick is negative');
  for (const q of ['Higher return, smaller drawdown', 'Lower return, deeper drawdown', 'Better ↗']) assert.ok(r.svg.includes(q), q);
  assert.equal((r.svg.match(/class="pc-ref"/g) || []).length, 2, 'two dashed median lines');
  assert.match(r.svg, /class="pc-dotlabel"[^>]*>Fund 0</, 'every dot labelled when 20 or fewer');
  assert.match(r.svg, /pc-taranis[\s\S]*Taranis/);
  assert.doesNotMatch(r.svg, />Medium</, 'the legend lists only the buckets present');
});

test('box chart: fewer than 10 peers -> labelled dots and a rank; 10 or more -> box and percentiles', () => {
  const pts = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, label: 'Peer Fund ' + i, v: (i - n / 2) / 20 }));
  const sum = (ps) => { const s = ps.map(p => p.v).sort((a, b) => a - b), q = (p) => s[Math.round((s.length - 1) * p)]; return { n: s.length, min: s[0], max: s[s.length - 1], p5: q(0.05), p25: q(0.25), p50: q(0.5), p75: q(0.75), p95: q(0.95) }; };
  const three = pts(3), twelve = pts(12);
  const small = C.boxWhisker({ rows: [{ key: 'ytd', label: 'YTD', summary: sum(three), points: three, taranis: 0.01, standing: { percentile: 67, quartile: 2, rank: 2, of: 4 }, of: 30, leftOut: '3 of 30 peers have this figure.' }], title: 'Small' });
  assert.deepEqual(small.modes, ['dots']);
  assert.doesNotMatch(small.svg, /percentile/); assert.match(small.svg, />2nd of 4</);
  assert.match(small.svg, />Peer 0</, 'each peer labelled by its short name ("Fund" dropped)');
  assert.match(small.svg, /3 of 30 peers/);
  assert.deepEqual(small.notes, ['Fewer than 10 peers: percentiles not shown.']);
  const big = C.boxWhisker({ rows: [{ key: 'ytd', label: 'YTD', summary: sum(twelve), points: twelve, taranis: 0.01, standing: { percentile: 58, quartile: 2, rank: 6, of: 13 }, of: 30 }], title: 'Big' });
  assert.deepEqual(big.modes, ['box']); assert.match(big.svg, /58th percentile · 2nd quartile/); assert.deepEqual(big.notes, []);
});

test('Analytics in a browser: small group, month checkbox counts, Taranis missing an axis, footnotes', { skip: !browserAvailable && 'No browser available (Playwright, Chrome or Edge)' }, async () => {
  const b = await launchBrowser();
  try {
    // the Low group: 4 funds, 3 with YTD to Nov 2026 -> no boxes, Taranis's rank
    let p = await openPeers(b, { hash: 'tab=charts&an=dist&bucket=Low' });
    const svg = await p.$eval('.pz-chart svg', s => s.outerHTML);
    assert.doesNotMatch(svg, /25th to 75th/); assert.match(svg, /4th of 4/);
    assert.match(await p.textContent('#pa-same-effect'), /^3 peers with YTD to Nov 2026 · 1 left out \(1 no YTD, 0 to other months\)/);
    assert.match(await p.textContent('.pa-nodata'), /No peer data yet: .*November/);
    assert.match(await p.textContent('.pa-dist tr[data-key="ytd"] .pa-pctl'), /4th of 4/);
    assert.doesNotMatch(await p.textContent('.pa-dist tbody'), /Return, Jan 2026/, 'the period return repeating the reported YTD is not shown twice');
    const foot = await p.textContent('.pz-chart .pz-foot');
    assert.match(foot, /As at Nov 2026/); assert.match(foot, /Fewer than 10 peers: percentiles not shown/); assert.match(foot, /Taranis: audited track record/); assert.match(foot, /Source: /);
    assert.deepEqual(p.__errors, []); await p.close();
    // all funds: the High group has enough YTD figures for a box; untick the month: every YTD is used
    p = await openPeers(b, { hash: 'tab=charts&an=dist' });
    assert.match(await p.$eval('.pz-chart svg', s => s.outerHTML), /25th to 75th/);
    assert.match(await p.textContent('#pa-same-effect'), /^15 peers with YTD to Nov 2026 · 15 left out \(8 no YTD, 7 to other months\)/);
    await p.click('#pa-same'); await p.waitForTimeout(150);
    assert.match(await p.textContent('#pa-same-effect'), /^All 22 YTD figures used, to different months · 8 without YTD/);
    assert.match(await p.textContent('.pz-chart .pz-foot'), /YTD figures run to different months/);
    assert.deepEqual(p.__errors, []); await p.close();
    // risk & return, reported: Taranis is plotted by default; with 2025 on an axis it is not, and the footnote says why
    p = await openPeers(b, { hash: 'tab=charts&an=risk' });
    await p.selectOption('#pa-rmode', 'reported'); await p.waitForTimeout(150);
    assert.match(await p.$eval('.pz-chart svg', s => s.outerHTML), /data-peer="taranis"/);
    await p.selectOption('#pa-rx', 'r2025'); await p.waitForTimeout(150);
    assert.doesNotMatch(await p.$eval('.pz-chart svg', s => s.outerHTML), /data-peer="taranis"/);
    assert.match(await p.textContent('.pz-chart .pz-foot'), /Taranis has no 2025 return figure, so it is not plotted\. Choose .*Max drawdown.* on the horizontal axis/);
    assert.deepEqual(p.__errors, []); await p.close();
    // a wide table scrolls with its first column in place and says so
    p = await openPeers(b, { hash: 'tab=compare&cmp=tst-1,tst-3,tst-5,tst-7,tst-9,tst-11', width: 390 });
    await p.waitForTimeout(300);
    assert.ok(await p.$('.pz-cmp-wrap .pz-scrollx.pz-more'), 'the scroll hint shows while there is more to the right');
    assert.equal(await p.$eval('.pz-cmp tbody tr:nth-child(2) > :first-child', e => getComputedStyle(e).position), 'sticky');
    await p.close();
  } finally { await b.close(); stop(); }
});
