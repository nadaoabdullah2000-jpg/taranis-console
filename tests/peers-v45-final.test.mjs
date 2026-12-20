/* Run with: npm test
   Taranis's Peers, 20 Dec 2026: the last AUM displays are gone (heatmap "Size by AUM", "AUM against performance", the
   "AUM level" filter, the "Firm AUM" badge) and an old address or saved choice does not break the page; a YTD is printed with
   one signed decimal everywhere, other figures and the exports keep theirs; every series marker shows in a table header.
   Invented funds only; skipped when no browser is available. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launchBrowser, browserAvailable } from './helpers/browser.mjs';
import { openPeers, stop, fixturePeers, fixtureMonths } from './helpers/peers-stub.mjs';

const skip = !browserAvailable && 'No browser available';
const peers = () => fixturePeers().map((p, i) => Object.assign(p, i === 4 ? { aum_tms_level: 'Firm (2026)' } : i % 2 ? { aum_tms_level: 'Fund' } : {}));
const tables = () => ({ peer_metrics_history: fixtureMonths() });
async function withBrowser(fn) { const b = await launchBrowser(); try { await fn(b); } finally { await b.close(); stop(); } }
const open = (b, hash, o) => openPeers(b, Object.assign({ full: true, hash, peers: peers(), tables: tables() }, o));

test('the four AUM displays are gone; AUM stays in Data stored and in Taranis\'s own tile', { skip }, async () => {
  await withBrowser(async (b) => {
    let p = await open(b, '');
    await p.waitForSelector('#py-heat');
    assert.doesNotMatch(await p.textContent('#py-heat'), /AUM|Size by/i, 'the YTD heatmap has no AUM control, label or tooltip');
    assert.deepEqual(await p.$$eval('#py-heat .py-seg', els => els.map(e => e.getAttribute('aria-label'))), ['Centre on', 'Order by']);
    assert.ok((await p.$$eval('.pz-strip .pz-tile-k', els => els.map(e => e.textContent.trim()))).some(t => /^\S AuM$/.test(t)), 'Taranis\'s AuM tile stays');
    assert.deepEqual(p.__errors, []); await p.close();
    p = await open(b, 'tab=charts&an=univ');
    await p.waitForSelector('.pu-root');
    const titles = await p.$$eval('.pu-root .pu-h4', els => els.map(e => e.textContent));
    assert.deepEqual(titles, ['Mix by TMS bucket', 'Vehicle', 'Strategy (With Intelligence)', 'Geography', 'YTD bands', 'YTD against Taranis', 'Data stored']);
    assert.match(await p.$eval('.pu-slot:last-child svg', s => s.textContent), /AUM/, 'AUM stays a field of Data stored');
    assert.deepEqual(p.__errors, []); await p.close();
    p = await open(b, 'tab=table');
    await p.waitForSelector('.pz-facets');
    assert.doesNotMatch(await p.$eval('.pz-filters', e => e.textContent), /AUM/i);
    assert.equal(await p.$$eval('.pz-badge', els => els.filter(e => /AUM/i.test(e.textContent)).length), 0);
    assert.deepEqual(p.__errors, []); await p.close();
  });
});

test('an old address with the AUM level, AUM range or Firm AUM badge opens every fund, in Funds and Analytics', { skip }, async () => {
  await withBrowser(async (b) => {
    for (const tab of ['table', 'charts']) {
      const p = await open(b, 'tab=' + tab + '&level=Fund&aum=1..2&badge=Firm%20AUM');
      if (tab === 'table') { await p.waitForSelector('.find-count'); assert.match(await p.textContent('.find-count'), /^30 of 30 funds/); }
      else { await p.waitForSelector('.pa-root'); assert.doesNotMatch(await p.textContent('.pa-root'), /AUM level|Firm AUM/); }
      // an old in-page choice (the module state) does not break a redraw either
      await p.evaluate(() => { Object.assign(PeersYtd.state, { sizeBy: 'aum', colourBy: 'aum', orderBy: 'aum' }); PeersUniverse.state.perf = 'x'; });
      await p.evaluate(() => { location.hash = '#peers'; go('peers'); });
      await p.waitForSelector('.pz-pane');
      assert.deepEqual(p.__errors, []); await p.close();
    }
  });
});

const ONE = /^[+\-−]?\d+\.\d%$/, TWO = /^[+\-−]?\d+\.\d\d%$/;
// the cells of the column whose header starts with `head`, figures only
const column = (p, sel, head) => p.$eval(sel, (t, h) => { const i = [...t.querySelectorAll('thead th')].findIndex(x => x.textContent.trim().startsWith(h));
  return [...t.querySelectorAll('tbody tr')].map(r => (r.children[i] ? r.children[i].textContent.trim() : '')).filter(x => /%/.test(x)); }, head);
// every "YTD ... 1.23%" left in the text, the hover titles and the labels of the page
const loose = (p) => p.evaluate(() => { const out = [], re = /YTD(?: to [A-Z][a-z]{2} \d{4}| stated|:|, official|\s|\()*[+\-−]?\d+\.\d\d%/g, take = (s) => { for (const m of String(s || '').matchAll(re)) out.push(m[0]); };
  for (const e of document.querySelectorAll('#b *, .pz-drawer *')) { if (!e.children.length) take(e.textContent); take(e.getAttribute('title')); take(e.getAttribute('aria-label')); if (/^(p|li|dd|span|div)$/i.test(e.tagName) && e.textContent.length < 500) take(e.textContent); }
  return [...new Set(out)]; });

test('YTD prints one signed decimal in the Funds table, cards, profile, Compare and Taranis vs peers; other columns keep two', { skip }, async () => {
  await withBrowser(async (b) => {
    let p = await open(b, 'tab=table');
    await p.waitForSelector('.pz-fc');
    const figs = await p.$$eval('.pz-fc', cs => cs.map(c => [...c.querySelectorAll('.pz-fc-fig')].map(f => [f.children[0].textContent, f.children[1].textContent.trim()])));
    const of = (k) => figs.flat().filter(f => f[0] === k && f[1] !== 'n/a').map(f => f[1]);
    assert.ok(of('YTD').length > 10 && of('YTD').every(v => ONE.test(v)), of('YTD').join(' ')); assert.ok(of('Nov').length > 10 && of('Nov').every(v => TWO.test(v)), of('Nov').join(' '));
    const strip = await p.$$eval('.pz-strip .pz-tile', els => Object.fromEntries(els.map(e => [e.children[0].textContent.trim(), e.children[1].textContent.trim()])));
    assert.match(strip.YTD, /^-5\.4%/); assert.match(strip.November, /^-11\.80%/); assert.match(strip['Sep–Nov'], /^-18\.99%/);
    await p.click('.pz-vbtn:has-text("Table")'); await p.waitForSelector('table.pz-funds');
    const ytd = await column(p, 'table.pz-funds', 'YTD'), nov = await column(p, 'table.pz-funds', 'Nov');
    assert.ok(ytd.length > 10 && ytd.every(v => ONE.test(v)), ytd.join(' ')); assert.ok(nov.length > 10 && nov.every(v => TWO.test(v)), nov.join(' '));
    assert.deepEqual(await loose(p), []);
    // the profile
    await p.click('table.pz-funds .pz-open'); await p.waitForSelector('.pz-drawer .pz-mini');
    const perf = await p.$$eval('.pz-drawer .pz-mini tbody tr', rs => rs.map(r => [...r.children].map(c => c.textContent.trim())));
    const row = (k) => perf.find(r => r[0].startsWith(k));
    assert.ok(ONE.test(row('YTD')[1]) && ONE.test(row('YTD')[2]), row('YTD').join(' | ')); assert.ok(TWO.test(row('November')[1]) && TWO.test(row('November')[2]), row('November').join(' | '));
    assert.deepEqual(await loose(p), []); assert.deepEqual(p.__errors, []); await p.close();
    // Compare, side by side
    p = await open(b, 'tab=compare&cview=detail&cmp=tst-1,tst-2');
    await p.waitForSelector('table.pz-cd');
    const cd = await p.$$eval('table.pz-cd tbody tr', rs => rs.map(r => [...r.children].map(c => ((c.querySelector('span') || c).textContent || '').trim())));
    const y = cd.find(r => /^YTD/.test(r[0])), d = cd.find(r => /^Max/.test(r[0]));
    assert.equal(y.length, 5); assert.ok(y.slice(1).every(v => ONE.test(v)), y.join(' | ')); assert.ok(d.slice(1, 4).every(v => TWO.test(v)), d.join(' | '));
    assert.ok((await p.$$eval('.pz-cd-ytd', els => els.map(e => e.textContent))).every(v => ONE.test(v)));
    assert.deepEqual(await loose(p), []); assert.deepEqual(p.__errors, []); await p.close();
    // Analytics, Taranis vs peers
    p = await open(b, 'tab=charts&cmp=tst-1,tst-2');
    await p.waitForSelector('.pa-root table.pa-main');
    const an = await p.$$eval('.pa-root table.pa-main tbody tr', rs => rs.map(r => [...r.children].map(c => { const m = /[+\-−]?\d+\.\d+%/.exec(c.textContent); return m ? m[0] : c.textContent.trim(); })));
    const ay = an.find(r => /^YTD/.test(r[0])), ano = an.find(r => /^November/.test(r[0]));
    assert.ok(ay.slice(1).every(v => ONE.test(v)), ay.join(' | ')); assert.ok(ano.slice(1).every(v => TWO.test(v)), ano.join(' | '));
    assert.deepEqual(await loose(p), []); assert.deepEqual(p.__errors, []); await p.close();
    // the Overview
    p = await open(b, '');
    await p.waitForSelector('.pz-am tbody tr');
    const am = await p.$$eval('.pz-am tbody tr', rs => rs.map(r => [...r.children].map(c => (c.querySelector('.pz-am-gv') || c).textContent.trim())));
    const ry = am.find(r => /^YTD/.test(r[0])), rn = am.find(r => /^November/.test(r[0]));
    assert.ok(ONE.test(ry[1]) && ONE.test(ry[2]) && /^[+−]?\d+\.\d pp$/.test(ry[3]), ry.join(' | ')); assert.ok(TWO.test(rn[1]) && TWO.test(rn[2]) && /^[+−]?\d+\.\d\d pp$/.test(rn[3]), rn.join(' | '));
    assert.deepEqual(await loose(p), []); assert.deepEqual(p.__errors, []); await p.close();
  });
});

test('display only: sorting and the exports use the stored YTD; two different YTDs side by side never read the same', { skip }, async () => {
  await withBrowser(async (b) => {
    const list = peers(); Object.assign(list[0], { ytd: 0.90412 }); Object.assign(list[1], { ytd: 0.90438 });
    const p = await open(b, 'tab=table', { peers: list });
    await p.waitForSelector('.pz-vbtn'); await p.click('.pz-vbtn:has-text("Table")'); await p.waitForSelector('table.pz-funds');
    await p.evaluate(() => { const u = URL.createObjectURL; URL.createObjectURL = (bl) => { bl.text().then(t => { window.__csv = t; }); return u.call(URL, bl); }; });
    const top = async () => p.$$eval('table.pz-funds tbody tr', rs => rs.slice(0, 2).map(r => r.textContent));
    await p.click('table.pz-funds thead th:has-text("YTD") button, table.pz-funds thead th:has-text("YTD")');
    if (!/90\.4%/.test((await top())[0])) await p.click('table.pz-funds thead th:has-text("YTD") button, table.pz-funds thead th:has-text("YTD")');
    const t = await top(); assert.match(t[0], /High Test Fund 2/); assert.match(t[1], /High Test Fund 1/);
    await p.click('button:has-text("CSV")'); await p.waitForFunction(() => window.__csv);
    const csv = await p.evaluate(() => window.__csv); assert.match(csv, /0\.90412/); assert.match(csv, /0\.90438/);
    const v = await p.evaluate(() => { const f = PeersPage.api.fmtVal; return [f('ytd', 0.0541), f('ytd', 0.0541, 0.0543), f('ytd', 0.0543, 0.0541), f('ytd', 0.05, 0.07), f('ytd', 0.05, 0.05), f('nov', 0.0541), f('ytd', null)]; });
    assert.deepEqual(v, ['+5.4%', '+5.41%', '+5.43%', '+5.0%', '+5.0%', '+5.41%', 'n/a']);
    assert.deepEqual(p.__errors, []); await p.close();
  });
});

test('every series marker in a table header has a Light ring on the teal, in light and dark, in palette colours', { skip }, async () => {
  const PAL = ['rgb(0, 161, 196)', 'rgb(196, 133, 0)', 'rgb(246, 251, 252)', 'rgb(20, 19, 27)', 'rgb(159, 220, 233)', 'rgb(0, 101, 123)', 'rgb(218, 179, 96)', 'rgb(147, 100, 0)'];
  await withBrowser(async (b) => {
    for (const dark of [false, true]) for (const [hash, sel, n] of [['tab=charts', '.pa-root table.pa-main', 6], ['tab=compare&cview=detail', 'table.pz-cd', 7]]) {
      const p = await open(b, hash + '&cmp=tst-1,tst-2,tst-3,tst-4,tst-5,tst-6', { dark });
      await p.waitForSelector(sel + ' thead .pz-dot');
      const dots = await p.$$eval(sel + ' thead .pz-dot', els => els.map(e => { const s = getComputedStyle(e), h = getComputedStyle(e.closest('th')), r = e.getBoundingClientRect(); return { bg: s.backgroundColor, ring: s.boxShadow, head: h.backgroundColor, w: r.width }; }));
      assert.equal(dots.length, n, 'one marker per fund (Compare: and one for Taranis)');
      for (const d of dots) {
        assert.equal(d.head, 'rgb(0, 101, 123)'); assert.ok(PAL.includes(d.bg), d.bg); assert.ok(d.w >= 10);
        assert.match(d.ring, /^rgb\(246, 251, 252\) 0px 0px 0px 2px$/, 'a Light ring, 6.4:1 on the header');
      }
      assert.equal(new Set(dots.map(d => d.bg)).size, n, 'all different');
      assert.deepEqual(p.__errors, []); await p.close();
    }
  });
});

test('Taranis\'s AuM opens and closes: closed first, no figure anywhere in the card, by mouse and keyboard, kept for the session, the card steady', { skip }, async () => {
  await withBrowser(async (b) => {
    for (const [width, dark] of [[1366, false], [1366, true], [1024, false], [1024, true], [390, false], [390, true]]) {
      const at = width + (dark ? ' dark' : ' light'), p = await open(b, '', { width, dark }), B = '.pz-strip button.pz-tile-fold';
      const state = () => p.$eval(B, x => x.getAttribute('aria-expanded'));
      const size = () => p.$eval('.pz-strip', s => [s, ...s.querySelectorAll('.pz-tile,.pz-strip-perf')].map(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(' '); }));
      const html = () => p.$eval('.pz-strip', s => s.outerHTML);
      await p.waitForSelector(B);
      assert.equal(await state(), 'false', at + ': closed the first time');
      assert.doesNotMatch(await html(), /140m|2026-11-30/, at + ': no figure or date in text, hover titles or labels');
      assert.equal(await p.getByRole('button', { name: 'AuM', exact: true }).count(), 1, 'the button is named AuM');
      assert.ok(await p.$eval(B, x => document.getElementById(x.getAttribute('aria-controls')) && x.getBoundingClientRect().height >= 24), at);
      const closed = await size();
      await p.click(B);
      assert.equal(await state(), 'true');
      assert.equal(await p.textContent('#pz-taranis-aum'), '140m (2026-11-30)R', at + ': the figure, its date and the R badge');
      assert.deepEqual(await size(), closed, at + ': nothing in the card moves');
      // a redraw of the page and a reload of the tab keep it open
      await p.evaluate(() => go('peers')); await p.waitForSelector(B); assert.equal(await state(), 'true', 'kept on a redraw');
      await p.reload(); await p.waitForSelector(B); assert.equal(await state(), 'true', 'kept for the session');
      await p.focus(B); await p.keyboard.press('Enter'); assert.equal(await state(), 'false', 'Enter closes it');
      assert.doesNotMatch(await html(), /140m|2026-11-30/);
      assert.equal(await p.evaluate(() => document.activeElement.className), 'pz-tile-k pz-tile-fold', 'the focus stays on the button');
      await p.keyboard.press('Space'); assert.equal(await state(), 'true', 'Space opens it');
      await p.keyboard.press('Space'); await p.reload(); await p.waitForSelector(B); assert.equal(await state(), 'false', 'closed is kept too');
      assert.deepEqual(p.__errors, []); await p.close();
    }
  });
});
