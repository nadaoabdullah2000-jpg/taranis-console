/* Run with: npm test
   Taranis's Peers, 20 Dec 2026: "Closest to Taranis's strategy". strategyFit scores only the strategy information the page shows
   (strategy, style, the With Intelligence strategy text; the name at half weight when nothing else is stored), never 0 for a fund
   without any; strategyOrder groups High, Medium, Low, Not classified and puts the closest first. The Funds tab (cards and table)
   and the Classification list open in that order, and the profile shows the strategy text near the top with its source, or says
   the With Intelligence text has not been read yet. Invented funds only; the browser tests are skipped when no browser is available. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { launchBrowser, browserAvailable } from './helpers/browser.mjs';
import { openPeers, stop, fixturePeers, withStrategies } from './helpers/peers-stub.mjs';

const P = createRequire(import.meta.url)('../peers-core.js');
const skip = !browserAvailable && 'No browser available';

test('strategyFit: the Taranis traits named by the shown strategy, with the reason', () => {
  const all = P.strategyFit({ strategy_primary: 'Equity | Long/Short Equity', strategy_blurb: 'A global, systematic, long-biased technology fund' });
  assert.equal(all.score, 100);
  assert.equal(all.reason, 'L/S equity · technology · systematic · long-biased · global');
  assert.deepEqual(P.strategyFit({ style: 'Tech L/S' }), { score: 70, traits: ['L/S equity', 'technology'], from: 'strategy', reason: 'L/S equity · technology' });
  assert.equal(P.strategyFit({ style: 'Growth L/S' }).score, 40);
  assert.equal(P.strategyFit({ style: 'Quant Tech' }).reason, 'technology · systematic');
  assert.equal(P.strategyFit({ strategy_secondary: 'Equity long-short' }).traits[0], 'L/S equity');
  // long-only and short-biased are not long/short or long-biased
  assert.deepEqual(P.strategyFit({ strategy_blurb: 'A long-only equity fund' }).traits, []);
  assert.deepEqual(P.strategyFit({ strategy_blurb: 'A short-biased fund' }).traits, []);
  // the name is not read when a strategy field is stored
  assert.deepEqual(P.strategyFit({ name: 'Technology Fund', strategy_primary: 'Equity' }).traits, []);
});

test('strategyFit: no strategy information is never scored 0 or shown as a poor match', () => {
  for (const p of [{}, { name: 'Test Fund 9' }, { name: 'Test Fund', style: '  ', strategy_blurb: '', strategy_primary: null }]) {
    const f = P.strategyFit(p);
    assert.equal(f.score, null); assert.equal(f.reason, 'No strategy information'); assert.equal(f.from, null);
  }
  // information without a Taranis trait is a 0 with its own words, not "no information"
  assert.deepEqual(P.strategyFit({ strategy_primary: 'Equity' }), { score: 0, traits: [], from: 'strategy', reason: 'No Taranis trait in the strategy shown' });
  // the name alone: half weight, labelled
  const n = P.strategyFit({ name: 'Invented Technology Long/Short Fund' });
  assert.equal(n.score, 35); assert.equal(n.from, 'name'); assert.equal(n.reason, 'L/S equity · technology (from the name only)');
});

test('strategyOrder: High, Medium, Low, Not classified; closest first; no information last in its bucket; ties by name', () => {
  const rows = [
    { name: 'Low Tech', bucket: 'Low', style: 'Tech L/S' },
    { name: 'High None', bucket: 'High' },
    { name: 'High Growth', bucket: 'High', style: 'Growth L/S' },
    { name: 'High Tech B', bucket: 'High', style: 'Tech L/S' },
    { name: 'High Tech A', bucket: 'High', style: 'TMT L/S' },
    { name: 'High Equity', bucket: 'High', strategy_primary: 'Equity' },
    { name: 'Unclassified Tech', style: 'Tech L/S' },
    { name: 'Medium Quant', bucket: 'Medium', style: 'Quant Tech' }];
  assert.deepEqual(P.strategyOrder(rows).map(r => r.name),
    ['High Tech A', 'High Tech B', 'High Growth', 'High Equity', 'High None', 'Medium Quant', 'Low Tech', 'Unclassified Tech']);
  // the reverse keeps the buckets and the funds without information in place
  assert.deepEqual(P.strategyOrder(rows, { dir: -1 }).slice(0, 5).map(r => r.name), ['High Equity', 'High Growth', 'High Tech A', 'High Tech B', 'High None']);
  assert.deepEqual(P.strategyOrder([]), []);
  assert.notEqual(P.strategyOrder(rows), rows, 'a new array');
});

async function withBrowser(fn) { const b = await launchBrowser(); try { await fn(b); } finally { await b.close(); stop(); } }
const open = (b, hash, view) => openPeers(b, { full: true, hash, peers: withStrategies(fixturePeers()), init: `localStorage.setItem('peers.fundsView', ${JSON.stringify(view || 'cards')});` });

test('Funds tab: cards and table open closest to Taranis first within each bucket, with the reason', { skip }, async () => {
  await withBrowser(async (b) => {
    let p = await open(b, 'tab=table', 'cards');
    await p.waitForSelector('.pz-fc');
    assert.equal(await p.$eval('.pz-sortsel', s => s.value), 'fit');
    const names = await p.$$eval('.pz-fc .pz-fc-open', els => els.slice(0, 5).map(e => e.textContent));
    // fund 3 has no strategy stored but a name with "Technology" (half weight); the others without information follow by name (5 before 6)
    assert.deepEqual(names, ['High Test Fund 2', 'High Test Fund 4', 'High Test Fund 1', 'Extraordinarily Long Named Technology Opportunities Master Fund Ltd Class A', 'High Test Fund 5']);
    assert.match(await p.$eval('.pz-fc .pz-fc-fit', e => e.textContent), /^Closest to Taranis: L\/S equity · technology · systematic · long-biased · global$/);
    assert.match(await p.$$eval('.pz-fc .pz-fc-fit', els => els[4].textContent), /No strategy information/);
    // the other sorts are still there
    assert.deepEqual(await p.$$eval('.pz-sortsel option', os => os.map(o => o.value)), ['fit', 'bucket', 'name', 'ytd', 'nov', 'max_dd']);
    assert.deepEqual(p.__errors, []); await p.close();
    p = await open(b, 'tab=table', 'table');
    await p.waitForSelector('.pz-funds');
    const col = await p.$$eval('.pz-funds thead th', ths => ths.findIndex(t => /Closest to Taranis/.test(t.textContent)));
    assert.ok(col > 0, 'the table has the column');
    const rows = await p.$$eval('.pz-funds tbody tr', (trs, c) => trs.map(tr => [tr.cells[0].querySelector('.pz-open').textContent, tr.cells[c].textContent]), col);
    assert.deepEqual(rows.slice(0, 2).map(r => r[0]), ['High Test Fund 2', 'High Test Fund 4']);
    const firstLow = rows.findIndex(r => /^Low/.test(r[0])), firstMed = rows.findIndex(r => /^Other/.test(r[0]));
    assert.ok(firstMed < firstLow, 'Medium before Low');
    assert.equal(rows[firstLow][0], 'Low Test Fund 16', 'Tech L/S first in Low');
    assert.deepEqual(p.__errors, []); await p.close();
  });
});

test('Classification list: closest first within each bucket, the reason on each row, "Fund name" still available', { skip }, async () => {
  await withBrowser(async (b) => {
    const p = await open(b, 'tab=classify&cls=all');
    await p.waitForSelector('.pz-cls tbody tr');
    const rows = await p.$$eval('.pz-cls tbody tr:not(.pz-detail)', trs => trs.map(tr => [tr.querySelector('.pz-name .pz-open, .pz-name button, .pz-name a').textContent, (tr.querySelector('.pz-cls-fit') || {}).textContent]));
    assert.equal(rows[0][0], 'High Test Fund 2');
    assert.match(rows[0][1], /L\/S equity · technology/);
    await p.selectOption('.pz-bar .pz-sortsel', 'name');
    const byName = await p.$$eval('.pz-cls tbody tr:not(.pz-detail) .pz-name', els => els.map(e => e.textContent));
    assert.ok(/^Extraordinarily/.test(byName[0]), 'alphabetical');
    assert.deepEqual(p.__errors, []); await p.close();
  });
});

test('Profile: the strategy text near the top with its source, or the With Intelligence text not read yet', { skip }, async () => {
  await withBrowser(async (b) => {
    const p = await open(b, 'tab=table', 'cards');
    await p.waitForSelector('.pz-fc');
    await p.evaluate(() => [...document.querySelectorAll('.pz-fc-open')].find(e => e.textContent === 'High Test Fund 2').click());
    await p.waitForSelector('.pz-drawer .pz-dsec-wistrat');
    const heads = await p.$$eval('.pz-drawer h3', hs => hs.map(h => h.textContent));
    assert.equal(heads[0], 'Strategy (With Intelligence)', 'first section of the profile');
    const sec = await p.textContent('.pz-dsec-wistrat');
    assert.match(sec, /invented global, long-biased/); assert.match(sec, /Source: With Intelligence\b.*· 2026-12-18/);
    assert.equal(await p.$$eval('.pz-drawer .pz-blurb-t', els => els.filter(e => /invented global/.test(e.textContent)).length), 1, 'shown once');
    await p.click('.pz-drawer .btn-quiet[aria-label="Close"]');
    for (const [name, re] of [['High Test Fund 5', /The With Intelligence strategy text has not been read yet/], ['High Test Fund 6', /No With Intelligence profile is linked/]]) {
      await p.evaluate((n) => [...document.querySelectorAll('.pz-fc-open')].find(e => e.textContent === n).click(), name);
      await p.waitForSelector('.pz-drawer .pz-dsec-wistrat');
      const t = await p.textContent('.pz-dsec-wistrat');
      assert.match(t, re); assert.match(t, /No strategy information/);
      await p.click('.pz-drawer .btn-quiet[aria-label="Close"]');
    }
    assert.deepEqual(p.__errors, []); await p.close();
  });
});
