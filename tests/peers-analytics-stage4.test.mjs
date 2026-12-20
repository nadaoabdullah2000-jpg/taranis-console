/* Run with: npm test
   Taranis's Peers, Stage 4 (17 Dec 2026): Analytics and the monthly returns view.
   - comparableMonths (peers-perf.js): only peers with every month Taranis has; the median per month; missing stays missing.
   - In the browser (whole Peers page on the stub, invented funds only): every chart changes when the period, the categories or
     the fund selection change; the monthly view lists Taranis, the peer median and the comparable peers only, says who is left
     out and why, and follows the categories; no orange except Taranis; no page error and no sideways page scroll in light and
     dark, at desktop width and at 390px. Skipped when no browser is available. */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { launchBrowser, browserAvailable } from './helpers/browser.mjs';
import { openPeers, stop, fixtureMonths, FIXTURE_MONTH_GAPS, TARANIS_MONTHS } from './helpers/peers-stub.mjs';
const req = createRequire(import.meta.url);
const PF = req('../peers-perf.js');

const med = (xs) => { const s = xs.slice().sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };

test('comparableMonths: a peer needs every month Taranis has; the others are left out with the reason, never filled', () => {
  const T = { '2026-01': 0.01, '2026-02': -0.02, '2026-03': 0.03 };
  const peers = [
    { id: 'a', label: 'A', series: { '2026-01': 0.02, '2026-02': 0.0, '2026-03': 0.01 } },
    { id: 'b', label: 'B', series: { '2026-01': -0.01, '2026-02': 0.01, '2026-03': 0.02 } },
    { id: 'c', label: 'C', series: { '2026-01': 0.03, '2026-02': 0.02, '2026-03': -0.01 } },
    { id: 'd', label: 'D', series: { '2026-01': 0.05, '2026-03': 0.01 } },
    { id: 'e', label: 'E', series: {} },
    { id: 'f', label: 'F', series: { '2026-01': 0.01, '2026-02': -1.2, '2026-03': 0.0 } }];
  const r = PF.comparableMonths({ taranis: T, peers, from: '2026-01', to: '2026-03' });
  assert.deepEqual(r.rows.map(x => x.id), ['a', 'b', 'c']);
  assert.deepEqual(r.left.map(x => [x.id, x.kind]), [['d', 'missing'], ['e', 'none'], ['f', 'invalid']]);
  assert.match(r.left[0].why, /Missing Feb 2026/);
  assert.equal(r.rows[0].values.get('2026-02'), 0, 'a stored 0 is a figure');
  assert.deepEqual(r.median.map(m => m.n), [3, 3, 3]);
  assert.ok(Math.abs(r.median[1].value - 0.01) < 1e-12, 'median of 0, 0.01, 0.02');
  assert.ok(Math.abs(r.medianTotal - med(r.rows.map(x => x.total))) < 1e-12, 'the median total is the median fund\'s total');
  assert.ok(Math.abs(r.taranisTotal - (1.01 * 0.98 * 1.03 - 1)) < 1e-12);
  // fewer than three comparable funds: no median, with the reason
  const r2 = PF.comparableMonths({ taranis: T, peers: peers.slice(0, 2), from: '2026-01', to: '2026-03' });
  assert.equal(r2.median.length, 0); assert.match(r2.medianWhy, /Fewer than 3/);
  // Taranis without a month: that month is not required, no totals over a broken period
  const r3 = PF.comparableMonths({ taranis: { '2026-01': 0.01, '2026-03': 0.02 }, peers, from: '2026-01', to: '2026-03' });
  assert.deepEqual(r3.required, ['2026-01', '2026-03']); assert.deepEqual(r3.tMissing, ['2026-02']);
  assert.ok(r3.rows.some(x => x.id === 'd'), 'D has both months Taranis has');
  assert.equal(r3.taranisTotal, null); assert.match(r3.totalWhy, /Feb 2026/);
  assert.ok(r3.rows.every(x => x.total === null));
});

