/* Run with: npm test
   Grok Bot answer layout (14 Dec 2026, user), in a real browser through the app's own functions:
   - research-process remarks in "Caveats:" are left out; a real limitation stays, as a short "Verification note";
   - "I-Connections" with a profile link reads "iConnections profile available" (never "not stated");
   - one platform, both platforms and no platform; External Allocators (Preqin data) is never an iConnections profile;
   - investor cards in titled sections; the opening line is labelled as suggested wording, not sent;
   - sources are links named by their title; the answer as received stays whole in its fold;
   - no horizontal overflow on a phone-sized screen.
   All names below are fictional. The Supabase call is replaced in the page, so nothing leaves the machine. */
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

const ANSWER = `Only 3 investors clearly qualify (not 5). Ranked by tech-focus interest, strongest first.

1. Kappa Family Office - explicit tech long/short equity mandate
- Multi-family office, Hong Kong. AUM USD 2.1bn (as of 27 Jan 2026).
- Intention (Nov 2026; article 17 Nov 2026 "Kappa looks to tech HFs"): "Focus on tech-focused long/short equity funds."
- Tech: "the tech sector remains our primary investment theme."
- Emerging managers: not stated.
- With Intelligence: https://platform.withintelligence.com/explore/investors/901
- I-Connections: https://app.iconnections.io/allocators/company/902/overview
- Opening line: "I saw that tech remains your primary theme - I'd value 20 minutes."

2. Lambda Trust Company - long/short equity
- Wealth manager, Boston (subsidiary of Lambda LLP). AUM USD 2.5bn (as of 8 Aug 2024).
- Emerging managers and ticket size: not stated.
- With Intelligence: https://platform.withintelligence.com/explore/investors/903
- I-Connections: no match (no native or External Allocators profile).

3. Mu Family Office - equity market-neutral (not long/short equity)
- Multi-family office, Sao Paulo. AUM USD 1-2.5bn (as of 14 Jan 2026).
- Emerging managers: "Open to emerging managers." Ticket: "Ticket size typically $5m."
- With Intelligence: https://platform.withintelligence.com/explore/investors/904 (ID not re-verified)
- I-Connections: no native profile; External Allocators (Preqin) only.

Checked and excluded: Nu Bank (Porto; long-only funds, no hedge funds), Xi Bank (digital-asset hedge funds only) and Omicron Plan (no long/short equity).

Caveats: fewer than 5 clearly qualify; the full WI Investors > Intentions list was not reviewed, so others may exist. Mu is equity market-neutral rather than long/short equity, and its WI ID was not re-verified. Opening lines are suggestions only and have not been sent.

Sources:
- With Intelligence Insights - Kappa looks to tech HFs (https://platform.withintelligence.com/insights/kappa-tech?a=1) (2026-11-17)
- iConnections native and External Allocators (Preqin) (2026-12-10)`;

