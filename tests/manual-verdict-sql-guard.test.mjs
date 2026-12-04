/* Run with: npm test
   Static check of the database side of the manual-verdict protection (3 Dec 2026). Nothing is executed: the SQL files are
   parsed. A row whose verdict_source is 'manual' is a person's decision; no trigger path may write these six columns on it:
     qualification, fit_score, new_qualification, new_fit_score, fit_reason, hard_fail_reasons
   Paths covered:
     schema-11  wi_keep_manual_verdict  restores the six columns (and matched, verdict_source, verdict_set_by) unless the
                update is a new decision (verdict_set_at changed). BEFORE UPDATE, named so it runs before the zz_ guards.
     schema-35  hf_hard_rule, match_rule  return before their first write when verdict_source is 'manual';
                evidence_scored  writes nothing.
     schema-36  comments only.
   The WI 01 upsert side is tested in wi01-manual-verdict-protection.test.mjs. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const SIX = ['qualification', 'fit_score', 'new_qualification', 'new_fit_score', 'fit_reason', 'hard_fail_reasons'];
const noComments = (s) => s.replace(/--[^\n]*/g, '');
// The body of one function: between its $function$ (or $$) delimiters, comments removed.
function body(sql, name) {
  const m = new RegExp('create or replace function (?:public\\.)?' + name + '\\s*\\([^)]*\\)[\\s\\S]*?\\$(function)?\\$([\\s\\S]*?)\\$\\1?\\$', 'i').exec(sql);
  assert.ok(m, 'function ' + name + ' found');
  return noComments(m[2]);
}
// The first "if <condition> then return new;" whose condition tests verdict_source = 'manual'.
function manualGuard(b) {
  const re = /if\b([^;]*?)\bthen\s+return\s+new\s*;/gi;
  let m;
  while ((m = re.exec(b))) if (/coalesce\(new\.verdict_source,\s*''\)\s*=\s*'manual'/i.test(m[1])) return { cond: m[1], end: m.index + m[0].length };
  return null;
}
// Statements split at ';' outside single quotes.
const statements = (sql) => { const out = []; let cur = '', q = false; for (const c of sql) { if (c === "'") q = !q; if (c === ';' && !q) { out.push(cur.trim()); cur = ''; } else cur += c; } if (cur.trim()) out.push(cur.trim()); return out.filter(Boolean); };
const writes = (b) => [...b.matchAll(/\bnew\.(\w+)\s*:=/g)].map(m => ({ col: m[1], at: m.index }));

const S35 = read('schema-35-additive-score.sql');

for (const fn of ['hf_hard_rule', 'match_rule']) {
  test(fn + ' (schema-35): returns before its first write when verdict_source is manual', () => {
    const b = body(S35, fn);
    const g = manualGuard(b);
    assert.ok(g, 'a manual guard "if ... verdict_source = manual ... then return new" exists');
    // The guard must be unconditional on the manual marker: an OR chain of reasons to return, never an AND.
    assert.doesNotMatch(g.cond, /\band\b/i, 'the guard condition has no AND (it would not return for manual rows in general)');
    const w = writes(b);
    assert.ok(w.length > 0, 'the function writes something, so the guard is worth checking');
    for (const x of w) assert.ok(x.at > g.end, 'new.' + x.col + ' is assigned only after the manual guard');
  });
  test(fn + ' (schema-35): changes rows only through NEW (no UPDATE/INSERT/DELETE, no dynamic SQL)', () => {
    const b = body(S35, fn);
    assert.doesNotMatch(b, /\b(update\s+\w|insert\s+into|delete\s+from|execute\b|perform\b)/i);
  });
}

test('hf_hard_rule writes four of the six protected columns, so its guard matters; match_rule writes fit_reason', () => {
  const hf = new Set(writes(body(S35, 'hf_hard_rule')).map(x => x.col));
  for (const c of ['qualification', 'new_qualification', 'new_fit_score', 'fit_reason']) assert.ok(hf.has(c), c);
  assert.ok(new Set(writes(body(S35, 'match_rule')).map(x => x.col)).has('fit_reason'));
});

