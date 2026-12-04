/* Run with: npm test
   Low fit (CTA / macro / market-neutral) only when the mandate itself is about
   that strategy, not because the word sits in the investor's whole With
   Intelligence strategy list; underscore tags such as equity_long_short read
   as long/short (9 Nov 2026). Rows are stored rows, trimmed. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const grab = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
const ctx = { Intl, el: () => ({}), htmlToText: (s) => String(s || ''), cleanText: String, session: null };
vm.createContext(ctx);
vm.runInContext([
  grab('const jsonArr', '\n};') + '\n};',
  grab('function scoreText', '\n}') + '\n}',
  grab('const KNOWN_MANAGERS', '\n'),
  grab('const REGION_NAMES', '// WI\'s tags and types as words'),
  grab('const MATCH_CRITERIA', 'function ensureMatchCss'),
  'this.rescore = rescore; this.verdictReason = verdictReason; this.lsTier = lsTier;'
].join('\n'), ctx);

const base = { investor_country: 'US', investor_tag: null, asset_classes: ['Hedge Funds'], hf_evidence: 'confirmed',
  open_to_emerging_managers: true, evidence: { wi_investor_id: '1' } };

// 776 Illinois SURS: an investor export whose ten-tag menu includes macro and cta.
const SURS = { ...base, id: 776, investor_type: 'Pension Fund', alert_type: 'Investor export',
  intention_summary: 'The State Universities Retirement System of Illinois (SURS) is a US-based public defined benefit retirement savings plan.',
  strategies: ['other', 'relative_value', 'multi_strategy', 'credit', 'macro', 'cta', 'long_volatility', 'tail_risk', 'alternative_risk_premia', 'commodities'] };
// 1353 NYC Fire: the menu also lists equity_long_short.
const NYCF = { ...base, id: 1353, investor_type: 'Pension Fund', hf_evidence: 'unconfirmed',
  intention_summary: 'The New York City Fire Retirement System defined benefit pension fund.',
  strategies: ['macro', 'equity', 'credit', 'event_driven', 'other', 'cta', 'multi_strategy', 'relative_value', 'em_macro',
    'equity_long_short', 'merger_arbitrage', 'equity_market-neutral', 'long_bias_equity', 'alternative_markets_cta', 'commodities'] };

test('a CTA or macro tag in a long strategy menu does not make the row low fit', () => {
  const r = ctx.rescore(SURS);
  // 2 Dec 2026: no L; only the emerging-manager signal (0.10), so Low fit on that signal, not as a mismatch.
  assert.equal(r.band, 'low'); assert.equal(r.s, 0.1);
});

test('equity_long_short reads as long/short', () => {
  const r = ctx.rescore(NYCF);
  assert.equal(r.band, 'strong');
  assert.equal(r.q, 'uncertain');           // long/short without technology waits for a decision
  assert.equal(r.s, 0.5);                   // L+E (2 Dec 2026 additive)
  // long/short alone waits for a decision.
  const one = ctx.rescore({ ...base, investor_type: 'Insurance', strategies: ['equity_long_short'] });
  assert.equal(one.q, 'uncertain');
  assert.ok(one.s < 0.85);
  // Technology from the alert text counts in full (2 Dec 2026): no low match, no cap.
  const textOnly = ctx.rescore({ ...base, investor_type: 'Insurance', strategies: ['equity_long_short'], intention_summary: 'Wants technology managers.' });
  assert.equal(textOnly.q, 'matched');
  assert.equal(textOnly.low, false);
  assert.ok(textOnly.s >= 0.85);
  const both = ctx.rescore({ ...base, investor_type: 'Insurance', strategies: ['equity_long_short'], is_tech_investor: true,
    tech_signal: 'With Intelligence profile (Grok): "Favours technology-focused long/short managers."' });
  assert.equal(both.q, 'matched');
  assert.ok(both.s >= 0.85);
  const person = ctx.rescore({ ...base, investor_type: 'Insurance', strategies: ['equity_long_short'], is_tech_investor: true,
    tech_signal: 'Set by a person: someone, 2026-11-11' });
  assert.equal(person.q, 'matched');
});

test('a mandate that is itself about macro or CTA is still low fit', () => {
  const said = ctx.rescore({ ...SURS, intention_summary: 'Searching for a global macro manager for a $50m mandate.' });
  assert.equal(said.q, 'low');
  assert.match(ctx.verdictReason({ ...SURS, intention_summary: 'Searching for a global macro manager.', new_qualification: 'low', new_fit_score: 0.25 }),
    /Only global macro stated/);
  const shortList = ctx.rescore({ ...SURS, intention_summary: 'Mandate has been added.', strategies: ['CTA', 'Trend-Following'] });
  assert.equal(shortList.q, 'low');
});

test('checked, no matching strategy: short hedge-fund strategy list with no long/short, tech or space is Low fit (13 Nov 2026)', () => {
  const mh = { ...base, investor_type: 'Corporate D.B.', asset_classes: ['Public Markets', 'Hedge Funds'], strategies: ['Macro', 'Convertible Bonds', 'Commodities'] };
  assert.equal(ctx.rescore(mh).q, 'low');
  const marked = { ...base, asset_classes: ['Hedge Funds'], strategies: ['Coinvestment'], evidence: { no_matching_strategy: 'Checked 13 Nov 2026' } };
  assert.equal(ctx.rescore(marked).q, 'low');
  const none = { ...base, asset_classes: ['Hedge Funds', 'Private Equity'], strategies: ['Corporate Bonds', 'Growth Capital'] };
  assert.equal(ctx.rescore({ ...none, open_to_emerging_managers: null }).q, 'needs_data');
});

test('a long/short tag in a long strategy list counts unless the newest hedge fund intention contradicts it (13 Nov 2026)', () => {
  const menu = { ...base, asset_classes: ['Hedge Funds', 'Private Equity', 'Equity'], strategies: ['macro', 'event_driven', 'credit', 'relative_value', 'long/short equity'],
    intention_summary: 'Plans new hedge fund commitments.', is_tech_investor: true, tech_signal: 'With Intelligence profile (Grok): "Prioritizes technology."' };
  assert.equal(ctx.rescore(menu).q, 'matched');
  // the newest hedge fund intention names other strategies only: the menu tag does not count
  const contradicted = { ...menu, evidence: { wi_investor_id: '1', newest_intention_criteria: { long_short: false, at: '2026-11-13' } } };
  assert.notEqual(ctx.rescore(contradicted).q, 'matched');
});

test('"quantitative analysis" in a due-diligence process is not quant (13 Nov 2026)', () => {
  const dd = { ...base, investor_type: 'Asset Manager', intention_summary: 'The first step is focused on quantitative analysis of the manager.' };
  assert.notEqual(ctx.rescore(dd).band.indexOf('strong'), 0);
  assert.equal(ctx.rescore({ ...dd, intention_summary: 'Favors quantitative strategies.' }).band, 'strong');
});

test('a People alert is scored on its evidence, with no flat hire cap (17 Nov 2026)', () => {
  const hire = { ...base, investor_tag: 'People', investor_type: 'Endowment', strategies: ['equity', 'long/short equity'],
    is_tech_investor: true, tech_signal: 'With Intelligence profile (Grok): "The investor\'s investment theme over the next 12-18 months is artificial intelligence."' };
  const r = ctx.rescore(hire);
  assert.equal(r.q, 'matched'); assert.equal(r.s, 0.95);              // L+T+E
  const noTech = ctx.rescore({ ...hire, is_tech_investor: null, tech_signal: null });
  assert.equal(noTech.q, 'uncertain'); assert.equal(noTech.s, 0.5);    // L+E
});

test('the 2 Dec 2026 additive score', () => {
  const L = { strategies: ['long/short equity'] }, T = { is_tech_investor: true, tech_signal: 'With Intelligence profile (Grok): "AI."' };
  const S = { is_space: true }, noE = { open_to_emerging_managers: null }, E = { open_to_emerging_managers: true };
  const sc = (...parts) => ctx.rescore(Object.assign({}, base, ...parts)).s;
  assert.equal(sc(L, noE), 0.40); assert.equal(sc(L, E), 0.50); assert.equal(sc(L, S, noE), 0.45); assert.equal(sc(L, S, E), 0.55);
  assert.equal(sc(L, T, noE), 0.85); assert.equal(sc(L, T, E), 0.95); assert.equal(sc(L, T, S, noE), 0.90); assert.equal(sc(L, T, S, E), 1);
  assert.equal(sc(T, noE), 0.45); assert.equal(sc(T, E), 0.55); assert.equal(sc(T, S, noE), 0.50); assert.equal(sc(T, S, E), 0.60);
  assert.equal(sc(S, noE), 0.05); assert.equal(sc(S, E), 0.15); assert.equal(sc(E), 0.10);
  assert.equal(ctx.rescore(Object.assign({}, base, S, noE)).q, 'low');
  assert.equal(ctx.rescore(Object.assign({}, base, L, T, noE)).q, 'matched');
  assert.equal(ctx.rescore(Object.assign({}, base, L, S, E)).q, 'uncertain');
});

test('long/short evidence ranks: long/short equity, then equity hedge, then plain equity (13 Nov 2026)', () => {
  const hf = { ...base, asset_classes: ['Hedge Funds'] };
  assert.equal(ctx.lsTier({ ...hf, intention_summary: 'Seeks equity long/short managers.' }), 1);
  assert.equal(ctx.lsTier({ ...hf, evidence: { wi_investor_id: '1', equity_long_short: '"commitments to event driven and equity hedge funds" (hedge fund intention, 2026-05-12)' } }), 2);
  assert.equal(ctx.lsTier({ ...hf, evidence: { wi_investor_id: '1', equity_long_short: '"Strategies include relative value, equity, macro" (hedge fund intention, 2025-12-23)' } }), 3);
  assert.equal(ctx.lsTier({ ...hf, strategies: ['equity'] }), 3);
  assert.equal(ctx.lsTier({ ...hf, strategies: ['macro', 'credit', 'cta', 'relative value', 'long/short equity'] }), 2);  // menu tag: one step lower
  assert.equal(ctx.lsTier({ ...hf, intention_summary: 'Wants 130/30 equity and long-only equity funds.', strategies: [] }), 4);
});
