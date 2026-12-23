/* Run with: npm test
   23 Dec 2026 (research review, approved in chat): two rule changes, the same in the console's rescore() and WI 01.
   1. The "citadel" name rule does not catch Citadel Multi-Strategy / Citadel Investment Services (a South African fund of
      hedge funds, not Citadel LLC). Citadel LLC's own items stay rejected.
   2. A headline with a hire/taps/names word is not manager news when WI filed the item under Intentions; People items keep
      the rule. Invented headlines. */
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


const raises = (m) => /raises capital/.test(String(wi01(m).hard_fail_reasons || ''));
const mgrNews = (m) => /manager news/.test(String(wi01(m).hard_fail_reasons || ''));

test('Citadel Multi-Strategy (South Africa) is not caught by the Citadel name rule; Citadel LLC still is', () => {
  const za = { investor_name: 'Citadel Multi-Strategy', investor_type: 'Fund of Funds', investor_country: 'ZA', asset_classes: ['Hedge Funds'],
    strategies: ['Multi-strategy'], source_links: [{ label: 'View investor', url: '' }], evidence: { wi_investor_id: '1' } };
  assert.notEqual(ctx.rescore(za).q, 'rejected', 'console');
  assert.equal(raises(za), false, 'WI 01');
  assert.notEqual(ctx.rescore(Object.assign({}, za, { investor_name: 'Citadel Investment Services' })).q, 'rejected');
  for (const name of ['Citadel', 'Citadel Advisors', 'Citadel multi', 'Citadel senior macro PM']) {
    const m = Object.assign({}, za, { investor_name: name });
    assert.equal(ctx.rescore(m).q, 'rejected', 'console: ' + name);
    assert.equal(raises(m), true, 'WI 01: ' + name);
  }
});

test('a hire/names headline is manager news under People, not under Intentions', () => {
  const item = (tag) => ({ investor_name: 'Some County Pension', investor_tag: tag, investor_country: 'US', asset_classes: ['Hedge Funds'],
    source_links: [{ label: 'Some County Pension names two hedge fund finalists', url: '' }], intention_summary: 'Some County Pension names two hedge fund finalists' });
  assert.notEqual(ctx.rescore(item('Intentions')).q, 'rejected', 'console, Intentions');
  assert.equal(mgrNews(item('Intentions')), false, 'WI 01, Intentions');
  assert.equal(ctx.rescore(item('People')).q, 'rejected', 'console, People');
  assert.equal(mgrNews(item('People')), true, 'WI 01, People');
});
