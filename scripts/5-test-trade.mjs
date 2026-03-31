/**
 * 5-test-trade.mjs — Full trade escrow end-to-end test
 *
 * Flow:
 *   1. Alice proposes a trade: offers Tritanium (type=35, qty=100), wants Pyerite (type=36, qty=200).
 *      Alice's Tritanium Item is locked in a Pacta Agreement immediately — she cannot rug.
 *   2. Alice transfers the Pyerite Item to Bob (simulates Bob having the cargo).
 *   3. Bob (keypairB) accepts and settles: deposits Pyerite into the Agreement.
 *      Auto-settle fires → Bob claims Alice's Tritanium atomically in the same tx.
 *   4. Alice claims Bob's Pyerite from the Pacta Agreement.
 *
 * Why this demonstrates real game integration:
 *   Both items are real world::inventory::Item objects with on-chain type_id and
 *   quantity. The swap happens on Sui. The actual EVE Frontier cargo changes hands.
 *   This is not "I promise to trade" — the items physically move on-chain.
 *
 * Two wallets:
 *   MY_ADDRESS  (keypair)  — Alice (trader A)
 *   ADDRESS_B   (keypairB) — Bob   (trader B, characterC)
 *
 * Usage:  node scripts/5-test-trade.mjs
 * Prereq: Run 2-setup-ssu.mjs (needs both itemTritaniumId and itemPyeriteId)
 *         Note: if you ran 4-test-delivery.mjs first, Pyerite was consumed.
 *         Re-run 2-setup-ssu.mjs to withdraw a fresh Pyerite item.
 */

import { Transaction } from '@mysten/sui/transactions';
import {
  PACKAGE_ID, CLOCK_ID, ADDRESS_B,
  signAndExec, signAndExecAs, keypairB, loadState, saveState,
  sharedImmRef, sharedMutRef, logSection,
} from './shared.mjs';

logSection('Trade Escrow — End-to-End Test (Powered by Pacta)');

const state = loadState();
if (!state.worldPackageId || !state.characterA || !state.characterC
    || !state.ssuId || !state.itemTritaniumId || !state.itemPyeriteId) {
  console.error('Run 2-setup-ssu.mjs first (needs itemTritaniumId and itemPyeriteId).');
  process.exit(1);
}

const charA           = state.characterA;     // Alice (trader A) — MY_ADDRESS
const charC           = state.characterC;     // Bob   (trader B) — ADDRESS_B
const ssuId           = state.ssuId;
const itemTritaniumId = state.itemTritaniumId; // Alice's Tritanium (type=35, qty=100)
const itemPyeriteId   = state.itemPyeriteId;   // Pyerite (type=36, qty=200) — transferred to Bob

// ── 1. Alice proposes the trade ────────────────────────────────────────────
async function proposeTrade() {
  if (state.tradeEscrowId) {
    console.log('Trade already proposed:', state.tradeEscrowId);
    return;
  }

  const tx       = new Transaction();
  const charAArg = await sharedImmRef(tx, charA);
  const charCArg = await sharedImmRef(tx, charC);
  const ssuArg   = await sharedImmRef(tx, ssuId);

  tx.moveCall({
    target: `${PACKAGE_ID}::trade_escrow::propose_trade`,
    arguments: [
      ssuArg,                                                    // Alice's SSU
      charAArg,                                                  // Alice's Character
      charCArg,                                                  // Bob's Character (trader_b)
      tx.object(itemTritaniumId),                                // Alice's Item — LOCKED NOW
      tx.pure.u64(36),                                           // want type_id = Pyerite
      tx.pure.u32(200),                                          // want quantity
      tx.pure.u64(Math.floor(Date.now() / 1000) + 3600),        // expiry (1 hr)
      tx.object(CLOCK_ID),
    ],
  });

  console.log('\n[1] Alice proposes trade:');
  console.log('    Offers  → Tritanium (type=35, qty=100) — locked in Pacta now');
  console.log('    Wants   ← Pyerite   (type=36, qty=200) from Bob');
  const result = await signAndExec(tx);

  for (const event of result.events ?? []) {
    if (event.type.includes('::trade_escrow::TradeProposed')) {
      state.tradeEscrowId    = event.parsedJson.escrow_id;
      state.tradeAgreementId = event.parsedJson.agreement_id;
      console.log('  TradeProposed — escrow_id:', state.tradeEscrowId);
      console.log('  Agreement:     ', state.tradeAgreementId);
      console.log('  Alice\'s Tritanium is now locked in the Pacta Agreement');
    }
  }
  if (!state.tradeEscrowId) {
    for (const ch of result.objectChanges ?? []) {
      if (ch.type === 'created' && ch.objectType?.includes('::trade_escrow::TradeEscrow')) {
        state.tradeEscrowId = ch.objectId;
        console.log('  TradeEscrow (fallback) — id:', state.tradeEscrowId);
      }
      if (ch.type === 'created' && ch.objectType?.includes('pacta::pacta::Agreement')) {
        state.tradeAgreementId = ch.objectId;
        console.log('  Agreement (fallback)   — id:', state.tradeAgreementId);
      }
    }
  }
  if (!state.tradeEscrowId) throw new Error('TradeProposed event not found');
  // Tritanium is now locked in the Agreement
  delete state.itemTritaniumId;
  saveState(state);
}

