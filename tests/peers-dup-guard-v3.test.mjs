/* Run with: npm test
   Match review duplicate guard v3 (16 Dec 2026), on top of v2 (peers-review-dup-guard.test.mjs):
   - legal_name: a legal-fund name that only names the manager ("<Brand> Master Fund Limited"), when that manager has ONE stored
     fund (a numbered copy "<id>-2" counts as the same fund), is "to check" against that fund; the copy is named, not a second hit;
   - a display-only hint "possibly the same fund" (TMS strategy record vs With Intelligence legal fund, or a reviewed list) that
     never blocks Add and never changes data;
   - the known-different pairs come from the table peer_distinct_pairs when it can be read, else the in-code list;
   - the "different fund" reason goes to the database as p_note, and the decision still works when the database does not take it;
   - the Excel import runs the same check on its new funds (blocked: not imported; to check: held unless the row gives a reason).
   Legitimate separate vehicles and share classes are not blocked. Invented funds and identifiers only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { launchBrowser, browserAvailable } from './helpers/browser.mjs';
import { openPeers, stop, fixturePeers } from './helpers/peers-stub.mjs';
const req = createRequire(import.meta.url);
const P = req('../peers-core.js');
const O = req('../peers-ops.js');

const KITE = 'tms-kite-capital-asia-equity-l-s';
const STORED = [
  // one manager, one TMS strategy record stored twice (the numbered copy), bucket Medium
  { id: KITE, src: 'TMS', name: 'Kite Capital Asia Equity L/S', manager: 'Kite Capital Management', veh: 'HF / LP', bucket: 'Medium', status: 'active' },
  { id: KITE + '-2', src: 'TMS', name: 'Kite Capital Asia Equity L/S', manager: 'Kite Capital Management', veh: 'HF / LP', bucket: 'Medium', status: 'active' },
  // one manager with two stored funds
  { id: 'tst-61', name: 'Osprey Global Opportunities Fund', manager: 'Osprey Capital', veh: 'HF / LP', status: 'active' },
  { id: 'tst-62', name: 'Osprey Asia Value Fund', manager: 'Osprey Capital', veh: 'HF / LP', status: 'active' },
  // a TMS strategy record and a WI legal fund of one manager (the hint rule)
  { id: 'tms-plover-tech-l-s', src: 'TMS', name: 'Plover Tech L/S', manager: 'Plover Partners', veh: 'HF / LP', status: 'active' },
  { id: 'wi-71001', src: 'WI', name: 'Plover Master Fund Ltd', manager: 'Plover Partners', veh: 'HF / LP', wi_id: '71001', status: 'active' },
  // a TMS-only manager (a pending WI item of this manager gets the hint)
  { id: 'tms-sandpiper-software-l-s', src: 'TMS', name: 'Sandpiper Software L/S', manager: 'Sandpiper Investment Management', veh: 'HF / LP', status: 'active' },
  // the split of one manager's fund into an Irish UCITS fund and a Cayman fund (each its own WI ID and share classes)
  { id: 'wi-72001', name: 'Tern Smaller Companies Fund', manager: 'Tern Asset Management', veh: 'HF / LP', domicile: 'Cayman Islands', wi_id: '72001', status: 'active' },
  { id: 'wi-72002', name: 'Tern Smaller Companies UCITS Fund', manager: 'Tern Asset Management', veh: 'UCITS', domicile: 'Ireland', wi_id: '72002', status: 'active' }];
const CLASSES = [
  { id: 57, peer_id: 'wi-72002', wi_id: '72101', name: 'Tern Smaller Companies UCITS Fund - Class A EUR' },
  { id: 58, peer_id: 'wi-72002', wi_id: '72102', name: 'Tern Smaller Companies UCITS Fund - Class B USD' },
  { id: 61, peer_id: 'wi-72001', wi_id: '72105', name: 'Tern Smaller Companies Fund - Class A USD' }];
const ISINS = [{ peer_id: 'wi-72002', id_type: 'ISIN', id_value: 'XS0000000702' }];
const IX = P.dupIndex(STORED, CLASSES, ISINS);
const chk = (inc, ix) => P.dupCheck(inc, ix || IX);
const OXB = { name: 'Kite Master Fund Limited', manager: 'Kite Capital Management', veh: 'HF / LP', wi_id: '74001', domicile: 'Cayman Islands', bucket: 'Low' };

// ------------------------------------------------------------------------------------------------- legal_name (the Oxbow case)
test('legal_name: a legal-fund name of a one-fund manager is "to check" against the main record; the copy is named', () => {
  const r = chk(OXB);
  assert.equal(r.outcome, 'review');
  assert.equal(r.hits.length, 1, 'one hit: the copy is folded into the main record');
  const [h] = r.hits;
  assert.equal(h.rule, 'legal_name'); assert.equal(h.peerId, KITE); assert.deepEqual(h.copies, [KITE + '-2']);
  assert.deepEqual(h.evidence, { how: 'legal_name', brand: 'kite', legalWords: 'master fund limited', manager: 'same', vehicle: 'same', fundsOfManager: 1 });
  assert.ok(P.trigramSimilarity(P.coreName(OXB.name), P.coreName(STORED[0].name)) < 0.6, 'the similar-name rule alone does not see it');
});
test('legal_name: not raised for a manager with two funds, another brand, another vehicle, or a known-different pair', () => {
  assert.equal(chk({ name: 'Osprey Master Fund Ltd', manager: 'Osprey Capital', veh: 'HF / LP' }).outcome, 'clear', 'which of the two funds? not raised');
  assert.equal(chk({ name: 'Kite Ridge Master Fund', manager: 'Kite Capital Management' }).outcome, 'clear', '"Ridge" is not a word of the manager');
  assert.equal(chk({ name: 'Kite Master Fund', manager: 'Kite Capital Management', veh: 'UCITS' }).outcome, 'clear', 'a UCITS twin');
  assert.equal(chk({ name: 'Kite Asia Fund Limited', manager: 'Kite Capital Management' }).hits.every(h => h.rule !== 'legal_name'), true, '"Asia" names a strategy');
  const ix = P.dupIndex(STORED, CLASSES, ISINS, [['wi-74001', KITE]]);
  assert.equal(chk(OXB, ix).outcome, 'clear', 'a person ruled them different');
  assert.deepEqual(P.brandOf('Kite Master Fund Limited - Class B'), { brand: ['kite'], legal: ['master', 'fund', 'limited'] });
});
test('a hit on the numbered copy alone names its main record; the main record\'s hit lists the copy', () => {
  const r = chk({ name: 'kite capital asia equity l/s', manager: 'Someone' });
  assert.deepEqual(r.hits.map(h => [h.rule, h.peerId, (h.copies || []).join()]), [['name', KITE, KITE + '-2']]);
  assert.equal(IX.copyOf.get(KITE + '-2'), KITE); assert.equal(IX.copyOf.get('wi-72002'), undefined);
});

// ------------------------------------------------------------------------------------------------- separate vehicles stay addable
test('legitimate separate vehicles and share classes are not blocked (a UCITS / Cayman split, twins, several funds of a manager)', () => {
  const others = P.dupIndex(STORED.filter(p => p.id !== 'wi-72002'), CLASSES.filter(c => c.peer_id !== 'wi-72002'), []);
  // the UCITS fund arriving as its own fund, next to the Cayman fund of the same manager: clear
  assert.equal(chk({ name: 'Tern Smaller Companies UCITS Fund', manager: 'Tern Asset Management', veh: 'UCITS', wi_id: '72002' }, others).outcome, 'clear');
  // a UCITS class arriving as a fund: to check against the UCITS fund it belongs to (never blocked, never the Cayman fund)
  const c = chk({ name: 'Tern Smaller Companies UCITS Fund - Class A EUR', manager: 'Tern Asset Management', wi_id: '72101' });
  assert.equal(c.outcome, 'review'); assert.deepEqual(c.hits.map(h => [h.rule, h.peerId]), [['share_class', 'wi-72002'], ['similar', 'wi-72002']].slice(0, c.hits.length));
  assert.equal(c.hits[0].peerId, 'wi-72002');
  // the Cayman fund's class stays with the Cayman fund
  assert.equal(chk({ name: 'Tern Cayman Class', wi_id: '72105' }).hits[0].peerId, 'wi-72001');
  // a further fund of a manager that already has two funds; a different fund of the one-fund manager with its own name
  assert.equal(chk({ name: 'Osprey Biotech Fund', manager: 'Osprey Capital', veh: 'HF / LP' }).outcome, 'clear');
  assert.equal(chk({ name: 'Kite Japan Long Only Fund', manager: 'Kite Capital Management', veh: 'HF / LP' }).outcome, 'clear');
  // a share class with its own ISIN of the UCITS fund: blocked only by that exact ISIN
  assert.equal(chk({ name: 'Anything', isin: 'XS0000000702' }).outcome, 'blocked');
});

// ------------------------------------------------------------------------------------------------- the display-only hint
test('hint (rule): one TMS-only record and one WI record of a manager, both ways; never for two funds of one kind', () => {
  const rel = P.relatedIndex(IX);
  assert.deepEqual(rel.get('tms-plover-tech-l-s'), [{ peerId: 'wi-71001', basis: 'rule', kind: 'tms_wi' }]);
  assert.deepEqual(rel.get('wi-71001'), [{ peerId: 'tms-plover-tech-l-s', basis: 'rule', kind: 'tms_wi' }]);
  assert.equal(rel.get('tst-61'), undefined); assert.equal(rel.get(KITE), undefined, 'no WI record of this manager');
  assert.equal(rel.get('wi-72001'), undefined, 'two WI records, no TMS record');
  // a person's "not the same fund" or the known-different list removes it
  assert.equal(P.relatedIndex(IX, [], [['wi-71001', 'tms-plover-tech-l-s']]).get('wi-71001'), undefined);
  assert.equal(P.relatedIndex(P.dupIndex(STORED, [], [], [['wi-71001', 'tms-plover-tech-l-s']]), []).get('wi-71001'), undefined);
  assert.deepEqual(P.notSamePairs([{ kind: 'proposed_merge', status: 'rejected', incoming: { wi_id: 'wi-71001' }, candidates: ['tms-plover-tech-l-s'] },
    { kind: 'proposed_merge', status: 'pending', incoming: { wi_id: 'wi-1' }, candidates: ['tms-x'] }]), [['wi-71001', 'tms-plover-tech-l-s']]);
});
test('hint (reviewed list): a pair a person listed, copies resolved to the main record', () => {
  const rel = P.relatedIndex(IX, [['tst-61', KITE + '-2']]);
  assert.deepEqual(rel.get('tst-61'), [{ peerId: KITE, basis: 'reviewed', kind: 'tms_wi' }]);
  assert.equal(P.RELATED_REVIEWED.length, 12);
  assert.ok(P.RELATED_REVIEWED.every(p => p.length === 2 && p.every(x => /^(tms|wi)-[a-z0-9-]+$/.test(x))));
});
test('hint for a pending item: a WI fund of a TMS-only manager; never on a fund the check already raised; outcome unchanged', () => {
  const inc = { name: 'Sandpiper Global Opportunities Fund', manager: 'Sandpiper Investment Management', veh: 'HF / LP', wi_id: '75001' };
  const r = chk(inc);
  assert.equal(r.outcome, 'clear', 'the hint does not change the outcome');
  assert.deepEqual(P.relatedForIncoming(inc, IX, r.hits), [{ peerId: 'tms-sandpiper-software-l-s', basis: 'rule', kind: 'tms_wi' }]);
  assert.deepEqual(P.relatedForIncoming(inc, IX, r.hits, [], [['wi-75001', 'tms-sandpiper-software-l-s']]), [], 'ruled not the same (WI ID)');
  const ox = chk(OXB);
  assert.deepEqual(P.relatedForIncoming(OXB, IX, ox.hits, []), [], 'already raised by the check');
  assert.deepEqual(P.relatedForIncoming({ id: 'n8n-1', name: 'X', wi_id: '9' }, IX, [], [['wi-9', 'tst-62']]), [{ peerId: 'tst-62', basis: 'reviewed', kind: 'tms_wi' }]);
});

// ------------------------------------------------------------------------------------------------- the known-different table
test('known-different pairs: the table when readable, else the in-code list', () => {
  assert.equal(P.distinctPairs(null).length, 9); assert.equal(P.distinctPairs(undefined).length, 9);
  assert.deepEqual(P.distinctPairs([{ a: 'wi-1', b: 'tms-a', reason: 'x' }, ['wi-2', 'tms-b'], { a: 'wi-3', b: 'wi-3' }, { a: '', b: 'x' }]), [['wi-1', 'tms-a'], ['wi-2', 'tms-b']]);
  assert.deepEqual(P.distinctPairs([]), []);
  const inc = { id: 'wi-77', name: 'Plover Tech L/S Fund', manager: 'Plover Partners', veh: 'HF / LP' };
  assert.equal(chk(inc).outcome, 'review');
  assert.equal(chk(inc, P.dupIndex(STORED, CLASSES, ISINS, [{ a: 'tms-plover-tech-l-s', b: 'wi-77' }])).outcome, 'clear');
});

// ------------------------------------------------------------------------------------------------- the Excel import
test('import: a new fund that may be stored is held (not sent) unless the row gives a reason; an ISIN of a stored fund is not imported', () => {
  const rows = [['Fund', 'Manager', 'Vehicle', 'WI id', 'ISIN', 'Different fund'],
    ['Kite Master Fund Limited', 'Kite Capital Mgmt Ltd', 'HF / LP', '74001', '', ''],
    ['Kite Capital Asia Equity L/S Fund', 'Kite Capital Management', 'HF / LP', '74002', '', ''],
    ['Tern Smaller Companies UCITS Fund - Class B USD', 'Tern AM', 'UCITS', '72102', '', 'Separate sub-fund with its own prospectus and ISINs'],
    ['New Wholly Different Fund', 'Newco Partners', 'HF / LP', '76001', 'XS0000000702', ''],
    ['Sandpiper Global Opportunities Fund', 'Sandpiper IM LLP', 'HF / LP', '75001', '', ''],
    ['Brand New Fund', 'Newco Partners', 'HF / LP', '76002', '', '']];
  const plan = O.importPlan(rows, 0, STORED, { classes: CLASSES, isins: ISINS, notSame: [] });
  const by = Object.fromEntries(plan.records.map(r => [r.data.name, r]));
  const kite = by['Kite Master Fund Limited'];
  assert.equal(kite.match.action, 'held'); assert.equal(kite.match.storedId, KITE);
  assert.match(kite.match.reason, /only names the manager.*Kite Capital Asia Equity L\/S \(tms-kite-capital-asia-equity-l-s\)\. It is also stored as tms-kite-capital-asia-equity-l-s-2/);
  assert.match(kite.match.reason, /Different fund/);
  // a row whose manager name equals a stored manager goes to Match review as before (the card runs the same check there)
  assert.equal(by['Kite Capital Asia Equity L/S Fund'].match.action, 'review');
  const tern = by['Tern Smaller Companies UCITS Fund - Class B USD'];
  assert.equal(tern.match.action, 'insert', 'a written reason releases it'); assert.ok(tern.notes.some(n => /Marked a different fund in the file/.test(n)));
  assert.equal(tern.data.different_fund, undefined, 'the reason is not a field of the fund');
  assert.equal(by['New Wholly Different Fund'].match.action, 'duplicate'); assert.equal(by['New Wholly Different Fund'].match.guard, 'blocked');
  const sand = by['Sandpiper Global Opportunities Fund'];
  assert.equal(sand.match.action, 'insert'); assert.ok(sand.notes.some(n => /^Hint \(display only\): possibly the same fund as Sandpiper Software L\/S/.test(n)));
  assert.equal(by['Brand New Fund'].match.action, 'insert');
  assert.equal(plan.summary.held, 1); assert.equal(plan.summary.hints, 1);
  const sent = O.buildPayload(plan, { runName: 't' }).peers.map(p => p.name);
  assert.deepEqual(sent.sort(), ['Brand New Fund', 'Kite Capital Asia Equity L/S Fund', 'Sandpiper Global Opportunities Fund', 'Tern Smaller Companies UCITS Fund - Class B USD'],
    'held and blocked rows are not sent; the review row is sent to be queued for a person');
  assert.ok(O.buildPayload(plan, { runName: 't' }).peers.every(p => !('different_fund' in p)));
});

// ---------------------------------------------------------------------------------------------------- the page
const Q = (id, kind, inc, candidates, status) => ({ id, kind, status: status || 'pending', reason: 'Test item.', candidates: candidates || [], incoming: Object.assign({ id: 'n8n-' + id }, inc) });
const QUEUE = [
  Q(951, 'peer', OXB, [KITE, KITE + '-2']),
  Q(952, 'peer', { name: 'Sandpiper Global Opportunities Fund', manager: 'Sandpiper Investment Management', veh: 'HF / LP', wi_id: '75001' }),
  Q(953, 'peer', { id: 'wi-77', name: 'Plover Tech L/S Fund', manager: 'Plover Partners', veh: 'HF / LP', wi_id: '77' })];
const pagePeers = () => fixturePeers().concat(STORED);
const RPC = (rejectNote) => `(() => { window.__calls = []; window.supaRpc = async (fn, args) => { window.__calls.push([fn, args]);
  if (${rejectNote ? 'true' : 'false'} && 'p_note' in args) throw new Error('Could not find the function public.peers_review_decide(p_action, p_dry_run, p_note, p_plan, p_queue_id, p_target) in the schema cache');
  if (args.p_action === 'merge') return { queue_id: args.p_queue_id, action: 'merge', dry_run: args.p_dry_run !== false, plan_id: 'plan-m',
    plan: { stays: args.p_target, fills: { wi_id: '74001', domicile: 'Cayman Islands' }, kept: { bucket: { kept: 'Medium', other: 'Low' } }, identifiers_added: [{ id_type: 'WI', id_value: '74001' }] } };
  return { queue_id: args.p_queue_id, action: args.p_action, dry_run: args.p_dry_run !== false, plan_id: 'plan-test', plan: args.p_action === 'approve' ? { insert: 'n8n-x', name: 'x' } : { reject: args.p_queue_id } }; }; })()`;
const initFn = (rejectNote) => new Function(RPC(rejectNote));

test('browser: the Oxbow-type card, the hint, the merge preview (source, destination, impact; Medium kept)', { skip: !browserAvailable }, async () => {
  const b = await launchBrowser();
  try {
    const p = await openPeers(b, { hash: 'tab=review', peers: pagePeers(), tables: { peer_review_queue: QUEUE }, init: initFn(false) });
    const card = (id) => p.locator('.pz-rv[data-queue="' + id + '"]');
    await card(951).waitFor();
    assert.equal(await card(951).getAttribute('data-guard'), 'review');
    assert.equal(await card(951).getAttribute('data-dup'), 'legal_name');
    const ev = await card(951).locator('.pz-dupcheck').innerText();
    assert.match(ev, /Legal-fund name, one stored fund/); assert.match(ev, /id tms-kite-capital-asia-equity-l-s/);
    assert.match(ev, /Also stored as tms-kite-capital-asia-equity-l-s-2: a numbered copy of tms-kite-capital-asia-equity-l-s/);
    assert.match(ev, /the names differ: the incoming name only names the manager, "kite"/);
    // the copy's merge button says it is a copy
    assert.equal(await card(951).locator('button', { hasText: 'numbered copy of ' + KITE }).count(), 1);
    // the hint: display only, Add stays as the outcome decides
    assert.equal(await card(952).getAttribute('data-guard'), 'clear');
    const hint = card(952).locator('.pz-hint');
    assert.match(await hint.innerText(), /Possibly the same fund as Sandpiper Software L\/S/);
    assert.match(await hint.innerText(), /Needs evidence before any merge/);
    assert.equal(await card(952).locator('button:has-text("Add as a new peer")').first().isDisabled(), false, 'the hint never blocks Add');
    // the merge preview
    await card(951).locator('button', { hasText: 'Preview merge with Kite Capital Asia Equity L/S (id ' + KITE + ')' }).click();
    const pv = card(951).locator('.pz-preview');
    await pv.waitFor();
    const src = await pv.locator('[data-side="source"]').innerText(), dst = await pv.locator('[data-side="destination"]').innerText();
    assert.match(src, /Kite Master Fund Limited/); assert.match(src, /WI ID\s+74001/); assert.match(src, /TMS bucket\s+Low/);
    assert.match(dst, new RegExp('Record id\\s+' + KITE)); assert.match(dst, /TMS bucket\s+Medium/);
    const imp = await pv.locator('.pz-impact').innerText();
    assert.match(imp, /including WI ID 74001/); assert.match(imp, /TMS bucket stays Medium/);
    assert.match(imp, /Not changed: tms-kite-capital-asia-equity-l-s-2 \(a numbered copy of the destination/);
    assert.match(imp, /Nothing is deleted/);
    assert.deepEqual(await p.evaluate(() => window.__calls.map(c => [c[1].p_action, c[1].p_dry_run === false ? 'write' : 'preview'])), [['merge', 'preview']]);
    assert.deepEqual(p.__errors, []);
  } finally { await b.close(); stop(); }
});

test('browser: the known-different table is read; an empty or missing table falls back to the in-code list', { skip: !browserAvailable }, async () => {
  const b = await launchBrowser();
  try {
    let p = await openPeers(b, { hash: 'tab=review', peers: pagePeers(), tables: { peer_review_queue: QUEUE, peer_distinct_pairs: [{ a: 'tms-plover-tech-l-s', b: 'wi-77', reason: 'Separate fund' }] }, init: initFn(false) });
    await p.locator('.pz-rv[data-queue="953"]').waitFor();
    assert.equal(await p.locator('.pz-rv[data-queue="953"]').getAttribute('data-guard'), 'clear');
    assert.equal(await p.evaluate(() => PeersPage.api.data().distinctFrom), 'table');
    await b.close(); stop();
    const b2 = await launchBrowser();
    try {
      p = await openPeers(b2, { hash: 'tab=review', peers: pagePeers(), tables: { peer_review_queue: QUEUE, peer_distinct_pairs: [] }, init: initFn(false) });
      await p.locator('.pz-rv[data-queue="953"]').waitFor();
      assert.equal(await p.locator('.pz-rv[data-queue="953"]').getAttribute('data-guard'), 'review');
      assert.equal(await p.evaluate(() => PeersPage.api.data().distinctFrom), 'code');
    } finally { await b2.close(); }
  } finally { try { await b.close(); } catch (_) { /* closed */ } stop(); }
});

