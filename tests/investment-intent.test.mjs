// 4 Dec 2026: the investment-intention classifier (intentOf / intentRank) that ranks cards inside a criteria group
// and fills the card's "Primary strategy / Primary themes / Technology focus" line. Display and order only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const grab = (a, b) => { const i = src.indexOf(a); if (i < 0) throw new Error('missing ' + a); return src.slice(i, src.indexOf(b, i)); };
const ctx = { Intl, el: () => ({}), htmlToText: (s) => String(s || ''), cleanText: String, session: null, DEMO: true };
vm.createContext(ctx);
vm.runInContext([
  grab('const jsonArr', '\n};') + '\n};', grab('function scoreText', '\n}') + '\n}', grab('const KNOWN_MANAGERS', '\n'),
  grab('const REGION_NAMES', '// WI\'s tags and types as words'), grab('const TARANIS_CRITERIA', '/* Whether the allocator'),
  grab('function taranisScorecard', 'const MARK'), grab('const MATCH_CRITERIA', 'function ensureMatchCss'),
  'this.intentOf = intentOf; this.intentRank = intentRank; this.rescore = rescore;'
].join('\n'), ctx);
const io = (m) => ctx.intentOf({ evidence: {}, ...m });

test('Long/Short Equity stated as what the mandate seeks is primary', () => {
  const r = io({ intention_summary: 'Seeking long/short equity managers with a technology focus.' });
  assert.equal(r.ls.level, 'primary');
  assert.equal(r.ls.src, 'the intention');
});

test('Long/Short Equity as "other opportunities ... considered" is secondary, never primary', () => {
  const r = io({ intention_summary: 'Eyeing market-neutral hedge funds. Other opportunities such as long/short equity and global macro strategies are considered' });
  assert.equal(r.ls.level, 'secondary');
});

test('strategy tags: one of a few is primary; one of a long menu is secondary', () => {
  assert.equal(io({ strategies: ['equity_long_short'] }).ls.level, 'primary');
  assert.equal(io({ strategies: ['equity_long_short', 'macro', 'credit', 'event_driven', 'multi_strategy'] }).ls.level, 'secondary');
});

test('AI and FinTech on a "primary investment themes" line are primary themes', () => {
  const r = io({ evidence: { wi_themes_line: 'Primary investment themes over the next 12-18 months include energy transition, artificial intelligence and financial technology' } });
  assert.equal(r.ai.level, 'primary');
  assert.equal(r.fin.level, 'primary');
});

test('an incidental mention of AI (operational use, a redemption) is not a primary theme', () => {
  assert.equal(io({ intention_summary: 'The pension is using AI to screen managers. Seeking credit funds.' }).ai.level, 'incidental');
  assert.equal(io({ intention_summary: 'Redeemed from an AI-themed fund last year.' }).ai.level, 'incidental');
  assert.equal(io({ intention_summary: 'Uses AI-driven tools in its reporting.' }).ai.level, 'none');
  // "ai" inside other words never counts.
  assert.equal(io({ intention_summary: 'Seeking managers in Dubai and Shanghai.' }).ai.level, 'none');
});

test('restrictive wording is a restriction, not an interest (Albacore): it ranks 0 and never counts as AI interest', () => {
  const albacore = io({ intention_summary: 'Interested in FoHFs. • Avoids excessive sector concentration, particularly in IT and AI, and instead looks for exposure to durable areas such as healthcare, essential software, and technologies that are likely to remain relevant.' });
  assert.equal(albacore.ai.level, 'restricted');
  assert.match(albacore.ai.quote, /^Avoids excessive sector concentration, particularly in IT and AI/);
  assert.equal(io({ intention_summary: 'Underweight artificial intelligence after a strong run.' }).ai.level, 'restricted');
  assert.equal(io({ intention_summary: 'Not interested in fintech managers.' }).fin.level, 'restricted');
  // A positive statement elsewhere still wins: the restriction never hides a stated interest.
  assert.equal(io({ intention_summary: 'Avoids concentration in AI. Seeking artificial intelligence managers with a long record.' }).ai.level, 'primary');
  // A restriction about something else does not touch the theme.
  assert.equal(io({ intention_summary: 'Seeking AI managers; avoids crypto.' }).ai.level, 'primary');
  // Conditional restriction: it is not a rejection; nothing here changes the score (tested in scoring-completion).
  assert.equal(albacore.rank, 0);
});

test('an older stored intention counts as secondary at most', () => {
  const r = io({ evidence: { wi_intentions: [{ note: 'Seeking artificial intelligence managers.' }] } });
  assert.equal(r.ai.level, 'secondary');
});

test('industry tags and the profile summary never create an intention', () => {
  const r = io({ evidence: { wi_industries: ['Technology', 'Financial Technology', 'Artificial Intelligence'],
    wi_summary: 'Primary investment themes include artificial intelligence and fintech. Seeking long/short equity.' } });
  assert.deepEqual([r.ls.level, r.ai.level, r.fin.level, r.tech.level], ['none', 'none', 'none', 'none']);
  assert.equal(r.rank, 0);
});

test('technology focus: a stated interest is primary, a themes line secondary, alert text incidental', () => {
  assert.equal(io({ is_tech_investor: true, tech_signal: 'Set by a person: x' }).tech.level, 'primary');
  assert.equal(io({ intention_summary: 'Looking for technology-focused hedge fund managers.' }).tech.level, 'incidental');
});

test('rank: primary L/S outranks any mix of primary AI + FinTech + technology; secondary counts a quarter', () => {
  const ls = io({ strategies: ['equity_long_short'] }).rank;
  const mix = io({ intention_summary: 'Seeking artificial intelligence and fintech managers.', is_tech_investor: true, tech_signal: 'Set by a person: x' }).rank;
  assert.equal(ls, 8);
  assert.equal(mix, 7);
  assert.ok(ls > mix);
  assert.equal(io({ intention_summary: 'Other opportunities such as long/short equity are considered.' }).rank, 2);
});

test('missing or empty intention data ranks 0 and does not throw', () => {
  assert.equal(io({}).rank, 0);
  assert.equal(ctx.intentRank(null), 0);
  assert.equal(io({ intention_summary: null, requirements_raw: '', strategies: null }).rank, 0);
});

test('the classifier never changes the score or the verdict', () => {
  const m = { investor_tag: 'Intentions', investor_type: 'Pension Fund', hf_evidence: 'confirmed', asset_classes: ['Hedge Funds'],
    evidence: { wi_themes_line: 'Primary investment themes include artificial intelligence' }, intention_summary: 'Seeking credit managers.' };
  const before = JSON.stringify(ctx.rescore(m));
  ctx.intentOf(m);
  assert.equal(JSON.stringify(ctx.rescore(m)), before);
});
