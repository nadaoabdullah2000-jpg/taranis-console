/* Run with: npm test
   The Peers review decisions (schema-47) run in a throwaway local Postgres: schema-46 and schema-47 are applied to an empty
   database with made-up funds (no real data), and the rules are checked end to end:
     - only a console user can decide; a write needs the preview's plan_id; a stale preview is refused;
     - a merge fills blanks only, keeps differing values, appends notes, and marks the absorbed row (never deletes it);
     - undo restores both rows exactly and puts the item back to pending;
     - a later send of the absorbed row reaches the row that stays and only fills its blanks;
     - approve inserts a queued peer; its undo soft-deletes it.
   Skipped when no Postgres server binaries are installed (initdb / pg_ctl). Set PEERS_PG_BIN to their folder if needed. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, chmodSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const repo = new URL('..', import.meta.url).pathname;
function pgBin() {
  if (process.env.PEERS_PG_BIN && existsSync(path.join(process.env.PEERS_PG_BIN, 'initdb'))) return process.env.PEERS_PG_BIN;
  const base = '/usr/lib/postgresql';
  if (existsSync(base)) for (const v of readdirSync(base).sort().reverse()) { const b = path.join(base, v, 'bin'); if (existsSync(path.join(b, 'initdb'))) return b; }
  const w = spawnSync('sh', ['-c', 'command -v initdb'], { encoding: 'utf8' });
  return w.status === 0 && w.stdout.trim() ? path.dirname(w.stdout.trim()) : null;
}
const BIN = pgBin();
const ROOT = typeof process.getuid === 'function' && process.getuid() === 0;
const asPg = (cmd) => (ROOT ? execFileSync('su', ['postgres', '-c', cmd], { encoding: 'utf8' }) : execFileSync('sh', ['-c', cmd], { encoding: 'utf8' }));
const skip = !BIN ? 'no Postgres server binaries found' : (ROOT && spawnSync('id', ['postgres']).status !== 0 ? 'running as root without a postgres user' : false);

let dir, port, sock;
function psql(sql, claims) {
  const pre = claims ? `set request.jwt.claims = '${JSON.stringify(claims)}';\n` : '';
  const r = spawnSync(path.join(BIN, 'psql'), ['-h', sock, '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-tA', '-q', '-v', 'ON_ERROR_STOP=1'],
    { input: pre + sql, encoding: 'utf8' });
  if (r.status !== 0) throw new Error((r.stderr || '').split('\n').find(l => /ERROR/.test(l))?.replace(/^.*ERROR:\s*/, '') || r.stderr);
  return r.stdout.trim();
}
const ME = { email: 'reviewer@example.org', role: 'authenticated' };
const j = (s) => JSON.parse(s);
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";

const PEERS = [
  { id: 'wi-1', src: 'WI', name: 'Alpha Tech Fund LP', manager: 'Alpha Capital LLC', wi_id: '1', wi_grp: 1, geo: 'Global', nov: 0.02, ytd: 0.1,
    ytd_basis: 'From WI monthly returns', notes: 'Single class', as_of: '2026-11-30' },
  { id: 'wi-2', src: 'WI', name: 'Beta Fund Class A', manager: 'Beta Partners', wi_id: '2', wi_grp: 2, geo: 'US', as_of: '2026-11-30' },
  { id: 'tms-alpha', src: 'TMS', name: 'Alpha Tech L/S', manager: 'Alpha Capital, LLC (example)', geo: 'US', bucket: 'High', style: 'Growth L/S',
    veh: 'HF / LP', aum_tms: 900, ytd: 0.12, ytd_basis: 'Press estimate', notes: 'TMS run x', identifier: 'CRD 999001', as_of: '2026-11-30' },
  { id: 'tms-beta', src: 'TMS', name: 'Beta L/S', manager: 'Beta Partners LP', bucket: 'Medium', ytd: 0.05, ytd_basis: 'Letter', as_of: '2026-11-30' }
];
const PAYLOAD = { source: 'seed', run_name: 'test-seed', file_name: 'test.json', as_of: '2026-11-30', peers: PEERS,
  proposals: [{ wi_id: 'wi-1', wi_name: 'Alpha Tech Fund LP', tms_candidates: [{ id: 'tms-alpha' }] },
              { wi_id: 'wi-2', wi_name: 'Beta Fund Class A', tms_candidates: [{ id: 'tms-beta' }] }] };

