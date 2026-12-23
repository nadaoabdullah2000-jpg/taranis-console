/* Run with: npm test
   Private match rules (v44). Entries of the console's matching rules that name non-public firms are no longer in
   app.js: they come from the private table console_match_rules after sign-in, kept in memory only. These tests show
   that matching with the entries supplied from the table is exactly the matching of one rule holding every entry (the
   v43 form), and that a missing table degrades safely. Every firm name here is invented. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const from = src.indexOf('/* ---- full legal names ---- */');
const to = src.indexOf('\nfunction investorLabel', from);
assert.ok(from > 0 && to > from, 'the rule block is found');
const block = src.slice(from, to);

// Rows as the table returns them (invented firms).
const ROWS = [
  { rule_set: 'known_manager', match_kind: 'regex_alt', pattern: 'quorvane capital', value: null, used_by: ['console', 'wi01:apply-hard-criteria'], active: true },
  { rule_set: 'known_manager', match_kind: 'regex_alt', pattern: 'zet ?88', value: null, used_by: ['console'], active: true },
  { rule_set: 'known_manager', match_kind: 'regex_alt', pattern: 'brixley fund', value: null, used_by: ['console'], active: true },
  { rule_set: 'legal_name', match_kind: 'exact_key', pattern: 'velmora', value: 'Velmora Charitable Trust', used_by: ['console'], active: true },
  { rule_set: 'legal_name', match_kind: 'exact_key', pattern: 'qx pension', value: 'Qx Industrial Pension Trust', used_by: ['console'], active: true }
];
// Rows the console must ignore: another consumer only, inactive, malformed.
const OTHER = [
  { rule_set: 'legal_name', match_kind: 'exact_key', pattern: 'drelby', value: 'Drelby County Retirement Board', used_by: ['wi01:normalize-record-key'], active: true },
  { rule_set: 'known_manager', match_kind: 'regex_alt', pattern: 'old kestrel', value: null, used_by: ['console'], active: false },
  { rule_set: 'known_manager', match_kind: 'regex_alt', pattern: 'broken(', value: null, used_by: ['console'], active: true }
];

function load({ demo = false, session = { email: 'person@example.org', token: 't' }, select } = {}) {
  const ctx = { DEMO: demo, session, toasts: [], selects: [], stored: [] };
  ctx.toast = (m, bad) => ctx.toasts.push([m, !!bad]);
  ctx.supaSelect = async (table, q) => { ctx.selects.push([table, q]); return select ? select() : ROWS; };
  ctx.document = { getElementById: () => null };
  ctx.el = () => ({ remove() {} });
  const bad = () => { throw new Error('the rules must not be stored in the browser'); };
  ctx.localStorage = { setItem: bad, getItem: () => null, removeItem() {} };
  ctx.sessionStorage = { setItem: bad, getItem: () => null, removeItem() {} };
  vm.createContext(ctx);
  vm.runInContext('var DEMO = this.DEMO, session = this.session; var CALC_CACHE = new WeakMap();\n' + block
    + '\nthis.api = { legalName, resolvedInvestor, KNOWN_MANAGERS, MATCH_RULES, loadMatchRules, clearMatchRules, matchRulesReady, applyMatchRules,'
    + ' setSession: (s) => { session = s; }, setDemo: (d) => { DEMO = d; }, calcCache: () => CALC_CACHE };', ctx);
  return ctx;
}

// The v43 form: one regex with every alternative in it, and one map with every key.
function v43Reference(api, rows) {
  const priv = rows.filter((r) => r.rule_set === 'known_manager').map((r) => r.pattern);
  const s = api.KNOWN_MANAGERS.base.source;
  const one = new RegExp(s.replace('(^|\\b)(', '(^|\\b)(' + priv.join('|') + '|'), 'i');
  const legalSrc = block.slice(block.indexOf('const LEGAL_NAMES = '), block.indexOf('};', block.indexOf('const LEGAL_NAMES = ')) + 2);
  const c = {}; vm.createContext(c); vm.runInContext(legalSrc + '\nthis.L = LEGAL_NAMES;', c);
  const map = Object.assign({}, c.L);
  for (const r of rows.filter((r) => r.rule_set === 'legal_name')) map[r.pattern] = r.value;
  const legal = (v) => { const t = String(v == null ? '' : v).trim(); return t ? (map[t.toLowerCase().replace(/[.,]/g, '')] || t) : t; };
  return { one, legal };
}

