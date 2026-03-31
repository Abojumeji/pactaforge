/**
 * 2-setup-ssu.mjs
 *
 * Sets up Alice's Storage Unit on Sui testnet:
 *
 *   1. Anchor NetworkNode + StorageUnit → share both
 *   2. Deposit fuel → bring NetworkNode online
 *   3. Bring StorageUnit online
 *   4. Mint Tritanium (type_id=35, qty=100) into SSU
 *   5. Mint Pyerite   (type_id=36, qty=200) into SSU
 *   6. Withdraw Tritanium as an on-chain Item object
 *   7. Withdraw Pyerite   as an on-chain Item object
 *
 * Usage:  node scripts/2-setup-ssu.mjs
 */

import { Transaction } from '@mysten/sui/transactions';
import {
  OBJECT_REG_ID, ADMIN_ACL_ID, CLOCK_ID, MY_ADDRESS,
  suiClient, signAndExec, loadState, saveState,
  getOwnerCapId, getObjectRef, sharedMutRef, borrowAndReturn, logSection,
} from './shared.mjs';

logSection('Step 2 — Setup SSU + mint items');

const state = loadState();
if (!state.worldPackageId || !state.characterA) {
  console.error('Run 1-setup-chars.mjs first.');
  process.exit(1);
}
const worldPkg = state.worldPackageId;
const charAId  = state.characterA;

// ── 1. Anchor NetworkNode + StorageUnit, share both ───────────────────────
async function anchorAssemblies() {
  if (state.nwnId && state.ssuId) {
    console.log('NWN + SSU already in state.json — skipping anchor.');
    console.log('  NWN:', state.nwnId, '  SSU:', state.ssuId);
    return;
  }

  const tx = new Transaction();

  // anchor() returns the assembly object (key-only, no store → must share, not transfer)
  const nwn = tx.moveCall({
    target: `${worldPkg}::network_node::anchor`,
    arguments: [
      tx.object(OBJECT_REG_ID),
      tx.object(charAId),           // Alice's shared Character
      tx.object(ADMIN_ACL_ID),
      tx.pure.u64(5001),            // item_id
      tx.pure.u64(5),               // type_id
      tx.pure.vector('u8', Array.from(new Uint8Array(32))),  // location_hash (32 zeros)
      tx.pure.u64(1_000_000),       // fuel_max_capacity
      tx.pure.u64(60_000),          // fuel_burn_rate_in_ms (60 s minimum)
      tx.pure.u64(10_000),          // max_energy_production
    ],
  });

  // anchor() for SSU takes &mut NetworkNode (borrow — nwn NOT consumed yet)
  const ssu = tx.moveCall({
    target: `${worldPkg}::storage_unit::anchor`,
    arguments: [
      tx.object(OBJECT_REG_ID),
      nwn,                          // &mut NetworkNode
      tx.object(charAId),
      tx.object(ADMIN_ACL_ID),
      tx.pure.u64(6001),            // item_id
      tx.pure.u64(6),               // type_id
      tx.pure.u64(10_000_000),      // max_capacity
      tx.pure.vector('u8', Array.from(new Uint8Array(32))),  // location_hash
    ],
  });

  // Now share both (consumes nwn and ssu — key-only types cannot be transferred)
  tx.moveCall({
    target: `${worldPkg}::network_node::share_network_node`,
    arguments: [nwn, tx.object(ADMIN_ACL_ID)],
  });
  tx.moveCall({
    target: `${worldPkg}::storage_unit::share_storage_unit`,
    arguments: [ssu, tx.object(ADMIN_ACL_ID)],
  });

  console.log('Anchoring + sharing NetworkNode + StorageUnit…');
  const result = await signAndExec(tx);

  for (const event of result.events ?? []) {
    if (event.type.includes('::network_node::NetworkNodeCreatedEvent')) {
      state.nwnId         = event.parsedJson.network_node_id;
      state.nwnOwnerCapId = event.parsedJson.owner_cap_id;
      console.log('  NWN:', state.nwnId);
      console.log('  NWN OwnerCap:', state.nwnOwnerCapId);
    }
    if (event.type.includes('::storage_unit::StorageUnitCreatedEvent')) {
      state.ssuId         = event.parsedJson.storage_unit_id;
      state.ssuOwnerCapId = event.parsedJson.owner_cap_id;
      console.log('  SSU:', state.ssuId);
      console.log('  SSU OwnerCap:', state.ssuOwnerCapId);
    }
  }
  saveState(state);
}

