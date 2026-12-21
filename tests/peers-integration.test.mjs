/* Run with: npm test
   Taranis's Peers, integration (18 Dec 2026), on invented funds only:
   - Analytics and Compare with Taranis share one universe (PeersPage.api.inUniverse): the Funds filters, each fund once as the
     Overview counts it (a second record with the same fund name is left out, never merged), and the Geography / Strategy
     groups (URL keys ageo / astrat).
   - Analytics' cumulative chart draws every universe fund with every month of the period (grey), the peer median and Taranis;
     the "Buckets compared" table toggles a bucket, and every chart follows.
   - Compare's chart of every peer follows a bucket click (it kept the old choice until the period changed).
   - The fund profile shows the stored strategy text and every strategy field in full.
   Skipped in the browser part when no browser is available. */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { launchBrowser, browserAvailable } from './helpers/browser.mjs';
import { openPeers, stop, fixturePeers, fixtureMonths } from './helpers/peers-stub.mjs';
const req = createRequire(import.meta.url);
const P = req('../peers-core.js');

test('the Geography and Strategy choices of Analytics and Compare survive the page address', () => {
  const f = P.queryToFilters('ageo=Europe&astrat=Tech%20L%2FS&bucket=High');
  assert.deepEqual(f.ageo, ['Europe']); assert.deepEqual(f.astrat, ['Tech L/S']); assert.deepEqual(f.bucket, ['High']);
  const back = P.queryToFilters(P.filtersToQuery(f));
  assert.deepEqual(back.ageo, ['Europe']); assert.deepEqual(back.astrat, ['Tech L/S']);
});

// invented funds with a geography, a strategy text, and one fund stored twice (same name, fewer figures on the second record)
function peers() {
  const out = fixturePeers().map((p, i) => Object.assign(p, { geo: i % 3 === 0 ? 'Europe' : i % 3 === 1 ? 'United States, Canada' : 'Asia' }));
  const one = out.find(p => p.id === 'tst-1');
  Object.assign(one, { strategy_blurb: 'Invented strategy text: long/short in software and semiconductors, written out in full so nothing is cut.',
    liquidity_note: 'Invented terms: monthly, 30 days notice', share_classes_text: 'Invented class A USD; class B EUR', tech_basis: 'Invented basis', strategy_primary: 'Equity', strategy_secondary: 'Long/Short Equity' });
  out.push({ id: 'tst-1-twin', name: one.name, manager: one.manager, status: 'active', src: 'tms', bucket: 'High', geo: 'Europe' });
  return out;
}
const skip = !browserAvailable && 'no browser available';
let browser = null;
const B = async () => (browser = browser || await launchBrowser());
after(async () => { if (browser) await browser.close(); stop(); });
const open = async (hash, o = {}) => openPeers(await B(), Object.assign({ full: true, hash, peers: peers(), tables: { peer_metrics_history: fixtureMonths() } }, o));
const greyLines = (page, root) => page.evaluate((r) => document.querySelectorAll(r + ' .pcm-peers path').length, root);

