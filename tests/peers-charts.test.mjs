/* Run with: npm test
   Taranis's Peers charts (peers-charts.js, 14 Dec 2026): nulls never plotted as 0, Taranis highlighted, every mark clickable
   (data-peer), title / units / as-of present. Invented funds only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../peers-charts.js');

const rows = [
  { id: 'a', name: 'Fund A', nov: 0.05, sepnov: 0.10, ytd: 0.2, aum: 120, bucket: 'High' },
  { id: 'b', name: 'Fund B', nov: -0.02, sepnov: null, ytd: null, aum: 900, bucket: 'Medium' },
  { id: 'c', name: 'Fund C', nov: null, sepnov: 0.01, ytd: -0.1, aum: null, bucket: 'Low' }
];
const marks = (svg) => (svg.match(/data-peer="[^"]+"/g) || []).map(s => s.slice(11, -1));

test('ranked bars: a null is left out (not drawn at 0), Taranis is a highlighted bar, the median line is drawn', () => {
  const r = C.rankedBars({ rows, valueKey: 'nov', labelKey: 'name', idKey: 'id', taranis: { label: 'Taranis', value: -0.118 }, median: 0.015, title: 'Nov 2026 return', asOf: '2026-11-30' });
  assert.equal(r.dropped, 1); assert.equal(r.plotted, 3);
  assert.deepEqual(marks(r.svg), ['a', 'b', 'taranis'], 'sorted by return, highest first');
  assert.match(r.svg, /pc-taranis/); assert.match(r.svg, /pc-median/); assert.match(r.svg, /As of 2026-11-30/);
  assert.match(r.svg, /<title>Nov 2026 return<\/title>/); assert.match(r.svg, /Return \(%\)/);
});

test('scatter: only rows with both values; log AUM axis drops non-positive AUM; the count left out is shown', () => {
  const r = C.scatter({ rows, xKey: 'aum', yKey: 'ytd', idKey: 'id', labelKey: 'name', colorKey: 'bucket', logX: true, xFmt: 'm', title: 'YTD vs AUM', asOf: '2026-11-30', xLabel: 'Fund AUM (m, log)', yLabel: 'YTD (%)' });
  assert.equal(r.plotted, 1); assert.equal(r.dropped, 2);
  assert.match(r.svg, /2 without both figures not shown/);
  assert.deepEqual(marks(r.svg), ['a']);
});

test('histogram ignores nulls and marks Taranis', () => {
  const r = C.histogram({ values: [0.01, null, -0.05, 0.03, undefined], taranis: -0.118, title: 'Nov distribution', asOf: '2026-11-30' });
  assert.equal(r.plotted, 3); assert.equal(r.dropped, 2); assert.match(r.svg, /Taranis -11\.8%/);
});

test('coverage counts a null as missing, never as a value', () => {
  const r = C.coverage({ rows, fields: [{ key: 'ytd', label: 'YTD' }, { key: 'aum', label: 'AUM' }], title: 'Data coverage', asOf: '2026-11-30' });
  assert.match(r.svg, /2 of 3/); assert.match(r.svg, />67%</);
});

test('over time: a missing month breaks the line instead of dropping to 0', () => {
  const r = C.overTime({ periods: ['2026-09', '2026-10', '2026-11'], series: [{ name: 'Taranis', taranis: true, points: [{ period: '2026-09', value: 0.0571 }, { period: '2026-11', value: -0.118 }] }], title: 'Over time', asOf: '2026-11-30' });
  const d = r.svg.match(/<path d="([^"]+)"/)[1];
  assert.equal((d.match(/M/g) || []).length, 2, 'two separate segments');
  assert.equal(C.overTime({ periods: [], series: [], title: 't' }).plotted, 0);
});

test('an empty chart says so instead of drawing zeros', () => {
  assert.match(C.rankedBars({ rows: [{ id: 'x', name: 'X', nov: null }], valueKey: 'nov', labelKey: 'name', idKey: 'id', title: 'T' }).svg, /No figures to plot/);
});

test('17 Dec 2026: scatter legend lists only the buckets present; Taranis is a diamond in its reserved gold (Secondary #C48500, Taranis palette)', () => {
  const r = C.scatter({ rows, xKey: 'nov', yKey: 'ytd', idKey: 'id', labelKey: 'name', colorKey: 'bucket', taranis: { x: -0.118, y: -0.09 }, title: 'T' });
  assert.match(r.svg, />High</); assert.doesNotMatch(r.svg, />Medium</); assert.doesNotMatch(r.svg, />Low</);
  assert.match(r.svg, /pc-taranis[^>]*><path[^>]*#C48500/);
  assert.ok(!C.SERIES.some(c => /C2620E/i.test(c)) && !/C2620E/i.test(C.BUCKET_COLOURS.Medium), 'no orange peer colour');
  assert.ok(!C.SERIES.some(c => /#C48500/i.test(c)) && !Object.values(C.BUCKET_COLOURS).some(c => /#C48500/i.test(c)), 'no peer or bucket colour takes the Taranis gold');
});
