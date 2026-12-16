/* Run with: npm test
   Match review duplicate guard v2 (16 Dec 2026). Every pending new-fund item is
   - blocked  (it IS a stored fund: same id, a numbered "-N" copy of an id, same WI ID or ISIN as an active fund): Add is off;
   - to check (it MAY be one: a share class's WI ID, the same name, or a similar name with a compatible manager and vehicle):
              the matches are shown with evidence, and Add needs a written reason first;
   - clear    (normal Add).
   Merged and deleted funds do not count; inactive (liquidated) funds do. Nothing is merged or rejected automatically.
   Invented funds and identifiers only (T-… WI IDs, XS0000000… ISINs). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { launchBrowser, browserAvailable } from './helpers/browser.mjs';
import { openPeers, stop, fixturePeers } from './helpers/peers-stub.mjs';
const P = createRequire(import.meta.url)('../peers-core.js');

const STORED = [
  { id: 'tst-31', name: 'Stored Alpha Fund', manager: 'Alpha Partners', veh: 'HF / LP', status: 'active', wi_id: 'T-9001', identifier: 'ISIN XS0000000017; CRD 123456' },
  { id: 'tst-32', name: 'Stored Beta Fund', manager: 'Beta Capital', status: 'active', wi_id: null },
  { id: 'tst-33', name: 'Merged Gamma Fund', manager: 'Gamma Partners', status: 'merged', merged_into: 'tst-31', wi_id: 'T-9003', identifier: 'ISIN XS0000000033' },
  { id: 'tst-34', name: 'Deleted Delta Fund', manager: 'Delta Partners', status: 'active', wi_id: 'T-9004', deleted_at: '2026-12-01T00:00:00Z' },
  // an offshore fund that has a UCITS class filed under it (the class may really be a separate fund)
  { id: 'tst-35', name: 'Kestrel Ridge Smaller Companies', manager: 'Kestrel Ridge Management', veh: 'HF / LP', domicile: 'Cayman Islands', status: 'active', wi_id: 'T-9035' },
  { id: 'tst-36', name: 'Larkspur European Long/Short UCITS', manager: 'Larkspur Asset Management', veh: 'UCITS', domicile: 'Ireland', status: 'active', wi_id: null },
  { id: 'tst-37', name: 'Osprey Global Opportunities Fund', manager: 'Osprey Capital', veh: 'HF / LP', status: 'active' },
  { id: 'tst-38', name: 'Osprey Asia Value Fund', manager: 'Osprey Capital', veh: 'HF / LP', status: 'active' },
  { id: 'tst-39', name: 'Wren Market Neutral UCITS', manager: 'Wren Partners', veh: 'UCITS', status: 'active' },
  { id: 'tst-40', name: 'Inactive Epsilon Fund', manager: 'Epsilon Partners', status: 'inactive', wi_id: 'T-9040' },
  { id: 'tst-41', name: 'Heron Partners Tech Disruption L/S', manager: 'Heron Partners', veh: 'HF / LP', status: 'active' }];
const CLASSES = [{ id: 1, peer_id: 'tst-32', wi_id: 'T-9002-C', name: 'Stored Beta Fund Class C' },
  { id: 2, peer_id: 'tst-33', wi_id: 'T-9003-B', name: 'Merged Gamma Class B' }, { id: 3, peer_id: 'tst-34', wi_id: 'T-9004-B', name: 'Deleted Delta Class B' },
  { id: 4, peer_id: 'tst-35', wi_id: 'T-9500', name: 'Kestrel Ridge Smaller Companies UCITS Fund - Class A EUR' }];
const ISINS = [{ peer_id: 'tst-32', id_type: 'ISIN', id_value: 'XS0000000025' }, { peer_id: 'tst-34', id_type: 'ISIN', id_value: 'XS0000000041' }];
const IX = P.dupIndex(STORED, CLASSES, ISINS);
const chk = (inc) => P.dupCheck(inc, IX);
const rules = (inc) => chk(inc).hits.map(h => [h.level, h.rule, h.peerId]);

// ------------------------------------------------------------------------------------------------- blocked
test('blocked: the WI ID is an active fund\'s WI ID (spaces ignored)', () => {
  assert.deepEqual(rules({ name: 'Incoming One', wi_id: ' T-9001 ' }), [['block', 'wi_id', 'tst-31']]);
  assert.equal(chk({ name: 'Incoming One', wi_id: 'T-9001' }).outcome, 'blocked');
});
test('blocked: the ISIN belongs to an active fund (identifier text or stored identifiers)', () => {
  assert.deepEqual(rules({ name: 'Incoming Four', identifier: 'ISIN XS0000000017' }), [['block', 'isin', 'tst-31']]);
  assert.deepEqual(rules({ name: 'Incoming Four', isin: 'xs0000000025' }), [['block', 'isin', 'tst-32']]);
});
test('blocked: a numbered "-N" copy of a stored id, and an id that is already stored', () => {
  assert.deepEqual(rules({ id: 'tst-31-2', name: 'Completely Other Name' }), [['block', 'suffix_id', 'tst-31']]);
  assert.deepEqual(rules({ id: 'tst-32', name: 'Completely Other Name' }), [['block', 'id', 'tst-32']]);
  assert.equal(chk({ id: 'wi-4242', name: 'Completely Other Name' }).outcome, 'clear', 'wi-<number> ids are not numbered copies');
  assert.equal(chk({ id: 'tst-99-2', name: 'Completely Other Name' }).outcome, 'clear', 'no stored base id');
  assert.equal(P.suffixCopyOf('tst-31-3', new Set(['tst-31'])), 'tst-31');
  assert.equal(P.suffixCopyOf('wi-123', new Set(['wi'])), null);
  assert.equal(P.suffixCopyOf('tst-31', new Map([['tst-31', {}]])), null);
});
test('inactive (liquidated) funds still count: the same fund again is blocked', () => {
  assert.deepEqual(rules({ name: 'Incoming Liquidated', wi_id: 'T-9040' }), [['block', 'wi_id', 'tst-40']]);
  assert.equal(chk({ name: 'inactive epsilon fund' }).outcome, 'review');
});
test('merged and deleted funds do not count (WI ID, share classes, ISINs, names)', () => {
  for (const inc of [{ wi_id: 'T-9003' }, { wi_id: 'T-9003-B' }, { identifier: 'XS0000000033' }, { name: 'Merged Gamma Fund', manager: 'Gamma Partners' },
    { wi_id: 'T-9004' }, { wi_id: 'T-9004-B' }, { isin: 'XS0000000041' }, { name: 'Deleted Delta Fund', manager: 'Delta Partners' }]) assert.equal(chk(inc).outcome, 'clear', JSON.stringify(inc));
});

// ------------------------------------------------------------------------------------------------- needs review
test('to check: a share class\'s WI ID (the class may be a separate vehicle), never blocked', () => {
  const r = chk({ id: 'n8n-902', name: 'Kestrel Ridge Smaller Companies UCITS Fund', manager: 'Kestrel Ridge Management', wi_id: 'T-9500' });
  assert.equal(r.outcome, 'review');
  assert.deepEqual(r.hits.map(h => [h.level, h.rule, h.peerId, h.className]), [['review', 'share_class', 'tst-35', 'Kestrel Ridge Smaller Companies UCITS Fund - Class A EUR']]);
});
test('to check: a similar name with the same manager and vehicle (a WI UCITS class record vs the stored UCITS row)', () => {
  const r = chk({ name: 'Larkspur European Equity Long/Short UCITS Fund - Class I USD Acc', manager: 'Larkspur Partners' });
  assert.equal(r.outcome, 'review');
  const [h] = r.hits;
  assert.equal(h.rule, 'similar'); assert.equal(h.peerId, 'tst-36');
  assert.deepEqual(h.evidence, { how: 'same', similarity: 1, manager: 'same', vehicle: 'same' });
});
test('to check: the same name (case and spaces ignored), even when the manager differs', () => {
  assert.deepEqual(rules({ name: '  stored   BETA fund ', manager: 'Someone Else' }), [['review', 'name', 'tst-32']]);
});
test('to check: a probable duplicate of one manager (one name contains the other)', () => {
  const r = chk({ name: 'Heron Partners Fund', manager: 'Heron Partners', veh: 'HF / LP' });
  assert.equal(r.outcome, 'review'); assert.equal(r.hits[0].peerId, 'tst-41'); assert.equal(r.hits[0].evidence.how, 'contains');
});
test('a known-different pair suppresses the similar-name check between those funds', () => {
  const inc = { id: 'wi-777', name: 'Wren Market Neutral Focus UCITS', manager: 'Wren Partners' };
  assert.equal(chk(inc).outcome, 'review');
  assert.equal(P.dupCheck(inc, P.dupIndex(STORED, CLASSES, ISINS, [['tst-39', 'wi-777']])).outcome, 'clear');
  assert.equal(P.dupCheck({ id: 'n8n-1', wi_id: '777', name: inc.name, manager: inc.manager }, P.dupIndex(STORED, CLASSES, ISINS, [['wi-777', 'tst-39']])).outcome, 'clear', 'wi-<WI ID> names the incoming fund too');
  // the shipped list: the nine pairs a person ruled different (fund ids only)
  assert.equal(P.KNOWN_DIFFERENT.length, 9);
  assert.ok(P.KNOWN_DIFFERENT.every(p => p.length === 2 && p.every(x => /^(tms|wi)-[a-z0-9-]+$/.test(x))));
});

// ------------------------------------------------------------------------------------------------- clear
test('clear: an offshore fund\'s UCITS twin (same manager, different vehicle)', () => {
  assert.equal(chk({ name: 'Osprey Global Opportunities UCITS Fund', manager: 'Osprey Capital' }).outcome, 'clear');
  assert.equal(chk({ name: 'Osprey Global Opportunities Fund Ltd', manager: 'Osprey Capital', veh: 'HF / LP' }).outcome, 'review', 'the same vehicle is checked');
});
test('clear: a different fund of the same manager with a different core name', () => {
  assert.equal(chk({ name: 'Osprey Biotech Fund', manager: 'Osprey Capital', veh: 'HF / LP' }).outcome, 'clear');
});
test('clear: a genuinely new fund; empty input', () => {
  assert.equal(chk({ name: 'Genuinely New Fund', manager: 'Newco Partners', wi_id: 'T-8888', identifier: 'ISIN XS0000000099' }).outcome, 'clear');
  assert.equal(chk({}).outcome, 'clear'); assert.equal(chk(null).outcome, 'clear');
});

// ------------------------------------------------------------------------------------------------- the rule's parts
test('core names, trigram similarity (pg_trgm\'s), manager token, vehicle', () => {
  assert.equal(P.coreName('Larkspur European Equity Long/Short UCITS Fund - Class I USD Acc'), 'larkspur european long short');
  assert.equal(P.coreName('The Sample Fund - CLASS B'), 'sample');
  assert.equal(Math.round(P.trigramSimilarity('word', 'words') * 1e4) / 1e4, 0.5714, 'pg_trgm gives 0.571429');
  assert.equal(P.trigramSimilarity('', 'abc'), 0);
  assert.equal(P.managerToken('The Kestrel Group LLP'), 'kestrel');
  assert.equal(P.vehicleOf(null, 'X UCITS Fund'), 'UCITS'); assert.equal(P.vehicleOf('Other', 'X UCITS Fund'), 'UCITS');
  assert.equal(P.vehicleOf('UCITS', 'X Long-Short ETF (UCITS)'), 'ETF'); assert.equal(P.vehicleOf('HF / LP', 'X'), 'HF / LP'); assert.equal(P.vehicleOf('', 'X'), '');
  assert.equal(P.similarName({ name: 'Short' }, { name: 'Short' }), null, 'core names under 6 characters are not compared');
  assert.equal(P.similarName({ name: 'Aldgate Value Fund', manager: 'Brook Capital' }, { name: 'Aldgate Value Fund', manager: 'Marlow Partners' }), null, 'unrelated managers');
  assert.equal(P.similarName({ name: 'Aldgate Value Fund', manager: 'Aldgate' }, { name: 'Aldgate Value', manager: '' }).manager, 'unknown');
});
test('v2.1 distinguishing words: sub-funds of one manager that differ by a region or a named variant are not raised', () => {
  const ix = P.dupIndex([
    { id: 'tst-51', name: 'Merlin UK Equity Absolute Return Fund', manager: 'Merlin', status: 'active' },
    { id: 'tst-52', name: 'Merlin American Extended Alpha UCITS Fund', manager: 'Merlin Invest', status: 'active' },
    { id: 'tst-53', name: 'Merlin American Absolute Alpha UCITS', manager: 'Merlin Invest', veh: 'UCITS', status: 'active' },
    { id: 'tst-54', name: 'Corvid Adaptive Equity Market Neutral UCITS Fund', manager: 'Corvid Capital Management', veh: 'UCITS', status: 'active' },
    { id: 'tst-55', name: 'Corvid Delphi Long-Short Equity UCITS', manager: 'Corvid Capital Management', veh: 'UCITS', status: 'active' },
    { id: 'tst-56', name: 'Corvid Quant Fund', manager: 'Corvid Capital Management', veh: 'HF / LP', status: 'active' }], [], []);
  const hits = (inc) => P.dupCheck(inc, ix).hits.map(h => h.peerId);
  // European vs UK (both sides name a region the other lacks): a different sub-fund
  assert.deepEqual(hits({ name: 'Merlin European Absolute Return Fund', manager: 'Merlin' }), []);
  // Absolute vs Extended: only the Absolute Alpha fund is raised, not the Extended Alpha one
  assert.deepEqual(hits({ name: 'Merlin American Absolute Alpha UCITS Fund - Institutional Class A (USD)', manager: 'Merlin Invest' }), ['tst-53']);
  // a named variant on one side only (Adaptive, Delphi): a different fund
  assert.deepEqual(hits({ name: 'Corvid Equity Market Neutral Fund', manager: 'Corvid Capital Management' }), []);
  assert.deepEqual(hits({ name: 'Corvid Long-Short Equity Fund', manager: 'Corvid Capital Management' }), []);
  // the same variant on both sides, or a region on one side only, is still raised (WI names often leave the region out)
  assert.deepEqual(hits({ name: 'Corvid Adaptive Equity Market Neutral - Class IAU1 USD', manager: 'Corvid Capital Management' }), ['tst-54']);
  assert.deepEqual(hits({ name: 'Corvid Global Quant Fund', manager: 'Corvid Capital Management' }), ['tst-56']);
  assert.equal(P.distinguishingWord('merlin european absolute return', 'merlin uk absolute return'), 'europe / uk');
  assert.equal(P.distinguishingWord('corvid market neutral', 'corvid adaptive market neutral'), 'adaptive');
  assert.equal(P.distinguishingWord('corvid europe long short', 'corvid european long short'), null, 'Europe and European are one region');
  assert.equal(P.distinguishingWord('corvid absolute return', 'corvid return'), null, '"Absolute" alone is a strategy word, not a named variant');
});
test('override reason: required, at least a short sentence', () => {
  for (const s of ['', '   ', 'no', 'different']) assert.equal(P.overrideReasonOk(s), false, JSON.stringify(s));
  assert.equal(P.overrideReasonOk('Separate UCITS vehicle'), true);
});

// ------------------------------------------------------------------------------------------------- the import (Excel)
test('import: a new row whose id is a numbered copy of a stored id is not imported', () => {
  const O = createRequire(import.meta.url)('../peers-ops.js');
  const rows = [['Fund', 'id', 'Manager'], ['Stored Alpha Fund copy', 'tst-31-2', 'Alpha Partners'], ['Brand New Fund', 'tst-500', 'Newco']];
  const plan = O.importPlan(rows, 0, STORED.filter(p => !p.deleted_at), {});
  const byId = Object.fromEntries(plan.records.map(r => [r.data.id, r.match]));
  assert.equal(byId['tst-31-2'].action, 'duplicate'); assert.equal(byId['tst-31-2'].copyOf, 'tst-31');
  assert.match(byId['tst-31-2'].reason, /numbered copy of the stored fund tst-31/);
  assert.equal(byId['tst-500'].action, 'insert');
  assert.ok(!O.buildPayload(plan, { runName: 't' }).peers.some(p => p.id === 'tst-31-2'), 'not sent');
});

// ---------------------------------------------------------------------------------------------------- the page
const Q = (id, inc, candidates, reason) => ({ id, kind: 'peer', status: 'pending', reason: reason || 'Test item.', candidates: candidates || [], incoming: Object.assign({ id: 'n8n-' + id }, inc) });
const QUEUE = [
  Q(901, { name: 'Incoming One', manager: 'Unrelated Holdings', wi_id: 'T-9001' }, ['tst-31']),
  Q(902, { name: 'Kestrel Ridge Smaller Companies UCITS Fund', manager: 'Kestrel Ridge Management', wi_id: 'T-9500', domicile: 'Ireland' }),
  Q(903, { name: 'Larkspur European Equity Long/Short UCITS Fund - Class I USD Acc', manager: 'Larkspur Partners', wi_id: 'T-7001' }, ['tst-36']),
  Q(904, { name: 'Incoming Four', manager: 'Unrelated Holdings', wi_id: 'T-7778', identifier: 'ISIN XS0000000025' }),
  Q(905, { name: 'Genuinely New Fund', manager: 'Newco Partners', wi_id: 'T-8888' }, ['tst-6']),
  Q(906, { name: 'Incoming Six', manager: 'Unrelated Holdings', wi_id: 'T-9003' }),
  Q(907, { name: 'Osprey Global Opportunities UCITS Fund', manager: 'Osprey Capital', wi_id: 'T-7002' }),
  Q(908, { id: 'tst-31-2', name: 'Stored Alpha Copy', manager: 'Alpha Partners' }),
  Q(909, { name: 'stored beta  FUND', manager: 'Unrelated Holdings', wi_id: 'T-7003' })];
const tables = () => ({ peer_review_queue: QUEUE, peer_share_classes: CLASSES, peer_identifiers: ISINS });
const reviewPeers = () => fixturePeers().concat(STORED.filter(p => !p.deleted_at));
const RPC = () => { window.__calls = []; window.supaRpc = async (fn, args) => { window.__calls.push([fn, args]);
  return { queue_id: args.p_queue_id, action: args.p_action, dry_run: args.p_dry_run !== false, plan_id: 'plan-test', plan: args.p_action === 'approve' ? { insert: 'n8n-x', name: 'x' } : { reject: args.p_queue_id } }; }; };
const calls = (p) => p.evaluate(() => window.__calls.map(c => [c[1].p_queue_id, c[1].p_action, c[1].p_dry_run === false ? 'write' : 'preview']));

test('browser: blocked, to check and clear items; the summary and the filter', { skip: !browserAvailable }, async () => {
  const b = await launchBrowser();
  try {
    const p = await openPeers(b, { hash: 'tab=review', peers: reviewPeers(), tables: tables(), init: RPC });
    await p.waitForSelector('.pz-rv[data-queue="901"]');
    const card = (id) => p.locator('.pz-rv[data-queue="' + id + '"]');
    const addBtn = (id) => card(id).locator('button[data-act="approve"], button:has-text("Add as a new peer")').first();
    const expect = { 901: ['blocked', 'wi_id'], 902: ['review', 'share_class'], 903: ['review', 'similar'], 904: ['blocked', 'isin'], 905: ['clear', null],
      906: ['clear', null], 907: ['clear', null], 908: ['blocked', 'suffix_id'], 909: ['review', 'name'] };
    for (const [id, [g, rule]] of Object.entries(expect)) {
      assert.equal(await card(id).getAttribute('data-guard'), g, 'card ' + id);
      assert.equal(await card(id).getAttribute('data-dup'), rule, 'rule ' + id);
      assert.equal(await addBtn(id).isDisabled(), g !== 'clear', 'Add on ' + id);
    }
    assert.match(await card(901).locator('.pz-dup').innerText(), /"Add as a new peer" is off: With Intelligence ID T-9001 is already Stored Alpha Fund's WI ID\./);
    assert.match(await card(904).locator('.pz-dup').innerText(), /ISIN XS0000000025 already belongs to Stored Beta Fund/);
    assert.match(await card(908).locator('.pz-dup').innerText(), /tst-31-2 is a numbered copy of the stored fund Stored Alpha Fund/);
    assert.match(await card(908).locator('.pz-dup').innerText(), /needs its own id from the sender/);
    // to check: the evidence (name similarity, manager, vehicle, domicile)
    const ev = await card(903).locator('.pz-dupcheck').innerText();
    assert.match(ev, /Check before adding:/); assert.match(ev, /Larkspur European Long\/Short UCITS/);
    assert.match(ev, /Name similarity\s+100% \(same core name\)/); assert.match(ev, /Manager\s+Larkspur Partners · stored: Larkspur Asset Management \(same\)/);
    assert.match(ev, /Vehicle\s+UCITS · stored: UCITS/); assert.match(ev, /Domicile\s+not stated · stored: Ireland/);
    assert.match(await card(902).locator('.pz-dupcheck').innerText(), /is a share class of Kestrel Ridge Smaller Companies \(Kestrel Ridge Smaller Companies UCITS Fund - Class A EUR\)/);
    assert.match(await card(902).locator('.pz-dupcheck').innerText(), /separate vehicle/);
    // summary and filter
    assert.match(await p.locator('.pz-guard-sum').innerText(), /Duplicate check of the 9 new-fund items: 3 already stored .* 3 to check .* 3 clear\./);
    await p.locator('.pz-guard-filter button[data-f="review"]').click();
    assert.deepEqual(await p.locator('.pz-rv').evaluateAll(n => n.map(x => x.dataset.queue)), ['902', '903', '909']);
    await p.locator('.pz-guard-filter button[data-f="blocked"]').click();
    assert.deepEqual(await p.locator('.pz-rv').evaluateAll(n => n.map(x => x.dataset.queue)), ['901', '904', '908']);
    await p.locator('.pz-guard-filter button[data-f="all"]').click();
    assert.equal(await p.locator('.pz-rv').count(), 9);
    // a switched-off Add writes nothing; a clear item adds as before (preview first)
    await addBtn(901).click({ force: true });
    assert.equal(await card(902).locator('.pz-override').isVisible(), false, 'a to-check item has no one-click Add');
    assert.deepEqual(await calls(p), []);
    await addBtn(905).click();
    await card(905).locator('.pz-preview').waitFor();
    assert.deepEqual(await calls(p), [[905, 'approve', 'preview']]);
    assert.deepEqual(p.__errors, []);
  } finally { await b.close(); stop(); }
});

test('browser: the override needs a written reason; nothing is written until the preview is confirmed', { skip: !browserAvailable }, async () => {
  const b = await launchBrowser();
  try {
    const p = await openPeers(b, { hash: 'tab=review', peers: reviewPeers(), tables: tables(), init: RPC });
    const card = p.locator('.pz-rv[data-queue="902"]');
    await card.waitFor();
    const form = card.locator('.pz-override'), add = form.locator('button[data-act="approve"]');
    assert.equal(await form.isVisible(), false);
    await card.locator('button', { hasText: 'This is a different fund' }).click();
    assert.equal(await form.isVisible(), true);
    assert.equal(await add.isDisabled(), true);
    await form.locator('textarea').fill('no');
    assert.equal(await add.isDisabled(), true, 'too short');
    await add.click({ force: true });
    assert.deepEqual(await calls(p), [], 'nothing asked without a reason');
    await form.locator('textarea').fill('Separate Irish UCITS vehicle with its own ISINs');
    assert.equal(await add.isDisabled(), false);
    await add.click();
    await card.locator('.pz-preview').waitFor();
    assert.match(await card.locator('.pz-preview').innerText(), /A different fund, because: Separate Irish UCITS vehicle with its own ISINs/);
    assert.deepEqual(await calls(p), [[902, 'approve', 'preview']], 'a preview only: nothing written');
    await card.locator('.pz-preview button', { hasText: 'Confirm: add as a different fund' }).click();
    await p.waitForFunction(() => window.__calls.length === 2);
    // v3: the written reason goes with the preview and with the write (p_note, kept in the decision log)
    assert.equal(await p.evaluate(() => window.__calls[0][1].p_note), 'Separate Irish UCITS vehicle with its own ISINs');
    assert.deepEqual(await p.evaluate(() => window.__calls[1][1]), { p_queue_id: 902, p_action: 'approve', p_target: null, p_dry_run: false, p_plan: 'plan-test', p_note: 'Separate Irish UCITS vehicle with its own ISINs' });
    // closing as the same fund stays available on a to-check item (preview first)
    const c3 = p.locator('.pz-rv[data-queue="903"]');
    await c3.locator('button', { hasText: 'Close: the same fund as Larkspur European Long/Short UCITS' }).click();
    await c3.locator('.pz-preview').waitFor();
    assert.deepEqual((await calls(p)).slice(-1), [[903, 'reject', 'preview']]);
    // the merge into a candidate stays as it was
    await c3.locator('button', { hasText: 'Preview merge with Larkspur European Long/Short UCITS' }).click();
    await p.waitForFunction(() => window.__calls.some(c => c[1].p_action === 'merge' && c[1].p_target === 'tst-36'));
    assert.deepEqual(p.__errors, []);
  } finally { await b.close(); stop(); }
});
