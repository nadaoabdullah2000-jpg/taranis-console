/* Run with: npm test
   Taranis's Peers: the Funds tab (ordered, cascading filters; cards and table) and the detailed Compare view (16 Dec 2026).
   Invented funds only; the browser tests open the whole Peers page on a stub (skipped when no browser is available). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { launchBrowser, browserAvailable } from './helpers/browser.mjs';
import { openPeers, stop, fixturePeers } from './helpers/peers-stub.mjs';
const P = createRequire(import.meta.url)('../peers-core.js');

test('strategy groups: equivalent spellings grouped, the stored text untouched, bare "Equity" to check', () => {
  const g = (s) => P.strategyGroup({ strategy_primary: s }).group;
  assert.equal(g('Equity | Long/Short Equity'), 'Long/short equity'); assert.equal(g('Long/Short Equity'), 'Long/short equity');
  assert.equal(g('Equity | Long Bias Equity'), 'Long-biased equity'); assert.equal(g('Long Bias Equity, Activist'), 'Long-biased equity');
  assert.equal(g('Equity Market-Neutral'), 'Market neutral'); assert.equal(g('Equity | Short Bias'), 'Short-biased');
  assert.equal(g('Equity'), 'To check'); assert.equal(g(null), 'Not stated'); assert.equal(g(''), 'Not stated');
  const p = { strategy_primary: 'Equity | Long/Short Equity' }; P.strategyGroup(p);
  assert.equal(p.strategy_primary, 'Equity | Long/Short Equity', 'nothing overwritten');
});

const withStrat = () => fixturePeers().map((p, i) => Object.assign(p, { strategy_primary: i % 3 === 0 ? 'Equity | Long/Short Equity' : i % 3 === 1 ? 'Equity' : null }));

test('Funds: bucket first, filters in the brief order, counts follow the other filters, cards open the profile, table view', { skip: !browserAvailable && 'No browser available' }, async () => {
  const b = await launchBrowser();
  try {
    const p = await openPeers(b, { full: true, hash: 'tab=table', peers: withStrat() });
    await p.waitForSelector('.pz-fb');
    const order = await p.$$eval('.pz-facets > details > summary, .pz-facets > .pz-q .find-lab', els => els.map(e => e.textContent.replace(/ ·.*/, '').trim()));
    const want = ['Strategy', 'Style', 'WI group', 'Vehicle', 'Geography', 'Liquidity', 'AUM level', 'Source', 'Data quality', 'Search'];
    assert.deepEqual(order, want.filter(x => order.includes(x)), 'filters keep the brief order: ' + order.join(', '));
    assert.equal(order[0], 'Strategy');
    const lowBefore = await p.textContent('.pz-fb .pov-low .pov-seg-n');
    // choose a bucket: the Strategy counts narrow to that bucket
    await p.click('.pz-fb .pov-high');
    await p.waitForFunction(() => document.querySelector('.pz-fb .pov-high').classList.contains('on'));
    await p.click('.pz-facets details:first-of-type summary');
    const stratTotal = await p.$$eval('.pz-facets details:first-of-type .pz-check .pz-muted', els => els.reduce((a, e) => a + Number(e.textContent.replace(/\D/g, '')), 0));
    assert.equal(stratTotal, 14, 'Strategy counts cover only the 14 High funds');
    assert.equal(await p.textContent('.pz-fb .pov-low .pov-seg-n'), lowBefore, 'bucket counts ignore the bucket choice itself');
    assert.match(await p.textContent('.find-count'), /^14 of 30 funds/);
    // cards (default): 14 cards, opening one shows the profile
    assert.equal(await p.$$eval('.pz-fc', els => els.length), 14);
    assert.match(await p.textContent('.pz-fc'), /Nov.*YTD/s); assert.doesNotMatch(await p.textContent('.pz-fc'), /AUM/i);   // 17 Dec 2026: the card shows YTD, no AUM
    await p.click('.pz-fc .pz-fc-m');
    await p.waitForSelector('.pz-drawer');
    await p.keyboard.press('Escape');
    // table view
    await p.click('.pz-vbtn:has-text("Table")');
    await p.waitForSelector('table.pz-funds');
    assert.ok((await p.$$eval('table.pz-funds thead th', ths => ths.map(t => t.textContent))).some(t => /Strategy/.test(t)));
    // reset
    await p.click('.pz-freset button');
    await p.waitForFunction(() => /^30 of 30/.test(document.querySelector('.find-count').textContent));
    assert.deepEqual(p.__errors, []); await p.close();
  } finally { await b.close(); stop(); }
});