const NAMES = ['', 'Quorvane Capital', 'quorvane capital LLC', 'The Quorvane Capital Group', 'Quorvane Capitals', 'xQuorvane Capital',
  'Zet88', 'zet 88 partners', 'Zet  88', 'zet88x', 'Brixley Fund', 'Brixley Funds', 'brixley fund ii', 'Velmora', 'velmora.', 'VELMORA,',
  'Qx Pension', 'qx. pension', 'Qx Pension Fund', 'Citadel', 'KKR', 'bkkr', 'Two Sigma Investments', 'TRS', 'texas teachers', 'Calstrs',
  'Bridgewater Associates', 'Mirabaud', 'Drelby', 'Old Kestrel', 'Northfield Endowment', '  quorvane capital  ', 'Zet-88', 'zet 88'];

test('before the rules are read, the private entries do not match and matching is not ready', () => {
  const { api } = load();
  assert.equal(api.matchRulesReady(), false);
  assert.equal(api.KNOWN_MANAGERS.test('Quorvane Capital'), false);
  assert.equal(api.legalName('Velmora'), 'Velmora');
  assert.equal(api.KNOWN_MANAGERS.test('Citadel'), true, 'public entries always match');
});

test('with the rules from the table, matching equals the single v43-style rule on every name', async () => {
  const c = load({ select: () => ROWS.concat(OTHER) });
  const { api } = c;
  await api.loadMatchRules();
  assert.equal(api.MATCH_RULES.state, 'ok');
  assert.equal(api.matchRulesReady(), true);
  assert.deepEqual(c.selects.map((s) => s[0]), ['console_match_rules']);
  assert.match(c.selects[0][1], /active=is\.true/);
  const ref = v43Reference(api, ROWS);
  for (const n of NAMES) {
    assert.equal(api.KNOWN_MANAGERS.test(n), ref.one.test(n), 'manager: ' + JSON.stringify(n));
    assert.equal(api.legalName(n), ref.legal(n), 'legal name: ' + JSON.stringify(n));
  }
  for (const [inv, org] of [['Quorvane Capital', 'Northfield Endowment'], ['Velmora', 'Brixley Fund'], ['Zet 88', 'qx pension'], ['Citadel', 'Velmora']]) {
    const got = api.resolvedInvestor({ investor_name: inv, organization_name: org });
    const a = ref.legal(inv), b = ref.legal(org);
    const want = a && b && a !== b && ref.one.test(a) && !ref.one.test(b) ? { name: b, otherFirm: a, corrected: true } : { name: a || b, otherFirm: null, corrected: false };
    assert.deepEqual(JSON.parse(JSON.stringify(got)), want, inv + ' / ' + org);
  }
  // Rows for another consumer, inactive rows and a malformed pattern are left out, without an error.
  assert.equal(api.legalName('Drelby'), 'Drelby');
  assert.equal(api.KNOWN_MANAGERS.test('Old Kestrel'), false);
  assert.equal(api.MATCH_RULES.count, 5);
  assert.equal(c.toasts.length, 0);
});

test('random names: the split rule and the single rule agree', async () => {
  const { api } = load();
  await api.loadMatchRules();
  const ref = v43Reference(api, ROWS);
  const parts = ['quorvane', 'capital', 'zet', '88', 'zet88', 'brixley', 'fund', 'citadel', 'kkr', 'two', 'sigma', 'velmora', 'x', '-', ' ', '.', 'ii'];
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 3000; i++) {
    const n = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => parts[Math.floor(rnd() * parts.length)]).join(rnd() < 0.7 ? ' ' : '');
    const s = rnd() < 0.5 ? n : n.toUpperCase();
    assert.equal(api.KNOWN_MANAGERS.test(s), ref.one.test(s), JSON.stringify(s));
    assert.equal(api.legalName(s), ref.legal(s), JSON.stringify(s));
  }
});