test('hf_hard_rule also fills hf_evidence only after the manual guard (earlier versions filled it on manual rows too)', () => {
  const b = body(S35, 'hf_hard_rule');
  const g = manualGuard(b);
  assert.ok(b.indexOf('new.hf_evidence := ') > g.end);
});

test('evidence_scored (schema-35) is a read-only SQL function: no assignment, no write', () => {
  const m = /create or replace function public\.evidence_scored\([^)]*\)[\s\S]*?\$function\$([\s\S]*?)\$function\$/i.exec(S35);
  assert.ok(m);
  const b = noComments(m[1]);
  assert.match(S35, /returns jsonb language sql stable/i);
  assert.doesNotMatch(b, /\bnew\.|:=|\b(update|insert|delete)\b/i);
  assert.match(b, /^\s*select\b/i);
});

test('schema-35 only (re)defines the three functions: it attaches no trigger and rewrites no data', () => {
  const rest = noComments(S35).replace(/\$function\$[\s\S]*?\$function\$/g, '$function$$function$');
  const stmts = rest.split(';').map(s => s.trim()).filter(Boolean);
  assert.ok(stmts.length >= 3);
  for (const s of stmts) assert.match(s, /^create or replace function public\.(hf_hard_rule|match_rule|evidence_scored)\b/i, s.slice(0, 60));
});

test('schema-36 is comments only (no function, trigger or data change)', () => {
  const stmts = statements(noComments(read('schema-36-equity-tag-full-ls.sql')));
  const real = stmts.filter(s => !/^(begin|commit)$/i.test(s));
  assert.equal(real.length, 3);
  for (const s of real) assert.match(s, /^comment on function public\.\w+\([^)]*\) is\s+'[\s\S]*'$/i, s.slice(0, 60));
});

// ---- schema-11: the trigger that restores the six fields ----
const S11 = read('schema-11-manual-verdict.sql');
test('wi_keep_manual_verdict (schema-11) restores all six protected columns unless the update is a new decision', () => {
  const b = body(S11, 'wi_keep_manual_verdict');
  assert.match(b, /old\.verdict_source\s*=\s*'manual'\s+and\s+new\.verdict_set_at is not distinct from old\.verdict_set_at/i);
  for (const c of SIX) assert.match(b, new RegExp('new\\.' + c + '\\s*:=\\s*old\\.' + c + '\\s*;'), c + ' restored');
  for (const c of ['matched', 'verdict_source', 'verdict_set_by']) assert.match(b, new RegExp('new\\.' + c + '\\s*:=\\s*old\\.' + c + '\\s*;'), c);
  assert.match(noComments(S11), /create trigger wi_keep_manual_verdict\s+before update on wi_mandates\s+for each row/i);
});

test('trigger order: wi_keep_manual_verdict fires before the zz_ guards (Postgres fires BEFORE triggers by name)', () => {
  const names = ['wi_keep_manual_verdict', 'zz_hf_hard_rule', 'zz_match_rule'];
  assert.deepEqual([...names].sort(), names);
  assert.match(noComments(read('schema-28-match-needs-ls-and-quoted-tech.sql')), /create trigger zz_match_rule before insert or update on public\.wi_mandates/i);
});

// ---- the three places that name the six columns agree ----
test('the six protected columns are the same in the WI 01 upsert, the schema-11 trigger and this test', () => {
  const sql = read('n8n/wi01-build-mandate-sql.js');
  const inUpsert = [...sql.matchAll(/'(\w+)=CASE WHEN wi_mandates\.verdict_source = \\'manual\\' THEN/g)].map(m => m[1]);
  assert.deepEqual([...inUpsert].sort(), [...SIX].sort());
  const trg = body(S11, 'wi_keep_manual_verdict');
  for (const c of SIX) assert.match(trg, new RegExp('new\\.' + c + '\\b'));
});
