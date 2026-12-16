/* Run with: npm test
   Taranis's Peers: the Overview's Geography and Strategy filters (peers-overview.js). Invented funds and figures only.
   The browser tests open the whole Peers page on a stub (skipped when no browser is available). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { launchBrowser, browserAvailable } from './helpers/browser.mjs';
import { openPeers, stop, fixturePeers } from './helpers/peers-stub.mjs';
const req = createRequire(import.meta.url);
const OV = req('../peers-overview.js');
const PC = req('../peers-core.js');

const f = (id, o) => Object.assign({ id, name: 'Fund ' + id, status: 'active' }, o);
const g = (geo) => OV.geoGroup({ geo }).key;
const s = (o) => OV.strategyOf(o).key;

test('geography groups: obvious variants together, the first listed region names the group, blanks "Not stated"', () => {
  assert.equal(g('US'), 'US'); assert.equal(g('United States'), 'US'); assert.equal(g('United States, China'), 'US');
  assert.equal(g('Global'), 'Global'); assert.equal(g("Global (page shows '4' badge)"), 'Global'); assert.equal(g('Global (+4 more)'), 'Global');
  assert.equal(g('Global, Asia, Europe, United States'), 'Global');
  assert.equal(g('Europe, France, Germany'), 'Europe'); assert.equal(g('Italy, United Kingdom, United States'), 'Europe'); assert.equal(g('Nordics'), 'Europe');
  assert.equal(g('Asia'), 'Asia-Pacific'); assert.equal(g("Asia (shown as 'Asia 2')"), 'Asia-Pacific');
  assert.equal(g('Greater China (China, Hong Kong, Macau, and Taiwan), China'), 'Asia-Pacific'); assert.equal(g('Hong Kong (+2 more)'), 'Asia-Pacific');
  assert.equal(g('EM'), 'Emerging markets'); assert.equal(g('Emerging Markets - Asia'), 'Emerging markets');
  assert.equal(g('North America, Canada, United States'), 'North America'); assert.equal(g('Developed Markets - Americas'), 'North America');
  assert.equal(g('Brazil'), 'Latin America'); assert.equal(g('South Africa'), 'Middle East & Africa');
  assert.equal(g(''), 'n/a'); assert.equal(g(null), 'n/a'); assert.equal(g('   '), 'n/a');
  assert.equal(g('Atlantis'), 'Atlantis', 'an unknown region stays as stored, never guessed');
  const p = { geo: 'United States' }; OV.geoGroup(p); assert.equal(p.geo, 'United States', 'the stored text is not changed');
});

test('strategy groups: TMS style first, then the With Intelligence strategy, then "Not stated"; one group per fund', () => {
  assert.equal(s({ style: 'Tech L/S', strategy_primary: 'Equity | Long Bias Equity' }), 'Tech L/S', 'the style wins');
  assert.equal(s({ style: 'tech l/s' }), 'Tech L/S', 'spelling follows the standard');
  assert.equal(s({ strategy_primary: 'Equity | Long/Short Equity' }), 'WI: Long/short equity');
  assert.equal(s({ strategy_primary: 'Equity', strategy_secondary: 'Long/Short Equity' }), 'WI: Long/short equity', 'a bare "Equity" reads the secondary');
  assert.equal(s({ strategy_primary: 'Equity | Long Bias Equity' }), 'WI: Long-biased equity');
  assert.equal(s({ strategy_primary: 'Equity | Equity Market-Neutral, Long/Short Equity' }), 'WI: Market neutral', 'the first strategy named');
  assert.equal(s({ strategy_primary: 'Equity' }), 'WI: Other');
  assert.equal(s({}), 'n/a'); assert.equal(s({ style: '', strategy_primary: ' ' }), 'n/a');
  assert.equal(OV.filterWord('strat', 'WI: Long/short equity'), 'Long/short equity (WI)');
  assert.equal(OV.filterWord('geo', 'n/a'), 'Not stated');
});

const rows = () => [
  f('a', { bucket: 'High', geo: 'US', style: 'Tech L/S', nov: 0.01 }),
  f('a2', { name: 'Fund a', bucket: 'High', geo: 'United States', style: 'Tech L/S' }),        // the same fund stored twice
  f('b', { bucket: 'High', geo: 'Europe', style: 'Growth L/S' }),
  f('c', { bucket: 'Medium', geo: 'Germany', strategy_primary: 'Equity | Long/Short Equity' }),
  f('d', { bucket: 'Low', geo: '', style: 'Tech L/S' }),
  f('e', { geo: 'Asia' }),
  f('m', { geo: 'Europe', merged_into: 'b' }), f('i', { geo: 'US', status: 'inactive' })];

test('universe with filters: geography and strategy narrow before the selection; counts cascade; merged and inactive stay out', () => {
  const all = OV.universe(rows(), [], null);
  assert.equal(all.list.length, 5); assert.equal(all.filtered, false);
  assert.deepEqual(all.facets.geo.map(o => [o.key, o.n]), [['Europe', 2], ['Asia-Pacific', 1], ['US', 1], ['n/a', 1]], 'most funds first, then by name; Not stated last');
  assert.deepEqual(all.facets.strat.map(o => [o.key, o.n]), [['Tech L/S', 2], ['Growth L/S', 1], ['WI: Long/short equity', 1], ['n/a', 1]]);
  assert.equal(all.facets.geo.reduce((n, o) => n + o.n, 0), all.list.length, 'each fund in exactly one geography group');

  const eu = OV.universe(rows(), [], null, { geo: ['Europe'] });
  assert.deepEqual(eu.list.map(p => p.id).sort(), ['b', 'c']); assert.equal(eu.filtered, true);
  assert.deepEqual(eu.left, { merged: 1, inactive: 0, duplicate: 0 }, 'left-out counts follow the filters');
  assert.deepEqual(eu.facets.strat.map(o => [o.key, o.n]), [['Growth L/S', 1], ['WI: Long/short equity', 1]], 'strategy counts follow the geography');
  assert.equal(eu.facets.geo.find(o => o.key === 'US').n, 1, 'geography counts ignore the geography filter itself');

  const us = OV.universe(rows(), [], null, { geo: ['US'] });
  assert.equal(us.list.length, 1, 'US and United States: one fund'); assert.equal(us.left.duplicate, 1); assert.equal(us.groups.length, 1); assert.equal(us.records, 2);

  const both = OV.universe(rows(), ['High'], null, { geo: ['US', 'n/a'], strat: ['Tech L/S'] });
  assert.deepEqual(both.list.map(p => p.id), ['a'], 'High + (US or Not stated) + Tech L/S');
  assert.deepEqual(both.scoped.map(p => p.id).sort(), ['a', 'd'], 'the bucket counts use the filtered universe');
  assert.deepEqual([...OV.recordIds(both, both.list)].sort(), ['a', 'a2']);

  const none = OV.universe(rows(), [], null, { geo: ['Asia-Pacific'], strat: ['Tech L/S'] });
  assert.equal(none.list.length, 0);
  assert.ok(none.facets.strat.some(o => o.key === 'Tech L/S' && o.n === 0), 'a chosen option with no fund stays listed, so it can be cleared');
  assert.deepEqual(OV.filterWords(none), [['Geography', 'Asia-Pacific'], ['Strategy', 'Tech L/S']]);
});

test('filters live in the URL (ovgeo, ovstrat) and survive a round trip', () => {
  const q = PC.filtersToQuery({ tab: 'overview', ovgeo: ['Europe', 'n/a'], ovstrat: ['WI: Long/short equity', 'Tech L/S'], status: ['active'] });
  const back = PC.queryToFilters(q);
  assert.deepEqual(back.ovgeo, ['Europe', 'n/a']); assert.deepEqual(back.ovstrat, ['WI: Long/short equity', 'Tech L/S']); assert.equal(back.tab, 'overview');
});

// ---- browser ----------------------------------------------------------------------------------------------------------------
const GEOS = ['US', 'United States', 'Europe, France', 'Global', 'Asia', ''];
const STYLES = ['Tech L/S', 'Growth L/S', null];
const withGeo = () => fixturePeers().map((p, i) => Object.assign(p, { geo: GEOS[i % GEOS.length], style: STYLES[i % STYLES.length],
  strategy_primary: STYLES[i % STYLES.length] ? null : (i % 2 ? 'Equity | Long/Short Equity' : null) }));
const showing = (p) => p.textContent('.pov-showing');

test('Overview filters: geography and strategy narrow every card, stay in the URL, survive a reload, empty state clears', { skip: !browserAvailable && 'No browser available' }, async () => {
  const b = await launchBrowser();
  try {
    const peers = withGeo();
    const p = await openPeers(b, { full: true, hash: 'tab=overview', peers });
    await p.waitForSelector('.pov-flt');
    assert.match(await showing(p), /All funds: 30 funds/);
    // labelled, keyboard-usable: open Geography with the keyboard, tick US
    await p.focus('#pov-f-geo-s'); await p.keyboard.press('Enter');
    await p.waitForSelector('.pov-fd[data-key="geo"][open]');
    assert.match(await p.textContent('.pov-fd[data-key="geo"] .pov-fd-all'), /All geographies\s*30/);
    const usN = await p.textContent('label[for="pov-f-geo-US"] .pov-fd-n');
    const expectUs = peers.filter(x => /^(US|United States)$/.test(x.geo)).length;
    assert.equal(Number(usN), expectUs, 'US and United States are one group');
    await p.focus('#pov-f-geo-US'); await p.keyboard.press('Space');
    await p.waitForFunction((n) => new RegExp('Geography US: ' + n + ' funds').test(document.querySelector('.pov-showing').textContent), expectUs);
    assert.ok(await p.$('.pov-fd[data-key="geo"][open]'), 'the list stays open after a choice');
    assert.equal(await p.evaluate(() => document.activeElement && document.activeElement.id), 'pov-f-geo-US', 'focus stays on the choice');
    assert.match(await p.evaluate(() => decodeURIComponent(location.hash)), /ovgeo=US/);
    assert.match(await p.textContent('.pz-kpis'), new RegExp('Funds in view\\s*' + expectUs));
    // the YTD heatmap and the index card are drawn from the same funds
    const ytdNames = await p.$$eval('.pz-ytd-card .pz-open', els => els.map(e => e.textContent));
    const usNames = new Set(peers.filter(x => /^(US|United States)$/.test(x.geo)).map(x => x.name));
    assert.ok(ytdNames.every(n => usNames.has(n)), 'only funds in view in the YTD card: ' + ytdNames.filter(n => !usNames.has(n)).join(', '));
    await p.keyboard.press('Escape');
    assert.equal(await p.$('.pov-fd[data-key="geo"][open]'), null, 'Escape closes the list');
    // strategy on top
    await p.click('#pov-f-strat-s'); await p.click('label[for="pov-f-strat-Tech-L-S"]');
    const expectBoth = peers.filter(x => /^(US|United States)$/.test(x.geo) && x.style === 'Tech L/S').length;
    await p.waitForFunction((n) => new RegExp('Strategy Tech L/S: ' + n + ' fund').test(document.querySelector('.pov-showing').textContent), expectBoth);
    // reload: the filters come back from the URL; switching tab and back keeps them
    await p.reload(); await p.waitForSelector('.pov-flt');
    assert.match(await showing(p), new RegExp('Geography US · Strategy Tech L/S: ' + expectBoth + ' fund'));
    await p.click('.pz-navtab[data-tab="table"]');
    await p.waitForSelector('.pz-filters');
    assert.match(await p.evaluate(() => decodeURIComponent(location.hash)), /ovgeo=US/, 'the Overview filters stay in the URL on another tab');
    await p.click('.pz-navtab[data-tab="overview"]');
    await p.waitForSelector('.pov-flt');
    assert.match(await showing(p), /Geography US · Strategy Tech L\/S/);
    // empty result: nothing in Asia-Pacific with a WI market-neutral strategy in these invented funds
    await p.goto(p.url().replace(/#.*$/, '') + '#peers?tab=overview&ovgeo=Asia-Pacific&ovstrat=' + encodeURIComponent('WI: Market neutral'));
    await p.reload();
    await p.waitForSelector('.pov-none-card');
    assert.equal(await p.$('.pz-kpis'), null, 'no cards drawn from an empty list');
    await p.click('.pov-none-card .btn');
    await p.waitForFunction(() => /All funds: 30 funds/.test(document.querySelector('.pov-showing').textContent));
    assert.doesNotMatch(await p.evaluate(() => location.hash), /ovgeo|ovstrat/);
    assert.deepEqual(p.__errors, []); await p.close();
  } finally { await b.close(); stop(); }
});

test('Overview filters: phone width and dark mode, no sideways scroll, the list fits the screen', { skip: !browserAvailable && 'No browser available' }, async () => {
  const b = await launchBrowser();
  try {
    const p = await openPeers(b, { full: true, hash: 'tab=overview&ovgeo=Europe', dark: true, width: 390, height: 900, peers: withGeo() });
    await p.waitForSelector('.pov-flt');
    await p.click('#pov-f-strat-s');
    const box = await p.$eval('.pov-fd[data-key="strat"] .pov-fd-list', e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right }; });
    assert.ok(box.l >= 0 && box.r <= 390, 'the list stays on screen (' + box.l + '–' + box.r + ')');
    const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 1, 'no sideways scroll on the page (' + over + 'px)');
    assert.deepEqual(p.__errors, []); await p.close();
  } finally { await b.close(); stop(); }
});
