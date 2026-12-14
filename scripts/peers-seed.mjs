#!/usr/bin/env node
/* Seed (or re-seed) Taranis's Peers from a master JSON file, through the peers API (14 Dec 2026). Runs from any terminal.
   Usage:
     PEERS_API_URL=... PEERS_INGEST_TOKEN=... node scripts/peers-seed.mjs <master.json>                      dry run: writes nothing, prints the plan_id
     PEERS_API_URL=... PEERS_INGEST_TOKEN=... node scripts/peers-seed.mjs <master.json> --write --plan <id>  write exactly what the dry run showed
     node scripts/peers-seed.mjs <master.json> --check                                     offline: build and check the request only
   The token is read from the environment and never printed. The master file is data: keep it out of this repository.
   Idempotent: the run name comes from the file's content, so the same file written twice changes nothing. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
const Core = createRequire(import.meta.url)('../peers-core.js');

// The endpoint comes from the environment (<SUPABASE_URL>/functions/v1/peers): no URL lives in this public repository.
const API = (process.env.PEERS_API_URL || '').replace(/\/+$/, '');
const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--plan');
const write = args.includes('--write'), check = args.includes('--check');
const plan = args.includes('--plan') ? args[args.indexOf('--plan') + 1] : null;
if (!file) { console.error('Usage: node scripts/peers-seed.mjs <master.json> [--check | --write --plan <plan_id>]'); process.exit(2); }

const raw = readFileSync(file);
const m = JSON.parse(raw.toString('utf8'));

// Same checks as the API (supabase/functions/peers/index.ts validate): fail here, before sending anything.
const NUMERIC = ['nov', 'sep_nov', 'ytd', 'r2025', 'ann3y', 'max_dd', 'since_inception', 'return_1y', 'vol_ann', 'aum_wi', 'strategy_aum_wi', 'aum_tms'];
const RETURNS = ['nov', 'sep_nov', 'ytd', 'r2025', 'ann3y', 'max_dd', 'since_inception', 'return_1y'];
const DATES = ['as_of', 'aum_wi_as_of', 'aum_as_of', 'last_reviewed', 'inception'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
export function buildBody(m, raw) {
  const t = m.taranis || {};
  return {
    source: 'seed',
    run_id: 'seed-' + createHash('md5').update(raw).digest('hex').slice(0, 12),
    file_name: 'taranis_peers_master' + (m.meta && m.meta.draft ? '_DRAFT' : '') + '.json',
    as_of: '2026-11-30',
    peers: m.peers,
    share_classes: m.share_classes || [],
    profiles: m.flagship_profiles || [],
    sources: m.sources || [],
    excluded: m.excluded_candidates || [],
    benchmark: { ...t, period: t.period || '2026-11' },
    groups: { wi_groups: m.wi_group_summary || [], tms_buckets: m.tms_buckets || [] },
    settings: { iconnections_shortlist_ids: m.iconnections_shortlist_ids || [], analysis_prompt_template: m.analysis_prompt_template ?? null,
      tms_profile_from_file: m.tms_profile || null },
    proposals: m.dedupe_log || []
  };
}
export function problems(body) {
  const out = [];
  if (!Array.isArray(body.peers) || !body.peers.length) out.push('no peers');
  const ids = new Set();
  (body.peers || []).forEach((p, i) => {
    if (!p.name) out.push(`peers[${i}] has no name`);
    if (p.id && ids.has(p.id)) out.push(`duplicate id ${p.id}`); ids.add(p.id);
    for (const k of NUMERIC) if (p[k] !== undefined && p[k] !== null && typeof p[k] !== 'number') out.push(`${p.id}.${k} is not a number`);
    for (const k of RETURNS) if (typeof p[k] === 'number' && Math.abs(p[k]) > 10) out.push(`${p.id}.${k} looks like a percent`);
    for (const k of DATES) if (p[k] && !ISO.test(String(p[k]))) out.push(`${p.id}.${k} is not YYYY-MM-DD`);
  });
  return out;
}

const body = buildBody(m, raw);
const bad = problems(body);
const counts = { peers: body.peers.length, share_classes: body.share_classes.length, profiles: body.profiles.length, sources: body.sources.length,
  excluded: body.excluded.length, proposals: body.proposals.length };
console.log('Request', body.run_id, JSON.stringify(counts), '| size', Math.round(Buffer.byteLength(JSON.stringify(body)) / 1024) + ' KB');
if (bad.length) { console.error('STOP: ' + bad.length + ' problems\n  ' + bad.slice(0, 20).join('\n  ')); process.exit(1); }
// the peer record standard (docs/peers-standard.md): problems are refused field by field by the database; gaps are reported only
const std = { problems: 0, gaps: 0, spelling: 0 };
for (const p of body.peers) { const s = Core.standardize(p); std.spelling += s.changes.filter(c => Core.ENUMS[c.field]).length;
  const c = Core.checkPeer(s.row); std.problems += c.problems.length; std.gaps += c.gaps.length; }
console.log('Standard: ' + std.problems + ' values the database will refuse, ' + std.gaps + ' gaps, ' + std.spelling + ' spellings made standard'
  + (std.problems + std.gaps ? ' (details: node scripts/peers-standard-report.mjs <file> <out-dir>)' : ''));
if (check) { console.log('Checked offline: nothing sent.'); process.exit(0); }
if (write && !plan) { console.error('A write needs --plan <plan_id> from the dry run.'); process.exit(2); }

if (!API) { console.error('Set PEERS_API_URL to <SUPABASE_URL>/functions/v1/peers.'); process.exit(2); }
const token = process.env.PEERS_INGEST_TOKEN;
if (!token) { console.error('Set PEERS_INGEST_TOKEN in the environment (it is never printed).'); process.exit(2); }
// Sent gzipped (about 6x smaller): a 680 KB plain upload over a slow connection ran past the endpoint's 150 s limit.
const packed = gzipSync(Buffer.from(JSON.stringify({ ...body, dry_run: !write, plan_id: plan })), { level: 9 });
console.log('Sending ' + Math.round(packed.length / 1024) + ' KB (gzipped)…');
const res = await fetch(API + '/ingest', {
  method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'x-body-encoding': 'gzip', 'x-peers-ingest-token': token },
  body: packed, signal: AbortSignal.timeout(170000)
});
const out = await res.json().catch(() => ({ error: 'not JSON', status: res.status }));
if (!res.ok) { console.error('HTTP ' + res.status, JSON.stringify(out)); process.exit(1); }
console.log(JSON.stringify({ dry_run: out.dry_run, plan_id: out.plan_id, run_id: out.run_id, summary: out.summary, note: out.note }, null, 1));
if (out.queued && out.queued.length) console.log('Queued for review (first 10):', JSON.stringify(out.queued.slice(0, 10)));
if (out.rejected && out.rejected.length) console.log('Rejected (first 10):', JSON.stringify(out.rejected.slice(0, 10)));
if (out.conflicts && out.conflicts.length) console.log('Conflicts (first 10):', JSON.stringify(out.conflicts.slice(0, 10)));
