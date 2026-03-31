/**
 * 4-test-delivery.mjs — Full delivery job end-to-end test (Open Marketplace)
 *
 * Flow:
 *   1. Alice posts a delivery job: wants 200 Pyerite (type_id=36), pays 0.01 SUI.
 *      Payment is locked inside the DeliveryJob struct. No courier designated.
 *   2. Bob (keypairB, courier) accepts the job.
 *      A Pacta Agreement is created at accept time (party_a=Bob, party_b=Alice).
 *   3. Alice transfers the Pyerite Item to Bob (simulates courier having cargo).
 *   4. Bob delivers the real Pyerite Item object — deposits it into the Pacta Agreement.
 *      → COND_A_DEPOSITED met → auto-settle fires → Alice is a_recipient (gets Item).
 *      → 0.01 SUI transferred directly from job to Bob. No employer click needed.
 *   5. Alice claims the delivered Pyerite from the Pacta Agreement.
 *
 * Two wallets:
 *   MY_ADDRESS  (keypair)  — Alice, employer
 *   ADDRESS_B   (keypairB) — Bob, courier
 *
 * Usage:  node scripts/4-test-delivery.mjs
 * Prereq: Run 2-setup-ssu.mjs first (needs itemPyeriteId in state.json)
 */

import { Transaction } from '@mysten/sui/transactions';
import {
  PACKAGE_ID, CLOCK_ID, MIST_PER_SUI, ADDRESS_B,
  signAndExec, signAndExecAs, keypairB, loadState, saveState,
  sharedImmRef, sharedMutRef, logSection,
} from './shared.mjs';

logSection('Delivery Job — Open Marketplace End-to-End Test (Powered by Pacta)');

const state = loadState();
if (!state.worldPackageId || !state.characterA || !state.ssuId || !state.itemPyeriteId) {
  console.error('Run 2-setup-ssu.mjs first (needs itemPyeriteId).');
  process.exit(1);
}

const charA         = state.characterA;  // Alice (employer)  — MY_ADDRESS
const charC         = state.characterC;  // Bob   (courier)   — ADDRESS_B
const ssuId         = state.ssuId;
const itemPyeriteId = state.itemPyeriteId;

// ── 1. Alice posts a delivery job — open marketplace ─────────────────────
async function postJob() {
  if (state.deliveryJobId) {
    console.log('Delivery job already posted:', state.deliveryJobId);
    return;
  }

  const tx       = new Transaction();
  const charAArg = await sharedImmRef(tx, charA);
  const ssuArg   = await sharedImmRef(tx, ssuId);
  const [payment] = tx.splitCoins(tx.gas, [tx.pure.u64(BigInt(0.01 * Number(MIST_PER_SUI)))]);

  tx.moveCall({
    target: `${PACKAGE_ID}::delivery_job::post_delivery_job`,
    arguments: [
      ssuArg,                                                   // Alice's SSU
      charAArg,                                                 // Alice's Character
      payment,                                                  // 0.01 SUI locked in struct
      tx.pure.u64(36),                                          // required type_id = Pyerite
      tx.pure.u32(200),                                         // required quantity
      tx.pure.id(ssuId),                                        // destination SSU id
      tx.pure.u64(Math.floor(Date.now() / 1000) + 3600),       // expiry (1 hr)
      tx.object(CLOCK_ID),
    ],
  });

  console.log('\n[1] Alice posts delivery job: want 200 Pyerite, pay 0.01 SUI — open marketplace…');
  const result = await signAndExec(tx);

  for (const event of result.events ?? []) {
    if (event.type.includes('::delivery_job::DeliveryJobPosted')) {
      state.deliveryJobId = event.parsedJson.job_id;
      console.log('  DeliveryJobPosted — id:', state.deliveryJobId);
      console.log('  payment_mist:', event.parsedJson.payment_mist);
      console.log('  required_type_id:', event.parsedJson.required_type_id, '(Pyerite)');
      console.log('  required_quantity:', event.parsedJson.required_quantity);
    }
  }
  if (!state.deliveryJobId) {
    for (const ch of result.objectChanges ?? []) {
      if (ch.type === 'created' && ch.objectType?.includes('::delivery_job::DeliveryJob')) {
        state.deliveryJobId = ch.objectId;
        console.log('  DeliveryJob (fallback) — id:', state.deliveryJobId);
      }
    }
  }
  if (!state.deliveryJobId) throw new Error('DeliveryJobPosted event not found');
  saveState(state);
}

