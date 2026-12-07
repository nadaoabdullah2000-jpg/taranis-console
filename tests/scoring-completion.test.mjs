// 4 Dec 2026 scoring completion: the scoring table in the console and WI 01 (parity), the fourth techOf() step
// (technology confirmed on the With Intelligence profile), the alert-text-only note / sort, and "No data available
// on the platform"; the schema-37 guard holds at 0.84, not 0.74.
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
  'this.rescore = rescore; this.techOf = techOf; this.techQuoted = techQuoted; this.techFromProfile = techFromProfile;'
  + 'this.techAlertOnly = techAlertOnly; this.TECH_ALERT_NOTE = TECH_ALERT_NOTE; this.taranisScore = taranisScore; this.qualOfScore = qualOfScore;'
].join('\n'), ctx);

const base = { investor_tag: 'Intentions', investor_type: 'Pension Fund', hf_evidence: 'confirmed', asset_classes: ['Hedge Funds'] };

test('the scoring table: L 40, T 45, L+T 85, L+T+E 95, all four 100; Matched from 85, Review from 40', () => {
  const s = (L, T, S, E) => ctx.taranisScore(L, T, S, E);
  assert.equal(s(true, false, false, false), 0.40); assert.equal(ctx.qualOfScore(0.40), 'uncertain');
  assert.equal(s(false, true, false, false), 0.45); assert.equal(ctx.qualOfScore(0.45), 'uncertain');
  assert.equal(s(true, true, false, false), 0.85); assert.equal(ctx.qualOfScore(0.85), 'matched');
  assert.equal(s(true, true, false, true), 0.95);
  assert.equal(s(true, true, true, true), 1);
  assert.equal(ctx.qualOfScore(0.39), 'low');
  assert.equal(ctx.qualOfScore(0), 'needs_data');
});

test('industry tags on the With Intelligence profile are not a technology focus: they neither add nor confirm Technology (audit 4 Dec 2026)', () => {
  const m = { ...base, intention_summary: 'Seeking long/short equity managers.', evidence: { wi_investor_id: '1', wi_industries: ['Technology', 'Healthcare'] } };
  assert.equal(ctx.techFromProfile(m), false);
  assert.equal(ctx.techOf(m), false);
  assert.equal(ctx.rescore(m).s, 0.40);
});

test('techOf step 4: the list flag wi_profile_tech (schema-37) confirms a verified quote stored without the prefix', () => {
  const m = { ...base, is_tech_investor: true, tech_signal: 'Defense and Space, Security, Artificial Intelligence, Energy Generation',
    evidence: { wi_investor_id: '2', wi_profile_tech: true } };
  assert.equal(ctx.techQuoted(m), true);
  assert.equal(ctx.techAlertOnly(m), false);
  // Without the flag the same row is alert-text-only technology (scored in full, flagged on the card).
  const n = { ...m, evidence: { wi_investor_id: '2' } };
  assert.equal(ctx.techOf(n), true);
  assert.equal(ctx.techQuoted(n), false);
  assert.equal(ctx.techAlertOnly(n), true);
});

test('a stored quote found in the stored profile summary is confirmed on the full row', () => {
  const quote = 'The investor’s primary investment themes over the next 12-18 months focus on artificial intelligence';
  const m = { ...base, is_tech_investor: true, tech_signal: quote,
    evidence: { wi_investor_id: '3', wi_summary: 'Profile. ' + quote.replace('’', "'") + ' and energy.' } };
  assert.equal(ctx.techFromProfile(m), true);
});

test('alert-text technology scores in full (45%, no cap) and is marked as alert text only', () => {
  const m = { ...base, intention_summary: 'Looking for technology-focused hedge fund managers.', evidence: {} };
  const r = ctx.rescore(m);
  assert.equal(r.s, 0.45);
  assert.equal(r.q, 'uncertain');
  assert.equal(ctx.techAlertOnly(m), true);
  assert.equal(ctx.TECH_ALERT_NOTE, 'Tech signal from alert text only — profile not yet confirmed.');
});