await anchorAssemblies();

// ── Ensure OwnerCap IDs are in state ──────────────────────────────────────
if (!state.nwnOwnerCapId) {
  state.nwnOwnerCapId = await getOwnerCapId(worldPkg, charAId, 'network_node', 'NetworkNode');
  saveState(state);
}
if (!state.ssuOwnerCapId) {
  state.ssuOwnerCapId = await getOwnerCapId(worldPkg, charAId, 'storage_unit', 'StorageUnit');
  saveState(state);
}

// ── 2. Deposit fuel + online NetworkNode ──────────────────────────────────
async function fuelAndOnlineNwn() {
  if (state.nwnOnline) { console.log('NWN already online — skipping.'); return; }

  const nwnCapRef = await getObjectRef(state.nwnOwnerCapId);
  const tx        = new Transaction();
  // Character and NWN are now shared objects — pass as shared mutable refs
  const charArg   = await sharedMutRef(tx, charAId);
  const nwnArg    = await sharedMutRef(tx, state.nwnId);

  borrowAndReturn(tx, worldPkg, charArg, nwnCapRef, 'network_node', 'NetworkNode', (tx, cap) => {
    tx.moveCall({
      target: `${worldPkg}::network_node::deposit_fuel`,
      arguments: [
        nwnArg,
        tx.object(ADMIN_ACL_ID),
        cap,
        tx.pure.u64(1),      // fuel type_id (Hydrogen Fuel)
        tx.pure.u64(1),      // unit volume
        tx.pure.u64(1_000),  // quantity
        tx.object(CLOCK_ID),
      ],
    });
    tx.moveCall({
      target: `${worldPkg}::network_node::online`,
      arguments: [nwnArg, cap, tx.object(CLOCK_ID)],
    });
  });

  console.log('Depositing fuel + bringing NWN online…');
  await signAndExec(tx);
  state.nwnOnline = true;
  saveState(state);
}

await fuelAndOnlineNwn();

// ── 3. Online StorageUnit ─────────────────────────────────────────────────
async function onlineSsu() {
  if (state.ssuOnline) { console.log('SSU already online — skipping.'); return; }

  const ssuCapRef = await getObjectRef(state.ssuOwnerCapId);
  const tx        = new Transaction();
  const charArg   = await sharedMutRef(tx, charAId);
  const ssuArg    = await sharedMutRef(tx, state.ssuId);
  const nwnArg    = await sharedMutRef(tx, state.nwnId);

  borrowAndReturn(tx, worldPkg, charArg, ssuCapRef, 'storage_unit', 'StorageUnit', (tx, cap) => {
    tx.moveCall({
      target: `${worldPkg}::storage_unit::online`,
      arguments: [
        ssuArg,
        nwnArg,
        tx.object(state.energyConfigId), // EnergyConfig (shared, immutable)
        cap,
      ],
    });
  });

  console.log('Bringing SSU online…');
  await signAndExec(tx);
  state.ssuOnline = true;
  saveState(state);
}

await onlineSsu();

