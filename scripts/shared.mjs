/**
 * shared.mjs — Common utilities for PactaContracts test scripts
 *
 * All scripts run against Sui testnet using the same wallet that deployed
 * the contracts, which also holds AdminACL authority over world-contracts.
 */

import { SuiClient, getFullnodeUrl } from '@mysten/sui/client';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { Secp256k1Keypair } from '@mysten/sui/keypairs/secp256k1';
import { Transaction } from '@mysten/sui/transactions';
import { fromBase64 } from '@mysten/sui/utils';
import { bcs } from '@mysten/sui/bcs';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { homedir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

// ─── PactaContracts package (open marketplace deployment) ──────────────────
export const PACKAGE_ID      = '0xf492c4300f6095ff03bda0275313d0d456a17aa3fa7aaa9bd0683b5a26a1c499';

// World-contract shared objects
export const ADMIN_ACL_ID    = '0xf7219c602ca0753ca0644b6d4336c993b0c7cf866dbceabb5c438bd178c40e62';
export const OBJECT_REG_ID   = '0x9d0a08436122a0399179146fa7febc21f32b2196eb57c54b87f5b321e265675c';
export const KILLMAIL_REG_ID = '0x5828200ca7104f08e05cd891ec6049b1b9d827b51fd2e78872ef8efad8c08b20';
export const CLOCK_ID        = '0x6';
export const GOVERNOR_CAP_ID = '0xfe6fbbf4315be14b99570d764c445ff5698e21b2fb2ce3c1e44bb17eeb799835';
export const MIST_PER_SUI    = 1_000_000_000n;

// ─── Sui client ────────────────────────────────────────────────────────────
export const suiClient = new SuiClient({ url: getFullnodeUrl('testnet') });

// ─── Keypair ───────────────────────────────────────────────────────────────
// Reads the deployer key from ~/.sui/sui_config/sui.keystore.
// Byte[0] is the scheme: 0x00=Ed25519, 0x01=Secp256k1.
// We pick whichever key matches the known deployer address.
const DEPLOYER = '0x10cbd0edc25327240d17348b3ddf8f93de9ee23dbdbe995a0998b147accad4cc';

// Deterministic second keypair for Hunter / Bob (party_b in Pacta agreements).
// Using a fixed seed means the address is stable across runs.
const COUNTERPARTY_SECRET = new Uint8Array(32).fill(0x42);
export const keypairB  = Ed25519Keypair.fromSecretKey(COUNTERPARTY_SECRET);
export const ADDRESS_B = keypairB.getPublicKey().toSuiAddress();

function loadKeypair() {
  const path = join(homedir(), '.sui', 'sui_config', 'sui.keystore');
  const keys  = JSON.parse(readFileSync(path, 'utf8'));
  for (const b64 of keys) {
    const raw    = fromBase64(b64);
    const scheme = raw[0];
    const secret = raw.slice(1);
    const kp     = scheme === 0x01
      ? Secp256k1Keypair.fromSecretKey(secret)
      : Ed25519Keypair.fromSecretKey(secret);
    if (kp.getPublicKey().toSuiAddress() === DEPLOYER) return kp;
  }
  throw new Error(`Deployer key ${DEPLOYER} not found in sui.keystore`);
}
export const keypair   = loadKeypair();
export const MY_ADDRESS = keypair.getPublicKey().toSuiAddress();

// ─── State file ────────────────────────────────────────────────────────────
// Persists object IDs across script runs.
const __dir = dirname(fileURLToPath(import.meta.url));
const STATE_PATH = join(__dir, 'state.json');

export function loadState() {
  return existsSync(STATE_PATH)
    ? JSON.parse(readFileSync(STATE_PATH, 'utf8'))
    : {};
}
export function saveState(state) {
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
  console.log('State saved to scripts/state.json');
}

// ─── Transaction helpers ───────────────────────────────────────────────────
export async function signAndExecAs(tx, kp) {
  const addr = kp.getPublicKey().toSuiAddress();
  tx.setSender(addr);
  const result = await suiClient.signAndExecuteTransaction({
    signer:      kp,
    transaction: tx,
    options:     { showEvents: true, showObjectChanges: true, showEffects: true },
  });
  await suiClient.waitForTransaction({ digest: result.digest });
  console.log('  tx:', result.digest);
  if (result.effects?.status?.status === 'failure') {
    throw new Error(`Transaction failed: ${result.effects.status.error}`);
  }
  return result;
}

export async function signAndExec(tx) {
  tx.setSender(MY_ADDRESS);
  const result = await suiClient.signAndExecuteTransaction({
    signer:      keypair,
    transaction: tx,
    options:     { showEvents: true, showObjectChanges: true, showEffects: true },
  });
  // Wait for indexer to catch up
  await suiClient.waitForTransaction({ digest: result.digest });
  console.log('  tx:', result.digest);
  if (result.effects?.status?.status === 'failure') {
    throw new Error(`Transaction failed: ${result.effects.status.error}`);
  }
  return result;
}

// ─── World package discovery ───────────────────────────────────────────────
// The world package was published alongside pactacontracts in the same tx.
// We identify it by looking at the AdminACL object's type prefix.
export async function getWorldPackageId() {
  const obj = await suiClient.getObject({ id: ADMIN_ACL_ID, options: { showType: true } });
  // type = "0x<worldPkg>::access::AdminACL"
  return obj.data.type.split('::')[0];
}

// Find the deploy tx digest (the tx that published the package).
// Packages are immutable — previousTransaction is always the publish tx.
export async function getDeployTxDigest() {
  const obj = await suiClient.getObject({
    id: PACKAGE_ID,
    options: { showPreviousTransaction: true },
  });
  return obj.data.previousTransaction;
}

// Find a shared object by type in the deploy tx
export async function findDeployedObject(worldPkg, module, typeName) {
  const digest  = await getDeployTxDigest();
  const txBlock = await suiClient.getTransactionBlock({
    digest,
    options: { showObjectChanges: true },
  });
  const targetType = `${worldPkg}::${module}::${typeName}`;
  for (const change of txBlock.objectChanges ?? []) {
    if (change.type === 'created' && change.objectType === targetType) {
      return change.objectId;
    }
  }
  throw new Error(`${targetType} not found in deploy tx ${digest}`);
}

// ─── OwnerCap helpers ──────────────────────────────────────────────────────
// OwnerCaps are "owned by" the object they belong to (object ID as address).
// Use this to find the OwnerCap<T> currently held inside a given object.
export async function getOwnerCapId(worldPkg, holderObjectId, capModuleName, capTypeName) {
  const fullType = `${worldPkg}::access::OwnerCap<${worldPkg}::${capModuleName}::${capTypeName}>`;
  const resp = await suiClient.getOwnedObjects({
    owner:  holderObjectId,
    filter: { StructType: fullType },
    options: { showType: true },
  });
  if (!resp.data.length) {
    throw new Error(`No OwnerCap<${capTypeName}> found owned by ${holderObjectId}`);
  }
  return resp.data[0].data.objectId;
}

// Get the full object reference needed for Receiving<T>
export async function getObjectRef(objectId) {
  const { data } = await suiClient.getObject({ id: objectId });
  return { objectId: data.objectId, version: data.version, digest: data.digest };
}

// Build a mutable shared-object argument for a Transaction.
// Required whenever passing a shared object to a function that takes &mut T.
export async function sharedMutRef(tx, objectId) {
  const { data } = await suiClient.getObject({ id: objectId, options: { showOwner: true } });
  const initialSharedVersion = data.owner?.Shared?.initial_shared_version;
  if (!initialSharedVersion) throw new Error(`${objectId} is not a shared object`);
  return tx.sharedObjectRef({ objectId, initialSharedVersion, mutable: true });
}

// Build an immutable shared-object argument (for &T parameters)
export async function sharedImmRef(tx, objectId) {
  const { data } = await suiClient.getObject({ id: objectId, options: { showOwner: true } });
  const initialSharedVersion = data.owner?.Shared?.initial_shared_version;
  if (!initialSharedVersion) throw new Error(`${objectId} is not a shared object`);
  return tx.sharedObjectRef({ objectId, initialSharedVersion, mutable: false });
}

// ─── BCS helpers ───────────────────────────────────────────────────────────
// TenantItemId is an on-chain struct used as character/item identity.
// BCS encoding: u64 (item_id) + length-prefixed UTF-8 string (tenant)
const TenantItemIdSchema = bcs.struct('TenantItemId', {
  item_id: bcs.u64(),
  tenant:  bcs.string(),
});

export function encodeTenantItemId(itemId, tenant) {
  return TenantItemIdSchema.serialize({ item_id: BigInt(itemId), tenant });
}

// Pass a TenantItemId as a pure argument in a PTB
export function pureKey(tx, itemId, tenant) {
  return tx.pure(encodeTenantItemId(itemId, tenant));
}

// ─── Borrow / return OwnerCap from a Character ────────────────────────────
/**
 * Builds the borrow → use → return pattern for an OwnerCap in a PTB.
 *
 * @param tx           Transaction being built
 * @param worldPkg     World package ID
 * @param charObjArg   tx argument for the Character (owned or shared)
 * @param ownerCapRef  { objectId, version, digest } of the OwnerCap to borrow
 * @param capModule    Move module of T (e.g. 'network_node')
 * @param capType      Move type name of T (e.g. 'NetworkNode')
 * @param useFn        Callback: (tx, cap) => void — use cap here
 */
export function borrowAndReturn(tx, worldPkg, charObjArg, ownerCapRef, capModule, capType, useFn) {
  const typeArg = `${worldPkg}::${capModule}::${capType}`;

  // borrow_owner_cap returns (OwnerCap<T>, ReturnOwnerCapReceipt)
  const result = tx.moveCall({
    target:        `${worldPkg}::character::borrow_owner_cap`,
    typeArguments: [typeArg],
    arguments:     [charObjArg, tx.receivingRef(ownerCapRef)],
  });
  const cap     = result[0];
  const receipt = result[1];

  // Caller uses the cap (as &OwnerCap<T> — not consumed)
  useFn(tx, cap);

  // Return cap and consume the hot-potato receipt
  tx.moveCall({
    target:        `${worldPkg}::character::return_owner_cap`,
    typeArguments: [typeArg],
    arguments:     [charObjArg, cap, receipt],
  });
}

// ─── Pretty print ──────────────────────────────────────────────────────────
export function logSection(title) {
  console.log('\n' + '═'.repeat(60));
  console.log(' ' + title);
  console.log('═'.repeat(60));
}
