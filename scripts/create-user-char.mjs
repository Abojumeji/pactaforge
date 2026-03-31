/**
 * create-user-char.mjs
 * Creates a Character on-chain for the user's Slush wallet address,
 * so they can post/accept bounties and delivery jobs from the dapp UI.
 */
import { Transaction } from '@mysten/sui/transactions';
import {
  OBJECT_REG_ID, ADMIN_ACL_ID,
  signAndExec, loadState, saveState, logSection,
} from './shared.mjs';

logSection('Create character for user wallet');

// ← paste the user's Slush wallet address here
const USER_ADDRESS = '0x6a54a1fa'; // placeholder — replace below

// Actual address from the screenshot: 0x6a54...a1fa
// We need the full address — read it from the dapp connected wallet
const FULL_USER_ADDRESS = process.argv[2];
if (!FULL_USER_ADDRESS) {
  console.error('Usage: node scripts/create-user-char.mjs <full-wallet-address>');
  console.error('Example: node scripts/create-user-char.mjs 0x6a54a1fa...');
  process.exit(1);
}

const state = loadState();
const worldPkg = state.worldPackageId;

if (state.characterUser) {
  console.log('User character already exists:', state.characterUser);
  process.exit(0);
}

const tx = new Transaction();
const charResult = tx.moveCall({
  target: `${worldPkg}::character::create_character`,
  arguments: [
    tx.object(OBJECT_REG_ID),
    tx.object(ADMIN_ACL_ID),
    tx.pure.u32(1005),           // game_id 1005 = User
    tx.pure.string('Utopia'),
    tx.pure.u32(1),
    tx.pure.address(FULL_USER_ADDRESS),
    tx.pure.string('User'),
  ],
});
tx.moveCall({
  target: `${worldPkg}::character::share_character`,
  arguments: [charResult, tx.object(ADMIN_ACL_ID)],
});

console.log('Creating Character #1005 for address:', FULL_USER_ADDRESS);
const result = await signAndExec(tx);

for (const event of result.events ?? []) {
  if (!event.type.includes('::character::CharacterCreatedEvent')) continue;
  const { character_id } = event.parsedJson;
  state.characterUser = character_id;
  saveState(state);
  console.log('Done! Character ID:', character_id);
  console.log('\nAdd this to the dapp PostBountyModal DEFAULT_CHARACTER_ID:');
  console.log(' ', character_id);
}