test('browser: the reason is sent as p_note; a database without p_note still decides, and the page says the reason was not kept', { skip: !browserAvailable }, async () => {
  const b = await launchBrowser();
  try {
    const p = await openPeers(b, { hash: 'tab=review', peers: pagePeers(), tables: { peer_review_queue: QUEUE }, init: initFn(true) });
    const card = p.locator('.pz-rv[data-queue="951"]');
    await card.waitFor();
    await card.locator('button', { hasText: 'This is a different fund' }).click();
    await card.locator('.pz-override textarea').fill('Separate master fund with its own share classes');
    await card.locator('.pz-override button[data-act="approve"]').click();
    await card.locator('.pz-preview').waitFor();
    assert.equal(await card.locator('.pz-preview [data-note]').getAttribute('data-note'), 'not-kept');
    await card.locator('.pz-preview button', { hasText: 'Confirm: add as a different fund' }).click();
    await p.waitForFunction(() => window.__calls.some(c => c[1].p_dry_run === false));
    const sent = await p.evaluate(() => window.__calls.map(c => [c[1].p_dry_run === false ? 'write' : 'preview', 'p_note' in c[1]]));
    assert.deepEqual(sent, [['preview', true], ['preview', false], ['write', false]], 'tried once with the note, then without');
    assert.deepEqual(p.__errors, []);
  } finally { await b.close(); stop(); }
});

test('browser: the fund profile shows the hint (display only)', { skip: !browserAvailable }, async () => {
  const b = await launchBrowser();
  try {
    const p = await openPeers(b, { hash: 'tab=list', peers: pagePeers(), tables: {}, init: initFn(false) });
    await p.waitForFunction(() => window.PeersPage && PeersPage.api && PeersPage.api.data() && PeersPage.api.data().byId);
    await p.evaluate(() => PeersPage.api.openDrawer('wi-71001'));
    const h = p.locator('.pz-hint').first();
    await h.waitFor();
    assert.match(await h.innerText(), /Possibly the same fund as Plover Tech L\/S/);
    assert.deepEqual(p.__errors, []);
  } finally { await b.close(); stop(); }
});
