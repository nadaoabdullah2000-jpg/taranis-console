/* Run with: npm test
   Permissions (v44): no user may lose anything they could do in v43.
   In v43 every permission came from being a console user (an active console_users row): the database checks it with
   is_console_user() in its row-level policies, and the edge functions check that the signed-in address is on the
   console_users list. The console itself had one more predicate, isOpsReviewer() (a fixed address list), but nothing
   ever called it, so it granted and withheld nothing. v44 removes that dead predicate and adds no other gate.
   The meeting "Send" button reads "Send from the team mailbox" and never shows anyone's address. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const src = readFileSync(new URL('app.js', root), 'utf8');
// Every script the console page loads (index.html), read as text.
const html = readFileSync(new URL('index.html', root), 'utf8');
const scripts = [...html.matchAll(/<script[^>]+src="([^"?]+)/g)].map((m) => m[1].replace(/^\.\//, '')).filter((s) => !/^https?:|config\.js$/.test(s));
const pageCode = scripts.map((s) => [s, readFileSync(new URL(s, root), 'utf8')]);

// A permission gate in console code: a predicate on the user's role or address deciding what they may do.
const GATE = /\bisOpsReviewer\b|\bOPS_REVIEWER|\bconsoleRole\b|\bisAdmin\b|\bcanEdit\b|session\.role\b|\.role\s*===?\s*['"](admin|reviewer|operator|viewer)['"]|from\(['"]console_users['"]\)|supaSelect\(\s*['"]console_users['"]/;

test('the page loads the scripts this test reads', () => {
  assert.ok(scripts.includes('app.js') && scripts.length >= 5, scripts.join(', '));
});

test('no console script holds a role or reviewer gate: every console user keeps every action', () => {
  for (const [name, code] of pageCode) assert.ok(!GATE.test(code), name + ': ' + (code.match(GATE) || [''])[0]);
});

test('the console never reads console_users (no role is read to narrow what a user may do)', () => {
  for (const [name, code] of pageCode) assert.ok(!/['\x60\x22]console_users['\x60\x22]|\/rest\/v1\/console_users/.test(code), name);
});

test('the edge functions admit a user by membership of console_users, never by role', () => {
  const dir = new URL('supabase/functions/', root);
  for (const fn of readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    let code; try { code = readFileSync(new URL(fn.name + '/index.ts', dir), 'utf8'); } catch (_) { continue; }
    for (const m of code.matchAll(/from\('console_users'\)\.select\('([^']*)'\)/g)) assert.equal(m[1], 'email', fn.name);
    assert.doesNotMatch(code, /\brole\s*(===?|!==?)\s*['"](admin|reviewer|operator|viewer)['"]/, fn.name);
  }
});

test('v43 called its reviewer predicate nowhere, so removing it takes nothing away (needs git history)', (t) => {
  let v43;
  try { v43 = execFileSync('git', ['show', '49b3608:app.js'], { cwd: new URL('.', root), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 }); }
  catch (_) { t.skip('v43 (49b3608) is not in this clone'); return; }
  const defs = (v43.match(/function isOpsReviewer\(/g) || []).length;
  const uses = (v43.match(/\bisOpsReviewer\(/g) || []).length - defs;
  assert.equal(defs, 1, 'v43 defines it once');
  assert.equal(uses, 0, 'and never calls it');
  // Every other gate v44 could have added is absent (see the test above); v43 had none either.
  assert.ok(!GATE.test(v43.replace(/function isOpsReviewer\(\)\s*\{[^}]*\}/, '').replace(/const OPS_REVIEWERS = [^\n]*/, '')), 'no other gate in v43');
});

test('"Send from the team mailbox": the Send button names no address, in sample mode or signed in', () => {
  assert.doesNotMatch(src, /'Send from [^']*@/);
  assert.doesNotMatch(src, /'Send from ' \+/);
  const start = src.indexOf('const SEND_LABEL = ');
  const end = src.indexOf('\n', src.indexOf('function sendFromLabel', start)) + 1;
  for (const [demo, session] of [[false, { email: 'person@example.org', token: 't' }], [true, null], [false, null]]) {
    const ctx = { DEMO: demo, session };
    vm.createContext(ctx);
    vm.runInContext(src.slice(start, end) + '\nthis.label = sendFromLabel();', ctx);
    assert.equal(ctx.label, 'Send from the team mailbox');
  }
  // All three places the button text is set use the one label.
  assert.equal((src.match(/sendFromLabel\(\)/g) || []).length, 4, 'definition + 3 uses');
});
