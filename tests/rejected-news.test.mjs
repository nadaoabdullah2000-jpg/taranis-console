/* Run with: npm test
   The Rejected tab, 20 Dec 2026: a news alert set aside automatically (staff news included) sits under "Not a mandate" with
   the heading Search gives it, by the same rule (newsReject); a person's reject stays a rejected mandate and says so; the
   chips and the Geography counts follow. Invented rows only, in a real browser on the sample console. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser, browserAvailable, PAGE_OPTIONS } from './helpers/browser.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
function serve() {
  const server = createServer(async (req, res) => {
    try {
      const file = join(root, normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '') || 'index.html');
      if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(body);
    } catch (_) { res.writeHead(404); res.end(); }
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok(server)));
}
const R = (id, name, country, o) => Object.assign({ id, investor_name: name, investor_type: 'Endowment', investor_country: country, qualification: 'rejected', new_qualification: 'rejected',
  new_fit_score: 0, hf_evidence: 'unconfirmed', hard_fail_reasons: ['Asset class excludes hedge funds'], asset_classes: ['Private Equity'], alert_date: '2026-11-0' + (id % 9 + 1) }, o);
const ROWS = [
  R(992001, 'Alder Synthetic College', 'US', { investor_tag: 'People', intention_summary: 'Alder Synthetic College names new CIO' }),
  R(992002, 'Birch Synthetic Trust', '', { investor_tag: 'People', intention_summary: 'Birch Synthetic Trust adds two investment associates' }),
  R(992003, 'Cedar Synthetic Office', 'GB', { investor_tag: 'Market trends', intention_summary: 'A review of the year' }),
  R(992004, 'Dune Synthetic Plan', 'US', { investor_tag: 'People', verdict_source: 'manual', intention_summary: 'Dune Synthetic Plan hires CIO' }),
  R(992005, 'Elm Synthetic Fund', 'US', { intention_summary: 'Looking for private equity managers' }),
  R(992006, 'Fjord Synthetic Pension', 'JP', { verdict_source: 'manual', intention_summary: 'Looking for private equity' })];

test('staff news is "Not a mandate" as on Search, a person\'s reject stays one, the Geography counts follow the chip', { skip: !browserAvailable && 'No browser available (Playwright, Chrome or Edge)' }, async () => {
  const server = await serve(), browser = await launchBrowser();
  try {
    const p = await browser.newPage({ ...PAGE_OPTIONS, viewport: { width: 1280, height: 900 } });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    await p.click('#gate-demo');
    await p.waitForFunction(() => typeof go === 'function' && typeof rejectedKind === 'function');
    await p.evaluate((rows) => { const was = readAllRows; readAllRows = async (t, ...a) => (t === 'wi_mandates' ? rows : was(t, ...a)); go('rejected'); }, ROWS);
    await p.waitForSelector('.matchgrid .mcard');
    const view = () => p.evaluate(() => ({
      chips: Object.fromEntries([...document.querySelectorAll('.chips .chip')].map(b => { const m = /^(.*\S)\s+(\d+)$/.exec(b.textContent); return m ? [m[1], Number(m[2])] : [b.textContent, null]; })),
      geo: Object.fromEntries([...document.querySelector('select[aria-label="Geography"]').options].map(o => { const m = /^(.*?)\s*\((\d+)\)$/.exec(o.textContent); return [o.value, m ? Number(m[2]) : null]; })),
      cards: [...document.querySelectorAll('.matchgrid .mcard')].map(c => ({ name: c.querySelector('.mcard-h').textContent, head: c.querySelector('.mcard-score').textContent, text: c.innerText, pill: (c.querySelector('.srch-pill') || {}).textContent || null })) }));
    let v = await view();
    const names = (x) => x.cards.map(c => c.name.split(' ')[0]).sort();
    assert.deepEqual(names(v), ['Dune', 'Elm', 'Fjord'], 'the rejected mandates, without the news');
    assert.equal(v.chips.Everything, 3); assert.equal(v.chips['Not a mandate'], 3);
    for (const c of v.cards) { const person = !/^Elm/.test(c.name); assert.equal(c.pill, person ? 'Rejected by a person' : null, c.name); assert.match(c.head, /^Rejected/); assert.doesNotMatch(c.head, /Not a mandate/); }
    const geoIs = (x, want, msg) => { for (const k in want) assert.equal(x.geo[k], want[k], msg + ' ' + (k || 'Anywhere')); };
    geoIs(v, { US: 2, JP: 1 }, 'Everything:');
    // the Not a mandate chip
    await p.click('.chip:has-text("Not a mandate")');
    v = await view();
    assert.deepEqual(names(v), ['Alder', 'Birch', 'Cedar']);
    for (const c of v.cards) { assert.equal(c.head, 'Not a mandate' + 'News alert, not an investor mandate'); assert.match(c.text, /Set aside automatically as news\./); assert.doesNotMatch(c.text, /Automatic check|hedge funds/i, 'no hard-criteria checks on a news alert (21 Dec 2026)'); assert.doesNotMatch(c.head, /Rejected|criteri/); assert.equal(c.pill, null); }
    geoIs(v, { US: 1, GB: 1 }, 'Not a mandate:');
    const none = await p.evaluate(() => GEO_NONE); assert.equal(v.geo[none], 1, 'Country not stated counts the news alert without one');
    await p.selectOption('select[aria-label="Geography"]', none, { force: true });
    v = await view(); assert.deepEqual(names(v), ['Birch']); assert.equal(v.chips['Not a mandate'], 1); assert.equal(v.chips.Everything, 0);
    await p.selectOption('select[aria-label="Geography"]', 'US', { force: true });
    v = await view(); assert.deepEqual(names(v), ['Alder']); assert.equal(v.chips.Everything, 2);
    // the same rule as Search, row by row
    const same = await p.evaluate((rows) => rows.map(m => [rejectedKind(m), recordStatus(m).key]), ROWS);
    assert.deepEqual(same, [['news', 'news'], ['news', 'news'], ['news', 'news'], ['mandate', 'rejected'], ['mandate', 'rejected'], ['mandate', 'rejected']]);
    // an open row read with the list is in neither; staff news with no rejection stays out too
    assert.deepEqual(await p.evaluate(() => [rejectedKind({ investor_tag: 'People', intention_summary: 'X College names new CIO', new_qualification: 'uncertain', qualification: 'rejected' }), rejectedKind({ new_qualification: 'matched' })]), [null, null]);
    assert.deepEqual(errs, []);
  } finally { await browser.close(); server.close(); }
});
