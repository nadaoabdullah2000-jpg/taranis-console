/* Run with: npm test
   Grok Bot conversation and research layout (8 Dec 2026), in a real browser through the app's own functions:
   - one conversation container: the "Your question" card, then the Grok Bot answer card (mark, name, date under it);
   - a ranked allocator answer becomes an executive summary (counts by status, research date, window), an AUM
     comparison, location / type breakdowns, a comparison table and one expandable card per investor; the answer as
     written is kept whole underneath, nothing is dropped;
   - a value the answer does not give is shown as "Not stated", never guessed; conflicting figures are flagged;
     an External Allocators (Preqin) record is shown as Preqin, never as an iConnections profile;
   - answer text stays text (no markup from it);
   - an answer that arrives while the person is away keeps its pop-up, and the tab title carries the unread count.
   All names below are fictional. The Supabase call is replaced in the page, so nothing leaves the machine.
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

const ANSWER = `Summary: Only 2 investors clearly match (equity hedge fund intention in the last 30 days, i.e. on/after 1 Nov 2026): Alpha Pension and Beta Family Office. One is a probable match (Gamma MFO) and one is borderline (Delta Capital).

1) Alpha Pension Plan - QUALIFIES
- With Intelligence: https://platform.withintelligence.com/explore/investors/111
- iConnections: https://app.iconnections.io/allocators/company/222/overview
- Intention: 20 Nov 2026, long/short equity and quant hedge funds.
- Type: public pension plan
- AUM: USD 4.2bn (30 Jun 2026, WI) [Preqin 3.9B]
- Ticket size: minimum $25m
- Location: Denver, Colorado, US
- Manager criteria: no emerging managers; 3+ year track record.

2) Beta Family Office - QUALIFIES
- With Intelligence: https://platform.withintelligence.com/explore/investors/333
- iConnections: no match (no results in native search or External Allocators/Preqin).
- Intention: 2 Dec 2026, technology-focused long/short equity <b>funds</b>.
- Type: single family office
- AUM: USD 900m (WI)
- Ticket size: not provided
- Location: London, UK

3) Gamma MFO - PROBABLE
- With Intelligence: https://platform.withintelligence.com/explore/investors/444
- iConnections: no native profile; found only in External Allocators (Preqin) as "Gamma Multi Family Office".
- Intention: Nov 2026 (exact day not shown), equity market-neutral and arbitrage funds.
- Type: multi-family office
- AUM: USD 1-2.5bn (WI) [Preqin 1.6B]
- Location: Madrid, Spain
- Manager criteria: open to emerging managers per WI (Preqin says emerging managers: No).

4) Delta Capital - BORDERLINE
- With Intelligence: https://platform.withintelligence.com/explore/investors/555
- Intention: 1 Dec 2026, macro, CTA and low-net equity specialists.
- Type: fund of hedge funds
- AUM: USD 300m (WI)
- Location: Geneva, Switzerland

Checked and excluded: Epsilon Fund (no strategy named); Zeta Trust (dated 20 Oct, before the window).

Caveats: some intention dates are shown only by month.

Sources:
- With Intelligence Insights - investor intentions and profiles (2026-12-08)`;

test('Grok Bot: question and answer cards, research layout, complete answer, away notifications', { skip: !browserAvailable && 'No browser available (Playwright, Chrome or Edge)' }, async () => {
  const server = await serve();
  const browser = await launchBrowser();
  try {
    const p = await browser.newPage({ ...PAGE_OPTIONS, viewport: { width: 1280, height: 900 } });
    const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.route(u => !String(u).startsWith('http://127.0.0.1'), r => r.abort());
    await p.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    await p.click('#gate-demo');
    await p.waitForFunction(() => typeof askGrokBot === 'function' && typeof grokResearch === 'function');
    await p.evaluate((answer) => {
      DEMO = false; session = { email: 'tester', token: 'x', expires: Date.now() + 3600e3 };
      window.__answer = answer;
      supaRpc = async (fn, args) => {
        if (fn === 'console_grok_answers') return (args.p_ids || []).map(id => ({ id, status: 'answered', answer: window.__answer, sources: [],
          created_at: '2026-12-08T09:00:00Z', answered_at: '2026-12-08T09:40:00Z' }));
        return [];
      };
      go('ask');
    }, ANSWER);
    await p.waitForSelector('#ask-log');
    await p.evaluate(() => askGrokBot($('ask-log'), 'Find investors with equity hedge fund intentions', null, 41, { from: 'ask' }));
    await p.waitForSelector('#ask-log .grok-bub[data-req="41"].grok-done');

    const r = await p.evaluate(() => {
      const b = document.querySelector('#ask-log .grok-bub[data-req="41"]');
      const txt = (s) => [...b.querySelectorAll(s)].map(x => x.textContent.trim());
      const cards = [...b.querySelectorAll('.grok-inv')].map(c => ({
        cls: c.className, name: c.querySelector('.grok-inv-name').textContent,
        links: [...c.querySelectorAll('.grok-lk')].map(l => (l.href ? 'a:' : '') + l.textContent),
        facts: Object.fromEntries([...c.querySelectorAll('.grok-fact')].map(f => [f.querySelector('.k').textContent, f.querySelector('.v').textContent])),
        tags: [...c.querySelectorAll('.grok-ev')].map(t => t.textContent) }));
      return {
        order: [...b.children].map(c => c.className),
        q: b.querySelector('.grok-q .grok-qt').textContent, head: b.querySelector('.grok-a .grok-h').textContent,
        mark: !!b.querySelector('.grok-a .grok-h > .grok-mark:first-child'),
        tiles: txt('.grok-exec .grok-tile'), meta: b.querySelector('.grok-meta').textContent,
        aum: txt('.grok-aum-row .grok-aum-n'), aumFlags: b.querySelectorAll('.grok-aum-row .grok-flag').length,
        rows: b.querySelectorAll('.grok-tbl:not(.grok-matrix) tbody tr').length, cards,
        excluded: [...b.querySelectorAll('details.grok-fold > summary')].map(s => s.textContent),
        orig: b.querySelector('.grok-orig').textContent, bTags: [...b.querySelectorAll('.grok-body b')].filter(x => x.textContent === 'funds').length,
        literal: /long\/short equity (<b>)?funds/.test(b.querySelector('.grok-body').textContent),
        stChips: txt('.grok-st').length };
    });
    assert.deepEqual(r.order, ['grok-q', 'grok-a'], 'one container: the question card, then the answer card');
    assert.equal(r.q, 'Find investors with equity hedge fund intentions');
    assert.ok(r.mark && /Grok Bot/.test(r.head) && /Answered 8 Dec 2026/.test(r.head), r.head);
    assert.deepEqual(r.tiles, ['2Qualifies', '1Probable', '1Borderline', '2Excluded']);
    assert.match(r.meta, /Researched 8 Dec 2026/);
    assert.match(r.meta, /last 30 days \(on or after 1 Nov 2026\)/);
    assert.deepEqual(r.aum, ['Alpha Pension Plan', 'Gamma MFO', 'Beta Family Office', 'Delta Capital'], 'AUM bars, largest first');
    assert.equal(r.aumFlags, 2, 'conflicting AUM (two sources) is flagged where it occurs');
    assert.equal(r.rows, 4);
    assert.equal(r.cards.length, 4);
    const [alpha, beta, gamma, delta] = r.cards;
    assert.match(alpha.cls, /st-q/); assert.match(gamma.cls, /st-p/); assert.match(delta.cls, /st-b/);
    assert.ok(alpha.links.some(l => l.startsWith('a:') && /iConnections/.test(l)), alpha.links.join());
    assert.ok(beta.links.includes('No iConnections profile'), beta.links.join());
    assert.ok(!gamma.links.some(l => l.startsWith('a:') && /iConnections profile/.test(l)), 'External Allocators is not an iConnections profile');
    assert.ok(gamma.links.some(l => /Preqin/.test(l) && /Gamma Multi Family Office/.test(l)), gamma.links.join());
    assert.equal(beta.facts['Emerging managers'], 'Not stated', 'a missing value is shown as not stated');
    assert.equal(delta.facts['Ticket size'], 'Not stated');
    assert.equal(gamma.facts['Emerging managers'], 'Conflicting');
    assert.ok(gamma.tags.includes('Sources differ') || gamma.tags.length, gamma.tags.join());
    assert.ok(r.excluded.some(s => /excluded \(2\)/i.test(s)), r.excluded.join());
    // Nothing is dropped: every word of the answer is in "Original answer, as written" (markup shown as text).
    const origWords = new Set(r.orig.toLowerCase().match(/[a-z0-9$%.]+/g));
    const missing = [...new Set(ANSWER.replace(/https:\/\/\S+/g, '').toLowerCase().match(/[a-z0-9$%.]+/g))].filter(w => !origWords.has(w) && !r.orig.toLowerCase().includes(w));
    assert.deepEqual(missing, [], 'the answer as written is complete');
    assert.equal(r.bTags, 0, 'no markup from the answer text');
    assert.ok(r.literal, 'the words inside markup are kept (the tags are cleaned, as for every answer)');

    // A short answer stays a plain answer, with its summary set apart.
    const short = await p.evaluate(() => { const n = grokAnswerNodes('Short answer: yes. It raised its target to 12% ($600m).\n\nSources:\n- https://example.org/a');
      const d = document.createElement('div'); n.nodes.forEach(x => d.appendChild(x)); return { sum: !!d.querySelector('.grok-summary'), nums: [...d.querySelectorAll('.grok-num')].map(x => x.textContent),
        research: grokResearch('Short answer: yes.', {}) }; });
    assert.ok(short.sum, 'the opening summary is its own section');
    assert.ok(short.nums.includes('12%') && short.nums.some(x => /600m/.test(x)), short.nums.join());
    assert.equal(short.research, null, 'not a ranked list: no research layout');

    // Away: the pop-up stays until opened, and the tab title shows the unread count.
    const away = await p.evaluate(() => {
      const realHidden = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      grokNotify([{ id: 41, q: 'Who?', status: 'answered', answer: 'Two did.' }], 1);
      Object.defineProperty(document, 'hidden', realHidden);
      setAskGrokUnread([41]);
      return { stay: $('grok-pop').classList.contains('stay'), title: document.title };
    });
    assert.ok(away.stay, 'the pop-up does not close by itself while nobody is looking');
    assert.match(away.title, /^\(1\) /);
    await p.evaluate(() => setAskGrokUnread([]));
    assert.ok(!/^\(\d+\)/.test(await p.title()), 'the count leaves the title once read');

    assert.deepEqual(errs, [], 'no page error');
  } finally {
    await browser.close();
    server.close();
  }
});
