/* Run with: npm test
   Taranis's Peers UI polish (18 Dec 2026): the TMS-bucket order, the monthly coverage counts, N/A never 0, every eligible
   peer on the cumulative chart, the C / R rules, the one-fund workspace and the readable tables. Invented funds only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { launchBrowser, browserAvailable } from './helpers/browser.mjs';
import { openPeers, stop, fixturePeers, fixtureMonths, FIXTURE_MONTH_GAPS } from './helpers/peers-stub.mjs';
const req = createRequire(import.meta.url);
const P = req('../peers-core.js');
const S = req('../peers-stats.js');
const PC = req('../peers-compare.js');
const W = req('../peers-workspace.js');

const MONTHS = S.monthsBetween('2026-01', '2026-11');
const full = (v) => MONTHS.map((p, i) => ({ period: p, value: v + i * 0.001 }));
const WIN = S.resolvePeriod('ytd', '2026-11', '2026-01');

test('TMS order: High all, High some, Medium all, Medium some, Low all, Low some, Not classified; best first; missing last', () => {
  const rows = [
    { name: 'n1', bucket: null, nov: 0.1, ytd: 0.1 }, { name: 'l1', bucket: 'Low', nov: 0.01, ytd: null }, { name: 'm1', bucket: 'Medium', nov: 0.02, ytd: 0.2 },
    { name: 'h2', bucket: 'High', nov: 0.03, ytd: 0.05 }, { name: 'h1', bucket: 'High', nov: 0.01, ytd: 0.3 }, { name: 'h3', bucket: 'High', nov: null, ytd: 0.9 },
    { name: 'l2', bucket: 'Low', nov: 0.5, ytd: 0.5 }, { name: 'm2', bucket: 'Medium', nov: null, ytd: null }, { name: 'h4', bucket: 'High', nov: -0.2, ytd: null }];
  const o = P.tmsOrder(rows, { values: (r) => [r.nov, r.ytd], perf: (r) => [r.ytd, r.nov] });
  assert.deepEqual(o.rows.map(r => r.name), ['h1', 'h2', 'h3', 'h4', 'm1', 'm2', 'l2', 'l1', 'n1']);
  assert.deepEqual(o.groups.map(g => g.key), ['High-all', 'High-some', 'Medium-all', 'Medium-some', 'Low-all', 'Low-some', 'none-all']);
  // a missing figure is never read as 0: h4 (-20% Nov, no YTD) sorts after h3 (no Nov, YTD +90%) and is not placed among zeros
  assert.equal(o.groups[1].rows.map(r => r.name).join(), 'h3,h4');
  assert.equal(rows.find(r => r.name === 'm2').ytd, null, 'the input rows are not changed');
});

test('coverage detail: complete, stops early (by month), a gap, none; the shorter window is the latest one that adds funds', () => {
  const stopOct = MONTHS.slice(0, 10).map(p => ({ period: p, value: 0.01 }));
  const stopSep = MONTHS.slice(0, 9).map(p => ({ period: p, value: 0.01 }));
  const gap = MONTHS.filter(p => p !== '2026-06').map(p => ({ period: p, value: 0.01 }));
  const d = S.coverageDetail([full(0.01), full(0.02), stopOct, stopOct, stopSep, gap, []], WIN);
  assert.equal(d.complete, 2); assert.equal(d.partial, 4); assert.equal(d.none, 1);
  assert.deepEqual(d.stopsEarly, [{ month: '2026-10', n: 2 }, { month: '2026-09', n: 1 }]);
  assert.equal(d.otherGaps, 1);
  assert.deepEqual(d.shorter, { to: '2026-10', complete: 4 });
  assert.equal(S.coverageDetail([full(0.01)], WIN).shorter, null, 'nothing to suggest when every fund is complete');
});

const TAR = { values: { ytd: -0.05, nov: -0.02, sep_nov: -0.03 }, months: full(-0.01), bases: { ytd: 'Official' } };
const fund = (id, o) => Object.assign({ id, name: 'Fund ' + id, bucket: 'High' }, o);

test('C / R rules: calculated only with every month; reported only for exactly the period; else N/A with the reason, never 0', () => {
  const months = new Map([['c', full(0.01)], ['r', MONTHS.slice(0, 10).map(p => ({ period: p, value: 0.01 }))], ['x', MONTHS.slice(0, 10).map(p => ({ period: p, value: 0.01 }))]]);
  const rows = PC.allPeersRows([fund('c', {}), fund('r', { ytd: 0.12, ytd_as_of: '2026-11-30' }), fund('x', { ytd: 0.12, ytd_as_of: '2026-10-31' }), fund('z', {})], TAR,
    { taranisMonth: '2026-11', win: WIN, getSeries: (id) => (id === 'taranis' ? TAR.months : months.get(id) || []) });
  const by = (id) => rows.find(r => r.id === id);
  assert.equal(by('c').pkind.ptot, 'c');
  assert.equal(by('r').pkind.ptot, 'r'); assert.equal(by('r').ptot, 0.12);
  assert.equal(by('x').ptot, null, 'a YTD to October is not a Jan–Nov figure'); assert.match(by('x').why.ptot, /^Missing 1 month/);
  assert.equal(by('z').ptot, null); assert.ok(by('z').why.ptot, 'N/A carries a reason');
  const s = PC.summary(rows.filter(r => r.taranis || r.id === 'x' || r.id === 'z'), 'ptot');
  assert.match(s.text, /^No peer in this view has a return over Jan 2026 to Nov 2026 to compare with Taranis: 1 with an incomplete monthly history, 1 with no monthly returns/);
});

test('the cumulative chart draws every peer with every month of the window; the median counts those funds', () => {
  const ids = [], months = new Map();
  for (let i = 0; i < 40; i++) { ids.push('p' + i); months.set('p' + i, i < 30 ? full(i / 1000) : MONTHS.slice(0, 10).map(p => ({ period: p, value: 0.01 }))); }
  const d = PC.manyLinesData({ from: '2026-01', to: '2026-11', ids: [], universeIds: ids, getSeries: (id) => (id === 'taranis' ? TAR.months : months.get(id)), nameOf: (x) => x });
  assert.equal(d.peers.length, 30, 'every complete peer is a line');
  assert.match(d.median.label, /^Peer median \(30 funds with every month\)$/);
  const chart = PC.manyLinesChart({ periods: d.periods, peers: d.peers, median: d.median, taranis: d.taranis, title: 't' });
  assert.equal(chart.peers, 30);
  assert.ok(!/stroke="var\(--ink, #10233A\)" stroke-width="3"/.test(chart.svg), 'the median is grey, not near-black');
});

test('workspace: eligibility, medians and ranks over the universe, N/A never 0', () => {
  const months = new Map([['a', full(0.02)], ['b', full(0.01)], ['c', MONTHS.slice(0, 4).map(p => ({ period: p, value: 0.01 }))]]);
  const peers = [fund('a', { ytd: 0.2, ytd_as_of: '2026-11-30', nov: 0.05 }), fund('b', { ytd: 0.1, ytd_as_of: '2026-11-30', nov: null }), fund('c', {}),
    fund('d', { ytd: 0.3, ytd_as_of: '2026-09-30' }), fund('e', {})];
  const getSeries = (id) => (id === 'taranis' ? TAR.months : months.get(id) || []);
  const rows = PC.allPeersRows(peers, TAR, { taranisMonth: '2026-11', win: WIN, getSeries });
  const el = W.eligible(rows.slice(1), { tMonth: '2026-11', win: WIN, getSeries });
  assert.deepEqual(el.map(x => x.row.id), ['a', 'b', 'c'], 'a YTD to Nov or at least 3 months; d (YTD to Sep, no months) and e are left out');
  const specs = W.kpiSpecs(WIN, '2026-11'), u = el.map(x => x.row), b = u.find(r => r.id === 'b');
  const figs = W.figures(rows[0], b, u, specs, '2026-11');
  const nov = figs.find(x => x.spec.key === 'nov');
  assert.equal(nov.f, null); assert.equal(nov.diff, null); assert.ok(nov.why, 'N/A with a reason');
  assert.equal(nov.med, 0.05, 'the median uses only the funds with the figure (a), never a 0 for b');
  const ytd = figs.find(x => x.spec.key === 'ytd');
  assert.equal(ytd.n, 2); assert.deepEqual(ytd.tRank, { rank: 3, of: 3, beats: 0, share: 0 });
  assert.equal(ytd.fRank.rank, 2, 'b is behind a and ahead of Taranis');
  const mt = W.monthsTable(TAR.months, months.get('c'), WIN);
  assert.equal(mt.length, 11); assert.equal(mt[10].f, null); assert.equal(mt[10].diff, null, 'a missing month is never 0');
});

test('the months query pages in a stable order (period, then id) and reads the id', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../peers.js', import.meta.url), 'utf8');
  assert.match(src, /'peer_metrics_history', 'select=id,peer_id,period,value,basis,source,ingested_at&metric=eq\.month&order=period\.asc,id\.asc'/);
});

test('browser: Compare detailed view with a chosen fund, the chart counts, the index order and readable tables', { skip: !browserAvailable }, async () => {
  const b = await launchBrowser();
  try {
    const peers = fixturePeers().concat([{ id: 'tst-99', name: 'Merged Away Fund', bucket: 'High', status: 'active', merged_into: 'tst-1', ytd: 0.5, ytd_as_of: '2026-11-30' }]);
    const tables = { peer_metrics_history: fixtureMonths(), peer_indices: [{ id: 1, name: 'Test index', provider: 'With Intelligence', period: '2026-11', nov: 0.01, ytd: 0.05 }] };
    // the one-fund workspace
    let p = await openPeers(b, { full: true, hash: 'tab=compare&cview=detail&cf=tst-2', peers, tables });
    await p.waitForSelector('.pws-kpis');
    const ws = await p.evaluate(() => ({ name: document.querySelector('.pws-name').textContent, kpis: document.querySelectorAll('.pws-k').length,
      rows: document.querySelectorAll('.pws-full tbody tr').length, months: document.querySelectorAll('.pws-tbl tbody tr').length,
      opts: [...document.querySelectorAll('#pws-fund option')].map(o => o.value), zero: [...document.querySelectorAll('.pws-k')].filter(k => /Fund 0\.0%/.test(k.textContent)).length }));
    assert.equal(ws.name, 'High Test Fund 2'); assert.equal(ws.kpis, 7);   // 17 Dec 2026 (AUM -> YTD): the 'Fund AUM' figure left; YTD is already one of the figures
    assert.ok(!ws.opts.includes('tst-99'), 'a merged record is not a fund to choose');
    assert.ok(ws.rows > 10, 'the detailed comparison table is filled from the data');
    await p.selectOption('#pws-fund', 'tst-15');
    await p.waitForFunction(() => document.querySelector('.pws-name') && document.querySelector('.pws-name').textContent === 'Low Test Fund 15');
    assert.match(await p.evaluate(() => location.hash), /cf=tst-15/, 'the choice is kept in the page address');
    assert.deepEqual(p.__errors, []);
    await p.close();
    // the chart on All peers: every complete peer in the universe drawn
    p = await openPeers(b, { full: true, hash: 'tab=compare', peers, tables });
    await p.waitForSelector('.pcm-lines svg');
    const complete = fixtureMonths().reduce((m, r) => m.set(r.peer_id, (m.get(r.peer_id) || 0) + 1), new Map());
    const want = [...complete.values()].filter(n => n === 11).length;
    const lines = await p.evaluate(() => ({ n: document.querySelectorAll('.pcm-lines .pcm-peers path').length, cov: document.querySelector('.pcm-lcov').textContent, pcov: document.querySelector('.pcm-pcov').textContent }));
    assert.equal(lines.n, want); assert.match(lines.cov, new RegExp('^' + want + ' of '));
    assert.match(lines.pcov, new RegExp('funds with every month ' + want + ', some ' + Object.keys(FIXTURE_MONTH_GAPS).length + ','));
    assert.match(lines.pcov, /Incomplete histories \(3\): 1 stop at Oct 2026, 2 with a gap or a later start/);
    await p.close();
    // the Overview: index table in TMS order, the among table without overlap, at 390 px
    p = await openPeers(b, { full: true, hash: 'tab=overview', width: 390, peers, tables });
    await p.waitForSelector('.pz-am');
    const ov = await p.evaluate(() => {
      const groups = [...document.querySelectorAll('.pov-itable .pov-igrp')].map(r => r.textContent.replace(/ \(\d+\)$/, ''));
      const ths = [...document.querySelectorAll('.pz-am thead th')].map(t => t.getBoundingClientRect());
      const overlap = ths.some((a, i) => ths.some((c, j) => i < j && a.right > c.left + 0.5 && a.left < c.right - 0.5 && a.bottom > c.top && a.top < c.bottom));
      const hint = document.querySelector('.pz-am').closest('.pz-scrollx').querySelector('.pz-scroll-hint').getBoundingClientRect();
      const head = document.querySelector('.pz-am thead').getBoundingClientRect();
      return { groups, overlap, hintOverHead: hint.height > 0 && hint.bottom > head.top + 0.5 };
    });
    assert.deepEqual(ov.groups.slice(0, 2), ['High: all figures available', 'High: some figures missing']);
    assert.ok(ov.groups.indexOf('Medium: all figures available') < ov.groups.indexOf('Not classified: all figures available') || !ov.groups.includes('Not classified: all figures available'));
    assert.equal(ov.overlap, false); assert.equal(ov.hintOverHead, false, 'the scroll hint never covers a heading');
    assert.deepEqual(p.__errors, []);
    await p.close();
  } finally { await b.close(); stop(); }
});