// ── 4 & 5. Mint items into SSU ────────────────────────────────────────────
async function mintItems() {
  if (state.tritaniumMinted && state.pyeriteMinted) {
    console.log('Items already minted — skipping.');
    return;
  }

  const ssuCapRef = await getObjectRef(state.ssuOwnerCapId);
  const tx        = new Transaction();
  const charArg   = await sharedMutRef(tx, charAId);
  const ssuArg    = await sharedMutRef(tx, state.ssuId);

  borrowAndReturn(tx, worldPkg, charArg, ssuCapRef, 'storage_unit', 'StorageUnit', (tx, cap) => {
    // Tritanium (type_id=35)
    tx.moveCall({
      target: `${worldPkg}::storage_unit::game_item_to_chain_inventory`,
      typeArguments: [`${worldPkg}::storage_unit::StorageUnit`],
      arguments: [
        ssuArg,
        tx.object(ADMIN_ACL_ID),
        charArg,
        cap,
        tx.pure.u64(35001), // item_id
        tx.pure.u64(35),    // type_id = Tritanium
        tx.pure.u64(1),     // volume
        tx.pure.u32(100),   // quantity
      ],
    });
    // Pyerite (type_id=36)
    tx.moveCall({
      target: `${worldPkg}::storage_unit::game_item_to_chain_inventory`,
      typeArguments: [`${worldPkg}::storage_unit::StorageUnit`],
      arguments: [
        ssuArg,
        tx.object(ADMIN_ACL_ID),
        charArg,
        cap,
        tx.pure.u64(36001), // item_id
        tx.pure.u64(36),    // type_id = Pyerite
        tx.pure.u64(1),     // volume
        tx.pure.u32(200),   // quantity
      ],
    });
  });

  console.log('Minting Tritanium (35×100) + Pyerite (36×200)…');
  await signAndExec(tx);
  state.tritaniumMinted = true;
  state.pyeriteMinted   = true;
  saveState(state);
}

await mintItems();

// ── 6. Withdraw Tritanium ─────────────────────────────────────────────────
async function withdrawTritanium() {
  if (state.itemTritaniumId) { console.log('Tritanium item already withdrawn:', state.itemTritaniumId); return; }

  const ssuCapRef = await getObjectRef(state.ssuOwnerCapId);
  const tx        = new Transaction();
  const charArg   = await sharedMutRef(tx, charAId);
  const ssuArg    = await sharedMutRef(tx, state.ssuId);
  let itemResult;

  borrowAndReturn(tx, worldPkg, charArg, ssuCapRef, 'storage_unit', 'StorageUnit', (tx, cap) => {
    itemResult = tx.moveCall({
      target: `${worldPkg}::storage_unit::withdraw_by_owner`,
      typeArguments: [`${worldPkg}::storage_unit::StorageUnit`],
      arguments: [ssuArg, charArg, cap, tx.pure.u64(35), tx.pure.u32(100)],
    });
  });
  tx.transferObjects([itemResult], tx.pure.address(MY_ADDRESS));

  console.log('Withdrawing Tritanium item…');
  const result = await signAndExec(tx);

  for (const change of result.objectChanges ?? []) {
    if (change.type === 'created' && change.objectType?.includes('::inventory::Item')) {
      state.itemTritaniumId = change.objectId;
      console.log('  Tritanium Item:', state.itemTritaniumId);
      break;
    }
  }
  saveState(state);
}

await withdrawTritanium();

// ── 7. Withdraw Pyerite ───────────────────────────────────────────────────
async function withdrawPyerite() {
  if (state.itemPyeriteId) { console.log('Pyerite item already withdrawn:', state.itemPyeriteId); return; }

  // Re-fetch OwnerCap ref — version changed after previous tx
  const ssuCapRef = await getObjectRef(state.ssuOwnerCapId);
  const tx        = new Transaction();
  const charArg   = await sharedMutRef(tx, charAId);
  const ssuArg    = await sharedMutRef(tx, state.ssuId);
  let itemResult;

  borrowAndReturn(tx, worldPkg, charArg, ssuCapRef, 'storage_unit', 'StorageUnit', (tx, cap) => {
    itemResult = tx.moveCall({
      target: `${worldPkg}::storage_unit::withdraw_by_owner`,
      typeArguments: [`${worldPkg}::storage_unit::StorageUnit`],
      arguments: [ssuArg, charArg, cap, tx.pure.u64(36), tx.pure.u32(200)],
    });
  });
  tx.transferObjects([itemResult], tx.pure.address(MY_ADDRESS));

  console.log('Withdrawing Pyerite item…');
  const result = await signAndExec(tx);

  for (const change of result.objectChanges ?? []) {
    if (change.type === 'created' && change.objectType?.includes('::inventory::Item')) {
      state.itemPyeriteId = change.objectId;
      console.log('  Pyerite Item:', state.itemPyeriteId);
      break;
    }
  }
  saveState(state);
}

await withdrawPyerite();

console.log('\n✔ Infrastructure ready. Item objects are in your wallet.');
console.log('  Next: node 3-test-bounty.mjs');
