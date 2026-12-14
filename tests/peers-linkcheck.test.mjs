/* Run with: npm test
   The Peers link checker: supabase/functions/peers/linkcheck.js (rules) and the /check-links route of the peers
   Edge Function (auth, CORS, batching), with the network and the database replaced by stubs. No real site is fetched. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { checkable, classify, checkOne, checkBatch } from '../supabase/functions/peers/linkcheck.js';

// a fake network: url -> { HEAD: code | 'throw', GET: code, final }
function fakeFetch(table, calls = []) {
  return async (url, init) => {
    calls.push({ url, method: init.method, ua: init.headers['User-Agent'] });
    const t = table[url] || { HEAD: 200, GET: 200 };
    const c = t[init.method];
    if (c === 'throw') throw new Error('connect ECONNREFUSED');
    if (c === 'hang') return await new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('timeout'))));
    return { status: c ?? 200, url: t.final || url, body: { cancel: async () => {} } };
  };
}

test('only public http(s) links are fetched; With Intelligence never', () => {
  assert.equal(checkable('https://www.man.com/x').ok, true);
  assert.equal(checkable('https://platform.withintelligence.com/explore/funds/1').status, 'skipped');
  assert.equal(checkable('http://localhost:8080/').status, 'skipped');
  assert.equal(checkable('http://10.0.0.5/admin').status, 'skipped');
  assert.equal(checkable('http://169.254.169.254/latest').status, 'skipped');
  assert.equal(checkable('https://metadata.internal/').status, 'skipped');
  assert.equal(checkable('ftp://files.example.com/a').status, 'broken');
  assert.equal(checkable('not a link').status, 'broken');
  assert.equal(checkable('https://user:pw@example.com/').status, 'skipped');
});

test('results are classified: refused is "blocked", not "broken"', () => {
  assert.equal(classify({ url: 'https://a.com/x', code: 200, finalUrl: 'https://www.a.com/x' }).status, 'ok');
  assert.equal(classify({ url: 'https://a.com/x', code: 200, finalUrl: 'https://b.com/y' }).status, 'redirected');
  assert.equal(classify({ url: 'https://a.com/x', code: 403 }).status, 'blocked');
  assert.equal(classify({ url: 'https://a.com/x', code: 429 }).status, 'blocked');
  assert.equal(classify({ url: 'https://a.com/x', code: 404 }).status, 'broken');
  assert.equal(classify({ url: 'https://a.com/x', code: 410 }).status, 'broken');
  assert.equal(classify({ url: 'https://a.com/x', code: 503 }).status, 'error');
  assert.equal(classify({ url: 'https://a.com/x', error: 'timeout' }).note, 'No answer within 12 s.');
  assert.match(classify({ url: 'https://adviserinfo.sec.gov/firm/summary/1', code: 200 }).note, /does not confirm the CRD/);
});

test('HEAD first; GET when HEAD is refused or fails; a generic user agent', async () => {
  const calls = [];
  const f = fakeFetch({ 'https://a.com/1': { HEAD: 405, GET: 200 }, 'https://a.com/2': { HEAD: 'throw', GET: 404 }, 'https://a.com/3': { HEAD: 200 } }, calls);
  assert.equal((await checkOne('https://a.com/1', f)).status, 'ok');
  assert.equal((await checkOne('https://a.com/2', f)).status, 'broken');
  assert.equal((await checkOne('https://a.com/3', f)).status, 'ok');
  assert.deepEqual(calls.map(c => c.method), ['HEAD', 'GET', 'HEAD', 'GET', 'HEAD']);
  assert.ok(calls.every(c => /TaranisLinkCheck/.test(c.ua) && !/@/.test(c.ua)));
  const t = await checkOne('https://slow.com/', fakeFetch({ 'https://slow.com/': { HEAD: 'hang', GET: 'hang' } }), { timeoutMs: 30 });
  assert.equal(t.status, 'error');
});

test('a batch paces each site and stops starting links at the deadline', async () => {
  const slept = [];
  const urls = ['https://a.com/1', 'https://a.com/2', 'https://a.com/3', 'https://b.com/1', 'https://platform.withintelligence.com/x'];
  const r = await checkBatch(urls, fakeFetch({}), { gapMs: 1500, sleep: async (ms) => { slept.push(ms); } });
  assert.equal(r.results.length, 5); assert.equal(r.left.length, 0);
  assert.deepEqual(slept, [1500, 1500]);   // two gaps on a.com, none for single-link sites
  assert.equal(r.results.find(x => /withintelligence/.test(x.url)).status, 'skipped');
  const late = await checkBatch(urls, fakeFetch({}), { deadlineMs: -1 });
  assert.equal(late.results.length, 0); assert.equal(late.left.length, 5);
});

test('/check-links: auth, CORS and recording', async () => {
  register('./helpers/peers-edge-loader.mjs', import.meta.url);
  const env = { SUPABASE_URL: 'https://db.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', PEERS_INGEST_TOKEN: 'tok-123' };
  let handler = null;
  globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
  const realFetch = globalThis.fetch;
  globalThis.fetch = fakeFetch({ 'https://gone.example.com/p': { HEAD: 404, GET: 404 } });
  try {
    await import('../supabase/functions/peers/index.ts');
    const reset = () => { globalThis.__peers = { user: 'person@example.org', allow: ['person@example.org'], targets: ['https://ok.example.com/a', 'https://gone.example.com/p'], rpc: [], recorded: [] }; };
    const call = (headers = {}, body = {}) => handler(new Request('https://db.test/functions/v1/peers/check-links', { method: 'POST', headers, body: JSON.stringify(body) }));

    reset();
    const pre = await handler(new Request('https://db.test/functions/v1/peers/check-links', { method: 'OPTIONS' }));
    assert.equal(pre.headers.get('Access-Control-Allow-Origin'), 'https://nadaoabdullah2000-jpg.github.io');

    assert.equal((await call()).status, 401);
    assert.equal((await call({ Authorization: 'Bearer bad' })).status, 401);
    globalThis.__peers.allow = [];
    assert.equal((await call({ Authorization: 'Bearer good' })).status, 403);
    assert.equal(globalThis.__peers.rpc.length, 0, 'nothing read before the caller is allowed');

    reset();
    const r = await call({ Authorization: 'Bearer good' }, { limit: 10 });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://nadaoabdullah2000-jpg.github.io');
    const j = await r.json();
    assert.equal(j.checked, 2); assert.deepEqual(j.by_status, { ok: 1, broken: 1 }); assert.equal(j.due, 0);
    assert.deepEqual(j.results.map(x => x.url), ['https://gone.example.com/p']);
    assert.ok(globalThis.__peers.rpc.every(c => c.key === 'service'));
    assert.equal(globalThis.__peers.rpc[0].args.p_limit, 10);
    assert.match(globalThis.__peers.rpc[0].args.p_since, /^\d{4}-\d\d-\d\dT/, 'a full pass asks only for links that are due');

    reset();
    const n = await call({ 'x-peers-ingest-token': 'tok-123' }, { only_failed: true });
    assert.equal(n.status, 200);
    assert.equal(globalThis.__peers.rpc[0].args.p_only_failed, true);
    assert.equal(globalThis.__peers.rpc[0].args.p_since, null);

    reset();   // the other routes still need the token, and send no CORS header
    const ex = await handler(new Request('https://db.test/functions/v1/peers/export', { headers: { Authorization: 'Bearer good' } }));
    assert.equal(ex.status, 401); assert.equal(ex.headers.get('Access-Control-Allow-Origin'), null);
  } finally { globalThis.fetch = realFetch; }
});
