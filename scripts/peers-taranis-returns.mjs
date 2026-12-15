#!/usr/bin/env node
/* Store Taranis's own monthly returns on the peers benchmark row, through the peers API (14 Dec 2026).
   Usage:
     node scripts/peers-taranis-returns.mjs <returns.json> --check                      offline: check and show what would be sent
     PEERS_API_URL=... PEERS_INGEST_TOKEN=... node scripts/peers-taranis-returns.mjs <returns.json>                      dry run
     PEERS_API_URL=... PEERS_INGEST_TOKEN=... node scripts/peers-taranis-returns.mjs <returns.json> --write --plan <id>  write
   <returns.json> (keep it out of this repository):
     { "period": "2026-11", "basis": "Taranis team figures, 14 Dec 2026, rounded to 0.1%",
       "monthly": { "2026-01": 0.003, "2026-02": -0.019, ... } }      decimals: 0.003 = +0.3%
   What is sent (15 Dec 2026): only { period, monthly, monthly_basis }. The database merges it into the stored benchmark
   (peer_benchmark.data || new), so every other key (the stated YTD, Sep–Nov, Nov, AuM, ranks, links) stays exactly as stored.
   The script stops if anything else would be sent.
   No peer is sent or changed. The token is read from the environment and never printed. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--plan');
const write = args.includes('--write'), check = args.includes('--check');
const plan = args.includes('--plan') ? args[args.indexOf('--plan') + 1] : null;
if (!file) { console.error('Usage: node scripts/peers-taranis-returns.mjs <returns.json> [--check | --write --plan <plan_id>]'); process.exit(2); }
const raw = readFileSync(file), r = JSON.parse(raw.toString('utf8'));

const bad = [];
if (!/^\d{4}-\d{2}$/.test(String(r.period || ''))) bad.push('period must be YYYY-MM');
const monthly = r.monthly || {};
if (!Object.keys(monthly).length) bad.push('monthly is empty');
for (const [k, v] of Object.entries(monthly)) {
  if (!/^\d{4}-\d{2}$/.test(k)) bad.push('month ' + k + ' is not YYYY-MM');
  else if (k > r.period) bad.push('month ' + k + ' is after the period ' + r.period);
  if (typeof v !== 'number' || !Number.isFinite(v)) bad.push(k + ' is not a number');
  else if (Math.abs(v) > 1.5) bad.push(k + ' = ' + v + ' looks like a percent: send decimals (0.003 = +0.3%)');
}
if (bad.length) { console.error('STOP:\n  ' + bad.join('\n  ')); process.exit(1); }

const benchmark = { period: r.period, monthly, monthly_basis: r.basis || null };
const ONLY = ['period', 'monthly', 'monthly_basis'];
if (Object.keys(benchmark).some(k => !ONLY.includes(k))) { console.error('STOP: only ' + ONLY.join(', ') + ' may be sent.'); process.exit(1); }
const months = Object.keys(monthly).sort();
const compounded = months.reduce((a, k) => a * (1 + monthly[k]), 1) - 1;
console.log('Months', months[0], 'to', months[months.length - 1], '(' + months.length + ')', '| compounded', (compounded * 100).toFixed(2) + '%',
  '| sends', JSON.stringify(Object.keys(benchmark)));
const body = { source: 'seed', run_id: 'taranis-returns-' + createHash('md5').update(raw).digest('hex').slice(0, 12), file_name: 'taranis-returns.json',
  as_of: null, peers: [], benchmark };
if (check) { console.log('Checked offline: nothing sent.'); process.exit(0); }
if (write && !plan) { console.error('A write needs --plan <plan_id> from the dry run.'); process.exit(2); }
const API = (process.env.PEERS_API_URL || '').replace(/\/+$/, ''), token = process.env.PEERS_INGEST_TOKEN;
if (!API || !token) { console.error('Set PEERS_API_URL and PEERS_INGEST_TOKEN in the environment (the token is never printed).'); process.exit(2); }
const res = await fetch(API + '/ingest', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-peers-ingest-token': token },
  body: JSON.stringify({ ...body, dry_run: !write, plan_id: plan }) });
const out = await res.json().catch(() => ({ error: 'not JSON', status: res.status }));
if (!res.ok) { console.error('HTTP ' + res.status, JSON.stringify(out)); process.exit(1); }
console.log(JSON.stringify({ dry_run: out.dry_run, plan_id: out.plan_id, run_id: out.run_id, summary: out.summary, note: out.note }, null, 1));
