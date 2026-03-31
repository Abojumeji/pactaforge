/**
 * 4-create-user-char.mjs
 *
 * Creates a Character on-chain for a given wallet address so that wallet can
 * post bounties and delivery jobs through the frontend.
 *
 * Usage:
 *   node scripts/4-create-user-char.mjs <wallet-address>
 *
 * Example:
 *   node scripts/4-create-user-char.mjs 0xabc123...
 */

import { Transaction } from '@mysten/sui/transactions';
import {
  PACKAGE_ID, ADMIN_ACL_ID, OBJECT_REG_ID,
  signAndExec, suiClient,
  loadState, saveState,
  sharedMutRef, sharedImmRef, logSection,
} from './shared.mjs';

const walletAddress = process.argv[2];
if (!walletAddress || !walletAddress.startsWith('0x')) {
  console.error('Usage: node scripts/4-create-user-char.mjs <0x-wallet-address>');
  process.exit(1);
}

logSection(`Create Character for ${walletAddress}`);

const state = loadState();
if (!state.worldPackageId) {
  console.error('Run 1-setup-chars.mjs first to populate state.worldPackageId.');
  process.exit(1);
}

const worldPkg = state.worldPackageId;

// Pick a game ID that doesn't conflict with existing ones (1001-1004 are taken)
const GAME_ID = 2001;
const TENANT  = 'Stillness';

const stateKey = `characterUser_${walletAddress.slice(0, 10)}`;
if (state[stateKey]) {
  console.log('Character already created for this wallet:', state[stateKey]);
  process.exit(0);
}

const tx = new Transaction();
const regArg = await sharedMutRef(tx, OBJECT_REG_ID);
const aclArg = await sharedImmRef(tx, ADMIN_ACL_ID);

const character = tx.moveCall({
  target: `${worldPkg}::character::create_character`,
  arguments: [
    regArg,
    aclArg,
    tx.pure.u32(GAME_ID),
    tx.pure.string(TENANT),
    tx.pure.u32(1),                       // tribe_id = 1
    tx.pure.address(walletAddress),        // character_address = user's wallet
    tx.pure.string('User'),               // name
  ],
});

// share_character returns void, character is moved into the shared registry
tx.moveCall({
  target: `${worldPkg}::character::share_character`,
  arguments: [character],
});

console.log(`\nCreating Character (game_id=${GAME_ID}) for wallet ${walletAddress}…`);
const result = await signAndExec(tx);

let characterId = null;
for (const event of result.events ?? []) {
  if (event.type.includes('::character::CharacterCreatedEvent')) {
    characterId = event.parsedJson.character_id;
    console.log('\nCharacterCreatedEvent:');
    console.log('  character_id:      ', characterId);
    console.log('  character_address: ', event.parsedJson.character_address);
  }
}
// Fallback: objectChanges
if (!characterId) {
  for (const ch of result.objectChanges ?? []) {
    if (ch.type === 'created' && ch.objectType?.includes('::character::Character')) {
      characterId = ch.objectId;
      console.log('  Character (fallback):', characterId);
    }
  }
}

if (!characterId) throw new Error('Could not find character_id in result');

state[stateKey] = characterId;
saveState(state);

console.log('\n✔ Done!');
console.log('  Character object ID:', characterId);
console.log('  Paste this into the Character Object ID field in the dapp.');
console.log(`  SSU object ID (shared, anyone can use): ${state.ssuId}`);
