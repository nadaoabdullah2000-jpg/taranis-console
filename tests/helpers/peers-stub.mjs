/* A stub page for the Peers browser tests (17 Dec 2026): the console's theme and the Peers scripts, with app.js's helpers
   (el, clear, fill, …) stubbed and the tables served from invented funds. No network, no database, no real fund names.
   openPeers(browser, { hash, width, dark, peers }) opens it and waits for the Peers page to be drawn. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGE_OPTIONS } from './browser.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
export const SCRIPTS = ['peers-core.js', 'peers-charts.js', 'peers-stats.js', 'peers-ytd.js', 'peers-aum.js', 'peers-perf.js', 'peers-ops.js', 'peers.js', 'peers-analytics.js'];
// the whole Peers page, as index.html loads it (16 Dec 2026: for the Overview tests)
export const SCRIPTS_FULL = ['peers-core.js', 'peers-charts.js', 'peers-stats.js', 'peers-ytd.js', 'peers-aum.js', 'peers-among.js', 'peers-overview.js', 'peers-universe.js',
  'peers-compare.js', 'peers-workspace.js', 'peers-perf.js', 'peers-ops.js', 'peers.js', 'peers-admin.js', 'peers-analytics.js', 'peers-info.js'];

// Taranis's months: invented figures (release 2026-12: no real return is kept in this public repository; the tests only check what is drawn)
export const TARANIS_MONTHS = { '2026-01': 0.008, '2026-02': -0.024, '2026-03': -0.087, '2026-04': 0.261, '2026-05': 0.152, '2026-06': -0.049,
  '2026-07': -0.098, '2026-08': 0.043, '2026-09': 0.057, '2026-10': -0.131, '2026-11': -0.118 };

// invented funds: a High group of 14 with YTD to Nov 2026 for 12 of them, a Low group of 4 (3 with YTD to Nov 2026), and others
export function fixturePeers() {
  const out = [], r = (i, a) => Math.round((Math.sin(i * 12.9898 + a) * 43758.5453 % 1) * 1000) / 1000;
  const add = (i, o) => out.push(Object.assign({ id: 'tst-' + i, name: 'Test Fund ' + i, manager: 'Test Manager ' + i, status: 'active', src: 'tms' }, o));
  for (let i = 1; i <= 14; i++) add(i, { bucket: 'High', name: i === 3 ? 'Extraordinarily Long Named Technology Opportunities Master Fund Ltd Class A' : 'High Test Fund ' + i,
    ytd: i <= 13 ? r(i, 1) * 0.6 : null, ytd_as_of: i <= 12 ? '2026-11-30' : '2026-10-31', nov: r(i, 2) * 0.1, sep_nov: r(i, 3) * 0.2, r2025: i <= 11 ? r(i, 4) * 0.5 : null,
    ann3y: i <= 9 ? r(i, 5) * 0.3 : null, max_dd: i <= 12 ? -Math.abs(r(i, 6)) * 0.5 : null, aum_tms: 50 + Math.abs(r(i, 7)) * 3000, as_of: '2026-11-30' });
  for (let i = 15; i <= 18; i++) add(i, { bucket: 'Low', name: 'Low Test Fund ' + i, ytd: i <= 17 ? r(i, 1) * 0.4 : null, ytd_as_of: '2026-11-30', max_dd: i <= 16 ? -Math.abs(r(i, 6)) * 0.4 : null,
    aum_tms: 100 + Math.abs(r(i, 7)) * 900, as_of: '2026-11-30' });
  for (let i = 19; i <= 30; i++) add(i, { bucket: i % 3 ? 'Medium' : null, name: 'Other Test Fund ' + i, ytd: i % 2 ? r(i, 1) * 0.5 : null, ytd_as_of: '2026-10-31',
    nov: r(i, 2) * 0.1, aum_wi: 30 + Math.abs(r(i, 7)) * 5000, as_of: '2026-10-31' });
  return out;
}
export function fixtureBench() {
  return [{ period: '2026-11', data: { monthly: TARANIS_MONTHS, ytd: -0.0542, ytd_basis: 'Official, Jan–Nov 2026', nov: -0.118, sep_nov: -0.1899, aum_m: 140, aum_as_of: '2026-11-30' } }];
}

function stubHtml(css, full, fold) {
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' + css + '</style></head><body><main id="b"></main>'
    + '<script>\n'
    + 'window.RENDER = {}; window.DEMO = false; window.current = "peers";\n'
    + 'function el(tag, attrs, ...kids) { const n = document.createElement(tag); if (attrs) for (const k in attrs) { if (k === "class") n.className = attrs[k]; else if (k === "onclick") n.addEventListener("click", attrs[k]); else if (k === "oninput") n.addEventListener("input", attrs[k]); else if (k === "onkeydown") n.addEventListener("keydown", attrs[k]); else if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]); }\n'
    + '  for (const c of kids.flat()) { if (c === null || c === undefined || c === false) continue; n.appendChild(c instanceof Node ? c : document.createTextNode(String(c))); } return n; }\n'
    + 'function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }\n'
    + 'async function fill(body, get, draw) { const rows = await get(); clear(body); draw(rows); }\n'
    + 'function empty(t, x) { return el("div", { class: "empty" }, el("b", null, t), " ", x || ""); }\n'
    + 'function toast() {} function fmtDate(v) { return String(v || "").slice(0, 10); }\n'
    + 'async function readAllRows(t) { return (window.__TABLES[t] || []).slice(); } async function readRows() { return []; }\n'
    + fold + '\n'
    + 'function go() { window.__go = (window.__go || 0) + 1; clear(document.getElementById("b")); RENDER.peers(document.getElementById("b")); }\n'
    + '</script>'
    + '<script>window.__TABLES = window.__FIXTURE;</script>'
    + (full ? SCRIPTS_FULL : SCRIPTS).map(s => '<script src="/' + s + '"></script>').join('')
    + '<script>RENDER.peers(document.getElementById("b"));</script></body></html>';
}

let server = null;
export async function serve() {
  if (server) return server;
  const css = (await readFile(join(root, 'index.html'), 'utf8')).match(/<style>([\s\S]*?)<\/style>/)[1];
  // app.js's own open-or-closed memory (pfIsOpen, pfSetOpen, pfStore), taken from its source so the page is tested with the real one
  const fold = (await readFile(join(root, 'app.js'), 'utf8')).match(/^const PF_OPEN_KEY[\s\S]*?^const pfStore = .*$/m)[0];
  server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      if (url.pathname === '/peers-stub.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(stubHtml(css, url.searchParams.get('full') === '1', fold)); }
      const file = join(root, normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, ''));
      if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(body);
    } catch (_) { res.writeHead(404); res.end(); }
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  return server;
}
export function stop() { if (server) { server.close(); server = null; } }

export async function openPeers(browser, o = {}) {
  const s = await serve();
  const page = await browser.newPage({ ...PAGE_OPTIONS, viewport: { width: o.width || 1400, height: o.height || 1000 }, colorScheme: o.dark ? 'dark' : 'light' });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const tables = Object.assign({ peers: o.peers || fixturePeers(), peer_benchmark: fixtureBench() }, o.tables || {});
  await page.addInitScript((t) => { window.__FIXTURE = t; }, tables);
  if (o.init) await page.addInitScript(o.init);   // e.g. a supaRpc stub, so the write buttons are drawn (nothing leaves the page)
  await page.goto('http://127.0.0.1:' + s.address().port + '/peers-stub.html' + (o.full ? '?full=1' : '') + (o.hash ? '#peers?' + o.hash : ''));
  await page.waitForSelector('.pz-pane', { timeout: 10000 });
  page.__errors = errors;
  return page;
}

// Stored monthly returns of invented peers (Stage 4, 17 Dec 2026), shaped like peer_metrics_history rows (metric 'month').
// Jan–Nov 2026 for: High 1–10 every month; High 11 without June; High 12 from April only; Low 15–17 every month; Low 18
// without November; the Medium funds 20, 22, 23 every month. Pass as tables: { peer_metrics_history: fixtureMonths() }.
export const FIXTURE_MONTH_GAPS = { 'tst-11': ['2026-06'], 'tst-12': ['2026-01', '2026-02', '2026-03'], 'tst-18': ['2026-11'] };
export function fixtureMonths() {
  const out = [], months = Object.keys(TARANIS_MONTHS);
  const ids = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 16, 17, 18, 20, 22, 23];
  for (const i of ids) {
    const id = 'tst-' + i, gaps = FIXTURE_MONTH_GAPS[id] || [];
    months.forEach((period, k) => {
      if (gaps.includes(period)) return;
      const v = Math.round((Math.sin(i * 7.31 + k * 1.7) * 0.06 + (i % 4 - 1.5) * 0.004) * 10000) / 10000;
      out.push({ peer_id: id, metric: 'month', period, value: v, basis: 'reported', source: 'test', ingested_at: '2026-12-01T00:00:00Z' });
    });
  }
  return out;
}

// Invented strategy information (20 Dec 2026), for "Closest to Taranis's strategy" and the profile's strategy text: some funds get a
// style, a With Intelligence strategy and a strategy text; others none, so the "No strategy information" case is drawn too.
export function withStrategies(peers) {
  const S = {
    'tst-1': { style: 'Growth L/S', strategy_primary: 'Equity | Long/Short Equity' },
    'tst-2': { style: 'Tech L/S', strategy_primary: 'Equity | Long/Short Equity', wi_id: 'T-0002', wi_url: 'https://app.withintelligence.com/hf/funds/0002',
      strategy_blurb: 'An invented global, long-biased long/short equity fund investing in technology companies with a systematic, quantitative process.',
      field_sources: { strategy_blurb: { source_name: 'With Intelligence', url: 'https://app.withintelligence.com/hf/funds/0002', as_of: '2026-12-18' } } },
    'tst-4': { style: 'TMT L/S' },
    'tst-5': { wi_id: 'T-0005', wi_url: 'https://app.withintelligence.com/hf/funds/0005' },
    'tst-15': { strategy_primary: 'Equity | Long/Short Equity', strategy_blurb: 'An invented generalist value long/short fund.' },
    'tst-16': { style: 'Tech L/S' },
    'tst-20': { style: 'Quant Tech', strategy_blurb: 'An invented systematic technology fund, market neutral.' },
    'tst-22': { strategy_primary: 'Equity' } };
  return peers.map(p => Object.assign({}, p, S[p.id] || {}));
}