test('Grok Bot answer layout: verification note, platform profiles, sections, opening line, mobile', { skip: !browserAvailable && 'No browser available (Playwright, Chrome or Edge)' }, async () => {
  const server = await serve();
  const browser = await launchBrowser();
  try {
    for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
      const p = await browser.newPage({ ...PAGE_OPTIONS, viewport: vp });
      const errs = [];
      p.on('pageerror', e => errs.push(e.message));
      await p.route(u => !String(u).startsWith('http://127.0.0.1'), r => r.abort());
      await p.goto('http://127.0.0.1:' + server.address().port + '/index.html');
      await p.click('#gate-demo');
      await p.waitForFunction(() => typeof askGrokBot === 'function' && typeof grokResearch === 'function');
      await p.evaluate((answer) => {
        DEMO = false; session = { email: 'tester', token: 'x', expires: Date.now() + 3600e3 };
        window.__answer = answer;
        supaRpc = async (fn, args) => fn === 'console_grok_answers' ? (args.p_ids || []).map(id => ({ id, status: 'answered', answer: window.__answer, sources: [],
          created_at: '2026-12-10T09:00:00Z', answered_at: '2026-12-10T09:40:00Z' })) : [];
        go('ask');
      }, ANSWER);
      await p.waitForSelector('#ask-log');
      await p.evaluate(() => askGrokBot($('ask-log'), 'Find investors with tech long/short equity intentions', null, 51, { from: 'ask' }));
      await p.waitForSelector('#ask-log .grok-bub[data-req="51"].grok-done');
      await p.evaluate(() => document.querySelectorAll('#ask-log .grok-inv').forEach(d => { d.open = true; }));
      const r = await p.evaluate(() => {
        const b = document.querySelector('#ask-log .grok-bub[data-req="51"]');
        const orig = b.querySelector('.grok-orig');
        const shown = [...b.querySelector('.grok-body').childNodes].filter(n => n !== orig).map(n => n.textContent).join('\n');
        const cards = [...b.querySelectorAll('.grok-inv')].map(c => ({
          name: c.querySelector('.grok-inv-name').textContent,
          secs: [...c.querySelectorAll('.grok-isec-h')].map(h => h.textContent),
          links: [...c.querySelectorAll('.grok-links > *')].map(l => (l.tagName === 'A' ? 'a:' + l.href + '|' : '') + l.textContent),
          facts: Object.fromEntries([...c.querySelectorAll('.grok-fact')].map(f => [f.querySelector('.k').textContent, f.querySelector('.v').textContent])),
          open: (c.querySelector('.grok-open') || {}).textContent || '', openNote: (c.querySelector('.grok-open-note') || {}).textContent || '' }));
        return { shown, cards, verify: (b.querySelector('.grok-verify') || {}).textContent || '', tiles: b.querySelectorAll('.grok-tile').length,
          srcs: [...b.querySelectorAll('.grok-srcs li')].map(li => ({ t: li.textContent, a: (li.querySelector('a') || {}).href || '' })),
          excluded: [...b.querySelectorAll('details.grok-fold > summary')].map(s => s.textContent),
          orig: orig.textContent, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          bubOverflow: b.scrollWidth - b.clientWidth };
      });
      assert.deepEqual(errs, []);
      // Research-process remarks are not shown; the real limitation is, as a verification note.
      for (const w of [/not reviewed/i, /others may exist/i, /suggestions only/i, /have not been sent/i, /fewer than 5/i, /not re-verified/i])
        assert.doesNotMatch(r.shown, w, 'process remark shown: ' + w);
      assert.match(r.verify, /^Verification note/);
      assert.match(r.verify, /Mu is equity market-neutral rather than long\/short equity\./);
      assert.equal(r.tiles, 0, 'no status counts when the answer gives no statuses');
      const [kappa, lambda, mu] = r.cards;
      assert.equal(kappa.name, 'Kappa Family Office');
      assert.deepEqual(kappa.secs, ['Investor overview', 'Investor details', 'Investment preferences', 'Research and evidence', 'Platform profiles', 'Suggested opening line']);
      // Both platforms: the iConnections link is "available", never "not stated".
      assert.ok(kappa.links.some(l => l.startsWith('a:https://app.iconnections.io/allocators/company/902/overview|') && /iConnections profile available/.test(l)), kappa.links.join(' / '));
      assert.ok(kappa.links.some(l => l.startsWith('a:https://platform.withintelligence.com/explore/investors/901|')), kappa.links.join(' / '));
      assert.ok(!kappa.links.some(l => /not stated|no profile link/i.test(l)), kappa.links.join(' / '));
      assert.equal(kappa.facts['AUM'].replace(/\s+/g, ' ').trim(), 'USD 2.1bn (as of 27 Jan 2026)');
      assert.equal(kappa.facts['Location'], 'Hong Kong');
      assert.equal(kappa.facts['Investor type'], 'Multi-family office');
      assert.equal(kappa.facts['Ticket size'], 'Not stated');
      assert.equal(kappa.facts['Hedge fund intention'], 'Nov 2026');
      assert.match(kappa.facts['Technology focus'], /primary investment theme/);
      assert.match(kappa.open, /tech remains your primary theme/);
      assert.match(kappa.openNote, /Suggested outreach wording/);
      assert.match(kappa.openNote, /not sent/);
      // Only one platform: WI link, no iConnections profile.
      assert.ok(lambda.links.some(l => l.startsWith('a:https://platform.withintelligence.com/')));
      assert.ok(lambda.links.includes('No iConnections profile'), lambda.links.join(' / '));
      assert.ok(lambda.links.includes('No External Allocators (Preqin data) record'), lambda.links.join(' / '));
      assert.ok(!lambda.secs.includes('Suggested opening line'));
      // External Allocators only: never an iConnections profile; the unverified WI ID is flagged on its link.
      assert.ok(mu.links.includes('No iConnections profile'), mu.links.join(' / '));
      assert.ok(mu.links.some(l => /External Allocators \(Preqin data\)/.test(l) && !l.startsWith('a:')), mu.links.join(' / '));
      assert.ok(mu.links.includes('WI ID to confirm'), mu.links.join(' / '));
      assert.match(mu.facts['Emerging managers'], /Open/);
      assert.equal(mu.facts['Ticket size'], '"Ticket size typically $5m."');
      // Sources: titled links with dates.
      assert.equal(r.srcs[0].a, 'https://platform.withintelligence.com/insights/kappa-tech?a=1');
      assert.match(r.srcs[0].t, /^With Intelligence Insights - Kappa looks to tech HFs · 2026-11-17$/);
      assert.ok(r.excluded.some(s => /excluded \(3\)/i.test(s)), r.excluded.join());
      // The answer as received stays whole, folded.
      assert.match(r.orig, /others may exist/);
      assert.ok(r.overflow <= 0, 'page scrolls sideways by ' + r.overflow + 'px at ' + vp.width);
      assert.ok(r.bubOverflow <= 0, 'answer overflows by ' + r.bubOverflow + 'px at ' + vp.width);
      await p.close();
    }

    // A plain (non-research) answer: caveats become a verification note or disappear when only process remarks.
    const p = await browser.newPage(PAGE_OPTIONS);
    await p.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    await p.click('#gate-demo');
    await p.waitForFunction(() => typeof grokAnswerNodes === 'function');
    const plain = await p.evaluate(() => {
      const run = (a) => { const d = document.createElement('div'); grokAnswerNodes(a).nodes.forEach(n => d.appendChild(n)); return { t: d.textContent, v: !!d.querySelector('.grok-verify') }; };
      return [run('AQUIS is in Zurich.\n\nCaveats: the full list was not reviewed, so others may exist.'),
        run('AQUIS is in Zurich.\n\nCaveats: AUM figures differ between sources.')];
    });
    assert.ok(!plain[0].v && !/others may exist/.test(plain[0].t), plain[0].t);
    assert.ok(plain[1].v && /AUM figures differ between sources\./.test(plain[1].t), plain[1].t);
  } finally { await browser.close(); server.close(); }
});