test('a failed read: no crash, a clear message, matching marked degraded, only public entries match', async () => {
  for (const select of [() => { throw new Error('Database returned 401'); }, () => ({ message: 'not a list' })]) {
    const c = load({ select });
    await c.api.loadMatchRules();
    assert.equal(c.api.MATCH_RULES.state, 'failed');
    assert.equal(c.api.matchRulesReady(), false);
    assert.equal(c.toasts.length, 1);
    assert.match(c.toasts[0][0], /^Matching is degraded/);
    assert.equal(c.toasts[0][1], true);
    assert.equal(c.api.KNOWN_MANAGERS.test('Quorvane Capital'), false);
    assert.equal(c.api.KNOWN_MANAGERS.test('Citadel'), true);
  }
});

test('sign-out drops the rules; a sign-out during the read leaves nothing behind', async () => {
  const c = load();
  await c.api.loadMatchRules();
  c.api.clearMatchRules();
  assert.equal(c.api.KNOWN_MANAGERS.test('Quorvane Capital'), false);
  assert.equal(c.api.legalName('Velmora'), 'Velmora');
  assert.equal(c.api.matchRulesReady(), false);

  let release; const gate = new Promise((ok) => { release = ok; });
  const d = load({ select: () => gate.then(() => ROWS) });
  const p = d.api.loadMatchRules();
  d.api.setSession(null);
  release(); await p;
  assert.equal(d.api.KNOWN_MANAGERS.test('Quorvane Capital'), false);
});

test('loading the rules resets the calculated-verdict cache', async () => {
  const c = load();
  const before = c.api.calcCache();
  await c.api.loadMatchRules();
  assert.notEqual(c.api.calcCache(), before);
});

test('sample mode uses invented placeholder rules and never reads the table', async () => {
  const c = load({ demo: true, session: null });
  await c.api.loadMatchRules();
  assert.equal(c.selects.length, 0);
  assert.equal(c.api.matchRulesReady(), true);
  const demo = block.slice(block.indexOf('const DEMO_MATCH_RULES'), block.indexOf('];', block.indexOf('const DEMO_MATCH_RULES')));
  for (const p of [...demo.matchAll(/pattern: '([^']+)'/g)].map((m) => m[1])) assert.ok(c.api.KNOWN_MANAGERS.test(p) || c.api.legalName(p) !== p, p);
});

test('no private entry is written in the public rule block: it holds only public firms and invented placeholders', () => {
  // The two public structures keep their v44 shape; anything added to them must be a public institution.
  // 23 Dec 2026: "citadel" gained a lookahead of generic words (not Citadel Multi-Strategy / Investment Services, ZA).
  assert.match(block, /const KNOWN_MANAGERS = \{ base: \/\(\^\|\\b\)\(bridgewater\|citadel\(\?! multi-strategy\| investment services\)\|two sigma\|/);
  assert.doesNotMatch(src, /localStorage\.setItem\([^)]*MATCH_RULES/);
});

test('a verdict made by the rule is not stored while matching is degraded; a rejection is', async () => {
  const s = src.indexOf('async function supaPatch(');
  const fn = src.slice(s, src.indexOf('\n}\n', s) + 3);
  for (const [ready, patch, ok] of [
    [false, { new_qualification: 'matched', new_fit_score: 0.9 }, false],
    [false, { new_fit_score: 0.4 }, false],
    [false, { new_qualification: 'rejected', new_fit_score: 0 }, true],
    [false, { notes: 'x' }, true],
    [true, { new_qualification: 'matched', new_fit_score: 0.9 }, true]]) {
    const ctx = { CFG: { supabaseUrl: 'https://db.example.test', supabaseAnonKey: 'anon' }, session: { token: 't' }, calls: 0 };
    ctx.ensureToken = async () => {};
    ctx.fetch = async () => { ctx.calls++; return { ok: true, json: async () => [] }; };
    ctx.supaWhy = async () => 'err';
    ctx.matchRulesReady = () => ready;
    ctx.MATCH_DEGRADED_MSG = 'Matching is degraded: test';
    vm.createContext(ctx);
    vm.runInContext(fn + '\nthis.supaPatch = supaPatch;', ctx);
    let err = null; try { await ctx.supaPatch('wi_mandates', 'id=eq.1', patch); } catch (e) { err = e; }
    assert.equal(!err, ok, JSON.stringify(patch) + ' ready=' + ready);
    if (!ok) { assert.match(err.message, /^Not saved: Matching is degraded/); assert.equal(ctx.calls, 0); }
  }
});
