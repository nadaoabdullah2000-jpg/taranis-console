/* Run with: npm test
   Match review guard (16 Dec 2026): "Add as a new peer" is off when the incoming row is already a stored fund: its WI ID is an
   active fund's WI ID or a share class's WI ID of an active fund, its ISIN belongs to an active fund, or its name equals an
   active fund's name (case and spaces ignored). Merged and deleted funds do not block. Nothing is merged automatically.
   Invented funds and identifiers only (T-… WI IDs, XS0000000… ISINs). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { launchBrowser, browserAvailable } from './helpers/browser.mjs';
import { openPeers, stop, fixturePeers } from './helpers/peers-stub.mjs';
const P = createRequire(import.meta.url)('../peers-core.js');

const STORED = [
  { id: 'tst-31', name: 'Stored Alpha Fund', manager: 'Test Manager A', status: 'active', wi_id: 'T-9001', identifier: 'ISIN XS0000000017; CRD 123456' },
  { id: 'tst-32', name: 'Stored Beta Fund', manager: 'Test Manager B', status: 'active', wi_id: null },
  { id: 'tst-33', name: 'Merged Gamma Fund', manager: 'Test Manager C', status: 'merged', merged_into: 'tst-31', wi_id: 'T-9003', identifier: 'ISIN XS0000000033' },
  { id: 'tst-34', name: 'Deleted Delta Fund', manager: 'Test Manager D', status: 'active', wi_id: 'T-9004', deleted_at: '2026-12-01T00:00:00Z' }];
const CLASSES = [{ id: 1, peer_id: 'tst-32', wi_id: 'T-9002-C', name: 'Stored Beta Fund Class C' },
  { id: 2, peer_id: 'tst-33', wi_id: 'T-9003-B', name: 'Merged Gamma Class B' }, { id: 3, peer_id: 'tst-34', wi_id: 'T-9004-B', name: 'Deleted Delta Class B' }];
const ISINS = [{ peer_id: 'tst-32', id_type: 'ISIN', id_value: 'XS0000000025' }, { peer_id: 'tst-34', id_type: 'ISIN', id_value: 'XS0000000041' }];
const dups = (inc) => P.newPeerDuplicates(inc, STORED, CLASSES, ISINS);

test('blocked: the WI ID is already an active fund\'s WI ID', () => {
  const h = dups({ name: 'Incoming One', wi_id: 'T-9001' });
  assert.deepEqual(h.map(x => [x.rule, x.peerId, x.value]), [['wi_id', 'tst-31', 'T-9001']]);
  assert.equal(dups({ name: 'Incoming One', wi_id: ' T-9001 ' })[0].rule, 'wi_id', 'spaces around the ID do not hide it');
});

test('blocked: the WI ID is a share class\'s WI ID of an active fund', () => {
  const [h] = dups({ name: 'Incoming Two', wi_id: 'T-9002-C' });
  assert.equal(h.rule, 'share_class'); assert.equal(h.peerId, 'tst-32'); assert.equal(h.className, 'Stored Beta Fund Class C');
});

test('blocked: the name equals an active fund\'s name, case and spaces ignored', () => {
  const [h] = dups({ name: '  stored   ALPHA fund ', wi_id: 'T-7777' });
  assert.equal(h.rule, 'name'); assert.equal(h.peerId, 'tst-31');
  assert.deepEqual(dups({ name: 'Stored Alpha Fund II', wi_id: 'T-7777' }), [], 'a different name is not the same name');
});

test('blocked: the ISIN belongs to an active fund (its identifier text or the stored identifiers)', () => {
  assert.deepEqual(dups({ name: 'Incoming Four', identifier: 'ISIN XS0000000017' }).map(x => [x.rule, x.peerId]), [['isin', 'tst-31']]);
  assert.deepEqual(dups({ name: 'Incoming Four', isin: 'xs0000000025' }).map(x => [x.rule, x.peerId]), [['isin', 'tst-32']]);
});

test('allowed: a genuinely new fund (new WI ID, new name, new ISIN)', () => {
  assert.deepEqual(dups({ name: 'Genuinely New Fund', wi_id: 'T-8888', identifier: 'ISIN XS0000000099' }), []);
  assert.deepEqual(dups({}), []); assert.deepEqual(dups(null), []);
});

test('merged and deleted funds do not block (their WI ID, share classes, ISINs or names)', () => {
  for (const inc of [{ wi_id: 'T-9003' }, { wi_id: 'T-9003-B' }, { identifier: 'XS0000000033' }, { name: 'Merged Gamma Fund' },
    { wi_id: 'T-9004' }, { wi_id: 'T-9004-B' }, { isin: 'XS0000000041' }, { name: 'Deleted Delta Fund' }]) assert.deepEqual(dups(inc), [], JSON.stringify(inc));
});

test('one hit per fund, strongest rule first; a prebuilt index gives the same answer', () => {
  const h = dups({ name: 'Stored Beta Fund', wi_id: 'T-9001', isin: 'XS0000000017' });
  assert.deepEqual(h.map(x => [x.rule, x.peerId]), [['wi_id', 'tst-31'], ['name', 'tst-32']]);
  const ix = P.dupIndex(STORED, CLASSES, ISINS);
  assert.deepEqual(P.newPeerDuplicates({ name: 'Stored Beta Fund', wi_id: 'T-9001', isin: 'XS0000000017' }, ix), h);
});

// ---------------------------------------------------------------------------------------------------- the page
const QUEUE = [
  { id: 901, kind: 'peer', status: 'pending', reason: 'Test: matched on manager name only.', candidates: ['tst-31'], incoming: { id: 'n8n-901', name: 'Incoming One', wi_id: 'T-9001' } },
  { id: 902, kind: 'peer', status: 'pending', reason: 'Test: queued without candidates.', candidates: [], incoming: { id: 'n8n-902', name: 'Incoming Two', wi_id: 'T-9002-C' } },
  { id: 903, kind: 'peer', status: 'pending', reason: 'Test: same name.', candidates: ['tst-5'], incoming: { id: 'n8n-903', name: 'stored alpha  FUND', wi_id: 'T-7777' } },
  { id: 904, kind: 'peer', status: 'pending', reason: 'Test: ISIN.', candidates: [], incoming: { id: 'n8n-904', name: 'Incoming Four', wi_id: 'T-7778', identifier: 'ISIN XS0000000025' } },
  { id: 905, kind: 'peer', status: 'pending', reason: 'Test: a new fund.', candidates: ['tst-6'], incoming: { id: 'n8n-905', name: 'Genuinely New Fund', wi_id: 'T-8888' } },
  { id: 906, kind: 'peer', status: 'pending', reason: 'Test: merged fund\'s WI ID.', candidates: [], incoming: { id: 'n8n-906', name: 'Incoming Six', wi_id: 'T-9003' } }];
function reviewTables() {
  return { peer_review_queue: QUEUE, peer_share_classes: CLASSES, peer_identifiers: ISINS };
}
const reviewPeers = () => fixturePeers().concat(STORED.filter(p => !p.deleted_at));
// supaRpc stub: records the calls; the preview answers like peers_review_decide's dry run
const RPC = () => { window.__calls = []; window.supaRpc = async (fn, args) => { window.__calls.push([fn, args]);
  return { queue_id: args.p_queue_id, action: args.p_action, dry_run: args.p_dry_run !== false, plan_id: 'plan-test', plan: args.p_action === 'approve' ? { insert: 'n8n-x', name: 'x' } : { reject: args.p_queue_id } }; }; };

test('browser: blocked items show why and name the fund; "Add as a new peer" is off; a new fund can still be added', { skip: !browserAvailable }, async () => {
  const b = await launchBrowser();
  try {
    const p = await openPeers(b, { hash: 'tab=review', peers: reviewPeers(), tables: reviewTables(), init: RPC });
    await p.waitForSelector('.pz-rv[data-queue="901"]');
    const card = (id) => p.locator('.pz-rv[data-queue="' + id + '"]');
    const addBtn = (id) => card(id).locator('button', { hasText: 'Add as a new peer' });
    const expect = { 901: 'wi_id', 902: 'share_class', 903: 'name', 904: 'isin' };
    for (const [id, rule] of Object.entries(expect)) {
      assert.equal(await card(id).getAttribute('data-dup'), rule, 'card ' + id);
      assert.equal(await addBtn(id).isDisabled(), true, 'Add is off on ' + id);
      assert.match(await card(id).locator('.pz-dup').innerText(), /"Add as a new peer" is off/);
    }
    assert.match(await card(901).locator('.pz-dup').innerText(), /With Intelligence ID T-9001 is already Stored Alpha Fund's WI ID\./);
    assert.match(await card(901).locator('.pz-dup').innerText(), /Preview merge with Stored Alpha Fund/, 'the fund is a candidate: the merge is the way on');
    assert.match(await card(902).locator('.pz-dup').innerText(), /already a share class of Stored Beta Fund \(Stored Beta Fund Class C\)/);
    assert.match(await card(902).locator('.pz-dup').innerText(), /not among this item's candidates/);
    assert.match(await card(903).locator('.pz-dup').innerText(), /same as the stored fund Stored Alpha Fund/);
    assert.match(await card(904).locator('.pz-dup').innerText(), /ISIN XS0000000025 already belongs to Stored Beta Fund/);
    // allowed: a genuinely new fund, and a fund whose only match is a merged record
    for (const id of [905, 906]) {
      assert.equal(await card(id).getAttribute('data-dup'), null);
      assert.equal(await addBtn(id).isDisabled(), false);
      assert.equal(await card(id).locator('.pz-dup').count(), 0);
    }
    assert.match(await p.locator('.pz-pane').innerText(), /4 items are already a stored fund/);
    // clicking the switched-off button writes nothing; the open link opens the stored fund
    await addBtn(902).click({ force: true });
    assert.deepEqual(await p.evaluate(() => window.__calls), []);
    await card(902).locator('.pz-dup button', { hasText: 'Open Stored Beta Fund' }).click();
    await p.waitForSelector('.pz-drawer[aria-label="Stored Beta Fund"]');
    await p.keyboard.press('Escape');
    // the safe way on: close as an existing share class, preview first, nothing written until confirmed
    await card(902).locator('button', { hasText: 'Close: already a share class of Stored Beta Fund' }).click();
    await card(902).locator('.pz-preview').waitFor();
    assert.deepEqual(await p.evaluate(() => window.__calls.map(c => [c[1].p_action, c[1].p_dry_run === undefined ? 'preview' : c[1].p_dry_run])), [['reject', 'preview']]);
    await card(902).locator('.pz-preview button', { hasText: 'Confirm: close, already a share class of Stored Beta Fund' }).click();
    await p.waitForFunction(() => window.__calls.length === 2);
    assert.deepEqual(await p.evaluate(() => window.__calls[1][1]), { p_queue_id: 902, p_action: 'reject', p_target: null, p_dry_run: false, p_plan: 'plan-test' });
    // a new fund: Add as a new peer works as before (preview, then confirm)
    await p.evaluate(() => { window.__calls = []; });
    await addBtn(905).click();
    await card(905).locator('.pz-preview').waitFor();
    assert.equal(await p.evaluate(() => window.__calls[0][1].p_action), 'approve');
    // the merge into a candidate stays as it was
    await card(901).locator('button', { hasText: 'Preview merge with Stored Alpha Fund' }).click();
    await p.waitForFunction(() => window.__calls.some(c => c[1].p_action === 'merge' && c[1].p_target === 'tst-31'));
    assert.deepEqual(p.__errors, []);
  } finally { await b.close(); stop(); }
});
