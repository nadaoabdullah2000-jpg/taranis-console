/* Run with: npm test
   v44: the ops reviewer comes from the signed-in user's own console_users row (role), not from staff addresses in
   app.js; when the role cannot be read nobody has reviewer powers and the user is told. The meeting "Send" button
   names the signed-in user's own address. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const start = src.indexOf('const OPS_REVIEWER_ROLES = ');
const end = src.indexOf('\n}\n', src.indexOf('async function loadConsoleRole', start)) + 3;

function load({ demo = false, session = { email: 'person@example.org', token: 't' }, select }) {
  const ctx = { DEMO: demo, session, toasts: [], selects: [] };
  ctx.toast = (m, bad) => ctx.toasts.push([m, !!bad]);
  ctx.supaSelect = async (table, q) => { ctx.selects.push([table, q]); return select(); };
  vm.createContext(ctx);
  vm.runInContext('var DEMO = this.DEMO, session = this.session;\n' + src.slice(start, end)
    + '\nthis.isOpsReviewer = isOpsReviewer; this.loadConsoleRole = loadConsoleRole; this.sendFromLabel = sendFromLabel;'
    + '\nthis.setSession = (s) => { session = s; };', ctx);
  return ctx;
}

test('no staff address is hard-coded as a reviewer or a sender', () => {
  assert.doesNotMatch(src, /OPS_REVIEWERS\s*=/);
  assert.doesNotMatch(src, /'Send from [^']*@/);
});

test('the reviewer role read from console_users gives reviewer powers; other roles do not', async () => {
  for (const [role, want] of [['reviewer', true], ['admin', false], ['operator', false], ['viewer', false]]) {
    const c = load({ select: () => [{ role, is_active: true }] });
    assert.equal(c.isOpsReviewer(), false, 'nothing before the role is read');
    await c.loadConsoleRole();
    assert.equal(c.isOpsReviewer(), want, role);
    assert.deepEqual(c.selects, [['console_users', 'select=role,is_active&limit=1']]);
    assert.equal(c.toasts.length, 0);
  }
});

test('a failed, empty or inactive read gives no reviewer powers and a clear message', async () => {
  for (const select of [() => { throw new Error('Database returned 500'); }, () => [], () => [{ role: 'reviewer', is_active: false }]]) {
    const c = load({ select });
    await c.loadConsoleRole();
    assert.equal(c.isOpsReviewer(), false);
    assert.equal(c.toasts.length, 1);
    assert.match(c.toasts[0][0], /role could not be read, so reviewer actions are off/);
    assert.equal(c.toasts[0][1], true);
  }
});

test('sample mode never reads the role and never has reviewer powers', async () => {
  const c = load({ demo: true, session: { email: 'sample' }, select: () => [{ role: 'reviewer', is_active: true }] });
  await c.loadConsoleRole();
  assert.equal(c.isOpsReviewer(), false);
  assert.equal(c.selects.length, 0);
  assert.equal(c.sendFromLabel(), 'Send');
});

test('a sign-out while the role is being read leaves no reviewer powers behind', async () => {
  let release; const gate = new Promise((ok) => { release = ok; });
  const c = load({ select: () => gate.then(() => [{ role: 'reviewer', is_active: true }]) });
  const p = c.loadConsoleRole();
  c.setSession(null);
  release(); await p;
  assert.equal(c.isOpsReviewer(), false);
});

test('"Send from" shows the signed-in user\'s own address', () => {
  assert.equal(load({ select: () => [] }).sendFromLabel(), 'Send from person@example.org');
  assert.equal(load({ session: { email: '', token: 't' }, select: () => [] }).sendFromLabel(), 'Send');
});