const skip = !browserAvailable && 'no browser available';
let browser = null;
const B = async () => (browser = browser || await launchBrowser());
after(async () => { if (browser) await browser.close(); stop(); });
const open = async (hash, o = {}) => openPeers(await B(), Object.assign({ full: true, hash, tables: { peer_metrics_history: fixtureMonths() } }, o));

// every drawn chart: its label and a signature of its geometry (paths, points, bars), so a changed title alone does not count
const charts = (page) => page.evaluate(() => [...document.querySelectorAll('.pa-body .pz-svg-holder svg')].map(s => ({
  label: s.getAttribute('aria-label') || '',
  sig: [...s.querySelectorAll('path,circle,rect,line')].map(e => ['d', 'cx', 'cy', 'x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2'].map(a => e.getAttribute(a)).join(',')).join(';') })));
const tableText = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map(t => t.textContent).join('|'), sel);

test('every Analytics chart changes when the period changes (reported-only charts say they do not follow it)', { skip }, async () => {
  for (const an of ['main', 'dist', 'risk', 'dd', 'heat']) {
    const page = await open('tab=charts&an=' + an);
    const a = await charts(page);
    assert.ok(a.length, an + ': charts drawn');
    await page.selectOption('#pa-per', '6m');
    await page.waitForFunction(() => /Jun 2026 to Nov 2026/.test(document.querySelector('.pa-pcov').textContent));
    const b = await charts(page);
    assert.equal(b.length, a.length, an + ': the same charts');
    a.forEach((c, i) => {
      if (/^November|\(reported\)/.test(c.label)) return;                 // reported figures: not tied to the period, said on the page
      assert.notEqual(b[i].sig, c.sig, an + ': "' + c.label + '" did not change with the period');
    });
    assert.deepEqual(page.__errors, []);
    await page.close();
  }
  const lead = await open('tab=charts&an=lead'), t0 = await tableText(lead, '.pa-lead');
  await lead.selectOption('#pa-per', '6m');
  await lead.waitForFunction((t) => document.querySelector('.pa-lead').textContent !== t, t0);
  await lead.close();
});

test('every Analytics chart changes when the categories change, and when a single fund is left out', { skip }, async () => {
  for (const an of ['main', 'dist', 'risk', 'dd', 'heat', 'univ']) {
    const page = await open('tab=charts&an=' + an);
    const a = await charts(page);
    await page.click('.pa-chips button:has-text("High")');
    await page.waitForFunction(() => /High: /.test(document.querySelector('.pa-count').textContent));
    const b = await charts(page);
    assert.ok(b.length, an + ': charts drawn for High');
    const byLabel = (xs) => xs.map(x => x.sig).join('#');
    assert.notEqual(byLabel(b), byLabel(a), an + ': the charts did not change with the categories');
    if (an !== 'univ') b.forEach((c, i) => { if (a[i]) assert.notEqual(c.sig, a[i].sig, an + ': "' + c.label + '" did not change with the categories'); });
    assert.deepEqual(page.__errors, []);
    await page.close();
  }
  for (const an of ['main', 'heat']) {
    const page = await open('tab=charts&an=' + an);
    const a = await charts(page);
    await page.click('.pa-pick summary');
    await page.click('#pa-x-tst-1');
    await page.waitForFunction(() => /1 left out by you/.test(document.querySelector('.pa-count').textContent));
    const b = await charts(page);
    assert.notEqual(b[0].sig, a[0].sig, an + ': the first chart did not change when a fund was left out');
    await page.close();
  }
});

