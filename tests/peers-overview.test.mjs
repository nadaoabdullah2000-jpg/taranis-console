/* Run with: npm test
   Taranis's Peers: the Overview's universe, selection, performance line and index benchmarking (peers-overview.js, 16 Dec 2026).
   Invented funds only. The browser tests open the whole Peers page on a stub (skipped when no browser is available). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { launchBrowser, browserAvailable } from './helpers/browser.mjs';
import { openPeers, stop, fixturePeers, fixtureBench } from './helpers/peers-stub.mjs';
const req = createRequire(import.meta.url);
const OV = req('../peers-overview.js');
const S = req('../peers-stats.js');

const f = (id, o) => Object.assign({ id, name: 'Fund ' + id, status: 'active' }, o);

test('universe: active only, merged and inactive left out with a count, each fund name counted once', () => {
  const rows = [f('a', { name: 'Alpha Fund', bucket: 'High', nov: 0.01 }), f('a2', { name: 'alpha  fund', bucket: 'Medium', nov: 0.01, ytd: 0.1 }),
    f('b', { bucket: 'Low' }), f('c', { merged_into: 'b' }), f('d', { status: 'inactive' }), f('e', { name: 'Alpha Fund (UCITS)', bucket: 'High' })];
  const U = OV.universe(rows, [], null);
  assert.equal(U.records, 4);                         // a, a2, b, e
  assert.equal(U.base.length, 3, 'the two "Alpha Fund" records are one fund; the UCITS twin stays separate');
  assert.deepEqual(U.left, { merged: 1, inactive: 1, duplicate: 1 });
  assert.equal(U.groups.length, 1); assert.equal(U.groups[0].rep.id, 'a2', 'the record with more figures represents the fund');
  assert.equal(U.groups[0].conflict, true, 'different buckets are flagged, not resolved');
  assert.equal(U.alias.get('a'), 'a2');
});

test('selection: buckets, not classified, chosen funds (either duplicate record selects the fund), all', () => {
  const rows = [f('a', { bucket: 'High' }), f('b', { bucket: 'Medium' }), f('c', {}), f('d', { name: 'Fund a', bucket: 'High' })];
  assert.deepEqual(OV.universe(rows, ['High'], null).list.map(p => p.id).sort(), ['a']);
  assert.deepEqual(OV.universe(rows, ['High', 'n/a'], null).list.map(p => p.id).sort(), ['a', 'c']);
  assert.deepEqual(OV.universe(rows, ['fund:d'], null).list.map(p => p.id), ['a'], 'record d is the same fund as a');
  assert.equal(OV.universe(rows, [], null).list.length, 3);
  assert.equal(OV.selWords(OV.parseSel(['High', 'n/a'])), 'High + Not classified');
  assert.equal(OV.selWords(OV.parseSel([])), 'All funds');
});

test('coverage: YTD split by the month it runs to; missing is never counted as a figure', () => {
  const rows = [f('a', { ytd: 0.1, ytd_as_of: 'Nov 2026' }), f('b', { ytd: 0.2, ytd_as_of: '2026-10-31' }), f('c', { ytd: 0, as_of: '2026-11-30' }),
    f('d', { ytd: 0.1 }), f('e', { nov: null })];
  const c = OV.coverage(rows, '2026-11', (p, k) => S.figurePeriod(p, k));
  assert.equal(c.ytd, 4); assert.equal(c.ytdSame, 2, 'a zero YTD is a figure'); assert.equal(c.ytdOther, 1); assert.equal(c.ytdUnknown, 1);
  assert.equal(c.none, 1); assert.equal(c.otherMonths.get('2026-10'), 1);
});

test('growth line: compounded month by month, broken (not bridged) at a missing month', () => {
  const segs = OV.growthPath([{ period: '2026-01', value: 0.1 }, { period: '2026-02', value: -0.1 }, { period: '2026-04', value: 0.05 }]);
  assert.equal(segs.length, 2);
  assert.ok(Math.abs(segs[0][1].value - (1.1 * 0.9 - 1)) < 1e-12);
  assert.ok(Math.abs(segs[1][0].value - 0.05) < 1e-12, 'a new segment starts after the gap');
});

test('index benchmarking: November for every fund with a figure, YTD only to the index month; nothing invented', () => {
  const idx = { name: 'WI Equity L/S', period: '2026-11', nov: 0.01, ytd: 0.05 };
  const rows = [f('a', { nov: 0.03, ytd: 0.1, ytd_as_of: 'Nov 2026' }), f('b', { nov: -0.01, ytd: 0.2, ytd_as_of: 'Oct 2026' }), f('c', {})];
  const r = OV.vsIndex(rows, idx, { month: '2026-11', periodOf: (p, k) => S.figurePeriod(p, k) });
  assert.equal(r.rows.length, 2); assert.equal(r.noFigure.length, 1); assert.equal(r.ytdOther.length, 1);
  assert.deepEqual(r.nov, { n: 2, ahead: 1 }); assert.deepEqual(r.ytd, { n: 1, ahead: 1 });
  assert.ok(Math.abs(r.rows[0].dNov - 2) < 1e-9);
  assert.equal(r.rows[1].dYtd, null, 'a YTD to October is not compared with a November index');
  assert.deepEqual(OV.indexList([]), []);
  const L = OV.indexList([{ name: 'B', period: '2026-10' }, { name: 'A', period: '2026-11' }, { name: 'B', period: '2026-11' }]);
  assert.deepEqual(L.map(x => x.name), ['A', 'B']); assert.equal(L[1].periods[0].period, '2026-11', 'latest period first');
});

// ---- browser ----------------------------------------------------------------------------------------------------------------
const withDup = () => fixturePeers().concat([{ id: 'tst-dup', name: 'High Test Fund 2', manager: 'Test Manager 2', status: 'active', src: 'wi', bucket: 'Medium' }]);
const benchWithOld = () => { const b = fixtureBench(); b[0].data.ranks = [{ wi_grp: 1, nov_rank: '12 of 12' }]; b[0].data.wi_label = 'CTA'; return b; };

test('Overview: strip without WI ranks or the WI label, blue line, drawdown info, in-place selection, reset, index empty state', { skip: !browserAvailable && 'No browser available' }, async () => {
  const b = await launchBrowser();
  try {
    const p = await openPeers(b, { full: true, hash: 'tab=overview', peers: withDup(), tables: { peer_benchmark: benchWithOld() } });
    await p.waitForSelector('.pov-sel');
    const strip = await p.textContent('.pz-strip');
    assert.doesNotMatch(strip, /rank in each WI group|Group 1/); assert.doesNotMatch(strip, /CTA|still labels/);
    assert.ok(await p.$('.pz-strip .pov-line path.pov-path'), 'the cumulative line is drawn');
    assert.match(await p.textContent('.pz-strip .pov-tip'), /peak/i);
    assert.match(await p.textContent('.pz-updated'), /^Not updated yet|^Last updated \d{2}\/\d{2}\/\d{4} \d{2}:\d{2} · /);
    // 31 records, one duplicate: 30 funds
    assert.match(await p.textContent('.pov-showing'), /All funds: 30 funds · 1 duplicate record counted once/);
    assert.match(await p.textContent('.pov-dups summary'), /1 fund is stored twice.*different buckets/);
    const hashBefore = await p.evaluate(() => location.hash);
    await p.click('.pov-seg.pov-low');
    await p.waitForFunction(() => /Low: 4 funds/.test(document.querySelector('.pov-showing').textContent));
    assert.match(await p.evaluate(() => location.hash), /ov=Low/); assert.match(hashBefore, /tab=overview/);
    assert.match(await p.textContent('.pz-tabbar [aria-selected="true"], .pz-tabbar .on'), /Overview/, 'still on the Overview');
    assert.match(await p.textContent('.pz-kpis'), /Funds in view\s*4/);
    assert.match(await p.textContent('.pz-am'), /of \d+/);
    assert.match(await p.textContent('.pov-idx-card'), /Awaiting setup/, 'no index figures: stays "Awaiting setup"; nothing invented');
    await p.click('.pov-reset');
    await p.waitForFunction(() => /All funds: 30 funds/.test(document.querySelector('.pov-showing').textContent));
    // choose one fund with the picker
    await p.fill('.pov-pick', 'Low Test Fund 15');
    await p.click('.pov-hit');
    await p.waitForFunction(() => /Low Test Fund 15: 1 fund/.test(document.querySelector('.pov-showing').textContent));
    const shown = await p.$$eval('.pz-foot-tl', els => els.filter(e => e.offsetParent !== null).length);
    assert.equal(shown, 0, 'the fee notes and the source are in a tooltip, not printed under the charts');
    assert.ok(await p.$('.pz-foot-ib'), 'the tooltip button is there');
    assert.deepEqual(p.__errors, []); await p.close();
  } finally { await b.close(); stop(); }
});

test('Overview: dark mode and a phone width draw without errors', { skip: !browserAvailable && 'No browser available' }, async () => {
  const b = await launchBrowser();
  try {
    const p = await openPeers(b, { full: true, hash: 'tab=overview&ov=High', dark: true, width: 390, height: 900 });
    await p.waitForSelector('.pov-sel');
    assert.match(await p.textContent('.pov-showing'), /High: 14 funds/);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 1, 'no sideways scroll on the page (' + over + 'px)');
    assert.deepEqual(p.__errors, []); await p.close();
  } finally { await b.close(); stop(); }
});