test('Sources hidden until asked: no Source column or source lines; "Show sources" brings them back and is remembered', { skip: !browserAvailable && 'No browser available' }, async () => {
  const b = await launchBrowser();
  try {
    const p = await openPeers(b, { full: true, hash: 'tab=table' });
    await p.waitForSelector('.pz-vbtn');
    await p.click('.pz-vbtn:has-text("Table")'); await p.waitForSelector('table.pz-funds');
    const heads = () => p.$$eval('table.pz-funds thead th', ths => ths.map(t => t.textContent.trim()));
    assert.ok(!(await heads()).some(t => /^Source/.test(t)), 'no Source column by default');
    await p.click('table.pz-funds .pz-open'); await p.waitForSelector('.pz-drawer .pz-srctoggle');
    assert.equal(await p.$$eval('.pz-drawer .pz-srccell, .pz-drawer .pz-dsec-src', e => e.length), 0, 'no source lines or Sources section');
    assert.equal(await p.textContent('.pz-drawer .pz-srctoggle'), 'Show sources');
    await p.click('.pz-drawer .pz-srctoggle');
    await p.waitForSelector('.pz-drawer .pz-dsec-src');
    assert.equal(await p.textContent('.pz-drawer .pz-srctoggle'), 'Hide sources');
    assert.match(await p.textContent('.pz-drawer .pz-dr-badges'), /With Intelligence|TMS/i);
    await p.keyboard.press('Escape');
    await p.reload(); await p.waitForSelector('.pz-vbtn');
    if (!(await p.$('table.pz-funds'))) { await p.click('.pz-vbtn:has-text("Table")'); await p.waitForSelector('table.pz-funds'); }
    assert.ok((await heads()).some(t => /^Source/.test(t)), 'the choice is remembered: Source column shown');
    assert.deepEqual(p.__errors, []); await p.close();
  } finally { await b.close(); stop(); }
});

test('Compare (detailed): no number on the tab, bucket buttons, with / without data, ranks over the group, notes in tooltips', { skip: !browserAvailable && 'No browser available' }, async () => {
  const b = await launchBrowser();
  try {
    const p = await openPeers(b, { full: true, hash: 'tab=compare&cview=detail' });
    await p.waitForSelector('.pz-cd-top');
    assert.equal(await p.$eval('.pz-navtab[data-tab="compare"]', t => t.querySelector('.pz-n') === null), true, 'no badge on Compare');
    // fixture: 12 High + 3 Low funds have a YTD to Nov 2026; the rest run to October or have none
    assert.match(await p.textContent('.pz-cd-sum'), /30 funds in this group: 15 with available data, 15 without/);
    await p.click('.pz-cd-top .pov-low');
    await p.waitForFunction(() => /4 funds in this group: 3 with available data, 1 without/.test(document.querySelector('.pz-cd-sum').textContent));
    await p.click('.pz-cd-without summary');
    assert.match(await p.textContent('.pz-cd-without'), /No YTD stored/);
    // choose two funds
    await p.click('.pz-cd-row:nth-child(1) input'); await p.waitForSelector('.pz-cmp-chip');   // ticking redraws the view
    await p.click('.pz-cd-row:nth-child(2) input');
    await p.waitForFunction(() => document.querySelectorAll('.pz-cmp-chip').length === 2);
    const table = await p.textContent('.pz-cd');
    assert.match(table, /Rank \d+ of 4/, 'YTD rank among the 3 Low funds with a November YTD, plus Taranis');
    assert.match(table, /Strategy/); assert.match(table, /Liquidity/); assert.match(table, /As at/); assert.match(table, /Group median/);
    // nothing printed under the charts: all notes are in the tooltip
    const shown = await p.$$eval('.pz-cd-table ~ .pz-charts .pz-chart .pz-foot-l', els => els.filter(e => e.offsetParent !== null).map(e => e.textContent));
    assert.deepEqual(shown, []);
    assert.match(await p.$eval('.pz-chart .pz-foot-tip', e => e.textContent), /Ringed/);
    assert.deepEqual(p.__errors, []); await p.close();
  } finally { await b.close(); stop(); }
});