test('monthly returns: Taranis, the peer median and only the peers with every month; the left-out funds are named', { skip }, async () => {
  const page = await open('tab=charts&an=heat');
  const t = await page.evaluate(() => {
    const tb = document.querySelector('.pf-cmp'); if (!tb) return null;
    const rows = [...tb.querySelectorAll('tbody tr[data-row]')].map(r => ({ id: r.getAttribute('data-row'), cells: [...r.querySelectorAll('td[data-basis]')].map(c => [c.getAttribute('data-basis'), c.textContent]) }));
    return { rows, count: document.querySelector('.pf-mt-count').textContent, left: (document.querySelector('.pf-left') || {}).textContent || '', head: [...tb.querySelectorAll('thead th')].map(h => h.textContent),
      png: !!document.querySelector('.pa-growth .pz-png'), tip: !!document.querySelector('.pf-mt-head .pf-i summary') };
  });
  assert.ok(t, 'the monthly table is drawn');
  assert.ok(t.png, 'the growth chart keeps Download PNG');
  assert.ok(t.tip, 'the method sits behind an "i"');
  assert.equal(t.rows[0].id, 'taranis'); assert.equal(t.rows[1].id, 'median');
  const ids = t.rows.slice(2).map(r => r.id);
  for (const gap of Object.keys(FIXTURE_MONTH_GAPS)) assert.ok(!ids.includes(gap), gap + ' has missing months and must be left out');
  const withMonths = [...new Set(fixtureMonths().map(r => r.peer_id))].filter(id => !FIXTURE_MONTH_GAPS[id]);
  assert.equal(ids.length, Math.min(12, withMonths.length), 'the first 12 comparable funds are listed');
  assert.match(t.count, new RegExp('^' + withMonths.length + ' of 30 funds'));
  assert.match(t.count, /14 left out: 3 with missing months, 11 with no monthly returns stored/);
  assert.match(t.left, /High Test Fund 11: Missing Jun 2026/);
  assert.match(t.left, /Low Test Fund 18: Missing Nov 2026/);
  // basis: Taranis and the peers reported (R), the median calculated (C)
  assert.ok(t.rows[0].cells.every(c => c[0] === 'r')); assert.ok(t.rows[1].cells.every(c => c[0] === 'c'));
  // the median of each month is the median of the comparable funds' returns that month
  const months = Object.keys(TARANIS_MONTHS), fx = fixtureMonths();
  const fmt = (v) => { const x = (Math.abs(v) * 100).toFixed(1); return (Number(x) === 0 ? '' : v > 0 ? '+' : '−') + x + '%'; };
  months.forEach((p, i) => {
    const vals = fx.filter(r => r.period === p && withMonths.includes(r.peer_id)).map(r => r.value);
    assert.equal(t.rows[1].cells[i][1], fmt(med(vals)), 'median ' + p);
  });
  // the categories drive the peers: Low only -> Low 15, 16, 17 (18 lacks November)
  await page.click('.pa-chips button:has-text("Low")');
  await page.waitForFunction(() => /Low: /.test(document.querySelector('.pa-count').textContent));
  const low = await page.evaluate(() => ({ ids: [...document.querySelectorAll('.pf-cmp tbody tr[data-row]')].map(r => r.getAttribute('data-row')), count: document.querySelector('.pf-mt-count').textContent }));
  assert.deepEqual(low.ids.slice(2).sort(), ['tst-15', 'tst-16', 'tst-17']);
  assert.match(low.count, /^3 of 4 funds/); assert.match(low.count, /1 left out: 1 with missing months/);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

// 17 Dec 2026 (Taranis palette): gold is now the palette's contrast colour (Low bucket, losses), so the old
// "no orange-like hue except Taranis" rule is replaced by two stricter ones: the Taranis colour itself (Secondary #C48500)
// appears only on a Taranis mark, and every colour in Analytics (an opacity variant included) is one of the eight palette colours.
const ORANGE_CHECK = () => {
  const PAL = ['0,161,196', '196,133,0', '246,251,252', '20,19,27', '159,220,233', '0,101,123', '218,179,96', '147,100,0'];
  const rgb = (s) => { const m = String(s || '').match(/^rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[, /]+([\d.]+))?/); return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null; };
  const isT = (e) => !!e.closest('.pc-taranis,.pc-taranis-t,[data-peer="taranis"],.pa-t,.pa-row-t,.pz-col-t,.pf-row-t,.pc-cum') || /^\s*Taranis/.test(e.textContent || '');
  const bad = [];
  for (const e of document.querySelectorAll('.pa-root *')) {
    const cs = getComputedStyle(e), props = e instanceof SVGElement ? ['fill', 'stroke', 'color'] : ['color', 'backgroundColor', 'borderLeftColor', 'borderTopColor'];
    for (const p of props) {
      if (p.startsWith('border') && parseFloat(cs[p.replace('Color', 'Width')]) === 0) continue;
      if (p === 'color' && !(e.childNodes && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))) continue;
      if (p === 'fill' && /^(svg|g|title|desc|line|polyline|defs|clipPath|pattern|mask|marker)$/i.test(e.tagName)) continue;   // no fill is painted on these
      const c = rgb(cs[p]); if (!c || c[3] < 0.2) continue;
      const key = c.slice(0, 3).join(',');
      const why = key === '196,133,0' && !isT(e) ? 'Taranis gold outside Taranis' : !PAL.includes(key) ? 'outside the palette' : '';
      if (why) bad.push(why + ': ' + e.tagName + '.' + (e.getAttribute('class') || '') + ' ' + p + ' ' + cs[p] + ' "' + (e.textContent || '').trim().slice(0, 30) + '"');
    }
  }
  return bad.slice(0, 8);
};

