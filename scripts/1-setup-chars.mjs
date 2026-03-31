/**
 * 1-setup-chars.mjs
 *
 * Creates four test EVE Frontier Characters on Sui testnet using AdminACL.
 * Hunter (1003) and Bob (1004) are owned by keypairB (ADDRESS_B) so they can
 * act as party_b in Pacta Agreements (resolve_party requires two distinct wallets).
 *
 * Characters created:
 *   Alice   (game_id=1001) — employer / bounty-poster / trader A  → MY_ADDRESS
 *   Target  (game_id=1002) — bounty target                        → MY_ADDRESS
 *   Hunter  (game_id=1003) — bounty hunter                        → ADDRESS_B
 *   Bob     (game_id=1004) — courier / trader B                   → ADDRESS_B
 *
 * Usage:  node scripts/1-setup-chars.mjs
 */

import { Transaction } from '@mysten/sui/transactions';
import {
  OBJECT_REG_ID, ADMIN_ACL_ID, MY_ADDRESS, ADDRESS_B,
  suiClient, signAndExec, loadState, saveState,
  getWorldPackageId, findDeployedObject, logSection,
} from './shared.mjs';

logSection('Step 1 — Create test characters');

const state = loadState();

// ── Discover world package + EnergyConfig / FuelConfig IDs ──────────────────
console.log('Discovering world package ID…');
const worldPkg = state.worldPackageId ?? await getWorldPackageId();
state.worldPackageId = worldPkg;
console.log('  worldPkg:', worldPkg);

if (!state.energyConfigId) {
  console.log('Locating EnergyConfig (created at deploy)…');
  state.energyConfigId = await findDeployedObject(worldPkg, 'energy', 'EnergyConfig');
  console.log('  energyConfig:', state.energyConfigId);
}
if (!state.fuelConfigId) {
  console.log('Locating FuelConfig (created at deploy)…');
  state.fuelConfigId = await findDeployedObject(worldPkg, 'fuel', 'FuelConfig');
  console.log('  fuelConfig:', state.fuelConfigId);
}

saveState(state);

// ── Fund keypairB (ADDRESS_B) if balance is too low ─────────────────────────
// keypairB needs SUI to pay gas for accept/claim transactions.
async function fundKeypairB() {
  const resp = await suiClient.getBalance({ owner: ADDRESS_B });
  const balance = BigInt(resp.totalBalance);
  console.log(`\nADDRESS_B balance: ${balance} MIST`);

  const MIN_BALANCE = 50_000_000n; // 0.05 SUI
  if (balance >= MIN_BALANCE) {
    console.log('  ADDRESS_B already funded.');
    return;
  }

  console.log('  Sending 0.1 SUI from deployer to ADDRESS_B…');
  const tx = new Transaction();
  const [coin] = tx.splitCoins(tx.gas, [tx.pure.u64(100_000_000n)]);
  tx.transferObjects([coin], tx.pure.address(ADDRESS_B));
  await signAndExec(tx);
  console.log('  Funded ADDRESS_B:', ADDRESS_B);
}

await fundKeypairB();

// ── Characters: Alice+Target owned by MY_ADDRESS, Hunter+Bob by ADDRESS_B ───
const CHARS = [
  { gameId: 1001, name: 'Alice',  label: 'characterA', owner: MY_ADDRESS },
  { gameId: 1002, name: 'Target', label: 'characterB', owner: MY_ADDRESS },
  { gameId: 1003, name: 'Hunter', label: 'characterH', owner: ADDRESS_B  },
  { gameId: 1004, name: 'Bob',    label: 'characterC', owner: ADDRESS_B  },
];

async function createCharacters() {
  if (state.characterA && state.characterB && state.characterH && state.characterC) {
    console.log('\nCharacters already in state.json — skipping.');
    CHARS.forEach(c => console.log(`  ${c.name}:`, state[c.label]));
    return;
  }

  const tx = new Transaction();

  for (const { gameId, name, owner } of CHARS) {
    const charResult = tx.moveCall({
      target: `${worldPkg}::character::create_character`,
      arguments: [
        tx.object(OBJECT_REG_ID),
        tx.object(ADMIN_ACL_ID),
        tx.pure.u32(gameId),
        tx.pure.string('Utopia'),
        tx.pure.u32(1),
        tx.pure.address(owner),   // character_address = owner wallet
        tx.pure.string(name),
      ],
    });
    // Character only has `key`, not `store` — must share, cannot transfer
    tx.moveCall({
      target: `${worldPkg}::character::share_character`,
      arguments: [charResult, tx.object(ADMIN_ACL_ID)],
    });
  }

  console.log('\nCreating 4 characters…');
  const result = await signAndExec(tx);

  for (const event of result.events ?? []) {
    if (!event.type.includes('::character::CharacterCreatedEvent')) continue;
    const { character_id, key } = event.parsedJson;
    const gameId = parseInt(key.item_id);
    const match  = CHARS.find(c => c.gameId === gameId);
    if (match) {
      state[match.label] = character_id;
      console.log(`  ${match.name} (id=${gameId}, owner=${match.owner}):`, character_id);
    }
  }

  saveState(state);
}

await createCharacters();

console.log('\nDone. Run scripts/2-setup-ssu.mjs next.');
console.log(`  MY_ADDRESS (Alice/Target): ${MY_ADDRESS}`);
console.log(`  ADDRESS_B  (Hunter/Bob):   ${ADDRESS_B}`);
