// Taranis's Peers API (14 Dec 2026). Contract: docs/peers-n8n-contract.md.
//   POST /functions/v1/peers/ingest  - n8n (Grok bot), the seed script, the Excel importer: dry run by default.
//   GET  /functions/v1/peers/export  - the current peers, filtered by query parameters, for n8n and the Grok bot.
//   POST /functions/v1/peers/check-links - checks a batch of public links (linkcheck.js) and records them (schema-48).
//   GET  /functions/v1/peers/classify-todo   - Grok Bot: the funds a person asked to classify, with the bucket definitions (schema-50).
//   POST /functions/v1/peers/classify-answer - Grok Bot: its suggested bucket, reasoning and sources. Stored as a suggestion for a
//        person to approve; an answer without a bucket, a reason or a source is stored as "uncertain". Never changes a fund.
// Auth: header x-peers-ingest-token must equal the PEERS_INGEST_TOKEN function secret (compared in constant time).
//   check-links also accepts a signed-in console user (Authorization: Bearer <session>, on the console_users list),
//   so the console's "Check links" button can call it; CORS allows the console's origin for that route.
// All matching, merging and logging happens in the database (peers_fn.ingest); this function only checks and forwards.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { checkBatch } from './linkcheck.js';

const TOKEN = Deno.env.get('PEERS_INGEST_TOKEN') ?? '';
const MAX_PEERS = 5000;
const CORS = {
  'Access-Control-Allow-Origin': Deno.env.get('CONSOLE_ORIGIN') ?? 'https://nadaoabdullah2000-jpg.github.io',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (status: number, body: unknown, cors = false) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...(cors ? CORS : {}) } });

function sameSecret(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0 && a.length > 0;
}

const NUMERIC = ['nov', 'sep_nov', 'ytd', 'r2025', 'ann3y', 'max_dd', 'since_inception', 'return_1y', 'vol_ann',
  'aum_wi', 'strategy_aum_wi', 'aum_tms'];
const RETURNS = ['nov', 'sep_nov', 'ytd', 'r2025', 'ann3y', 'max_dd', 'since_inception', 'return_1y'];
const DATES = ['as_of', 'aum_wi_as_of', 'aum_as_of', 'last_reviewed', 'inception'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Shape checks before anything reaches the database. Returns a list of problems; empty = valid.
export function validate(body: Record<string, unknown>): string[] {
  const out: string[] = [];
  if (!body || typeof body !== 'object') return ['body must be a JSON object'];
  if (!['grok_bot', 'n8n', 'seed', 'excel'].includes(String(body.source))) out.push('source must be grok_bot, seed or excel');
  if (typeof body.run_id !== 'string' || !body.run_id.trim()) out.push('run_id (string) is required');
  if (body.as_of !== undefined && body.as_of !== null && !ISO.test(String(body.as_of))) out.push('as_of must be YYYY-MM-DD');
  if (!Array.isArray(body.peers)) out.push('peers must be a list');
  else {
    if (body.peers.length > MAX_PEERS) out.push('at most ' + MAX_PEERS + ' peers per request');
    body.peers.forEach((p: Record<string, unknown>, i: number) => {
      if (!p || typeof p !== 'object') { out.push(`peers[${i}] must be an object`); return; }
      if (typeof p.name !== 'string' || !p.name.trim()) out.push(`peers[${i}].name is required`);
      for (const k of NUMERIC) if (p[k] !== undefined && p[k] !== null && typeof p[k] !== 'number') out.push(`peers[${i}].${k} must be a number or null`);
      for (const k of RETURNS) if (typeof p[k] === 'number' && Math.abs(p[k] as number) > 10) out.push(`peers[${i}].${k} looks like a percent; send decimals (0.0412 = 4.12%)`);
      for (const k of DATES) if (p[k] !== undefined && p[k] !== null && !ISO.test(String(p[k]))) out.push(`peers[${i}].${k} must be YYYY-MM-DD`);
    });
  }
  for (const k of ['profiles', 'sources', 'share_classes', 'excluded', 'proposals']) if (body[k] !== undefined && !Array.isArray(body[k])) out.push(k + ' must be a list');
  return out;
}

// The request body becomes peers_fn.ingest's payload. dry_run and plan_id travel beside it, never inside it,
// so the dry run and the write hash exactly the same payload.
export function toPayload(body: Record<string, unknown>) {
  const p: Record<string, unknown> = {
    source: body.source === 'grok_bot' ? 'n8n' : body.source,
    run_name: body.run_id, file_name: body.file_name ?? null, as_of: body.as_of ?? null,
    peers: body.peers, profiles: body.profiles ?? [], sources: body.sources ?? []
  };
  if (body.benchmark) p.benchmark = body.benchmark;
  // sections only the seed and the Excel importer send
  if (body.source === 'seed' || body.source === 'excel')
    for (const k of ['share_classes', 'excluded', 'groups', 'settings', 'proposals']) if (body[k] !== undefined) p[k] = body[k];
  return p;
}

// A large request (the seed is ~680 KB) may arrive gzipped, marked x-body-encoding: gzip (14 Dec 2026: a 680 KB upload over a
// slow connection did not finish within the 150 s limit). Plain JSON, as n8n sends it, is read as before.
async function readBody(req: Request): Promise<Record<string, unknown>> {
  if ((req.headers.get('x-body-encoding') ?? '').toLowerCase() === 'gzip' && req.body) {
    return JSON.parse(await new Response(req.body.pipeThrough(new DecompressionStream('gzip'))).text());
  }
  return await req.json();
}

// POST /check-links { limit?: 1-200 (default 60), only_failed?: boolean }. One batch per call (about 90 s at most);
// the caller repeats until `due` is 0. Returns { checked, by_status, left, due, links, results }.
async function checkLinks(req: Request): Promise<Response> {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  let ok = TOKEN !== '' && sameSecret(req.headers.get('x-peers-ingest-token') ?? '', TOKEN);
  if (!ok) {
    const auth = req.headers.get('Authorization') ?? '';
    if (!auth.startsWith('Bearer ')) return json(401, { error: 'unauthorized', message: 'Signed out.' }, true);
    const asCaller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: who, error } = await asCaller.auth.getUser();
    const email = who?.user?.email?.toLowerCase();
    if (error || !email) return json(401, { error: 'unauthorized', message: 'Signed out.' }, true);
    const { data: allowed } = await db.from('console_users').select('email').eq('email', email).maybeSingle();
    if (!allowed) return json(403, { error: 'forbidden', message: 'Not on the console allow list.' }, true);
    ok = true;
  }
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* an empty body means the defaults */ }
  const limit = Math.max(1, Math.min(200, Number(body.limit) || 60));
  const since = new Date(Date.now() - 6 * 86400000).toISOString();   // a link checked in the last 6 days is not due
  const onlyFailed = body.only_failed === true;
  const { data: targets, error: tErr } = await db.rpc('peers_link_targets', { p_limit: limit, p_only_failed: onlyFailed, p_since: onlyFailed ? null : since });
  if (tErr) return json(400, { error: 'targets_failed', message: tErr.message }, true);
  const urls = (targets ?? []).map((t: { url: string }) => t.url);
  const { results, left } = await checkBatch(urls, fetch, { deadlineMs: 90000 });
  if (results.length) {
    const { error: rErr } = await db.rpc('peers_link_record', { p: results });
    if (rErr) return json(400, { error: 'record_failed', message: rErr.message }, true);
  }
  const { data: due } = await db.rpc('peers_link_due', { p_since: since });
  const by_status: Record<string, number> = {};
  for (const r of results) by_status[r.status] = (by_status[r.status] ?? 0) + 1;
  return json(200, { checked: results.length, by_status, left: left.length, due: due?.due ?? null, links: due?.links ?? null,
    results: results.filter(r => r.status !== 'ok') }, true);
}