// ── 2. Transfer Pyerite to Bob (simulates Bob already having the cargo) ───
async function transferPyeriteToBob() {
  if (state.pyeriteTransferredToBob) { console.log('Pyerite already transferred to Bob.'); return; }

  const tx = new Transaction();
  tx.transferObjects([tx.object(itemPyeriteId)], tx.pure.address(ADDRESS_B));

  console.log('\n[2] Alice transfers Pyerite to Bob (Bob has cargo to offer)…');
  await signAndExec(tx);
  state.pyeriteTransferredToBob = true;
  saveState(state);
  console.log('  Pyerite Item now owned by Bob (ADDRESS_B)');
}

// ── 3. Bob accepts and settles atomically ──────────────────────────────────
async function acceptAndSettle() {
  if (state.tradeSettled) { console.log('Trade already settled.'); return; }

  const tx             = new Transaction();
  const charCArg       = await sharedImmRef(tx, charC);
  const escrowArg      = await sharedMutRef(tx, state.tradeEscrowId);
  const agreementArg   = await sharedMutRef(tx, state.tradeAgreementId);

  tx.moveCall({
    target: `${PACKAGE_ID}::trade_escrow::accept_and_settle`,
    arguments: [
      escrowArg,                        // TradeEscrow (shared mutable)
      agreementArg,                     // Pacta Agreement (shared mutable)
      charCArg,                         // Bob's Character (shared immutable)
      tx.object(itemPyeriteId),         // Bob's Item — deposits into Agreement
      tx.object(CLOCK_ID),
    ],
  });

  console.log('\n[3] Bob (keypairB) accepts and settles:');
  console.log('    Bob deposits Pyerite → auto-settle fires → Bob claims Tritanium atomically');
  const result = await signAndExecAs(tx, keypairB);   // Bob signs

  for (const event of result.events ?? []) {
    if (event.type.includes('::trade_escrow::TradeSettled')) {
      console.log('  TradeSettled!');
      console.log('  Tritanium → Bob  |  Pyerite locked for Alice to claim');
    }
    if (event.type.includes('pacta::pacta::AgreementSettled')) {
      console.log('  AgreementSettled — Pacta recorded the settlement on-chain ✓');
    }
  }
  state.tradeSettled = true;
  delete state.itemPyeriteId;
  saveState(state);
}

// ── 4. Alice claims Bob's Pyerite from the Pacta Agreement ────────────────
async function claimTraderA() {
  if (state.tradeClaimed) { console.log('Alice already claimed her item.'); return; }

  const tx           = new Transaction();
  const charAArg     = await sharedImmRef(tx, charA);
  const escrowArg    = await sharedMutRef(tx, state.tradeEscrowId);
  const agreementArg = await sharedMutRef(tx, state.tradeAgreementId);

  tx.moveCall({
    target: `${PACKAGE_ID}::trade_escrow::claim_trader_a`,
    arguments: [
      escrowArg,       // TradeEscrow (shared mutable)
      agreementArg,    // Pacta Agreement (shared mutable)
      charAArg,        // Alice's Character (shared immutable)
      tx.object(CLOCK_ID),
    ],
  });

  console.log('\n[4] Alice claims Pyerite from Pacta Agreement…');
  const result = await signAndExec(tx);

  for (const event of result.events ?? []) {
    console.log('  event:', event.type.split('::').pop());
  }
  console.log('  Alice now holds the Pyerite Item');
  state.tradeClaimed = true;
  saveState(state);
}

// ── Run all steps ──────────────────────────────────────────────────────────
await proposeTrade();
await transferPyeriteToBob();
await acceptAndSettle();
await claimTraderA();

console.log('\n✔ Trade flow complete!');
console.log('  Alice now holds Pyerite. Bob now holds Tritanium.');
console.log('  Neither party could rug — items were locked in Pacta from the start.');
console.log('  Powered by Pacta Core Protocol — trustless item swap on Sui.');
