/* Run with: npm test
   Taranis's Peers operations (peers-ops.js, 15 Dec 2026): coverage, data-quality issues and the Excel import plan. Fund names
   are invented. The import never decides on its own what the database does: these tests check that the preview says what
   will happen (new, existing, review, duplicate, conflict) the way peers_console_import (schema-50) applies it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { xlsx } from './helpers/xlsx-build.mjs';
const req = createRequire(import.meta.url);
const O = req('../peers-ops.js'), R = req('../iconnections.js');

const STORED = [
  { id: 'wi-1', name: 'Alpha Tech Long/Short Fund', manager: 'Alpha Capital', wi_id: '1', bucket: 'High', style: 'Tech L/S', nov: 0.02, ytd: 0.10, aum_wi: 500, aum_wi_as_of: '2026-11-30', wi_url: 'https://platform.withintelligence.com/explore/funds/1' },
  { id: 'tms-b', name: 'Beta Growth Fund', manager: 'Beta Partners', bucket: 'Medium', style: 'Tech L/S', aum_tms: 900, ytd: 0.05, ytd_as_of: 'Nov 2026' },
  { id: 'tms-c', name: 'Gamma Value Fund', manager: 'Gamma AM' }];

test('coverage counts what is filled; a missing figure is missing, a zero is a figure', () => {
  const c = Object.fromEntries(O.coverage(STORED.concat([{ id: 'z', name: 'Zero', nov: 0 }])).map(x => [x.key, x]));
  assert.equal(c.nov.filled, 2, 'a 0% month is a figure');
  assert.equal(c.aum.filled, 2); assert.equal(c.aum_date.filled, 1, 'the TMS AuM has no date');
  assert.equal(c.bucket.missing, 2); assert.equal(c.ytd_date.filled, 0, '"Nov 2026" is not a date');
});

test('issues of a fund: classification, AuM date, performance date and source, links; broken links from the link check', () => {
  const keys = (p, ctx) => O.issuesOf(p, ctx).map(i => i.key).sort();
  assert.deepEqual(keys(STORED[1]), ['aum_no_date', 'bucket_check', 'no_links', 'perf_bad_date', 'perf_no_date', 'perf_no_source', 'profile_missing'].sort());
  assert.ok(keys(STORED[2]).includes('unclassified') && keys(STORED[2]).includes('perf_missing') && keys(STORED[2]).includes('aum_missing'));
  const links = new Map([['https://platform.withintelligence.com/explore/funds/1', { url: 'https://platform.withintelligence.com/explore/funds/1', status: 'broken' }]]);
  assert.ok(keys(STORED[0], { links }).includes('link_broken'));
  const sug = new Map([['tms-c', { status: 'uncertain', missing: 'No strategy document found' }]]);
  assert.match(O.issuesOf(STORED[2], { suggestions: sug }).find(i => i.key === 'grok_review').detail, /not sure/);
  const reviewed = { ...STORED[1], field_sources: { bucket: { decided_by: 'someone@example.com' } } };
  assert.ok(!keys(reviewed).includes('bucket_check'), 'a bucket a person confirmed is no longer flagged');
});

test('month columns: YYYY-MM, month names, two-digit years, Excel dates', () => {
  assert.equal(O.monthOf('2026-01'), '2026-01'); assert.equal(O.monthOf('Jan 2026'), '2026-01'); assert.equal(O.monthOf('Sep-26'), '2026-09');
  assert.equal(O.monthOf('November 2026'), '2026-11'); assert.equal(O.monthOf(46022), '2025-12'); assert.equal(O.monthOf('Nov'), null); assert.equal(O.monthOf('Fund'), null);
});

test('numbers: percent signs, whole percents, units; blank and n/a are missing, never 0', () => {
  assert.equal(O.readNumber('1.2%').value, 0.012); assert.equal(O.readNumber('(3.5%)').value, -0.035); assert.equal(O.readNumber('-3,5 %').value, -0.035);
  assert.equal(O.readNumber('1,250').value, 1250); assert.equal(O.readNumber('1.2bn').value, 1200);
  for (const v of ['', 'n/a', '-', null, undefined]) assert.equal(O.readNumber(v).value, null);
  assert.equal(O.readNumber('abc').bad, true);
});

test('import plan: new, existing (with fills, conflicts and a classification change), review, duplicate, Taranis months', () => {
  const rows = [
    ['Peer update December'],
    ['Fund', 'Manager', 'WI Fund ID', 'TMS bucket', 'Nov', 'YTD', 'AuM (USD bn)', 'Website', 'Jan 2026', 'Feb 2026'],
    ['Alpha Tech Long/Short Fund', 'Alpha Capital', '1', 'Medium', 2.0, 12.5, 0.6, 'https://alpha.example.com', 1.0, -2.0],
    ['Beta Growth Fund', 'Beta Partners', null, null, 1.6, null, null, null, null, null],
    ['Delta New Fund', 'Delta LLC', null, 'High', -1.8, 'n/a', 0.2, null, 0.5, null],
    ['Alpha Tech Long/Short Fund', 'Alpha Capital', '1', null, 9, null, null, null, null, null],
    ['Taranis', 'Taranis SA', null, null, null, null, null, null, 0.3, -1.9],
    ['Different Fund', 'Beta Partners', null, null, 2.1, null, null, null, null, null],
    [null, 'Nameless Manager', null, null, 3, null, null, null, null, null]];
  const h = O.findHeaderRow(rows); assert.equal(h, 1);
  const hist = { history: new Map([['wi-1', new Map([['2026-01', 0.01]])]]) };
  assert.match(O.importPlan(rows, h, STORED, hist).errors.join(' '), /"Jan 2026" mixes/, 'a +100% month is not believable: asked');
  const plan = O.importPlan(rows, h, STORED, { ...hist, scale: { 8: 'percent', 9: 'percent' } });
  assert.deepEqual(plan.errors, []);
  const m = Object.fromEntries(plan.mapping.filter(x => x.field).map(x => [x.header, x.field + ':' + x.kind]));
  assert.equal(m['Jan 2026'], '2026-01:month'); assert.equal(m['TMS bucket'], 'bucket:field'); assert.equal(m['AuM (USD bn)'], 'aum_tms:field');
  const [alpha, beta, delta, dup, tar, diff, nameless] = plan.records;
  assert.equal(alpha.match.action, 'update'); assert.equal(alpha.match.by, 'wi_id');
  assert.equal(alpha.data.nov, 0.02, 'whole percents divided by 100'); assert.equal(alpha.data.aum_tms, 600, 'billions to millions');
  const ch = Object.fromEntries(alpha.changes.map(c => [c.field, c.kind]));
  assert.equal(ch.bucket, 'classification'); assert.equal(ch.ytd, 'conflict'); assert.equal(ch.website_url, 'fill'); assert.equal(ch.nov, undefined, 'same value: no change');
  assert.deepEqual(alpha.monthlyDiff.map(x => x.kind), ['same', 'add']);
  assert.equal(beta.match.action, 'update'); assert.equal(beta.match.by, 'fund name');
  assert.equal(delta.match.action, 'insert'); assert.equal(delta.data.ytd, undefined, 'n/a is missing, not 0');
  assert.match(delta.notes[0], /second import/);
  assert.equal(dup.match.action, 'duplicate'); assert.equal(dup.duplicateOf, 3);
  assert.equal(tar.match.action, 'taranis'); assert.deepEqual(tar.monthly, [{ period: '2026-01', value: 0.003 }, { period: '2026-02', value: -0.019 }]);
  assert.equal(diff.match.action, 'review', 'same manager, other fund name: a person decides');
  assert.equal(nameless.match.action, 'skip');
  assert.equal(plan.summary.classificationChanges, 1); assert.equal(plan.summary.duplicates, 1); assert.equal(plan.summary.taranisMonths, 2);
  const pay = O.buildPayload(plan, { runName: 'excel-x', fileName: 'peers.xlsx' });
  assert.equal(pay.peers.length, 4, 'Alpha, Beta, Delta and the review row; not the duplicate, Taranis or the nameless row');
  assert.equal(pay.peers[0].id, 'wi-1'); assert.equal(pay.peers[1].id, 'tms-b');
  assert.deepEqual(pay.monthly.map(x => x.period), ['2026-01', '2026-02']);
  assert.deepEqual(Object.keys(pay.benchmark), ['period', 'monthly', 'monthly_basis'], 'only months for Taranis');
  assert.equal(pay.benchmark.period, '2026-02');
});

test('a value outside the standard is listed and not sent', () => {
  const plan = O.importPlan([['Fund', 'Style', 'Vehicle', 'LinkedIn'], ['Epsilon Fund', 'Crypto L/S', 'ucits', 'https://example.com/x']], 0, []);
  const r = plan.records[0];
  assert.equal(r.data.veh, 'UCITS', 'a known spelling is made standard');
  assert.equal(r.data.style, undefined); assert.equal(r.data.linkedin_url, undefined);
  assert.deepEqual(r.problems.map(p => p.field).sort(), ['linkedin_url', 'style']);
});

test('the console reads a real .xlsx with the existing reader and plans it', async () => {
  const sheets = await R.readWorkbook(xlsx([{ name: 'Peers', rows: [['Fund', 'Manager', 'Nov', '2026-10'], ['Alpha Tech Long/Short Fund', 'Alpha Capital', 0.02, -0.01]] }]));
  const rows = sheets[0].rows.map(r => r.cells);
  const plan = O.importPlan(rows, O.findHeaderRow(rows), STORED);
  assert.equal(plan.records[0].match.peerId, 'wi-1'); assert.deepEqual(plan.records[0].monthly, [{ period: '2026-10', value: -0.01 }]);
  assert.equal(plan.summary.unchanged, 0);
});

test('a column mixing decimals and whole percents is not guessed: held back until a person chooses', () => {
  const rows = [['Fund', 'YTD'], ['Alpha Tech Long/Short Fund', 0.12], ['Beta Growth Fund', 5]];
  const plan = O.importPlan(rows, 0, STORED);
  assert.match(plan.errors[0], /mixes decimals and whole percents/);
  assert.equal(plan.records[0].data.ytd, undefined); assert.equal(plan.records[1].data.ytd, undefined);
  const chosen = O.importPlan(rows, 0, STORED, { scale: { 1: 'percent' } });
  assert.deepEqual(chosen.errors, []); assert.equal(chosen.records[0].data.ytd, 0.0012); assert.equal(chosen.records[1].data.ytd, 0.05);
});

test('duplicates inside a file (16 Dec 2026): by WI id, identifier, name with or without manager, and the same stored fund twice', () => {
  const rows = [['Fund', 'Manager', 'WI ID', 'ISIN', 'YTD'],
    ['Delta Fund', 'Delta AM', '77', null, 0.01],            // row 2: new
    ['Delta Fund', null, null, null, 0.02],                   // row 3: same name, no manager -> duplicate of row 2
    ['Other Name', null, '77', null, 0.03],                   // row 4: same WI id -> duplicate of row 2
    ['Epsilon Fund', 'Eps AM', null, 'LU0000000001', 0.04],   // row 5: new
    ['Epsilon Fund Ltd', 'Other AM', null, 'lu 0000000001', 0.05], // row 6: same identifier -> duplicate of row 5
    ['Delta Fund', 'Someone Else', null, null, 0.06],         // row 7: same name, other manager -> not a duplicate of row 2
    ['Alpha Tech Long/Short Fund', 'Alpha Capital', null, null, 0.11], // row 8: updates wi-1 by name
    ['Alpha Master Class', null, '1', null, 0.12]];  // row 9: wi-1 again by WI id -> duplicate of row 8
  const plan = O.importPlan(rows, 0, STORED);
  const by = Object.fromEntries(plan.records.map(r => [r.row, r]));
  assert.equal(by[2].match.action, 'insert');
  assert.equal(by[3].match.action, 'duplicate'); assert.equal(by[3].duplicateOf, 2);
  assert.equal(by[4].match.action, 'duplicate'); assert.equal(by[4].duplicateOf, 2);
  assert.equal(by[6].match.action, 'duplicate'); assert.equal(by[6].duplicateOf, 5);
  assert.notEqual(by[7].match.action, 'duplicate', 'same name, a different manager is another fund');
  assert.equal(by[8].match.action, 'update'); assert.equal(by[8].match.peerId, 'wi-1');
  assert.equal(by[9].match.action, 'duplicate'); assert.equal(by[9].duplicateOf, 8);
  assert.match(by[9].match.reason, /same stored fund as row 8/);
  assert.equal(plan.summary.duplicates, 4);
});
