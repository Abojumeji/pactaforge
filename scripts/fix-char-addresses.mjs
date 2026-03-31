/**
 * fix-char-addresses.mjs
 * Update charH and charC character_address to ADDRESS_B so keypairB can sign for them.
 */
import { Transaction } from '@mysten/sui/transactions';
import {
  ADMIN_ACL_ID, ADDRESS_B,
  signAndExec, loadState, sharedMutRef,
} from './shared.mjs';

const state = loadState();
const worldPkg = state.worldPackageId;

const charH = '0x75f927d6a3d049cb4745ccff0022dc4c251cbc252ecceb1621f0f517cd561cb7';
const charC = '0x53f568c951822fddc1531883117458ecedd262adefecfd7d235f10c45f33cdf3';

console.log('Updating charH and charC character_address to ADDRESS_B:', ADDRESS_B);

const tx = new Transaction();
const charHArg = await sharedMutRef(tx, charH);
const charCArg = await sharedMutRef(tx, charC);

tx.moveCall({
  target: `${worldPkg}::character::update_address`,
  arguments: [charHArg, tx.object(ADMIN_ACL_ID), tx.pure.address(ADDRESS_B)],
});
tx.moveCall({
  target: `${worldPkg}::character::update_address`,
  arguments: [charCArg, tx.object(ADMIN_ACL_ID), tx.pure.address(ADDRESS_B)],
});

const result = await signAndExec(tx);
console.log('Done. charH and charC now owned by ADDRESS_B:', ADDRESS_B);
