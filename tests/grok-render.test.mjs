/* Run with: npm test
   Grok Bot answer rendering (8 Dec 2026), in a real browser on demo data, through the app's own functions:
   grokAnswerNodes (the launcher panel and the Ask page) and grokPlain (the pop-up preview).
   - Markdown and legitimate HTML render as headings, paragraphs, lists, bold and http(s) links;
   - malicious, malformed, nested, layered and entity-encoded markup never runs and leaves no visible fragment;
   - ordinary text (comparisons, ampersands) is kept as written.
   Every payload sets window.__pwned instead of alerting, so any execution is caught.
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

const P = 'window.__pwned=(window.__pwned||0)+1';
const FRAGMENTS = ['ipt>', 'script', '__pwned', 'onerror', 'onload', 'onclick', 'javascript', 'srcdoc', 'CDATA', '<img', '<a ', '</'];
// [name, answer, words that must be visible]
const CASES = [
  ['nested script split', 'Before. <scr<script>ipt>' + P + '</script> After.', ['Before.', 'After.']],
  ['double nested', 'A <sc<scr<script>ipt>ipt>' + P + '</script> B', ['A', 'B']],
  ['double open bracket', 'Start <<script>' + P + '</script> end', ['Start', 'end']],
  ['upper case and spaces', 'x <SCRIPT >' + P + '</SCRIPT > y </script><script>' + P + '</script> z', ['x', 'y', 'z']],
  ['escaped markup', 'Escaped: &lt;script&gt;' + P + '&lt;/script&gt; and &lt;b&gt;bold&lt;/b&gt; done', ['Escaped:', 'bold', 'done']],
  ['double escaped', 'Twice: &amp;lt;img src=x onerror=' + P + '&amp;gt; ok', ['Twice:', 'ok']],
  ['unclosed img at the end', 'Text before <img src=x onerror="' + P + '"', ['Text before']],
  ['script inside svg', 'S1 <svg><script>' + P + '</script></svg> S2', ['S1', 'S2']],
  ['iframe srcdoc', 'F1 <iframe srcdoc="<script>' + P + '</script>"></iframe> F2', ['F1', 'F2']],
  ['img onerror, script, javascript: link', '<script>' + P + '</script><img src=x onerror="' + P + '"><a href="javascript:' + P + '">Click</a> end', ['Click', 'end']],
  ['handlers on allowed tags', '<b onclick="' + P + '">bold stays</b> <a href="https://example.org/ok" onmouseover="' + P + '">safe link</a>', ['bold stays', 'safe link']],
  ['misnested formatting', '<b><i>nested <u>bold</b> text</i></u> tail', ['nested bold', 'text', 'tail']],
  ['unclosed paragraph', '<p>Unclosed paragraph <b>still bold', ['Unclosed paragraph', 'still bold']],
  ['link with nested bold', 'See <a href="https://example.org/x">the <b>annual</b> report</a> now', ['See', 'the annual report', 'now']],
  ['comment and CDATA', 'C1 <!-- <script>' + P + '</script> --> C2 <![CDATA[<script>' + P + '</script>]]> C3', ['C1', 'C2', 'C3']],
  ['div wrapping script', '<div><script>' + P + '</script><p>kept text</p></div>', ['kept text']],
];

test('Grok answers: legitimate formatting renders; malicious and malformed HTML never runs and leaves no fragments', { skip: !browserAvailable && 'No browser available (Playwright, Chrome or Edge)' }, async () => {
  const server = await serve();
  const browser = await launchBrowser();
  try {
    const p = await browser.newPage({ ...PAGE_OPTIONS, viewport: { width: 1280, height: 900 } });
    const errs = [], dialogs = [];
    p.on('pageerror', e => errs.push(e.message));
    p.on('dialog', d => { dialogs.push(d.message()); d.dismiss(); });
    await p.route(u => !String(u).startsWith('http://127.0.0.1'), r => r.abort());
    await p.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    await p.click('#gate-demo');
    await p.waitForFunction(() => typeof grokAnswerNodes === 'function' && typeof grokPlain === 'function');

    const render = (a) => p.evaluate((ans) => {
      const box = document.createElement('div'); box.className = 'grok-body'; document.body.appendChild(box);
      for (const n of grokAnswerNodes(ans).nodes) box.appendChild(n);
      const all = [...box.querySelectorAll('*')];
      const out = { text: box.innerText.replace(/\s+/g, ' ').trim(), preview: grokPlain(ans),
        tags: [...new Set(all.map(n => n.tagName.toLowerCase()))].sort(),
        active: box.querySelectorAll('img,script,iframe,svg,object,embed,style,form,input,math').length,
        onAttrs: all.filter(n => [...n.attributes].some(x => /^on/i.test(x.name))).length,
        links: [...box.querySelectorAll('a')].map(x => ({ href: x.getAttribute('href'), rel: x.rel, target: x.target, text: x.textContent })),
        heads: [...box.querySelectorAll('.grok-sh')].map(x => x.textContent), li: box.querySelectorAll('li').length,
        ol: box.querySelectorAll('ol').length, strong: [...box.querySelectorAll('strong')].map(x => x.textContent) };
      box.remove(); return out;
    }, a);

    for (const [name, ans, keep] of CASES) {
      const r = await render(ans);
      for (const f of FRAGMENTS) {
        assert.ok(!r.text.includes(f), name + ': no "' + f + '" visible in the answer: ' + r.text);
        assert.ok(!r.preview.includes(f), name + ': no "' + f + '" in the pop-up preview: ' + r.preview);
      }
      for (const w of keep) assert.ok(r.text.includes(w), name + ': keeps "' + w + '": ' + r.text);
      assert.equal(r.active, 0, name + ': no active element');
      assert.equal(r.onAttrs, 0, name + ': no event attribute');
      for (const l of r.links) {
        assert.match(l.href, /^https:\/\//, name + ': only web links');
        assert.equal(l.rel, 'noopener noreferrer', name + ': safe rel');
        assert.equal(l.target, '_blank', name + ': new tab');
      }
    }

    // Legitimate Markdown and HTML keep their structure.
    const md = await render('Short answer: yes.\n\n## Key points\n- One **bold**\n- [Two](https://example.org/two)\n\n1. First\n2. Second');
    assert.deepEqual(md.heads, ['Key points']);
    assert.equal(md.li, 4); assert.equal(md.ol, 1); assert.deepEqual(md.strong, ['bold']);
    assert.deepEqual(md.links.map(l => l.text + ' ' + l.href), ['Two https://example.org/two']);
    const html = await render('<p>Short answer: <b>yes</b>.</p><h3>Key points</h3><ul><li>Mandate of <strong>$300m</strong></li>'
      + '<li><a href="https://example.org/report">2026 annual report</a></li></ul><ol><li>Board</li><li>RFP</li></ol><p>Line one<br>Line two</p>');
    assert.deepEqual(html.heads, ['Key points']);
    assert.equal(html.li, 4); assert.equal(html.ol, 1); assert.deepEqual(html.strong, ['yes', '$300m']);
    assert.deepEqual(html.links.map(l => l.text + ' ' + l.href), ['2026 annual report https://example.org/report']);
    assert.ok(!/[<>]/.test(html.text), 'no tag visible: ' + html.text);

    // Ordinary text is kept exactly.
    const plain = await render('AUM <$1bn, a < b and 5 > 3; fees 2/20 & carry.');
    assert.equal(plain.text, 'AUM <$1bn, a < b and 5 > 3; fees 2/20 & carry.');

    assert.equal(await p.evaluate(() => window.__pwned || 0), 0, 'no payload ran');
    assert.deepEqual(dialogs, [], 'no dialog opened');
    assert.deepEqual(errs, [], 'no page error');
  } finally {
    await browser.close();
    server.close();
  }
});