test('Analytics: every universe fund with every month is drawn; a bucket click narrows every chart; a twin counts once', { skip }, async () => {
  const page = await open('tab=charts&an=main&per=ytd');
  // the cumulative chart: 16 invented funds have every month Jan–Nov (High 1–10, Low 15–17, Medium 20, 22, 23)
  assert.equal(await greyLines(page, '.pa-body'), 16);
  assert.equal(await page.evaluate(() => document.querySelectorAll('.pa-body .pc-taranis path').length), 1, 'Taranis is drawn');
  assert.equal(await page.evaluate(() => document.querySelectorAll('.pa-body .pcm-median path').length), 1, 'the peer median is drawn');
  const count = await page.evaluate(() => document.querySelector('.pa-count').textContent);
  assert.match(count, /30 funds/, 'the twin record is not a second fund: ' + count);
  assert.match(count, /1 second record of the same fund counted once/);
  // the bucket table: one row per bucket, every eligible fund first; a click on High narrows the universe
  const heads = await page.evaluate(() => [...document.querySelectorAll('.pa-bk-table tbody th')].map(t => t.textContent.trim()));
  assert.deepEqual(heads.slice(0, 5), ['All eligible funds', 'High', 'Medium', 'Low', 'Not classified']);
  // 21 Dec 2026: November and YTD are the first figure columns; indices show both
  const cols = await page.evaluate(() => [...document.querySelectorAll('.pa-bk-table thead th')].map(t => t.textContent.trim()));
  assert.deepEqual(cols.slice(0, 4), ['TMS bucket', 'Funds', 'November', cols[3]]); assert.match(cols[3], /^YTD/);
  await page.click('.pa-bk-table .pa-bk-btn:not(.pa-bk-all) >> nth=0');
  await page.waitForFunction(() => /High/.test(document.querySelector('.pa-count').textContent));
  assert.equal(await greyLines(page, '.pa-body'), 10, 'only the High funds with every month');
  assert.equal(await page.evaluate(() => document.querySelectorAll('.pa-bk-table tr.pa-bk-on').length), 1);
  // a click on another bucket shows that bucket only (not High and Medium together)
  await page.click('.pa-bk-table .pa-bk-btn:not(.pa-bk-all) >> nth=1');
  await page.waitForFunction(() => /Showing Medium only/.test(document.querySelector('.pa-bk-card').textContent));
  assert.equal(await page.evaluate(() => document.querySelectorAll('.pa-bk-table tr.pa-bk-on').length), 1);
  // "All eligible funds" shows every fund again
  await page.click('.pa-bk-table .pa-bk-all');
  await page.waitForFunction(() => /Showing all eligible funds/.test(document.querySelector('.pa-bk-card').textContent));
  assert.equal(await greyLines(page, '.pa-body'), 16);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test('Analytics and Compare: the Geography group narrows the universe, with counts per option', { skip }, async () => {
  const page = await open('tab=charts&an=main&per=ytd');
  const opts = await page.evaluate(() => [...document.querySelectorAll('#pa-ageo option')].map(o => o.textContent));
  assert.ok(opts.some(o => /^Europe \(\d+\)$/.test(o)) && opts.some(o => /^US \(\d+\)$/.test(o)) && opts.some(o => /^Asia-Pacific \(\d+\)$/.test(o)), opts.join(' | '));
  await page.selectOption('#pa-ageo', 'Europe');
  await page.waitForFunction(() => /10 funds/.test(document.querySelector('.pa-count').textContent));
  await page.close();
  const cmp = await open('tab=compare&cview=all&per=ytd&ageo=Europe');
  const shown = await cmp.evaluate(() => [...document.querySelectorAll('.pcm-meta')].map(m => m.textContent).join(' '));
  assert.match(shown, /Showing 10 of 30 funds/, shown);
  assert.deepEqual(cmp.__errors, []);
  await cmp.close();
});

// 17 Dec 2026 (AUM -> YTD): the old "Fund AUM" select is a YTD range; the same choice narrows both tabs and Reset-able "Any YTD" clears it
test('Analytics and Compare: the YTD range (was Fund AUM) keeps only the funds with a YTD in the range', { skip }, async () => {
  const want = fixturePeers().filter(p => p.ytd !== null && p.ytd !== undefined && p.ytd >= 0.25).length;
  assert.ok(want > 0 && want < 30, 'the fixture has funds on both sides: ' + want);
  const page = await open('tab=charts&an=main&per=ytd');
  assert.ok(!(await page.evaluate(() => [...document.querySelectorAll('.pa-root .find-lab, .pa-root label')].some(l => /AUM/.test(l.textContent)))), 'no AUM filter label');
  await page.selectOption('#pa-ytd', '25..');
  await page.waitForFunction((n) => new RegExp('\\b' + n + ' funds?\\b').test(document.querySelector('.pa-count').textContent), want);
  await page.selectOption('#pa-ytd', '');
  await page.waitForFunction(() => /30 funds/.test(document.querySelector('.pa-count').textContent));
  assert.deepEqual(page.__errors, []);
  await page.close();
  const cmp = await open('tab=compare&cview=all&per=ytd');
  await cmp.selectOption('#pcm-ytdr', '25..');
  await cmp.waitForFunction((n) => document.querySelector('.pcm-meta') && [...document.querySelectorAll('.pcm-meta')].some(m => m.textContent.includes('Showing ' + n + ' of ')), want);
  assert.deepEqual(cmp.__errors, []);
  await cmp.close();
});

test('Compare with Taranis: the chart of every peer follows a bucket click', { skip }, async () => {
  const page = await open('tab=compare&cview=all&per=ytd');
  assert.equal(await greyLines(page, '.pcm-lines'), 16);
  await page.click('#pcm-b-low');
  await page.waitForFunction(() => document.querySelectorAll('.pcm-lines .pcm-peers path').length === 3);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test('the fund profile shows the strategy text and every strategy field in full', { skip }, async () => {
  const page = await open('tab=table');
  await page.evaluate(() => window.PeersPage.openDrawer('tst-1'));
  // 20 Dec 2026: the strategy text moved to the "Strategy (…)" section at the top of the profile; the fields stay in "Strategy and profile"
  await page.waitForSelector('.pz-dsec-wistrat');
  const t = await page.evaluate(() => document.querySelector('.pz-dsec-wistrat').textContent + ' ' + document.querySelector('.pz-dsec-strat').textContent);
  for (const s of ['written out in full so nothing is cut.', 'monthly, 30 days notice', 'Invented class A USD; class B EUR', 'Invented basis', 'Long/Short Equity'])
    assert.ok(t.includes(s), 'missing: ' + s);
  assert.deepEqual(page.__errors, []);
  await page.close();
});
