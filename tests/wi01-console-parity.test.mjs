/* Run with: npm test
   WI 01 "Apply Taranis Hard Criteria" and the console's rescore() read the same row the same way (13 Nov 2026):
   long/short (text, hedge fund intention quote, tags, the newest-intention marker, a "not long/short" check),
   Technology (text, profile quote, a person's choice), Space, the "no matching strategy" marker, hf_evidence and the
   hire cap. Each case is checked on both. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const grab = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
const ctx = { Intl, el: () => ({}), htmlToText: (s) => String(s || ''), cleanText: String, session: null };
vm.createContext(ctx);
vm.runInContext([grab('const jsonArr', '\n};') + '\n};', grab('function scoreText', '\n}') + '\n}', grab('const KNOWN_MANAGERS', '\n'),
  grab('const REGION_NAMES', '// WI\'s tags and types as words'), grab('const MATCH_CRITERIA', 'function ensureMatchCss'),
  'this.rescore = rescore;'].join('\n'), ctx);
const code = readFileSync(new URL('../n8n/wi01-apply-hard-criteria.js', import.meta.url), 'utf8');
const wi01 = (m) => new Function('$json', code)(Object.assign({}, m, { strategies: JSON.stringify(m.strategies || []), asset_classes: JSON.stringify(m.asset_classes || []) })).json;
const norm = (b) => (b === 'strong_tech' || b === 'strong') ? 'strong' : b;
// WI 01 end to end: Apply Taranis Hard Criteria, then Build Mandate SQL; the verdict and score read from the SQL.
const build = readFileSync(new URL('../n8n/wi01-build-mandate-sql.js', import.meta.url), 'utf8');
const verdictOf = (sql) => { const m = /'(matched|uncertain|low|needs_data|rejected)',\s*(NULL|[\d.]+),\s*(?:NULL|true|false),\s*(?:NULL|'(?:[^']|'')*'),\s*(?:NULL|NOW\(\)),\s*(?:NULL|true|false),\s*(?:NULL|'(?:[^']|'')*'),\s*(?:NULL|'[^']*')\)/.exec(sql); return m ? [m[1], m[2] === 'NULL' ? null : Number(m[2])] : null; };
const wiVerdict = (m) => { const w = wi01(m); return verdictOf(new Function('$json', build)(Object.assign({ record_key: 'k' }, w)).json._query); };
const both = (m) => { const c = ctx.rescore(m); return [[c.q, c.s === null ? null : Number(c.s)], wiVerdict(m)]; };

const base = { investor_name: 'Some Pension', investor_type: 'Public D.B.', investor_country: 'US', asset_classes: ['Hedge Funds'],
  intention_summary: 'Plans new hedge fund commitments.', source_links: [{ label: 'View investor', url: '' }], evidence: { wi_investor_id: '1' } };
const cases = {
  'long menu tag': { strategies: ['macro', 'credit', 'cta', 'relative value', 'long/short equity'] },
  'long menu tag, contradicted': { strategies: ['macro', 'credit', 'cta', 'relative value', 'long/short equity'], evidence: { wi_investor_id: '1', newest_intention_criteria: { long_short: false } } },
  'equity quote': { asset_classes: ['Hedge Funds', 'Equity'], evidence: { wi_investor_id: '1', equity_long_short: '"Strategies include equity, macro" (hedge fund intention)' } },
  'checked not long/short': { strategies: ['equity'], evidence: { wi_investor_id: '1', equity_not_long_short: 'long-only' } },
  'person says no Tech': { strategies: ['long/short equity'], intention_summary: 'Wants software managers.', is_tech_investor: false, tech_signal: 'Set by a person: x' },
  'profile Tech quote': { strategies: ['long/short equity'], is_tech_investor: true, tech_signal: 'With Intelligence profile (Grok): "AI."' },
  'no matching strategy marker': { evidence: { wi_investor_id: '1', no_matching_strategy: 'Checked' } },
  'not a hedge fund investor': { strategies: ['long/short equity'], hf_evidence: 'no' },
  'hire, tags only': { investor_tag: 'People', investor_type: 'Endowment', strategies: ['equity', 'long/short equity'], is_tech_investor: true, tech_signal: 'With Intelligence profile (Grok): "AI."' },
  'hire, profile quotes': { investor_tag: 'People', investor_type: 'Endowment', strategies: ['equity', 'long/short equity'], is_tech_investor: true, tech_signal: 'With Intelligence profile (Grok): "AI."',
    evidence: { wi_investor_id: '1', equity_long_short: '"equity hedge" (hedge fund intention)' } },
  'quantitative analysis': { intention_summary: 'The first step is quantitative analysis of the manager; plans hedge fund commitments.' },
  '130/30 equity': { intention_summary: 'Hedge funds: seeks 130/30 equity funds.' },
  'profile Space': { is_space: true }
};
for (const [name, c] of Object.entries(cases)) {
  test('console and WI 01 agree: ' + name, () => { const [a, b] = both(Object.assign({}, base, c)); assert.deepEqual(b, a); });
}

// The additive score (2 Dec 2026): each case scored by the console and by WI 01 end to end, against the table.
const LS = { strategies: ['long/short equity'] }, TECH = { is_tech_investor: true, tech_signal: 'With Intelligence profile (Grok): "AI."' };
const SPACE = { is_space: true }, EM = { open_to_emerging_managers: true };
const additive = {
  'L only': [[LS], 'uncertain', 0.40],
  'T only': [[TECH], 'uncertain', 0.45],
  'S+E': [[SPACE, EM], 'low', 0.15],
  'E only': [[EM], 'low', 0.10],
  'S only': [[SPACE], 'low', 0.05],
  'L+T': [[LS, TECH], 'matched', 0.85],
  'L+T+S': [[LS, TECH, SPACE], 'matched', 0.90],
  'L+T+E': [[LS, TECH, EM], 'matched', 0.95],
  'all four': [[LS, TECH, SPACE, EM], 'matched', 1.00],
  'T+E+S': [[TECH, SPACE, EM], 'uncertain', 0.60],
  'L+E+S': [[LS, SPACE, EM], 'uncertain', 0.55],
  'strategy mismatch + T + E': [[{ strategies: ['CTA', 'Global Macro'] }, TECH, EM], 'uncertain', 0.55],
  'strategy mismatch only': [[{ strategies: ['CTA', 'Global Macro'] }], 'low', 0],
  'strategy mismatch + S': [[{ strategies: ['CTA'] }, SPACE], 'low', 0.05],
  'equity tag only (beside other asset classes) + T': [[{ asset_classes: ['Hedge Funds', 'Equity', 'Fixed Income'], strategies: ['equity'] }, TECH], 'matched', 0.85],
  'equity tag only (beside other asset classes)': [[{ asset_classes: ['Hedge Funds', 'Equity', 'Fixed Income'], strategies: ['equity'] }], 'uncertain', 0.40],
  'equity tag + E (tag counts in full)': [[{ asset_classes: ['Hedge Funds', 'Equity', 'Fixed Income'], strategies: ['equity'] }, EM], 'uncertain', 0.50],
  'equity tag + T + E + S': [[{ asset_classes: ['Hedge Funds', 'Equity', 'Fixed Income'], strategies: ['equity'] }, TECH, EM, SPACE], 'matched', 1.00],
  'equity tag + mismatch strategies': [[{ asset_classes: ['Hedge Funds', 'Equity', 'Fixed Income'], strategies: ['equity', 'CTA', 'Global Macro'] }], 'uncertain', 0.40],
  'alert-text tech + L': [[LS, { intention_summary: 'Plans new hedge fund commitments to technology-focused managers.' }], 'matched', 0.85],
  'alert-text tech only': [[{ intention_summary: 'Plans new hedge fund commitments to technology-focused managers.' }], 'uncertain', 0.45],
  'equity hedge in the profile + T': [[TECH, { evidence: { wi_investor_id: '1', wi_summary: 'Allocates to equity hedge and event driven funds.' } }], 'matched', 0.85],
  'no signals': [[{}], 'needs_data', null],
  'hf unconfirmed at 0.85': [[LS, TECH, { hf_evidence: 'unconfirmed' }], 'matched', 0.85],
  'assets without hedge funds, hf confirmed (audited record)': [[{ asset_classes: ['Private Equity', 'Fixed Income'], intention_summary: 'Asset allocation review.', hf_evidence: 'confirmed' }], 'needs_data', null],
  'assets without hedge funds, hf confirmed, L+T': [[LS, TECH, { asset_classes: ['Private Equity', 'Fixed Income'], intention_summary: 'Asset allocation review.', hf_evidence: 'confirmed' }], 'matched', 0.85],
  'assets without hedge funds, nothing qualifies': [[LS, TECH, { asset_classes: ['Private Equity', 'Fixed Income'], intention_summary: 'Asset allocation review.', hf_evidence: 'unconfirmed' }], 'rejected', 0]
};
for (const [name, [parts, q, s]] of Object.entries(additive)) {
  test('additive score, console and WI 01 agree: ' + name, () => {
    const [a, b] = both(Object.assign({}, base, ...parts));
    assert.deepEqual(a, [q, s], 'console');
    assert.deepEqual(b, [q, s], 'WI 01');
  });
}

test('a new alert for an enriched investor inherits its stored evidence and gets the card verdict (13 Nov 2026)', () => {
  // Wyoming-like: the alert itself says nothing about long/short or technology.
  const alert = Object.assign({}, base, { asset_classes: ['Hedge Funds', 'Equity'], intention_summary: 'Wyoming Retirement System names a new deputy CIO.', investor_tag: 'Intentions' });
  const stored = { inherit_from_id: 1375,
    inherit_evidence: { equity_long_short: '"commitments to event driven and equity hedge funds" (hedge fund intention, 2026-05-12)' },
    inherit_is_tech: true, inherit_tech_signal: 'With Intelligence profile (Grok): "Primary themes include artificial intelligence."' };
  const bare = wi01(alert);
  assert.notEqual(norm(bare.score_band), 'strong');                       // without inheritance: scored lower
  const w = wi01(Object.assign({}, alert, { _inherit: stored }));
  assert.equal(w.score_band, 'strong_tech'); assert.equal(w.hard_status, 'pass');
  assert.deepEqual(w._inherited, ['evidence.equity_long_short', 'is_tech_investor']);
  // the console, re-scoring the row as stored, gives the same verdict
  const row = Object.assign({}, alert, { evidence: w.evidence, is_tech_investor: w.is_tech_investor, tech_signal: w.tech_signal });
  assert.equal(ctx.rescore(row).q, 'matched');
  // never over the alert's own value: a person's "no" on the new row stays
  const own = wi01(Object.assign({}, alert, { is_tech_investor: false, tech_signal: 'Set by a person: x', _inherit: stored }));
  assert.equal(own.is_tech_investor, false); assert.ok(!own._inherited.includes('is_tech_investor'));
});

test('wired as in n8n: the input is the Load Investor Evidence row and the alert comes from Key Fields Present? (17 Nov 2026)', () => {
  const alert = Object.assign({}, base, { asset_classes: JSON.stringify(['Hedge Funds', 'Equity']), strategies: JSON.stringify([]),
    intention_summary: 'Wyoming Retirement System names a new deputy CIO.', investor_tag: 'Intentions' });
  const run = (dbRow) => new Function('$json', '$', code)(dbRow, (n) => { assert.equal(n, 'Key Fields Present?'); return { item: { json: alert } }; }).json;
  const stored = { inherit_from_id: 1375,
    inherit_evidence: { equity_long_short: '"commitments to event driven and equity hedge funds" (hedge fund intention, 2026-05-12)' },
    inherit_is_tech: true, inherit_tech_signal: 'With Intelligence profile (Grok): "Primary themes include artificial intelligence."',
    inherit_is_space: null, inherit_space_signal: null, inherit_hf_evidence: null };
  const w = run(stored);
  assert.equal(w.investor_name, 'Some Pension'); assert.ok(!('inherit_from_id' in w));
  assert.equal(w.score_band, 'strong_tech'); assert.equal(w._inherited_from, 1375);
  // nothing stored for this investor: a row of nulls, the alert is scored on its own, nothing inherited
  const none = run({ inherit_from_id: null, inherit_evidence: null, inherit_is_tech: null, inherit_tech_signal: null,
    inherit_is_space: null, inherit_space_signal: null, inherit_hf_evidence: null });
  assert.equal(none.investor_name, 'Some Pension'); assert.equal(none._inherited, undefined);
  assert.equal(none.score_band, wi01(Object.assign({}, base, { asset_classes: ['Hedge Funds', 'Equity'], strategies: [],
    intention_summary: 'Wyoming Retirement System names a new deputy CIO.', investor_tag: 'Intentions' })).score_band);
});

// 4 Dec 2026: representative cases, each on both the console and WI 01 end to end, with the expected verdict.
const CB = { is_tech_investor: true, tech_signal: 'With Intelligence profile (Central Bot): "Defense and Space, Security, Artificial Intelligence, Energy Generation"' };
const link = (label, inv) => ({ source_links: [{ label, url: '' }].concat(inv ? [{ label: 'View investor', url: '' }] : []) });
const expected = {
  'Central Bot profile quote + long/short': [[LS, CB], 'matched', 0.85],
  'Central Bot profile quote alone': [[CB], 'uncertain', 0.45],
  'equity tag counts as long/short': [[{ strategies: ['equity'] }], 'uncertain', 0.40],
  'explicit long-only (checked)': [[{ strategies: ['equity'], evidence: { wi_investor_id: '1', equity_not_long_short: 'long-only' } }], null, null],
  'manager news by headline': [[{ evidence: {}, investor_type: null, intention_summary: '', ...link('Acme Capital launches new macro fund', false) }], 'rejected', 0],
  'allocator evaluating new HF hires': [[{ evidence: {}, investor_type: null, intention_summary: 'System looking for opportunities to increase returns with up to two hires possible', ...link('Sacramento evaluating new HF hires next year', false) }], 'needs_data', null],
  'hedge fund evidence: not an allocator': [[LS, TECH, { hf_evidence: 'not_allocator' }], 'rejected', 0],
  'hedge fund evidence: confirmed match': [[LS, TECH, { hf_evidence: 'confirmed' }], 'matched', 0.85],
  'no data': [[{ intention_summary: 'Plans new hedge fund commitments.' }], 'needs_data', null]
};
for (const [name, [parts, q, s]] of Object.entries(expected)) {
  test('representative case, console = WI 01' + (q ? ' = ' + q : '') + ': ' + name, () => {
    const [c, w] = both(Object.assign({}, base, ...parts));
    assert.deepEqual(w, c);
    if (q) assert.deepEqual(c, [q, s]);
    if (name.startsWith('explicit long-only')) assert.notEqual(c[0], 'matched');
  });
}
