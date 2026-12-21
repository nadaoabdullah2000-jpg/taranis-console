/* Run with: npm test
   Search shows the same status as the other tabs (16 Dec 2026). Synthetic data only, in a real browser on the sample
   console:
   - the search RPC returns a short row (no strategies, asset classes, evidence...); recalculating the category from it
     showed Matched cards as "Uncertain" or "Needs data". searchFullRows reads the list columns for those ids and keeps
     the search's own match / source_count; the category is then the one Opportunities shows;
   - searchPlacement: a record on its own Opportunities card has that card's category; a record folded into another
     card has that card's category and says so; a record on no card is Rejected only with a rejection verdict; a record
     waiting in To validate says so; an allocator from the file is placed by its own card or the card it is shown on;
   - 17 Dec 2026: no verdict is never Rejected; a person's reject is; staff news rejected automatically is "Not a mandate
     (news alert)" and never counted as rejected; copies of one alert are one card; an investor in Opportunities through
     the allocator file is introduced by that; the result card is the Opportunities card (matchCard), same width.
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
    await p.waitForFunction(() => typeof go === 'function' && typeof searchPlacement === 'function');
    await fn(p);
    assert.deepEqual(errs, [], 'no page errors');
  } finally {
    await browser.close();
    server.close();
  }
}

test('Search reads the full list row: the category is the one Opportunities shows, not one from the short row', { skip }, async () => {
  await withConsole(1280, async (p) => {
    const r = await p.evaluate(async () => {
      // A synthetic investor: long/short in its With Intelligence strategies and a technology focus. The search RPC
      // row carries neither the strategies nor the asset classes.
      const short = { id: 990001, investor_name: 'Synthetic Pension Plan', organization_name: 'Synthetic Pension Plan',
        investor_country: 'US', new_qualification: 'uncertain', new_fit_score: 0.45, is_tech_investor: true,
        intention_summary: 'Reviewing new managers.', match: 'exact', source_count: 2 };
      const full = Object.assign({}, short, { match: undefined, source_count: undefined,
        strategies: ['Equity Long Short'], asset_classes: ['Hedge Funds'], hf_evidence: 'yes', qualification: 'uncertain',
        tech_signal: 'Technology focus stated by With Intelligence', validation_status: null });
      const was = { demo: DEMO, sel: supaSelect };
      let asked = '';
      try {
        DEMO = false;
        supaSelect = async (table, q) => { asked = table + '?' + q; return [full]; };
        const merged = await searchFullRows([short]);
        return { asked, shortMode: oppsModeOf(Object.assign({}, short)), mergedMode: oppsModeOf(merged[0]),
          match: merged[0].match, copies: merged[0].source_count, strategies: merged[0].strategies,
          place: searchPlacement(merged[0], null).key, sample: await searchFullRows([{ id: 0, investor_name: 'x' }]) };
      } finally { DEMO = was.demo; supaSelect = was.sel; }
    });
    assert.match(r.asked, /^wi_mandates\?select=id,investor_name,/, 'the same list columns as Opportunities');
    assert.match(r.asked, /&id=in\.\(990001\)/, 'only the ids the search returned');
    assert.equal(r.mergedMode, 'matched', 'long/short + technology from the full row: Matched, as on Opportunities');
    assert.notEqual(r.shortMode, r.mergedMode, 'the short row alone gave another category (the reported error)');
    assert.equal(r.place, 'matched');
    assert.equal(r.match, 'exact', 'the search’s own match is kept');
    assert.equal(r.copies, 2, 'the search’s own source count is kept');
    assert.deepEqual(r.strategies, ['Equity Long Short']);
    assert.deepEqual(r.sample, [{ id: 0, investor_name: 'x' }], 'rows without a database id are left as they are');
  });
});

test('searchPlacement: own card, folded card, no card, To validate, allocator cards', { skip }, async () => {
  await withConsole(1280, async (p) => {
    const r = await p.evaluate(() => {
      const a = { id: 990010, investor_name: 'Synthetic A', new_qualification: 'matched', qualification: 'matched' };
      const b = { id: 990011, investor_name: 'Synthetic A', new_qualification: 'uncertain', qualification: 'uncertain' };
      const card = Object.assign({}, a, { _intentions: [a, b] });
      const alloc = { id: 'alloc-77', _alloc: { id: 77, name: 'Synthetic Allocator' }, investor_name: 'Synthetic Allocator',
        new_qualification: 'uncertain', new_fit_score: 0.45, _allocScore: { q: 'uncertain', s: 0.45 } };
      const hostOf88 = Object.assign({}, b, { id: 990012, _allocs: [{ id: 88 }] });
      const cards = [card, alloc, hostOf88];
      const P = (rec, cs) => { const x = searchPlacement(rec, cs); return [x.key, !!x.folded, x.card ? String(x.card.id) : null]; };
      return {
        own: P(a, cards),
        folded: P(b, cards),
        none: P({ id: 990099, investor_name: 'Gone', new_qualification: 'uncertain' }, cards),
        pending: P({ id: 990100, validation_status: 'pending', new_qualification: 'matched' }, cards),
        allocOwn: P({ id: 'alloc-77', _allocId: 77 }, cards),
        allocOnCard: P({ id: 'alloc-88', _allocId: 88 }, cards),
        allocNone: P({ id: 'alloc-99', _allocId: 99 }, cards),
        allocRejected: P({ id: 'alloc-98', _allocId: 98, _alloc: { id: 98, mandate_id: 5, verdict: 'rejected' } }, cards),
        storedRejectNoList: P({ id: 990101, new_qualification: 'rejected', qualification: 'rejected' }, null),
        modes: { card: oppsModeOf(card), alloc: oppsModeOf(alloc), host: oppsModeOf(hostOf88) }
      };
    });
    assert.deepEqual(r.own, [r.modes.card, false, '990010'], 'its own card');
    assert.deepEqual(r.folded, [r.modes.card, true, '990010'], 'folded into the investor’s card: that card’s category');
    assert.deepEqual(r.none, ['unlisted', false, null], 'on no Opportunities card, without a rejection verdict: never Rejected');
    assert.deepEqual(r.pending, ['validate', false, null], 'waiting in To validate');
    assert.deepEqual(r.allocOwn, [r.modes.alloc, false, 'alloc-77']);
    assert.deepEqual(r.allocOnCard, [r.modes.host, true, '990012'], 'an allocator shown on a pipeline card');
    assert.deepEqual(r.allocNone, ['unlisted', false, null], 'an allocator on no card, no rejection known');
    assert.deepEqual(r.allocRejected, ['rejected', false, null], 'an allocator whose pipeline record is rejected');
    assert.deepEqual(r.storedRejectNoList, ['rejected', false, null]);
  });
});

test('Status: no verdict is never Rejected, a person’s reject is, staff news is not a mandate', { skip }, async () => {
  await withConsole(1280, async (p) => {
    const r = await p.evaluate(() => {
      const base = { investor_name: 'Synthetic College', investor_type: 'Endowment', qualification: 'rejected', new_qualification: 'rejected',
        new_fit_score: 0, hf_evidence: 'unconfirmed', hard_fail_reasons: ['Asset class excludes hedge funds'] };
      let id = 991000;
      const cards = [{ id: 1, investor_name: 'Someone Else', new_qualification: 'matched' }];
      const K = (o) => { const x = searchPlacement(Object.assign({ id: ++id }, base, o), cards); return x.key + (x.manual ? ':manual' : ''); };
      const open = { qualification: 'uncertain', new_qualification: 'uncertain', new_fit_score: 0.45, hard_fail_reasons: [] };
      return {
        people: K({ investor_tag: 'People', intention_summary: 'Synthetic College adds two investment associates' }),
        untagged: K({ intention_summary: 'Synthetic CIO to depart for nonprofit foundation' }),
        tagged: K({ investor_tag: 'Market trends', intention_summary: 'A review of the year' }),
        stored: K({ hard_fail_reasons: ['Not an investor mandate - filed under People'], intention_summary: 'x' }),
        manualNews: K({ investor_tag: 'People', verdict_source: 'manual', intention_summary: 'Synthetic College hires CIO' }),
        manual: K({ verdict_source: 'manual', intention_summary: 'Looking for private equity' }),
        realIntention: K({ intention_summary: 'Looking for private equity managers' }),
        ocio: K({ intention_summary: 'Synthetic Foundation hires first OCIO' }),
        roster: K({ investor_tag: 'People', intention_summary: 'CIO plans to maintain a roster of 10-15 funds' }),
        entity: K({ investor_tag: 'People', investor_type: 'Hedge Fund', intention_summary: 'Synthetic Capital names new CIO' }),
        noHf: K({ investor_tag: 'People', hf_evidence: 'no', intention_summary: 'Synthetic College names new CIO' }),
        noVerdict: K(Object.assign({ intention_summary: 'Reviewing managers' }, open)),
        blank: K({ qualification: null, new_qualification: null, new_fit_score: null, hard_fail_reasons: null, intention_summary: 'Reviewing managers' }),
        noVerdictPeople: K(Object.assign({ investor_tag: 'People', intention_summary: 'Synthetic College names new CIO' }, open)),
        label: searchStatusPill({ key: 'news' }).textContent, manualLabel: searchStatusPill({ key: 'rejected', manual: true }).textContent
      };
    });
    assert.deepEqual(r, { people: 'news', untagged: 'news', tagged: 'news', stored: 'news', manualNews: 'rejected:manual', manual: 'rejected:manual',
      realIntention: 'rejected', ocio: 'rejected', roster: 'rejected', entity: 'rejected', noHf: 'rejected', noVerdict: 'unlisted', blank: 'unlisted',
      noVerdictPeople: 'unlisted', label: 'Not a mandate (news alert)', manualLabel: 'Rejected by a person' });
  });
});

test('Summary counts and folding: distinct alerts, news never counted as rejected', { skip }, async () => {
  await withConsole(1280, async (p) => {
    const r = await p.evaluate(() => {
      const P = (key, x) => ({ m: {}, place: Object.assign({ key }, x) });
      const copy = (id, text, key, x) => ({ m: { id, investor_name: 'Synthetic College', alert_date: '2026-09-01', alert_type: 'Intention', intention_summary: text, source_count: 2 }, place: Object.assign({ key }, x) });
      const folded = searchFoldCopies([copy(5, 'Names new CIO', 'news'), copy(4, 'Names  new CIO ', 'news'), copy(3, 'Names new CIO', 'rejected', { manual: true }), copy(2, 'Another alert', 'news')]);
      return { news: searchPlaceSummary([P('news'), P('news')]), mix: searchPlaceSummary([P('matched'), P('news'), P('rejected', { manual: true }), P('rejected'), P('unlisted')]),
        folded: folded.map(x => [x.m.id, x.m.source_count, x.place.key]),
        lead: searchLeadLine([P('news'), P('news')], [P('matched')]).node.textContent, none: searchLeadLine([P('rejected')], []) };
    });
    assert.equal(r.news, '2 not a mandate (news alerts)');
    assert.equal(r.mix, '1 in Opportunities  ·  1 not a mandate (news alert)  ·  1 not listed in Opportunities  ·  2 rejected (1 by a person)');
    assert.deepEqual(r.folded, [[5, 4, 'news'], [3, 2, 'rejected'], [2, 2, 'news']], 'copies that say the same and sit in the same place are one card');
    assert.equal(r.lead, 'Opportunities · Matched' + 'through the allocator file  ·  2 related news alerts, not mandates');
    assert.equal(r.none, null);
  });
});

// 21 Dec 2026: an investor's news alerts are one line each (copies folded, sources added), newest first, and a news
// alert's reasons say only why it is news, never the screen's hard-criteria checks (they read as a verdict on the investor).
test('Related news alerts: one line per item, counts right, no verdict on the investor', { skip }, async () => {
  await withConsole(1280, async (p) => {
    const r = await p.evaluate(() => {
      const N = (id, date, text, n, type) => ({ m: { id, investor_name: 'Synthetic College', alert_date: date, alert_type: type || 'News',
        intention_summary: text, source_count: n, investor_tag: 'People', hf_evidence: 'unconfirmed',
        hard_fail_reasons: ['Asset class excludes hedge funds: Private Equity', 'No long/short or quant'],
        view_article_url: 'https://example.org/article/' + id }, place: { key: 'news' } });
      const items = searchNewsItems([N(11, '2026-08-01', 'Synthetic College adds two associates', 2),
        N(12, '2026-08-01', 'Synthetic College adds  two associates ', 1, 'People'), N(13, '2026-09-02', 'Synthetic College CIO to depart', 1)]);
      const ul = searchNewsList(items, () => {});
      const why = newsRejectWhy(N(14, '2026-09-02', 'Synthetic College CIO to depart', 1).m);
      return { items: items.map(i => [i.m.id, i.copies, i.date]), lines: [...ul.querySelectorAll('li')].map(li => li.textContent),
        buttons: [...ul.querySelectorAll('button')].map(b => [b.type, b.getAttribute('aria-label')]),
        links: [...ul.querySelectorAll('a')].map(a => a.textContent.trim()), why,
        lead: searchLeadLine([N(11, '2026-08-01', 'Same', 1), N(12, '2026-08-01', 'Same', 1)], []).node.textContent };
    });
    assert.deepEqual(r.items, [[13, 1, '2026-09-02'], [11, 3, '2026-08-01']], 'the same headline on the same day is one item; newest first');
    assert.equal(r.lines.length, 2);
    assert.match(r.lines[1], /With Intelligence alert #11 · 3 sources/);
    for (const l of r.lines) assert.doesNotMatch(l, /rejected|automatic check|hedge fund|long\/short/i);
    assert.deepEqual(r.buttons.map(b => b[0]), ['button', 'button']);
    assert.match(r.buttons[0][1], /^Open alert #13: /, 'the button names its alert');
    assert.deepEqual(r.links, ['Article', 'Article']);
    assert.match(r.why.join(' '), /^Set aside automatically as news\. Staff news/);
    assert.match(r.why.join(' '), /says nothing about whether the investor fits/);
    assert.doesNotMatch(r.why.join(' '), /hedge fund|long\/short|asset class/i, 'no hard-criteria checks on a news alert');
    assert.match(r.lead, /1 related news alert, not mandates/, 'copies of one item count once in the line under the name');
  });
});

for (const w of [1366, 390]) {
  test('Search shows Opportunities cards (' + w + 'px): the investor’s status first, its news alerts apart', { skip }, async () => {
    await withConsole(w, async (p) => {
      await p.evaluate(() => go('search'));
      await p.fill('#pg-body .srch input', 'eastb');
      await p.waitForFunction(() => /Opportunities · Matched/.test((document.querySelector('.srch-opt') || {}).textContent || ''));
      await p.press('#pg-body .srch input', 'Enter');
      await p.waitForSelector('#pg-body .srch-grid .mcard');
      const s = await p.evaluate(() => ({
        lead: document.querySelector('.srch-lead').textContent,
        secs: [...document.querySelectorAll('.srch-sec')].map(x => x.textContent).slice(0, 2),
        cards: [...document.querySelectorAll('.srch-grid .mcard')].map(c => ({ place: c.dataset.place, cls: c.className, pill: c.querySelector('.srch-pill').textContent,
          w: Math.round(c.getBoundingClientRect().width), over: c.scrollWidth > c.clientWidth + 1, src: c.querySelector('.srch-card-src').textContent,
          text: c.innerText, hrefs: [...c.querySelectorAll('a')].map(a => a.href) })),
        news: [...document.querySelectorAll('.srch-news .srch-news-item')].map(li => ({ text: li.innerText,
          over: li.scrollWidth > li.clientWidth + 1, date: li.querySelector('.srch-news-date').textContent })),
        newsList: !!document.querySelector('ul.srch-news[aria-label="Related news alerts"]'),
        sideways: document.documentElement.scrollWidth > innerWidth }));
      assert.match(s.lead, /^Opportunities · Matched/);
      assert.match(s.lead, /2 related news alerts, not mandates/);
      assert.deepEqual(s.secs, ['Allocator file  1', 'Related news alerts  2']);
      // 21 Dec 2026: the approved card is the only card; the news alerts are a short list, one line each, with no
      // screen checks that read as a verdict on the investor.
      assert.deepEqual(s.cards.map(c => c.place), ['matched']);
      assert.ok(s.newsList, 'a labelled list');
      assert.equal(s.news.length, 2);
      for (const n of s.news) {
        assert.doesNotMatch(n.text, /rejected|automatic check|asset class|hedge fund|long\/short/i, 'no verdict on the investor');
        assert.match(n.text, /With Intelligence alert #\d+/);
        assert.match(n.date, /\d/);
        assert.ok(!n.over, 'nothing runs out of the line');
      }
      for (const c of s.cards) { assert.ok(!c.over, 'nothing runs out of the card'); assert.equal(new Set(c.hrefs).size, c.hrefs.length, 'each link once'); }
      assert.ok(!s.sideways);
      await p.evaluate(() => go('opps'));
      await p.waitForFunction(() => [...document.querySelectorAll('#pg-body .mcard')].some(c => /Eastbrook/.test(c.textContent)));
      const o = await p.evaluate(() => { const c = [...document.querySelectorAll('#pg-body .mcard')].find(x => /Eastbrook/.test(x.textContent)); return { cls: c.className, w: Math.round(c.getBoundingClientRect().width) }; });
      assert.equal(s.cards[0].cls, o.cls, 'the same card as on Opportunities');
      assert.ok(s.cards.every(c => Math.abs(c.w - o.w) <= 1), 'the same size: ' + s.cards.map(c => c.w) + ' / ' + o.w);
    });
  });
}