Deno.serve(async (req: Request) => {
  const route = new URL(req.url).pathname.split('/').filter(Boolean).pop();
  if (route === 'check-links') {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method === 'POST') return await checkLinks(req);
  }
  if (!TOKEN) return json(503, { error: 'not_configured', message: 'PEERS_INGEST_TOKEN is not set.' });
  if (!sameSecret(req.headers.get('x-peers-ingest-token') ?? '', TOKEN)) return json(401, { error: 'unauthorized' });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  if (req.method === 'POST' && route === 'ingest') {
    let body: Record<string, unknown>;
    try { body = await readBody(req); } catch { return json(400, { error: 'invalid_json' }); }
    const problems = validate(body);
    if (problems.length) return json(422, { error: 'schema', problems });
    const dry = body.dry_run !== false;
    const { data, error } = await db.rpc('peers_ingest', { p: toPayload(body), p_dry_run: dry, p_plan: body.plan_id ?? null });
    if (error) return json(/plan_id/.test(error.message) ? 409 : 400, { error: 'ingest_failed', message: error.message });
    return json(200, data);
  }
  if (req.method === 'GET' && route === 'export') {
    const q = new URL(req.url).searchParams, f: Record<string, string> = {};
    for (const k of ['status', 'bucket', 'wi_grp', 'src', 'q']) { const v = q.get(k); if (v) f[k] = v; }
    const { data, error } = await db.rpc('peers_export', { f });
    if (error) return json(400, { error: 'export_failed', message: error.message });
    return json(200, { count: Array.isArray(data) ? data.length : 0, peers: data });
  }
  if (req.method === 'GET' && route === 'classify-todo') {
    const limit = Math.max(1, Math.min(50, Number(new URL(req.url).searchParams.get('limit')) || 10));
    const { data, error } = await db.rpc('peers_classify_todo', { p_limit: limit });
    if (error) return json(400, { error: 'todo_failed', message: error.message });
    return json(200, data);
  }
  if (req.method === 'POST' && route === 'classify-answer') {
    let body: Record<string, unknown>;
    try { body = await readBody(req); } catch { return json(400, { error: 'invalid_json' }); }
    if (!body || typeof body !== 'object' || (!Array.isArray(body.answers) && body.id === undefined)) return json(422, { error: 'schema', problems: ['send { answers: [ { id, bucket, confidence, reasoning, evidence: [ { url, source_name, quote } ], missing } ] }'] });
    const { data, error } = await db.rpc('peers_classify_answer', { p: body });
    if (error) return json(400, { error: 'answer_failed', message: error.message });
    return json(200, data);
  }
  return json(404, { error: 'not_found', routes: ['POST /peers/ingest', 'GET /peers/export', 'POST /peers/check-links', 'GET /peers/classify-todo', 'POST /peers/classify-answer'] });
});
