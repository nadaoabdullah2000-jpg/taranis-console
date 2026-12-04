/* Run with: npm test
   WI 01 "Build Mandate SQL": the verdict written to new_qualification (n8n/wi01-build-mandate-sql.js). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../n8n/wi01-build-mandate-sql.js', import.meta.url), 'utf8');
const q = (m) => new Function('$json', code)(Object.assign({ investor_name: 'X', record_key: 'k' }, m)).json._query;
// new_qualification and new_fit_score are the last two-but-two values of the insert: read them from the SQL.
const verdict = (sql) => { const m = /'(matched|uncertain|low|needs_data|rejected)',\s*(NULL|[\d.]+),\s*(?:NULL|true|false),\s*(?:NULL|'[^']*'),\s*(?:NULL|NOW\(\)),\s*(?:NULL|true|false),\s*(?:NULL|'(?:[^']|'')*'),\s*(?:NULL|'[^']*')\)/.exec(sql); return m ? [m[1], m[2]] : null; };

test('long/short without technology is a review (2 Dec 2026 additive: L+E 0.50, L+S+E 0.55)', () => {
  const v = verdict(q({ hard_status: 'uncertain', score_band: 'strong', sig_strong: true, sig_tech: false, in_market: true, open_to_emerging_managers: true }));
  assert.deepEqual(v, ['uncertain', '0.5']);
  const s = verdict(q({ hard_status: 'uncertain', score_band: 'strong_tech', sig_strong: true, sig_tech: false, sig_space: true, open_to_emerging_managers: true }));
  assert.deepEqual(s, ['uncertain', '0.55']);
});
test('long/short + space is not a match', () => {
  const v = verdict(q({ hard_status: 'uncertain', score_band: 'strong_tech', sig_strong: true, sig_tech: false, sig_space: true }));
  assert.equal(v[0], 'uncertain');
});
test('long/short + technology is a match', () => {
  const v = verdict(q({ hard_status: 'pass', score_band: 'strong_tech', sig_strong: true, sig_tech: true }));
  assert.deepEqual(v, ['matched', '0.85']);
});
test('the additive score in Build Mandate SQL (2 Dec 2026)', () => {
  const v = (x) => verdict(q(Object.assign({ hard_status: 'uncertain' }, x)));
  assert.deepEqual(v({ sig_strong: true, sig_tech: true, sig_space: true, open_to_emerging_managers: true }), ['matched', '1']);
  assert.deepEqual(v({ sig_strong: true, sig_tech: true, open_to_emerging_managers: true }), ['matched', '0.95']);
  assert.deepEqual(v({ sig_strong: true, sig_tech: true, sig_space: true }), ['matched', '0.9']);
  assert.deepEqual(v({ sig_tech: true }), ['uncertain', '0.45']);
  assert.deepEqual(v({ sig_strong: true }), ['uncertain', '0.4']);
  assert.deepEqual(v({ sig_space: true, open_to_emerging_managers: true }), ['low', '0.15']);
  assert.deepEqual(v({ sig_mismatch: true }), ['low', '0']);
  assert.deepEqual(v({}), ['needs_data', 'NULL']);
  // long/short from an equity tag beside other asset classes counts in full (2 Dec 2026): + T = 0.85 Matched
  assert.deepEqual(v({ sig_strong: true, sig_tech: true, sig_ls_review_only: true }), ['matched', '0.85']);
  assert.deepEqual(v({ sig_strong: true, sig_ls_review_only: true }), ['uncertain', '0.4']);
  assert.deepEqual(v({ hard_status: 'fail', sig_strong: true, sig_tech: true }), ['rejected', '0']);
});

test('wi_enriched_at is set only when WI 01b enriched the alert (12 Nov 2026)', () => {
  assert.match(q({ _wi_enriched: true }), /,\s*NOW\(\),\s*NULL,\s*NULL,\s*NULL\) ON CONFLICT/);
  assert.match(q({ _wi_enriched: false }), /,\s*NULL,\s*NULL,\s*NULL,\s*NULL\) ON CONFLICT/);
  assert.match(q({}), /wi_enriched_at=COALESCE\(EXCLUDED\.wi_enriched_at,wi_mandates\.wi_enriched_at\)/);
});
test('a name WI 01b corrected is logged with the alert name', () => {
  const sql = q({ _wi_name_corrected: true, _wi_name_from_alert: "O'Neil Fund", _wi_investor_id: '42' });
  assert.match(sql, /^WITH up AS \(INSERT INTO wi_mandates/);
  assert.match(sql, /'investor_name', 'O''Neil Fund', up\.investor_name, 'WI 01b name correction/);
  assert.match(sql, /SELECT \* FROM up;$/);
  assert.doesNotMatch(q({}), /^WITH/);
});

test('evidence inherited at intake is saved, logged per field, and never written over a value on the row (13 Nov 2026)', () => {
  const sql = q({ hard_status: 'pass', score_band: 'strong_tech', sig_strong: true, sig_tech: true, _wi_investor_id: '42',
    evidence: JSON.stringify({ wi_investor_id: '42', equity_long_short: '"equity hedge funds" (hedge fund intention, 2026-05-12)' }),
    is_tech_investor: true, tech_signal: 'With Intelligence profile (Grok): "AI."', _inherited_from: 1375, _inherited: ['evidence.equity_long_short', 'is_tech_investor'] });
  assert.match(sql, /,true,'With Intelligence profile \(Grok\): "AI\."',NULL\) ON CONFLICT/);
  assert.match(sql, /'evidence\.equity_long_short', NULL, '"equity hedge funds" \(hedge fund intention, 2026-05-12\)', 'Inherited at intake from row 1375/);
  assert.match(sql, /'is_tech_investor', NULL, 'true \(With Intelligence profile/);
  assert.match(sql, /is_tech_investor=COALESCE\(wi_mandates\.is_tech_investor,EXCLUDED\.is_tech_investor\)/);
  assert.match(sql, /hf_evidence=COALESCE\(wi_mandates\.hf_evidence,EXCLUDED\.hf_evidence\)/);
});

test('a manual verdict is never written over on conflict, and an asset-class reject stores the one sentence (2 Dec 2026)', () => {
  const sql = q({ hard_status: 'uncertain', sig_strong: true, sig_tech: true });
  for (const c of ['qualification', 'fit_score', 'new_qualification', 'new_fit_score', 'fit_reason', 'hard_fail_reasons'])
    assert.match(sql, new RegExp(c + "=CASE WHEN wi_mandates\\.verdict_source = 'manual' THEN wi_mandates\\." + c + ' ELSE EXCLUDED\\.' + c + ' END'));
  const REJ = 'Asset classes do not include hedge funds and no qualifying evidence of hedge-fund investing was found.';
  const rej = q({ hard_status: 'fail', qualification: 'rejected', fit_reason: 'Hard criteria failure', hard_fail_reasons: JSON.stringify([REJ]) });
  assert.ok(rej.indexOf("'" + REJ + "'") >= 0);
  assert.ok(rej.indexOf('Hard criteria failure') < 0);
});
