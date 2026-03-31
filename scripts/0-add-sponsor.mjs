/**
 * 0-add-sponsor.mjs — One-time setup: authorize our wallet in AdminACL
 *
 * The AdminACL starts with an empty authorized_sponsors table.
 * Any admin operation (create_character, anchor, mint, etc.) calls
 * verify_sponsor(), which will abort unless our wallet is listed.
 *
 * This script calls access::add_sponsor_to_acl() using the GovernorCap
 * (the highest-level admin object, transferred to our wallet at deploy time).
 *
 * Run this ONCE before any other scripts.
 * Usage:  node scripts/0-add-sponsor.mjs
 */

import { Transaction } from '@mysten/sui/transactions';
import {
  ADMIN_ACL_ID, GOVERNOR_CAP_ID, MY_ADDRESS,
  suiClient, signAndExec, loadState, saveState,
  getWorldPackageId, sharedMutRef, logSection,
} from './shared.mjs';

logSection('Step 0 — Authorize wallet as AdminACL sponsor');

const state = loadState();

if (state.sponsorAdded) {
  console.log('Wallet already added as sponsor — skipping.');
  console.log('  sponsor:', MY_ADDRESS);
  process.exit(0);
}

// Discover world package ID if not cached
const worldPkg = state.worldPackageId ?? await getWorldPackageId();
state.worldPackageId = worldPkg;
console.log('  worldPkg:', worldPkg);

const tx = new Transaction();

// AdminACL is a shared mutable object
const adminAclArg = await sharedMutRef(tx, ADMIN_ACL_ID);

tx.moveCall({
  target: `${worldPkg}::access::add_sponsor_to_acl`,
  arguments: [
    adminAclArg,                       // &mut AdminACL  (shared, mutable)
    tx.object(GOVERNOR_CAP_ID),        // &GovernorCap   (owned — immutable ref)
    tx.pure.address(MY_ADDRESS),       // sponsor address to add
  ],
});

console.log('\nAdding', MY_ADDRESS, 'as authorized sponsor…');
await signAndExec(tx);

state.sponsorAdded = true;
saveState(state);

console.log('\n✔ Wallet is now an authorized sponsor in AdminACL.');
console.log('  Next: node scripts/1-setup-chars.mjs');
