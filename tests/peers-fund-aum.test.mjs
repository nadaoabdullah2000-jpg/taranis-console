/* Run with: npm test
   Taranis's Peers: the fund's own AUM (16 Dec 2026). With Intelligence fund AUM first, else TMS AUM stated at level
   "Fund"; firm AUM (or any other level) is shown muted but never used for sorting, filters, ranks or charts.
   Synthetic funds only, no data files. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const P = req('../peers-core.js'), PC = req('../peers-compare.js'), Y = req('../peers-ytd.js'), PA = req('../peers-aum.js');

const f = (id, o) => Object.assign({ id, name: 'Fund ' + id, manager: 'Mgr ' + id, bucket: 'High', nov: 0.01, ytd: 0.05, ytd_as_of: '2026-11-30' }, o || {});
const WI = f('wi', { aum_wi: 300, aum_wi_as_of: '2026-11-01' });
const BOTH = f('both', { aum_wi: 300, aum_wi_as_of: '2026-11-01', aum_tms: 25000, aum_tms_level: 'Firm', aum_as_of: '2026-03-31' });
const TFUND = f('tfund', { aum_tms: 700, aum_tms_level: 'Fund', aum_as_of: '2026-10-31' });
const FIRM = f('firm', { aum_tms: 25000, aum_tms_level: 'Firm', aum_as_of: '2026-03-31' });
const FLAG = f('flag', { aum_tms: 900, aum_tms_level: 'Fund (flagship)' });
const NOLVL = f('nolvl', { aum_tms: 50 });
const NONE = f('none');
const ALL = [WI, BOTH, TFUND, FIRM, FLAG, NOLVL, NONE];

test('PeersCore.fundAum: WI first, TMS only at level Fund, firm kept apart as "other"', () => {
  assert.deepEqual([WI, BOTH, TFUND, FIRM, FLAG, NOLVL, NONE].map(p => P.fundAum(p).value), [300, 300, 700, null, null, null, null]);
  assert.equal(P.fundAum(BOTH).source, 'With Intelligence'); assert.equal(P.fundAum(BOTH).other.value, 25000);
  assert.equal(P.fundAum(TFUND).source, 'TMS'); assert.equal(P.fundAum(TFUND).date, '2026-10-31');
  assert.equal(P.fundAum(FIRM).level, 'Firm'); assert.match(P.fundAum(FIRM).why, /firm AUM \(not fund AUM\)/i);
  assert.equal(P.fundAum(FLAG).level, 'Other'); assert.equal(P.fundAum(NOLVL).other.level, 'Level not stated');
  assert.equal(P.fundAum(NONE).other, null); assert.equal(P.fundAum(NONE).why, 'No fund AUM');
});

test('every module applies the same rule (Compare, AUM card); the YTD rows carry no AUM (20 Dec 2026)', () => {
  const want = ALL.map(p => P.fundAum(p).value);
  const rows = PC.allPeersRows(ALL, { values: { nov: -0.1 } }, { taranisMonth: '2026-11' }).filter(r => !r.taranis);
  assert.deepEqual(ALL.map(p => { const r = rows.find(x => x.id === p.id); return r && r.values ? (r.values.aum ?? null) : (r ? r.aum ?? null : null); }), want);
  const yr = Y.ytdRows(ALL, {}).rows;
  assert.equal(yr.length, ALL.length); assert.ok(yr.every(r => !Object.keys(r).some(k => /aum/i.test(k))));
  assert.deepEqual(ALL.map(p => PA.aumSource(p).value), want);
});

test('AUM filters and bands leave firm AUM out (filter by band, AUM card)', () => {
  const ids = (aum) => PC.allPeersRows(ALL, { values: {} }, { aum }).filter(r => !r.taranis).map(r => r.id);
  assert.deepEqual(ids('5000..'), [], 'a 25bn firm figure is not a 5bn+ fund');
  assert.deepEqual(ids('100..500').sort(), ['both', 'wi']);
  assert.deepEqual(ids('500..1000'), ['tfund']);
  const res = PA.aumRows(ALL, {});
  assert.deepEqual(res.rows.map(r => r.id).sort(), ['both', 'tfund', 'wi']);
  assert.deepEqual(res.noAum.filter(r => r.firmOnly).map(r => r.id), ['firm']);
});

test('sorting by AUM: firm-only funds sort with the blanks, never as large funds', () => {
  const val = (p) => P.fundAum(p).value;
  const sorted = ALL.slice().sort((a, b) => { const x = val(a), y = val(b); if (x === null && y === null) return 0; if (x === null) return 1; if (y === null) return -1; return y - x; });
  assert.deepEqual(sorted.slice(0, 3).map(p => p.id), ['tfund', 'wi', 'both']);
  assert.ok(sorted.slice(3).every(p => val(p) === null));
});