test('a person’s Tech choice decides and is never "alert text only"', () => {
  const m = { ...base, is_tech_investor: true, tech_signal: 'Set by a person: someone, 2026-12-04', evidence: {} };
  assert.equal(ctx.techOf(m), true);
  assert.equal(ctx.techAlertOnly(m), false);
  const no = { ...m, is_tech_investor: false, intention_summary: 'technology' };
  assert.equal(ctx.techOf(no), false);
});

test('"No data available on the platform" replaces "No signals" in every label the console shows', () => {
  assert.ok(!/'No signals'/.test(src), 'no "No signals" label left');
  assert.ok(src.includes("needs_data: 'no data available on the platform'"));
  assert.ok(src.includes("['needs_data', 'No data available on the platform']"));
});

test('best match first: criteria, primary Long/Short Equity, primary themes, verdict, effective score; secondary mentions only break ties', () => {
  // 6 Dec 2026 (IAS / Albacore): score, criteria met, affirmative intention, ticket, fund minimum, geography, Preqin.
  assert.ok(/const best = then\(orderBy\(sortFit, -1\), orderBy\(crit3Count, -1\), orderBy\(intentRank, -1\),\s+orderBy\(sortTicketMin, 1\), orderBy\(sortFundMin, 1\), orderBy\(geoRank, 1\), orderBy\(hasPreqinInfo, -1\),/.test(src));
});

test('simplified card: the three criteria (Long/Short, Tech, Emerging Managers), one qualification + the calculated score, the four score parts; no "Strong", no "Locked", no "Effective score"', () => {
  assert.ok(src.includes("const CRIT3 = [['Long/Short', 't1',"));
  assert.ok(src.includes("['Long/Short', 40, c[0]], ['Technology', 45, c[1]], ['Emerging Managers', 10, em], ['Space', 5, c[2]]"));
  // 7 Dec 2026 (user): one score only, the latest calculated one; no "Effective score" and no second score line anywhere.
  assert.ok(!/'Effective score|'Latest calculated score/.test(src), 'no effective / second score label in the interface');
  assert.ok(!/'Locked'|Locked decision|\(locked score\)|mcard-lock|Score \(locked\)/.test(src), 'no lock wording anywhere in the interface');
  assert.ok(!/card\.appendChild\(criteriaFacts\(/.test(src), 'the duplicate Yes/No facts row is gone from the card and the record page');
  assert.ok(src.includes("card.append(...critMeter(row, { noButton: true }));"), 'the record page uses the same block as the card');
});

test('one Opportunities card: allocators from the file go through matchCard like pipeline mandates (no second layout)', () => {
  assert.ok(!/if \(m\._alloc\) \{ grid\.appendChild\(allocOppCard\(m\)\); continue; \}/.test(src));
  // 7 Dec 2026: both kinds are built by opportunityCard, shared by Opportunities and Find an Investor.
  const fn = /function opportunityCard\(m, hooks\) \{[\s\S]*?\n\}/.exec(src)[0];
  assert.ok(/if \(m\._alloc\) \{\s*return matchCard\(m, \{\s*tone, look: 'alc', extra: contactsLinks\(m\)/.test(fn));
  assert.ok(/return matchCard\(m, \{\s*tone, look: 'alc', extra: contactsLinks\(m\),\s*controls: \[qualificationControl/.test(fn));
  assert.ok(src.includes("for (const m of rows) grid.appendChild(opportunityCard(m, { stay: stayOnList, redraw: () => redrawOpps() }));"), 'Opportunities uses it');
  assert.ok(src.includes("grid.appendChild(opportunityCard(m, { stay: back, redraw: () => run() }));"), 'Find an Investor uses it');
});

test('the 28 Central Bot quotes count as profile-confirmed technology, not alert text only', () => {
  const m = { investor_tag: 'Intentions', hf_evidence: 'confirmed', is_tech_investor: true,
    tech_signal: 'With Intelligence profile (Central Bot): "Defense and Space, Security, Artificial Intelligence, Energy Generation"', evidence: {} };
  assert.equal(ctx.techQuoted(m), true);
  assert.equal(ctx.techAlertOnly(m), false);
  assert.equal(ctx.techOf(m), true);
});

test('WI 01 has the same fourth technology step as the console', () => {
  const wi = readFileSync(new URL('../n8n/wi01-apply-hard-criteria.js', import.meta.url), 'utf8');
  assert.ok(wi.includes('evObj.wi_profile_tech === true'));
  assert.ok(wi.includes('m.is_tech_investor === true || techProfile'));
  assert.ok(!/WI_TECH_INDUSTRY/.test(wi) && !/RE_WI_TECH_INDUSTRY/.test(src), 'no industry-tag technology rule in either');
  const sql = readFileSync(new URL('../schema-37-scoring-completion.sql', import.meta.url), 'utf8');
  assert.ok(!/wi_industries'\) = 'array'/.test(sql), 'nor in the database function');
});

test('schema-37: the hold is 0.84 (below the 0.85 Matched line), never 0.74, and the guard skips manual and merged rows', () => {
  const sql = readFileSync(new URL('../schema-37-scoring-completion.sql', import.meta.url), 'utf8');
  assert.ok(/if new\.new_fit_score >= 0\.85 then new\.new_fit_score := 0\.84; end if;/.test(sql));
  assert.ok(!/:= 0\.74/.test(sql));
  assert.ok(/coalesce\(new\.verdict_source, ''\) = 'manual' then return new/.test(sql));
  assert.ok(/coalesce\(new\.validation_status, ''\) = 'merged' then return new/.test(sql));
  assert.ok(sql.includes('wi_profile_tech'));
});

test('a person’s "Waiting for decision" / "Send to review" is stored as Review with today’s score, never as No data or Low fit', () => {
  const ctx2 = { Intl, el: () => ({}), htmlToText: (s) => String(s || ''), cleanText: String, session: { email: 'x' }, DEMO: true };
  vm.createContext(ctx2);
  vm.runInContext([
    grab('const jsonArr', '\n};') + '\n};', grab('function scoreText', '\n}') + '\n}', grab('const KNOWN_MANAGERS', '\n'),
    grab('const REGION_NAMES', '// WI\'s tags and types as words'), grab('const TARANIS_CRITERIA', '/* Whether the allocator'),
    grab('function taranisScorecard', 'const MARK'), grab('const MATCH_CRITERIA', 'function ensureMatchCss'),
    'this.verdictPatch = verdictPatch;'].join('\n'), ctx2);
  const noData = { investor_tag: 'Intentions', investor_type: 'Foundation', hf_evidence: 'confirmed', asset_classes: ['Hedge Funds'], evidence: {} };
  assert.deepEqual(JSON.parse(JSON.stringify(ctx2.verdictPatch(noData, 'uncertain'))), { new_qualification: 'uncertain', new_fit_score: null });
  const lowOnly = { ...noData, open_to_emerging_managers: true };
  assert.deepEqual(JSON.parse(JSON.stringify(ctx2.verdictPatch(lowOnly, 'uncertain'))), { new_qualification: 'uncertain', new_fit_score: 0.1 });
  const m = { ...noData, intention_summary: 'Seeks long/short equity and technology managers.', open_to_emerging_managers: true };
  assert.deepEqual(JSON.parse(JSON.stringify(ctx2.verdictPatch(m, 'matched'))), { new_qualification: 'matched', new_fit_score: 0.95 });
});

test('schema-40: a person’s verdict and score change only through a signed-in console user or an approved batch, and every change is logged', () => {
  const sql = readFileSync(new URL('../schema-40-manual-override-lock.sql', import.meta.url), 'utf8');
  assert.ok(sql.includes("coalesce(auth.jwt() ->> 'role', '') = 'authenticated' and public.is_console_user()"));
  assert.ok(sql.includes("nullif(current_setting('taranis.manual_override', true), '')"));
  assert.ok(/new\.verdict_set_at := old\.verdict_set_at;/.test(sql), 'a blocked write cannot move the unlock date either');
  assert.ok(/insert into public\.wi_manual_override_log/.test(sql));
  assert.ok(/old\.verdict_source = 'manual' or new\.verdict_source = 'manual'/.test(sql), 'a workflow cannot make a row manual either');
});

test('the Score field saves the exact score as a person’s decision (protected silently by schema-40), keeping the qualification', () => {
  assert.ok(src.includes("const patch = Object.assign({ new_fit_score: Math.round(n) / 100, new_qualification: band, qualification: legacyQual(band) }, manualVerdict());"));
  assert.ok(src.includes("controls: [qualificationControl(m, stay(m)), scoreOverrideControl(m, stay(m)), techControl(m, () => redraw())],"));
  assert.ok(src.includes("scoreOverrideControl(full, () => openMandate(full))"));
});

test('Space: the console and WI 01 use the same rule; security & defense, stated Industrials and explicit space terms count; defence alone and passing mentions do not (6 Dec 2026)', () => {
  const wi = readFileSync(new URL('../n8n/wi01-apply-hard-criteria.js', import.meta.url), 'utf8');
  const c = /const RE_SPACE = (\/.*\/i);/.exec(src)[1], w = /const SPACE = (\/.*\/i);/.exec(wi)[1];
  assert.equal(c, w, 'one Space rule in both places');
  const re = new Function('return ' + c)();
  for (const s of ['Themes: artificial intelligence, security & defense, digital infrastructure', 'Industries of interest include healthcare, technology, industrials and utilities.',
    'invests in satellites and launch services', 'earth observation and geospatial analytics']) assert.ok(re.test(s), s);
  for (const s of ['Millennium taps Balyasny for senior industrials PM', 'defense technology companies', 'TRS opened a London satellite office', 'a leader in the AI space'])
    assert.ok(!re.test(s), s);
});

test('a file allocator gets Space from its own intention text, and quotes are never cut inside a word (6 Dec 2026)', () => {
  assert.ok(src.includes("const S = a.is_space === true || RE_SPACE.test(String(a.intention || ''));"));
  assert.ok(src.includes('best.quote = cutWords(quote, 600)'));
  assert.ok(!/best\.quote = String\(quote \|\| ''\)\.slice\(0, 240\)/.test(src));
});

test('Low fit and No data available are separate sections; a No data card reads 0% (and 0/3 on the pills)', () => {
  assert.ok(src.includes("return b === 'low' ? 'low' : b === 'needs_data' ? 'nodata' : 'review';"));
  assert.ok(src.includes("(q === 'needs_data' ? el('span', { class: 'mcard-fit' }, '0%') : null)"));
});

test('7 Dec 2026: category, score and order come from the calculation for open pipeline records; stored rejections and allocator cards keep theirs', () => {
  assert.ok(/function calcOf\(m\) \{[\s\S]*?if \(!m \|\| typeof m !== 'object' \|\| m\._alloc\) return null;[\s\S]*?if \(stored === 'rejected'/.test(src));
  assert.ok(/function bandOf\(m\) \{\s*const c = calcOf\(m\);\s*if \(c\) return c\.q;/.test(src), 'the category is the calculated one');
  assert.ok(/const sortFit = \(m\) => \{[\s\S]*?const c = calcOf\(m\);\s*if \(c\) return c\.s;/.test(src), 'the score and the sort key are the calculated number');
  assert.ok(src.includes("const inMode = (m) => oppsMode === 'all' ? ['matched', 'review'].includes(modeOf(m)) : modeOf(m) === oppsMode;"), 'a record the rule rejects is in no open section');
  assert.ok(src.includes("' worth a look (84% down to 40%)'"));
});