// ── 2. Bob accepts the delivery job ────────────────────────────────────────
async function acceptJob() {
  if (state.deliveryJobAccepted) { console.log('Job already accepted.'); return; }

  const tx       = new Transaction();
  const charCArg = await sharedImmRef(tx, charC);
  const jobArg   = await sharedMutRef(tx, state.deliveryJobId);

  tx.moveCall({
    target: `${PACKAGE_ID}::delivery_job::accept_delivery_job`,
    arguments: [
      jobArg,                       // DeliveryJob (shared mutable)
      charCArg,                     // Bob's Character (shared immutable)
      tx.object(CLOCK_ID),
    ],
  });

  console.log('\n[2] Bob (keypairB) accepts the delivery job — any wallet can accept!');
  const result = await signAndExecAs(tx, keypairB);

  // Agreement is created at accept time — capture its ID
  for (const event of result.events ?? []) {
    if (event.type.includes('::delivery_job::DeliveryJobAccepted')) {
      state.deliveryAgreementId = event.parsedJson.agreement_id;
      console.log('  DeliveryJobAccepted — courier is Bob');
      console.log('  Pacta Agreement created:', state.deliveryAgreementId);
    }
  }
  if (!state.deliveryAgreementId) {
    for (const ch of result.objectChanges ?? []) {
      if (ch.type === 'created' && ch.objectType?.includes('pacta::pacta::Agreement')) {
        state.deliveryAgreementId = ch.objectId;
        console.log('  Agreement (fallback) — id:', state.deliveryAgreementId);
      }
    }
  }
  state.deliveryJobAccepted = true;
  saveState(state);
}

// ── 3. Transfer Pyerite to Bob (simulates courier having cargo) ───────────
async function transferItemToBob() {
  if (state.itemTransferredToBob) { console.log('Item already transferred to Bob.'); return; }

  const tx = new Transaction();
  tx.transferObjects([tx.object(itemPyeriteId)], tx.pure.address(ADDRESS_B));

  console.log('\n[3] Alice transfers Pyerite to Bob (courier has the cargo)…');
  await signAndExec(tx);
  state.itemTransferredToBob = true;
  saveState(state);
  console.log('  Pyerite Item now owned by Bob');
}

// ── 4. Bob delivers the Pyerite Item ──────────────────────────────────────
async function deliverItems() {
  if (state.deliveryCompleted) { console.log('Delivery already completed.'); return; }

  const tx           = new Transaction();
  const charCArg     = await sharedImmRef(tx, charC);
  const jobArg       = await sharedMutRef(tx, state.deliveryJobId);
  const agreementArg = await sharedMutRef(tx, state.deliveryAgreementId);

  tx.moveCall({
    target: `${PACKAGE_ID}::delivery_job::deliver_items`,
    arguments: [
      jobArg,                         // DeliveryJob (shared mutable)
      agreementArg,                   // Pacta Agreement (shared mutable)
      tx.object(itemPyeriteId),       // Real on-chain Item — Bob deposits it as proof
      charCArg,                       // Bob's Character (shared immutable)
      tx.object(CLOCK_ID),
    ],
  });

  console.log('\n[4] Bob delivers Pyerite — deposits Item into Pacta Agreement…');
  console.log('  Contract verifies type_id=36 and quantity≥200 directly from Item');
  console.log('  Auto-settle fires → Bob immediately receives 0.01 SUI');
  const result = await signAndExecAs(tx, keypairB);

  for (const event of result.events ?? []) {
    if (event.type.includes('::delivery_job::ItemsDelivered')) {
      console.log('  ItemsDelivered!');
      console.log('  type_id:', event.parsedJson.type_id, '(Pyerite)');
      console.log('  quantity:', event.parsedJson.quantity);
      console.log('  payment_mist:', event.parsedJson.payment_mist, '→ Bob received 0.01 SUI');
    }
    if (event.type.includes('pacta::pacta::AgreementSettled')) {
      console.log('  AgreementSettled — Pacta recorded the item custody on-chain ✓');
    }
  }
  state.deliveryCompleted = true;
  saveState(state);
}

// ── 5. Alice claims the delivered Pyerite from the Pacta Agreement ────────
async function claimItems() {
  if (state.deliveryClaimed) { console.log('Items already claimed.'); return; }

  const tx           = new Transaction();
  const charAArg     = await sharedImmRef(tx, charA);
  const jobArg       = await sharedMutRef(tx, state.deliveryJobId);
  const agreementArg = await sharedMutRef(tx, state.deliveryAgreementId);

  tx.moveCall({
    target: `${PACKAGE_ID}::delivery_job::claim_delivered_items`,
    arguments: [
      jobArg,          // DeliveryJob (shared mutable)
      agreementArg,    // Pacta Agreement (shared mutable)
      charAArg,        // Alice's Character (shared immutable)
      tx.object(CLOCK_ID),
    ],
  });

  console.log('\n[5] Alice claims delivered Pyerite from Pacta Agreement…');
  const result = await signAndExec(tx);

  for (const event of result.events ?? []) {
    if (event.type.includes('::delivery_job::DeliveredItemsClaimed')) {
      console.log('  DeliveredItemsClaimed — Alice now holds the Pyerite Item');
    }
  }
  state.deliveryClaimed = true;
  delete state.itemPyeriteId;
  saveState(state);
}

// ── Run all steps ──────────────────────────────────────────────────────────
await postJob();
await acceptJob();
await transferItemToBob();
await deliverItems();
await claimItems();

console.log('\n✔ Delivery flow complete!');
console.log('  Bob earned 0.01 SUI by delivering real on-chain cargo.');
console.log('  Alice received the Pyerite Item. No employer confirmation needed.');
console.log('  Open marketplace — no pre-designated courier needed.');
console.log('  Pacta Agreement created at accept time — item custody is trustless.');