test('peers review decisions (local Postgres)', { skip }, async (t) => {
  dir = mkdtempSync(path.join(tmpdir(), 'peers-pg-')); chmodSync(dir, 0o777);
  port = 20000 + Math.floor(Math.random() * 20000); sock = dir;
  asPg(`${BIN}/initdb -D ${dir}/data -A trust -U postgres >/dev/null && ${BIN}/pg_ctl -D ${dir}/data -o "-p ${port} -k ${dir} -c listen_addresses=''" -l ${dir}/log -w start >/dev/null`);
  t.after(() => { try { asPg(`${BIN}/pg_ctl -D ${dir}/data -m immediate stop >/dev/null`); } catch (_) { /* already down */ } rmSync(dir, { recursive: true, force: true }); });

  psql(`do $$ begin create role anon; create role authenticated; create role service_role; exception when duplicate_object then null; end $$;
    create schema auth;
    create function auth.jwt() returns jsonb language sql stable as $f$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $f$;
    create function public.is_console_user() returns boolean language sql stable as $f$ select coalesce(auth.jwt() ->> 'email', '') <> '' $f$;`);
  psql(readFileSync(path.join(repo, 'schema-46-peers.sql'), 'utf8'));
  psql(readFileSync(path.join(repo, 'schema-47-peers-review.sql'), 'utf8'));
  const p = JSON.stringify(PAYLOAD);
  psql(`select peers_fn.ingest(${q(p)}::jsonb, false, md5('peers|' || ${q(p)}::jsonb::text));`);
  const qid = (wi) => Number(psql(`select id from peer_review_queue where incoming->>'wi_id' = '${wi}'`));
  const row = (id) => j(psql(`select to_jsonb(p) from peers p where id = '${id}'`));
  const before = { w: row('wi-1'), t: row('tms-alpha') };

  await t.test('only a console user may decide', () => {
    assert.throws(() => psql(`select peers_review_decide(${qid('wi-1')}, 'reject')`), /Only console users/);
  });

  await t.test('preview writes nothing; a write needs its plan_id', () => {
    const pv = j(psql(`select peers_review_decide(${qid('wi-1')}, 'merge', 'tms-alpha')`, ME));
    assert.equal(pv.dry_run, true);
    assert.deepEqual(row('wi-1'), before.w);
    assert.deepEqual(Object.keys(pv.plan.fills).sort(), ['aum_tms', 'bucket', 'identifier', 'style', 'veh']);
    assert.deepEqual(Object.keys(pv.plan.kept).sort(), ['geo', 'manager', 'ytd', 'ytd_basis']);
    assert.throws(() => psql(`select peers_review_decide(${qid('wi-1')}, 'merge', 'tms-alpha', false, 'not-the-plan')`, ME), /Preview again/);
    assert.throws(() => psql(`select peers_review_decide(${qid('wi-1')}, 'merge', 'wi-2')`, ME), /Choose one of the candidates/);
  });

  await t.test('merge fills blanks only and marks the absorbed row', () => {
    const pv = j(psql(`select peers_review_decide(${qid('wi-1')}, 'merge', 'tms-alpha')`, ME));
    psql(`select peers_review_decide(${qid('wi-1')}, 'merge', 'tms-alpha', false, '${pv.plan_id}')`, ME);
    const w = row('wi-1'), tm = row('tms-alpha');
    for (const [k, v] of Object.entries(before.w)) if (v !== null && !['notes', 'src', 'updated_at'].includes(k)) assert.deepEqual(w[k], v, k + ' unchanged');
    assert.equal(w.bucket, 'High'); assert.equal(Number(w.aum_tms), 900); assert.equal(w.src, 'both');
    assert.match(w.notes, /^Single class TMS note: TMS run x$/);
    assert.equal(tm.status, 'merged'); assert.equal(tm.merged_into, 'wi-1'); assert.equal(tm.deleted_at, null);
    assert.equal(psql(`select status || '|' || decided_by from peer_review_queue where id = ${qid('wi-1')}`), 'merged|reviewer@example.org');
    assert.equal(psql(`select count(*) from peer_identifiers where peer_id = 'wi-1' and id_value = '999001'`), '1');
    assert.throws(() => psql(`select peers_review_decide(${qid('wi-1')}, 'reject')`, ME), /already decided/);
  });

  await t.test('a later send of the absorbed row only fills blanks on the row that stays', () => {
    const again = { ...PAYLOAD, run_name: 'test-resend', proposals: [],
      peers: [{ ...PEERS[2], geo: 'Europe', liquidity: 'Quarterly', ytd: 0.2 }] };
    const s = JSON.stringify(again);
    psql(`select peers_fn.ingest(${q(s)}::jsonb, false, md5('peers|' || ${q(s)}::jsonb::text));`);
    const w = row('wi-1');
    assert.equal(w.geo, 'Global'); assert.equal(Number(w.ytd), 0.1); assert.equal(w.liquidity, 'Quarterly');
    assert.equal(row('tms-alpha').liquidity, null, 'the merged row itself is not written');
    assert.equal(psql(`select count(*) from peer_review_queue where status = 'pending' and run_id = (select max(id) from peer_import_runs)`), '0');
  });

  await t.test('undo refuses after a later change, then restores exactly', () => {
    assert.throws(() => psql(`select peers_review_undo(${qid('wi-1')})`, ME), /changed after this decision/);
    // put the re-send back by hand for the test, then undo the merge
    psql(`update peers set liquidity = null, updated_at = (select (detail #>> '{after_updated_at,stays}')::timestamptz from peer_dedupe_log where action = 'review_merge') where id = 'wi-1'`);
    psql(`select peers_review_undo(${qid('wi-1')})`, ME);
    assert.deepEqual(row('wi-1'), before.w); assert.deepEqual(row('tms-alpha'), before.t);
    assert.equal(psql(`select status from peer_review_queue where id = ${qid('wi-1')}`), 'pending');
    assert.equal(psql(`select count(*) from peer_identifiers where peer_id = 'wi-1'`), '0');
  });

  await t.test('a YTD with a different basis is flagged, not filled', () => {
    const pv = j(psql(`select peers_review_decide(${qid('wi-2')}, 'merge', 'tms-beta')`, ME));
    assert.equal(pv.plan.fills.ytd, 0.05);              // wi-2 has no YTD and no basis: figure and basis travel together
    assert.equal(pv.plan.fills.ytd_basis, 'Letter');
    psql(`update peers set ytd_basis = 'Other basis' where id = 'wi-2'`);
    const pv2 = j(psql(`select peers_review_decide(${qid('wi-2')}, 'merge', 'tms-beta')`, ME));
    assert.equal(pv2.plan.fills.ytd, undefined);
    assert.match(pv2.plan.flags[0].reason, /different YTD bases/);
  });

  await t.test('reject, and approve of a queued incoming peer with undo', () => {
    const rv = j(psql(`select peers_review_decide(${qid('wi-2')}, 'reject')`, ME));
    psql(`select peers_review_decide(${qid('wi-2')}, 'reject', null, false, '${rv.plan_id}')`, ME);
    assert.equal(psql(`select status from peer_review_queue where id = ${qid('wi-2')}`), 'rejected');
    const id = psql(`insert into peer_review_queue (kind, incoming, reason, candidates) values ('peer', '{"id":"n8n-new","name":"Gamma Fund"}', 'test', array['wi-2']) returning id`);
    const ap = j(psql(`select peers_review_decide(${id}, 'approve')`, ME));
    psql(`select peers_review_decide(${id}, 'approve', null, false, '${ap.plan_id}')`, ME);
    assert.equal(row('n8n-new').name, 'Gamma Fund');
    psql(`select peers_review_undo(${id})`, ME);
    assert.notEqual(row('n8n-new').deleted_at, null);
    assert.equal(psql(`select count(*) from peer_dedupe_log where action = 'review_undo'`), '2');
  });
});