test('colours (Taranis palette): Taranis gold only on Taranis, every colour from the palette; the peer median is a neutral, not orange and not a bucket colour', { skip }, async () => {
  for (const dark of [false, true]) for (const an of ['main', 'dist', 'risk', 'dd', 'heat', 'lead']) {
    const page = await open('tab=charts&an=' + an + '&cmp=tst-1,tst-2,tst-3,tst-4', { dark });
    assert.deepEqual(await page.evaluate(ORANGE_CHECK), [], (dark ? 'dark ' : 'light ') + an + ': Taranis gold outside Taranis, or a colour outside the palette');
    if (an === 'main' || an === 'heat') {
      const c = await page.evaluate(() => {
        const g = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).stroke : null; };
        const probe = (v) => { const d = document.createElement('i'); d.style.color = 'var(' + v + ')'; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; };
        return { median: g('.pa-body [data-peer="peer-median"] path'), dash: (document.querySelector('.pa-body [data-peer="peer-median"] path') || { getAttribute: () => null }).getAttribute('stroke-dasharray'),
          buckets: ['--bk-high', '--bk-medium', '--bk-low', '--pc-taranis', '--pc-index'].map(probe) };
      });
      assert.ok(c.median, an + ': the peer median line is drawn');
      assert.ok(c.dash, an + ': the peer median is dashed');
      assert.ok(!c.buckets.includes(c.median), an + ': the peer median uses a bucket, Taranis or index colour ' + JSON.stringify(c));
    }
    await page.close();
  }
});

test('no page error and no sideways page scroll: light and dark, desktop and 390px', { skip }, async () => {
  for (const width of [1400, 390]) for (const dark of [false, true]) for (const an of ['main', 'dist', 'risk', 'dd', 'heat', 'lead', 'univ']) {
    const page = await open('tab=charts&an=' + an, { width, dark });
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(sw <= width + 1, an + ' at ' + width + (dark ? ' dark' : ' light') + ': the page scrolls sideways (' + sw + ')');
    const s = await page.evaluate(() => [...document.querySelectorAll('#pa-style')].map(x => x.getAttribute('aria-label')));
    assert.deepEqual(s, ['Style'], 'the style filter is labelled Style');
    assert.deepEqual(page.__errors, []);
    await page.close();
  }
});
