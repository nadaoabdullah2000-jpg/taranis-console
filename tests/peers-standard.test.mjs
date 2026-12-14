/* Run with: npm test
   The peer record standard (14 Dec 2026, docs/peers-standard.md): peers-core.js (console, seed, Excel importer) and
   schema-49-peers-standard.sql (the database writer and table checks) hold the same lists and the same rules.
   Fund names below are invented. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../peers-core.js');
const sql = readFileSync(new URL('../schema-49-peers-standard.sql', import.meta.url), 'utf8');

test('the standard values are the ones in the brief', () => {
  assert.deepEqual(P.ENUMS.style, ['Growth L/S', 'Tech L/S', 'TMT L/S', 'Quant Tech', 'Other']);
  assert.deepEqual(P.ENUMS.bucket, ['High', 'Medium', 'Low']);
  assert.deepEqual(P.ENUMS.veh, ['HF / LP', 'UCITS', 'Mutual Fund', 'SMA / Separate', 'ETF', 'Other']);
  assert.deepEqual(P.ENUMS.liquidity, ['Daily', 'Monthly', 'Quarterly', 'n/a']);
  assert.deepEqual(P.ENUMS.data_quality, ['Verified public', 'Estimate / partial', 'Unverified']);
});

test('schema-49 holds exactly the same lists as peers-core.js', () => {
  for (const [field, list] of Object.entries(P.ENUMS)) {
    const m = sql.match(new RegExp("when '" + field + "' then array\\[([^\\]]*)\\]"));
    assert.ok(m, 'schema-49 lists ' + field);
    assert.deepEqual(m[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')), list, field);
  }
  for (const site of ['withintelligence.com', 'iconnections.io', 'linkedin.com']) assert.ok(sql.includes("'" + site + "'"), site);
  for (const col of ['iconn_url', 'iconn_comment', 'website_url', 'linkedin_url', 'field_sources']) assert.ok(sql.includes('add column if not exists ' + col), col);
});

test('schema-49 keeps the live schema-46 writer and adds only the standard step and the field_sources merge', () => {
  const s46 = readFileSync(new URL('../schema-46-peers.sql', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const fn = (s) => s.slice(s.indexOf('create or replace function peers_fn.ingest('), s.indexOf('-- Entry points:') > 0 ? s.indexOf('-- Entry points:') : undefined);
  const a = fn(s46), b = sql.replace(/\r\n/g, '\n').slice(sql.replace(/\r\n/g, '\n').indexOf('create or replace function peers_fn.ingest('));
  const linesA = a.split('\n').filter(l => l.trim()), linesB = new Set(b.split('\n'));
  const missing = linesA.filter(l => !linesB.has(l) && !/run_id bigint; r jsonb;/.test(l));
  assert.deepEqual(missing, [], 'every schema-46 writer line is still there');
  assert.ok(b.includes('std := peers_fn.standardize(r);'));
  assert.ok(b.includes("elsif k = 'field_sources' then"));
});

test('spelling is made standard; anything else is never guessed', () => {
  assert.equal(P.canon('style', 'quant tech'), 'Quant Tech');
  assert.equal(P.canon('veh', 'SMA/separate'), 'SMA / Separate');
  assert.equal(P.canon('veh', 'mutual  fund'), 'Mutual Fund');
  assert.equal(P.canon('liquidity', 'N/A'), 'n/a');
  assert.equal(P.canon('style', 'Deep value'), null);
  assert.equal(P.canon('bucket', ''), null);
  const { row, changes } = P.standardize({ id: 'x', name: ' Example Fund ', style: 'tmt l/s', manager: '', nov: 0.01 });
  assert.deepEqual(row, { id: 'x', name: 'Example Fund', style: 'TMT L/S', manager: null, nov: 0.01 });
  assert.equal(changes.length, 3);
  // an unknown value is left as it is by standardize; checkPeer reports it
  assert.equal(P.standardize({ style: 'Deep value' }).row.style, 'Deep value');
});

test('problems: what the database refuses', () => {
  const bad = P.checkPeer({ name: 'Example Fund', style: 'Deep value', nov: 41.2, aum_tms: 0, as_of: '30/11/2026', wi_url: 'https://example.com/fund/1',
    iconn_url: 'https://app.iconnections.io/list/external/7', linkedin_url: 'https://example.com/x', website_url: 'ftp://example.com', ytd: '5%' });
  const fields = bad.problems.map(x => x.field).sort();
  assert.deepEqual(fields, ['aum_tms', 'as_of', 'iconn_url', 'linkedin_url', 'nov', 'style', 'website_url', 'wi_url', 'ytd'].sort());
  assert.ok(bad.problems.find(x => x.field === 'iconn_url').reason.includes('Preqin'));
  assert.ok(bad.problems.find(x => x.field === 'nov').reason.includes('decimals'));
  assert.deepEqual(P.checkPeer({ name: '' }).problems.map(x => x.field), ['name']);
});

test('a complete standard record has no problems and no gaps', () => {
  const ok = P.checkPeer({ name: 'Example Tech L/S', manager: 'Example Capital', style: 'Tech L/S', bucket: 'High', veh: 'HF / LP', liquidity: 'Monthly',
    wi_id: '1001', wi_url: 'https://app.withintelligence.com/fund/1001', iconn_url: 'https://app.iconnections.io/allocators/company/5',
    website_url: 'https://example.com', linkedin_url: 'https://www.linkedin.com/company/example',
    aum_wi: 850, aum_wi_as_of: '2026-10-31', aum_tms: 1200, aum_tms_level: 'Firm', aum_as_of: '2026-09-30',
    nov: 0.0412, sep_nov: -0.02, ytd: 0.15, ytd_basis: 'Factsheet, Jan-Nov 2026', r2025: 0.1, ann3y: 0.08, max_dd: -0.12, as_of: '2026-11-30',
    url: 'https://example.com/factsheet.pdf', source_name: 'Monthly factsheet', data_quality: 'Verified public' });
  assert.deepEqual(ok, { problems: [], gaps: [] });
});

test('gaps: figures without a date or a source, YTD without its basis, missing classification; null is never a gap filler', () => {
  const g = P.checkPeer({ name: 'Example', ytd: 0.1, aum_tms: 100, nov: 0, wi_id: '9', ytd_as_of: 'Nov 2026' });
  const k = g.gaps.map(x => x.field + ':' + x.reason);
  assert.ok(k.includes('ytd:No reporting date.'));
  assert.ok(k.includes('ytd:No source.'));
  assert.ok(k.includes('aum_tms:No reporting date.'));
  assert.ok(k.includes('nov:No source.'), 'a real 0 return is a figure and needs its source');
  assert.ok(k.some(x => x.startsWith('ytd_basis:')));
  assert.ok(k.some(x => x.startsWith('aum_tms_level:')));
  assert.ok(k.some(x => x.startsWith('wi_url:') && x.includes('never built')));
  assert.ok(k.some(x => x.startsWith('ytd_as_of:')));
  assert.ok(k.some(x => x.startsWith('data_quality:')));
  // a figure's own source and date in field_sources count
  const h = P.checkPeer({ name: 'Example', ytd: 0.1, ytd_basis: 'x', field_sources: { ytd: { url: 'https://example.com/r', as_of: '2026-11-30' } } });
  assert.ok(!h.gaps.some(x => x.field === 'ytd'));
  // a With Intelligence AUM has its profile as its source
  const w = P.checkPeer({ name: 'Example', aum_wi: 10, aum_wi_as_of: '2026-11-30', wi_url: 'https://app.withintelligence.com/f/1' });
  assert.ok(!w.gaps.some(x => x.field === 'aum_wi'));
});

test('links: iConnections, website and LinkedIn are listed; an External Allocators link is never an iConnections profile', () => {
  const l = P.links({ iconn_url: 'https://app.iconnections.io/allocators/company/5', website_url: 'https://example.com', linkedin_url: 'https://www.linkedin.com/company/example' });
  assert.deepEqual(l.map(x => x.kind), ['iconnections', 'website', 'linkedin']);
  assert.deepEqual(P.links({ iconn_url: 'https://app.iconnections.io/list/external/7' }), []);
  assert.deepEqual(P.links({ website_url: 'javascript:alert(1)' }), []);
});
