/* Run with: npm test
   Allocator country, type and AUM from the With Intelligence profile (16 Dec 2026). Synthetic data only, in a real
   browser on the sample console:
   - allocWithProfile fills a blank investor_country / investor_city / investor_type / aum_usd from
     field_sources.wi_profile and never replaces a value the pipeline row (the view) already has;
   - malformed profile values are ignored (a country that is not two letters, a zero or text AUM);
   - the view's own wi_profile_fields (schema-53) is honoured when the view already filled them;
   - the Opportunities card shows the country, the AUM with its date, and says where they came from;
   - the Geography filter (listPasses, exact investor_country) now keeps an allocator that had no country;
   - an allocator without wi_profile renders exactly as before (Country not stated, no profile line).
   Skipped when Playwright's browser is not available. */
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
const skip = !browserAvailable && 'No browser available (Playwright, Chrome or Edge)';

async function withConsole(w, fn) {
  const server = await serve();
  const browser = await launchBrowser();
  try {
    const p = await browser.newPage({ ...PAGE_OPTIONS, viewport: { width: w, height: 900 } });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    await p.click('#gate-demo');
    await p.waitForFunction(() => typeof go === 'function' && typeof allocWithProfile === 'function');
    await fn(p);
    assert.deepEqual(errs, [], 'no page errors');
  } finally {
    await browser.close();
    server.close();
  }
}

// A synthetic allocator with no pipeline row, shaped like the file's rows.
const SYN = {
  id: 990101, name: 'Synthetic Alpine Pension Fund', tier: 3, tech: 'Not stated', emerging: 'Yes', source_file: 'synthetic.xlsm',
  wi_id: '990101', wi_url: 'https://platform.withintelligence.com/explore/investors/990101', mandate_id: null,
  investor_type: null, investor_country: null, investor_city: null, aum_usd: null, aum_band: null, contacts: [], iconn_contacts: [],
  field_sources: { row: {}, wi_profile: { country: 'CH', city: 'Sampleville', type: 'Pension Fund', aum_usd: 12300000000,
    aum_as_of: '2025-12-31', aum_level: 'firm', aum_text: 'USD 12.3bn as of 31 Dec 2025', profile_updated: '2026-01-01',
    source_url: 'https://platform.withintelligence.com/explore/investors/990101', read_at: '2026-12-16T18:39:24Z' } }
};

test('allocWithProfile fills blanks from field_sources.wi_profile and never replaces the pipeline value', { skip }, async () => {
  await withConsole(1280, async (p) => {
    const r = await p.evaluate((syn) => {
      const a = allocWithProfile(JSON.parse(JSON.stringify(syn)));
      const piped = allocWithProfile(Object.assign(JSON.parse(JSON.stringify(syn)), { investor_country: 'US', investor_city: 'Boston',
        investor_type: 'Endowment', aum_usd: 975000000 }));
      const banded = allocWithProfile(Object.assign(JSON.parse(JSON.stringify(syn)), { aum_band: '$1bn-$5bn' }));
      const bad = allocWithProfile(Object.assign(JSON.parse(JSON.stringify(syn)), { field_sources: { wi_profile: { country: 'Switzerland', aum_usd: 'n/a', type: '  ' } } }));
      const none = allocWithProfile(Object.assign(JSON.parse(JSON.stringify(syn)), { field_sources: { row: {} } }));
      const viewDone = allocWithProfile(Object.assign(JSON.parse(JSON.stringify(syn)), { investor_country: 'CH', investor_type: 'Pension Fund',
        aum_usd: 12300000000, wi_profile_fields: ['country', 'type', 'AUM'], wi_profile_read_at: '2026-12-16T18:39:24Z', field_sources: null }));
      return {
        a: [a.investor_country, a.investor_city, a.investor_type, a.aum_usd, a.aum_as_of, a._profileFields],
        piped: [piped.investor_country, piped.investor_city, piped.investor_type, piped.aum_usd, piped._profileFields],
        banded: [banded.aum_usd, banded.aum_band, banded._profileFields],
        bad: [bad.investor_country, bad.aum_usd, bad.investor_type, bad._profileFields],
        none: [none.investor_country, none._profileFields, allocProfileNote(none)],
        viewDone: viewDone._profileFields, note: allocProfileNote(a), suffix: allocAumSuffix(a),
        fundSuffix: allocAumSuffix({ aum_as_of: '2026-06-30', aum_level: 'fund' }),
        again: allocWithProfile(a)._profileFields
      };
    }, SYN);
    assert.deepEqual(r.a, ['CH', 'Sampleville', 'Pension Fund', 12300000000,'2025-12-31', ['country', 'type', 'AUM']]);
    assert.deepEqual(r.piped, ['US', 'Boston', 'Endowment', 975000000, []], 'the pipeline row wins; nothing filled');
    assert.deepEqual(r.banded, [null, '$1bn-$5bn', ['country', 'type']], 'an AUM range already stated is not replaced');
    assert.deepEqual(r.bad, [null, null, null, []], 'malformed values are ignored');
    assert.deepEqual(r.none, [null, [], ''], 'no profile: as before');
    assert.deepEqual(r.viewDone, ['country', 'type', 'AUM'], 'the view (schema-53) already filled them');
    assert.equal(r.note, 'Country, type and AUM from the With Intelligence profile, read 16/12/2026');
    assert.equal(r.suffix, ' (31/12/2025)');
    assert.equal(r.fundSuffix, ' (30/06/2026, fund level)');
    assert.deepEqual(r.again, ['country', 'type', 'AUM'], 'running it twice keeps the note');
  });
});

test('Opportunities card and Geography filter use the profile country', { skip }, async () => {
  for (const w of [1280, 390]) {
    await withConsole(w, async (p) => {
      const r = await p.evaluate((syn) => {
        const row = allocToRow(JSON.parse(JSON.stringify(syn)));
        const plain = allocToRow(Object.assign(JSON.parse(JSON.stringify(syn)), { id: 990102, field_sources: { row: {} } }));
        const card = opportunityCard(row, { stay: () => () => {}, redraw: () => {} });
        const card0 = opportunityCard(plain, { stay: () => () => {}, redraw: () => {} });
        document.body.appendChild(card); document.body.appendChild(card0);
        const out = {
          sub: card.querySelector('.mcard-sub').textContent, prof: (card.querySelector('.mcard-prof') || {}).textContent || null,
          sub0: card0.querySelector('.mcard-sub').textContent, prof0: !!card0.querySelector('.mcard-prof'),
          passCH: listPasses(row, { country: 'CH' }), passUS: listPasses(row, { country: 'US' }), pass0: listPasses(plain, { country: 'CH' }),
          score: [row.new_qualification, row.new_fit_score, plain.new_qualification, plain.new_fit_score],
          overflow: card.scrollWidth > card.clientWidth + 1
        };
        card.remove(); card0.remove();
        return out;
      }, SYN);
      assert.match(r.sub, /Switzerland/);
      assert.match(r.sub, /AUM \$12\.3bn \(31\/12\/2025\)/);
      assert.equal(r.prof, 'Country, type and AUM from the With Intelligence profile, read 16/12/2026');
      assert.match(r.sub0, /Country not stated/);
      assert.equal(r.prof0, false);
      assert.equal(r.passCH, true, 'Geography: Switzerland keeps it');
      assert.equal(r.passUS, false);
      assert.equal(r.pass0, false, 'without the profile it has no country, as before');
      assert.deepEqual(r.score.slice(0, 2), r.score.slice(2), 'the score does not use the country');
      assert.equal(r.overflow, false, 'no horizontal overflow at ' + w);
    });
  }
});
