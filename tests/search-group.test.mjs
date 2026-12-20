/* Run with: npm test
   Search: one result per investor (8 Dec 2026). searchKey / searchGroup / searchMerge in app.js, in a real browser.
   - spellings of one With Intelligence investor (a bracketed abbreviation, apostrophes, "&"/"and", "The") are one result,
     with every spelling kept and searchable, and mandates and contacts counted once each;
   - names that point at two different WI investors are never combined, even when the name key is the same;
   - an organisation name seen only on another investor's rows goes with that investor (or says whose records it is on);
     rows of another WI investor are not counted;
   - brackets with ordinary words ("(Minnesota)", "(mezzanine debt)") are part of the name.
   All names are fictional; nothing leaves the machine. Skipped when Playwright's browser is not available. */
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
      const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
      const file = join(root, path || 'index.html');
      if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch (_) { res.writeHead(404); res.end(); }
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok(server)));
}

// What console_search_suggest returns (exact-name groups) and the wi_mandates rows behind the names.
const SUGG = [
  { name: 'Teachers’ Pension Fund of Westland (TPFW)', kind: 'contact,mandate', count: 5 },   // 3 own names + 2 contacts
  { name: "Teachers' Pension Fund of Westland", kind: 'mandate', count: 1 },                  // org name on row 2
  { name: 'Teachers Pension Fund of Westland', kind: 'contact', count: 3 },                   // contact book only
  { name: 'Harbor Investments (HIM)', kind: 'mandate', count: 2 },
  { name: 'Harbor Investments', kind: 'mandate', count: 1 },                                  // org name on Harbor Holdings' rows
  { name: 'Harbor Holdings Inc.', kind: 'mandate', count: 1 },
  { name: 'Oak Group (OG)', kind: 'mandate', count: 1 },
  { name: 'Oak Group', kind: 'mandate', count: 1 },                                           // org name on Pine Partners' row
  { name: 'Unknown: Northland MFO (credit)', kind: 'mandate', count: 1 },
  { name: 'Unknown: Northland MFO (equity)', kind: 'mandate', count: 1 },
  { name: 'University of Example (Lakeside)', kind: 'mandate', count: 1 },
];
const ROWS = [
  { id: 1, investor_name: 'Teachers’ Pension Fund of Westland (TPFW)', organization_name: 'Teachers’ Pension Fund of Westland (TPFW)', wi: '100' },
  { id: 2, investor_name: 'Teachers’ Pension Fund of Westland (TPFW)', organization_name: "Teachers' Pension Fund of Westland", wi: '100' },
  { id: 3, investor_name: 'Teachers’ Pension Fund of Westland (TPFW)', organization_name: null, wi: '100' },
  { id: 4, investor_name: 'Teachers’ Pension Fund of Westland (TPFW)', organization_name: null, wi: '100', validation_status: 'merged' },
  // one alert stored twice (rows 10 and 13), and another alert (row 11): two mandates, not three
  { id: 10, investor_name: 'Harbor Investments (HIM)', organization_name: null, wi: '200', alert_date: '2026-09-01', alert_type: 'Intention', intention_summary: 'Looking for long/short equity' },
  { id: 13, investor_name: 'Harbor Investments (HIM)', organization_name: null, wi: '200', alert_date: '2026-09-01', alert_type: 'Intention', intention_summary: 'Looking for  long/short equity ' },
  { id: 11, investor_name: 'Harbor Investments (HIM)', organization_name: null, wi: '200' },
  { id: 12, investor_name: 'Harbor Holdings Inc.', organization_name: 'Harbor Investments', wi: '300' },
  { id: 20, investor_name: 'Oak Group (OG)', organization_name: null, wi: '400' },
  { id: 21, investor_name: 'Pine Partners', organization_name: 'Oak Group', wi: '500' },
  { id: 30, investor_name: 'Unknown: Northland MFO (credit)', organization_name: null, wi: null },
  { id: 31, investor_name: 'Unknown: Northland MFO (equity)', organization_name: null, wi: null },
  { id: 40, investor_name: 'University of Example (Lakeside)', organization_name: null, wi: '600' },
];

