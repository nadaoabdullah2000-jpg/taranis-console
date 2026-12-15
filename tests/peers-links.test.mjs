// The Funds table's Links cell (16 Dec 2026): link field -> one local icon, fixed order, tooltip "Type · domain",
// Link check badge. Test values only (example.com and placeholders), no real fund data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../peers-core.js');

const all = {
  url: 'https://adviserinfo.sec.gov/firm/summary/1',
  iconn_url: 'https://app.iconnections.io/funds/company/1/overview',
  linkedin_url: 'https://www.linkedin.com/company/example-test',
  website_url: 'https://www.example.com/',
  wi_url: 'https://platform.withintelligence.com/explore/funds/1'
};

test('every filled link field gets its icon, always in the order WI, Website, LinkedIn, iConnections, Source', () => {
  const r = P.linkIcons(all);
  assert.deepEqual(r.map(x => x.kind), ['wi', 'website', 'linkedin', 'iconnections', 'source']);
  assert.deepEqual(r.map(x => x.icon), ['wi', 'web', 'linkedin', 'iconn', 'doc']);
  assert.deepEqual(r.map(x => x.field), ['wi_url', 'website_url', 'linkedin_url', 'iconn_url', 'url']);
});

test('an SEC source link is the Source icon (not a separate seal), with its domain in the tooltip', () => {
  const [s] = P.linkIcons({ url: all.url });
  assert.equal(s.kind, 'source'); assert.equal(s.icon, 'doc');
  assert.equal(s.tip, 'Source · adviserinfo.sec.gov/firm/summary/1');
});

test('tooltip and accessible name: "Type · domain/path", www dropped, long paths cut with …', () => {
  const [li] = P.linkIcons({ linkedin_url: all.linkedin_url });
  assert.equal(li.tip, 'LinkedIn · linkedin.com/company/example-test');
  const [w] = P.linkIcons({ website_url: 'https://www.example.com/a/very/long/path/that/keeps/going/and/going/and/going/on' });
  assert.ok(w.tip.endsWith('…')); assert.ok(w.domain.length <= 56);
});

test('empty, blank, non-http and missing fields show nothing; no links at all -> an empty list (the cell shows —)', () => {
  assert.deepEqual(P.linkIcons({}), []);
  assert.deepEqual(P.linkIcons({ url: '', wi_url: null, website_url: '   ', linkedin_url: 'javascript:alert(1)', iconn_url: 'Not found on iConnections' }), []);
  assert.deepEqual(P.linkIcons(null), []);
});

test('a WI ID alone never makes a WI link; an External Allocators list link is not an iConnections profile', () => {
  assert.deepEqual(P.linkIcons({ wi_id: '12345' }), []);
  assert.deepEqual(P.linkIcons({ iconn_url: 'https://app.iconnections.io/list/external/allocator-companies/9' }), []);
});

test('Link check: broken, moved and not answering get a badge and the status in the tooltip; blocked and not run do not', () => {
  const checks = new Map([
    [all.website_url, { status: 'broken', note: 'Page not found (404).' }],
    [all.linkedin_url, { status: 'redirected', note: 'Now goes to x.' }],
    [all.url, { status: 'error', note: 'No answer within 12 s.' }],
    [all.iconn_url, { status: 'blocked', note: 'refuses automated checks' }]]);
  const r = Object.fromEntries(P.linkIcons(all, checks).map(x => [x.kind, x]));
  assert.equal(r.website.warn, 'broken'); assert.match(r.website.tip, /Broken link: Page not found \(404\)\.$/);
  assert.equal(r.linkedin.warn, 'redirected'); assert.match(r.linkedin.tip, /Link moved/);
  assert.equal(r.source.warn, 'error'); assert.match(r.source.tip, /Link not answering/);
  assert.equal(r.iconnections.warn, null); assert.match(r.iconnections.tip, /not checkable/);
  assert.equal(r.wi.warn, null); assert.equal(r.wi.tip, 'WI profile · platform.withintelligence.com/explore/funds/1');
});
