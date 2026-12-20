/* Run with: npm test
   Taranis's Peers: the Overview card "Taranis among the peers" (peers-among.js, 17 Dec 2026). Synthetic funds only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const AM = req('../peers-among.js');
const P = req('../peers-core.js');
const M = '−';

test('formatting: 2 decimals, a true minus, a leading + on positive values, 0 without a sign', () => {
  assert.equal(AM.fmtPct(-0.118), M + '11.80%');
  assert.equal(AM.fmtPct(0.048), '+4.80%');
  assert.equal(AM.fmtPct(0), '0.00%');
  assert.equal(AM.fmtPct(-0.00001), '0.00%');                       // rounds to zero: no sign
  assert.equal(AM.fmtPct(null), null); assert.equal(AM.fmtPct(''), null); assert.equal(AM.fmtPct('n/a'), null);
  assert.equal(AM.fmtPp(-11.79), M + '11.79 pp');
  assert.equal(AM.fmtPp(2.5), '+2.50 pp');
  assert.ok(!AM.fmtPct(-0.2).includes('-'), 'no hyphen-minus');
});

test('gap vs median in pp: + is better for Taranis; for drawdown a smaller fall is better', () => {
  const g = AM.gap(-0.118, -0.0001);
  assert.equal(g.verdict, 'worse'); assert.equal(AM.fmtPp(g.pp), M + '11.79 pp');
  assert.equal(AM.gap(0.05, 0.02).verdict, 'better');
  assert.equal(AM.gap(0.0200001, 0.02).verdict, 'equal');
  const dd = AM.gap(-0.2699, -0.1172, true);
  assert.equal(dd.verdict, 'worse'); assert.equal(AM.fmtPp(dd.pp), M + '15.27 pp');
  assert.equal(AM.gap(-0.05, -0.20, true).verdict, 'better');
  assert.equal(AM.gap(0.05, -0.20, true).verdict, 'better');        // a drawdown stored as a positive number reads as a fall
  assert.equal(AM.gap(null, 0.1), null); assert.equal(AM.gap(0.1, null), null);
});

test('standing: percentile 100 = best, quartile chip Q1 = top quarter ... Q4 = bottom quarter', () => {
  const vals = [0.01, 0.02, 0.03, 0.04];
  assert.deepEqual(AM.standing(0.05, vals), { percentile: 100, quartile: 1 });
  assert.deepEqual(AM.standing(0.00, vals), { percentile: 0, quartile: 4 });
  assert.equal(AM.standing(0.025, vals).quartile, 2);
  assert.equal(AM.standing(0.015, vals).quartile, 3);
  assert.equal(AM.standing(null, vals), null); assert.equal(AM.standing(0.1, [null, '']), null);
});

test('position: range mode with the quartiles of the same values; by-rank fallback with few peers', () => {
  const vals = [0, 0.1, 0.2, 0.3, 0.4];
  const p = AM.position(0.2, vals, P.rankAmong(0.2, vals));
  assert.equal(p.mode, 'range'); assert.deepEqual(p.track, [0, 1]); assert.equal(p.median, 0.5); assert.equal(p.dot, 0.5);
  assert.ok(Math.abs(p.band[0] - 0.25) < 1e-12 && Math.abs(p.band[1] - 0.75) < 1e-12);
  assert.deepEqual(AM.quartiles(vals), P.quartiles(vals));          // the same interpolation as PeersCore
  const out = AM.position(-0.4, vals, P.rankAmong(-0.4, vals));     // Taranis below the range: the scale widens, the dot at 0
  assert.equal(out.dot, 0); assert.ok(out.track[0] > 0);
  const few = [0.01, 0.03], r = P.rankAmong(0.02, few);
  const fb = AM.position(0.02, few, r);
  assert.equal(fb.mode, 'rank'); assert.equal(fb.dot, 0.5);         // rank 2 of 3: the middle; rank 1 would sit at the right
  assert.equal(AM.position(0.04, few, P.rankAmong(0.04, few)).dot, 1);
  assert.equal(AM.position(null, vals, null), null);
});

test('rows: same median and rank as before, labels from the reporting month, R / C tags, N/A with a reason', () => {
  const peers = [{ nov: 0.01, sep_nov: 0.02, ytd: 0.05, max_dd: -0.1 }, { nov: -0.02, sep_nov: null, ytd: 0.10, max_dd: -0.3 },
    { nov: 0.03, sep_nov: -0.01, ytd: null, max_dd: null }, { nov: 0, sep_nov: 0.04, ytd: -0.02, max_dd: -0.2 }];
  const tv = { nov: -0.118, sep_nov: -0.1899, ytd: -0.0618, max_dd: null };
  const rs = AM.rows({ tv, bench: { nov: -0.118, ytd: -0.0618 }, period: '2026-11', peers });
  assert.deepEqual(rs.map(r => r.label), ['November 2026', 'Sep–Nov 2026', 'YTD to Nov 2026', 'Max drawdown']);
  for (const r of rs) {
    const vals = peers.map(p => p[r.key]);
    assert.equal(r.med, P.median(vals)); assert.deepEqual(r.rank, P.rankAmong(tv[r.key], vals));
  }
  assert.equal(rs[0].kind, 'r'); assert.equal(rs[1].kind, 'c'); assert.equal(rs[2].kind, 'r');   // sep_nov not stated: C
  assert.equal(rs[0].rankText, '5 / 5'); assert.equal(rs[2].rankText, '4 / 4');                    // funds without a figure left out
  assert.equal(rs[0].tText, M + '11.80%');
  assert.equal(rs[2].tText, M + '6.2%'); assert.equal(rs[2].medText, '+5.0%'); assert.equal(rs[2].gapText, M + '11.2 pp');   // 20 Dec 2026: YTD with one decimal
  assert.ok(Math.abs(rs[2].gap.pp + 11.18) < 1e-9, 'the difference itself is not rounded');
  assert.equal(rs[3].tText, null); assert.equal(rs[3].kind, null); assert.match(rs[3].why.t, /Not available: .*monthly return/);
  assert.equal(rs[3].gap, null); assert.equal(rs[3].rank, null); assert.match(rs[3].why.rank, /Taranis has no figure/);
  assert.match(rs[0].tip, /^Taranis: .11\.80% · Median: \+0\.50% · Percentile: 0$/);
  const none = AM.rows({ tv, bench: {}, period: '2026-11', peers: [] });
  assert.equal(none[0].med, null); assert.match(none[0].why.med, /no peer has this figure/);
});

test('labels follow the reporting month; max drawdown is always C', () => {
  assert.deepEqual(AM.measures('2026-10-31').map(m => m.label).slice(0, 3)[2], 'YTD to Oct 2026');
  assert.equal(AM.measures(null)[2].label, 'YTD');
  assert.equal(AM.kindOf('max_dd', { max_dd: -0.3 }, -0.3), 'c');
  assert.equal(AM.kindOf('nov', {}, -0.1), 'c'); assert.equal(AM.kindOf('nov', { nov: -0.1 }, -0.1), 'r');
  assert.equal(AM.kindOf('nov', { nov: -0.1 }, null), null);
});