test('Search: one result per investor, different investors kept apart', { skip: !browserAvailable && 'No browser available (Playwright, Chrome or Edge)' }, async () => {
  const server = await serve();
  const browser = await launchBrowser();
  try {
    const p = await browser.newPage({ ...PAGE_OPTIONS, viewport: { width: 1280, height: 900 } });
    const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.route(u => !String(u).startsWith('http://127.0.0.1'), r => r.abort());
    await p.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    await p.click('#gate-demo');
    await p.waitForFunction(() => typeof searchGroup === 'function');

    const keys = await p.evaluate(() => ['Teacher Retirement Fund (TRF)', 'Fund (CalFund)', 'Kestrel Pte Ltd ("Kestrel")', 'Kestrel Pte Ltd (&#34;Kestrel&#34;)',
      'University of Example (Lakeside)', 'The Example Fund', 'Bank & Trust', 'Bank and Trust', 'Officers’ Fund', "Officers' Fund"].map(searchKey));
    assert.deepEqual(keys, ['teacher retirement fund', 'fund', 'kestrel', 'kestrel', 'university of example lakeside', 'example fund', 'bank and trust', 'bank and trust', 'officers fund', 'officers fund']);

    const out = await p.evaluate(async ({ sugg, rows }) => {
      supaSelect = async () => rows;
      const ids = await searchIdentities(sugg.map(s => s.name));
      return searchGroup(sugg, ids).map(g => ({ name: g.name, names: g.names, mandates: g.mandates, contacts: g.contacts, wi: g.wi, on: g.onRecordsOf }));
    }, { sugg: SUGG, rows: ROWS });
    const by = Object.fromEntries(out.map(g => [g.name, g]));

    const t = by['Teachers’ Pension Fund of Westland (TPFW)'];
    assert.ok(t, JSON.stringify(out, null, 1));
    assert.deepEqual(t.names.slice().sort(), ["Teachers Pension Fund of Westland", "Teachers' Pension Fund of Westland", 'Teachers’ Pension Fund of Westland (TPFW)'].sort(), 'every spelling kept');
    assert.equal(t.mandates, 3, 'rows 1-3 once each (the merged row 4 is not counted)');
    assert.equal(t.contacts, 5, '2 contacts under the full name + 3 under the other spelling');
    assert.equal(out.filter(g => /Westland/.test(g.name)).length, 1, 'one result for the investor');

    assert.ok(by['Harbor Investments (HIM)'] && by['Harbor Holdings Inc.'], 'two different investors stay apart');
    assert.deepEqual(by['Harbor Investments (HIM)'].names, ['Harbor Investments (HIM)'], 'another investor’s organisation name is not folded into a look-alike');
    assert.ok(by['Harbor Holdings Inc.'].names.includes('Harbor Investments'), 'it goes with the investor whose rows carry it');
    assert.equal(by['Harbor Investments (HIM)'].mandates, 2, 'distinct alerts are counted, not stored copies');

    assert.ok(by['Oak Group (OG)'] && by['Oak Group'], 'Oak Group (an organisation name on Pine Partners’ row) stays apart from Oak Group (OG)');
    assert.equal(by['Oak Group'].on, 'Pine Partners', 'and says whose records it is on');

    assert.ok(by['Unknown: Northland MFO (credit)'] && by['Unknown: Northland MFO (equity)'], 'placeholders with different brackets stay apart');
    assert.ok(by['University of Example (Lakeside)'], 'a place in brackets is part of the name');
    assert.equal(out.length, 8);
    assert.deepEqual(errs, [], 'no page error');
  } finally {
    await browser.close();
    server.close();
  }
});
