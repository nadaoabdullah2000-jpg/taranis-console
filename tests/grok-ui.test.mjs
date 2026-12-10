/* Run with: npm test
   Grok Bot visual language (8 Dec 2026), in a real browser through the app's own functions:
   - one Grok Bot mark (grokMark) on the launcher, the panel, every message, the working indicator, the Ask toggle and the
     answer pop-up, all drawn from the same SVG;
   - the "[Asked from the Taranis app, … tab]" prefix is shown as a source icon with an accessible name, never as text,
     while the question sent to Grok Bot still carries it;
   - waiting, researching, answered and failed are distinct states; the typing indicator is replaced by the answer; an
     unchanged state is not redrawn; reduced motion stops the animation;
   - question text is text, never markup.
   The Supabase call is replaced in the page (supaRpc), so nothing leaves the machine.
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

test('Grok Bot: one identity, source icons, distinct live states', { skip: !browserAvailable && 'No browser available (Playwright, Chrome or Edge)' }, async () => {
  const server = await serve();
  const browser = await launchBrowser();
  try {
    const p = await browser.newPage({ ...PAGE_OPTIONS, viewport: { width: 1280, height: 900 } });
    const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.route(u => !String(u).startsWith('http://127.0.0.1'), r => r.abort());
    await p.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    await p.click('#gate-demo');
    await p.waitForFunction(() => typeof askGrokBot === 'function' && typeof grokSource === 'function');
    // Signed in (no demo) with the database calls answered in the page.
    await p.evaluate(() => {
      DEMO = false; session = { email: 'tester', token: 'x', expires: Date.now() + 3600e3 };
      window.__sent = [];
      supaRpc = async (fn, args) => {
        if (fn === 'console_grok_ask') { window.__sent.push(args.p_question); return { id: 700 + window.__sent.length }; }
        if (fn === 'console_grok_answers') return (args.p_ids || []).map(id => ({ id, status: 'pending', sources: [] }));
        return [];
      };
    });

    // Where a question was asked.
    const src = await p.evaluate(() => [
      grokSource('[Asked from the Taranis app, Opportunities tab] Who?'),
      grokSource('[Asked from the Taranis app, Approved Opportunities tab] Who?'),
      grokSource('[Asked from the Taranis app, Hedge funds in the alerts tab] Who?'),
      grokSource('[Asked from the Taranis app, Somewhere new tab] Who?'),
      grokSource('Who?', true), grokSource('Your Grok Bot question (request 5)', false)]);
    assert.deepEqual(src.map(s => s.text), ['Who?', 'Who?', 'Who?', 'Who?', 'Who?', 'Your Grok Bot question (request 5)']);
    assert.deepEqual(src.map(s => s.src && s.src.key + ':' + s.src.label),
      ['opps:Opportunities', 'approvals:Approved', 'hedgefunds:Hedge funds', 'other:Somewhere new', 'ask:Ask', null]);

    // The launcher panel: ask a question, it waits with the indicator, the prefix still travels with it.
    await p.evaluate(() => go('approvals'));
    await p.waitForSelector('#grok-launch:not([hidden])');
    await p.click('#grok-launch');
    await p.fill('#grok-panel textarea', 'Has <b>Example Pension</b> changed its plans?');
    await p.click('#grok-panel .grok-send');
    await p.waitForSelector('#grok-panel .grok-bub[data-req]');
    assert.deepEqual(await p.evaluate(() => window.__sent), ['[Asked from the Taranis app, Approved Opportunities tab] Has <b>Example Pension</b> changed its plans?']);
    const wait = await p.evaluate(() => {
      const b = document.querySelector('#grok-panel .grok-bub[data-req]');
      return { id: b.dataset.req, log: b.closest('.grok-log').innerText, q: b.querySelector('.grok-qt').textContent, qTags: b.querySelectorAll('.grok-q b').length,
        badge: b.querySelector('.grok-src').getAttribute('aria-label'), dots: b.querySelectorAll('.grok-status .grok-dots i').length,
        headMark: !!b.querySelector('.grok-h .grok-mark'), workMark: !!b.querySelector('.grok-status .grok-mark'), status: b.querySelector('.grok-status').innerText };
    });
    assert.ok(!wait.log.includes('[Asked from'), 'the technical prefix is not shown');
    assert.equal(wait.q, 'Has <b>Example Pension</b> changed its plans?', 'the question is text');
    assert.equal(wait.qTags, 0, 'no markup from the question');
    assert.equal(wait.badge, 'Asked from Approved');
    assert.equal(wait.dots, 3);
    assert.ok(wait.headMark && wait.workMark, 'the mark beside the name and in the working state');
    assert.match(wait.status, /^Waiting for Grok Bot/);

    // Researching -> answered; failed. The indicator gives way to the answer; an unchanged state is not redrawn.
    const tr = await p.evaluate((id) => {
      const b = document.querySelector('.grok-bub[data-req="' + id + '"]'), s = b.querySelector('.grok-status');
      b._grokShow({ status: 'taken' });
      const first = s.firstChild, taken = s.innerText;
      b._grokShow({ status: 'taken' });
      const same = s.firstChild === first;
      b._grokShow({ id: Number(id), status: 'answered', answer: 'Yes.\n\nSources:\n- https://example.org/a', answered_at: '2026-12-08T10:00:00Z', sources: [] });
      const done = { cls: b.className, dots: b.querySelectorAll('.grok-dots').length, status: s.innerText, kind: s.className, body: b.querySelector('.grok-body').innerText };
      const log = b.closest('.grok-log');
      askGrokBot(log, '[Asked from the Taranis app, Preqin tab] Another', '', 999, { noDb: true });
      const f = log.querySelector('.grok-bub[data-req="999"]');
      f._grokShow({ status: 'failed', error: 'timeout' });
      return { taken, same, done, fail: { cls: f.className, dots: f.querySelectorAll('.grok-dots').length, kind: f.querySelector('.grok-status').className,
        status: f.querySelector('.grok-status').innerText, badge: f.querySelector('.grok-src').getAttribute('aria-label') } };
    }, wait.id);
    assert.match(tr.taken, /^Grok Bot is researching/);
    assert.ok(tr.same, 'an unchanged state is not redrawn (the animation runs on)');
    assert.ok(/grok-done/.test(tr.done.cls) && !/grok-wait/.test(tr.done.cls), tr.done.cls);
    assert.equal(tr.done.dots, 0, 'the typing indicator is gone once answered');
    assert.match(tr.done.kind, /gs-done/);
    assert.match(tr.done.status, /^Answered/);
    assert.match(tr.done.body, /Yes\./);
    assert.ok(/grok-fail/.test(tr.fail.cls) && tr.fail.dots === 0 && /gs-fail/.test(tr.fail.kind), JSON.stringify(tr.fail));
    assert.match(tr.fail.status, /could not answer: timeout/);
    assert.equal(tr.fail.badge, 'Asked from Preqin');

    // One identity everywhere: Grok's own icon (assets/src-grok.svg, 9 Dec 2026) on the launcher, the panel heading,
    // messages, the Ask toggle and the pop-up.
    await p.evaluate(() => grokNotify([{ id: 5, q: '[Asked from the Taranis app, Opportunities tab] Who?', status: 'answered', answer: 'Two did.' }], 1));
    const marks = await p.evaluate(() => {
      const d = (root) => { const m = root && root.querySelector('.grok-mark img'); return m ? m.getAttribute('src') : null; };
      return { launcher: d($('grok-launch')), panel: d(document.querySelector('#grok-panel-h')), msg: d(document.querySelector('#grok-panel .grok-h')), pop: d($('grok-pop')),
        popText: $('grok-pop').innerText, popBadge: $('grok-pop').querySelector('.grok-src').getAttribute('aria-label') };
    });
    assert.equal(marks.launcher, './assets/src-grok.svg', 'the launcher carries the mark');
    for (const k of ['panel', 'msg', 'pop']) assert.equal(marks[k], marks.launcher, k + ' uses the same mark');
    assert.ok(!marks.popText.includes('[Asked'), 'the pop-up shows no prefix');
    assert.equal(marks.popBadge, 'Asked from Opportunities');
    // 9 Dec 2026: opening the answer in the panel (from the launcher, a notification or the pop-up) dismisses the pop-up.
    assert.equal(await p.evaluate(() => { openGrokAnswer('5'); return !!$('grok-pop'); }), false, 'the pop-up closes once its answer is open');
    // A reason that already ends a sentence gets no second full stop.
    assert.deepEqual(await p.evaluate(() => [grokStop('Grok Bot could not finish this research.'), grokStop('timeout'), grokStop('Done!')]),
      ['Grok Bot could not finish this research.', 'timeout.', 'Done!']);
    await p.evaluate(() => { closeGrokPanel(false); go('ask'); });
    await p.waitForSelector('.ask-grok-toggle');
    assert.equal(await p.evaluate(() => document.querySelector('.ask-grok-toggle .grok-mark img').getAttribute('src')), marks.launcher);

    // Reduced motion: the indicator stands still.
    await p.emulateMedia({ reducedMotion: 'reduce' });
    const still = await p.evaluate(() => { const log = $('ask-log'); askGrokBot(log, 'Still?', null, 998, { from: 'ask' });
      const i = log.querySelector('.grok-bub[data-req="998"] .grok-dots i'); return { anim: getComputedStyle(i).animationName, badge: log.querySelector('.grok-bub[data-req="998"] .grok-src').getAttribute('aria-label') }; });
    assert.equal(still.anim, 'none');
    assert.equal(still.badge, 'Asked from Ask');

    assert.deepEqual(errs, [], 'no page error');
  } finally {
    await browser.close();
    server.close();
  }
});
