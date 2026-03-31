/**
 * 3-test-bounty.mjs — Full bounty contract end-to-end test (Open Marketplace)
 *
 * Flow:
 *   1. Alice posts a 0.01 SUI bounty on Target. No hunter designated — open marketplace.
 *      Reward is locked inside the BountyContract struct.
 *   2. Hunter (keypairB) accepts the bounty — records their character key.
 *   3. Admin creates a Killmail proving Hunter killed Target (game server action).
 *   4. Hunter (keypairB) presents the Killmail → contract verifies on-chain →
 *      Hunter receives SUI reward directly. No poster confirmation needed.
 *
 * Two wallets:
 *   MY_ADDRESS  (keypair)  — Alice, poster, game-server admin
 *   ADDRESS_B   (keypairB) — Hunter (character_address on chain)
 *
 * Usage:  node scripts/3-test-bounty.mjs
 */

import { Transaction } from '@mysten/sui/transactions';
import {
  PACKAGE_ID, ADMIN_ACL_ID, KILLMAIL_REG_ID, CLOCK_ID,
  MIST_PER_SUI, ADDRESS_B,
  signAndExec, signAndExecAs, keypairB,
  loadState, saveState,
  sharedMutRef, sharedImmRef, logSection,
} from './shared.mjs';

logSection('Bounty Contract — Open Marketplace End-to-End Test');

const state = loadState();
if (!state.worldPackageId || !state.characterA || !state.ssuId) {
  console.error('Run 1-setup-chars.mjs and 2-setup-ssu.mjs first.');
  process.exit(1);
}

const worldPkg = state.worldPackageId;
const charA    = state.characterA;  // Alice (poster)    — MY_ADDRESS
const charB    = state.characterB;  // Target            — MY_ADDRESS
const charH    = state.characterH;  // Hunter            — ADDRESS_B
const ssuId    = state.ssuId;

const HUNTER_GAME_ID = 1003;
const TARGET_GAME_ID = 1002;

// ── 1. Post bounty ─────────────────────────────────────────────────────────
async function postBounty() {
  if (state.bountyId) {
    console.log('Bounty already posted:', state.bountyId);
    return;
  }

  const tx = new Transaction();

  const charAArg = await sharedImmRef(tx, charA);
  const charBArg = await sharedImmRef(tx, charB);
  const ssuArg   = await sharedImmRef(tx, ssuId);

  // Derive target's TenantItemId from their on-chain Character
  const targetKey = tx.moveCall({
    target: `${worldPkg}::character::key`,
    arguments: [charBArg],
  });

  // Split 0.01 SUI as reward
  const [reward] = tx.splitCoins(tx.gas, [tx.pure.u64(BigInt(0.01 * Number(MIST_PER_SUI)))]);

  tx.moveCall({
    target: `${PACKAGE_ID}::bounty_contract::post_bounty`,
    arguments: [
      ssuArg,                                                    // Alice's SSU
      charAArg,                                                  // Alice's Character
      targetKey,                                                 // target_key
      reward,                                                    // SUI reward
      tx.pure.u64(Math.floor(Date.now() / 1000) + 3600),       // expires in 1 hour
      tx.object(CLOCK_ID),
    ],
  });

  console.log('\n[1] Alice posts 0.01 SUI bounty on Target — open marketplace…');
  console.log('  Reward locked in BountyContract. Anyone can accept!');
  const result = await signAndExec(tx);

  for (const event of result.events ?? []) {
    if (event.type.includes('::bounty_contract::BountyPosted')) {
      state.bountyId = event.parsedJson.bounty_id;
      console.log('  BountyPosted — bounty_id:', state.bountyId);
      console.log('  reward_mist: ', event.parsedJson.reward_mist);
    }
  }
  // Fallback: find BountyContract in objectChanges
  if (!state.bountyId) {
    for (const ch of result.objectChanges ?? []) {
      if (ch.type === 'created' && ch.objectType?.includes('::bounty_contract::BountyContract')) {
        state.bountyId = ch.objectId;
        console.log('  BountyPosted (fallback) — id:', state.bountyId);
      }
    }
  }
  if (!state.bountyId) throw new Error('BountyPosted event not found');
  saveState(state);
}

// ── 2. Accept bounty ───────────────────────────────────────────────────────
async function acceptBounty() {
  if (state.bountyAccepted) { console.log('Bounty already accepted.'); return; }

  const tx = new Transaction();
  const charHArg  = await sharedImmRef(tx, charH);
  const bountyArg = await sharedMutRef(tx, state.bountyId);

  tx.moveCall({
    target: `${PACKAGE_ID}::bounty_contract::accept_bounty`,
    arguments: [
      bountyArg,             // BountyContract (shared mutable)
      charHArg,              // Hunter's Character (shared immutable)
      tx.object(CLOCK_ID),
    ],
  });

  console.log('\n[2] Hunter (keypairB) accepts the bounty — any wallet can accept!');
  await signAndExecAs(tx, keypairB);
  state.bountyAccepted = true;
  saveState(state);
  console.log('  BountyAccepted — hunter locked in');
}

// ── 3. Create Killmail (simulates game server writing kill record) ──────────
async function createKillmail() {
  if (state.killmailId) {
    console.log('Killmail already created:', state.killmailId);
    return;
  }

  const tx       = new Transaction();
  const charHArg = await sharedImmRef(tx, charH);
  tx.moveCall({
    target: `${worldPkg}::killmail::create_killmail`,
    arguments: [
      tx.object(KILLMAIL_REG_ID),
      tx.object(ADMIN_ACL_ID),
      tx.pure.u64(9002),
      tx.pure.u64(HUNTER_GAME_ID),
      tx.pure.u64(TARGET_GAME_ID),
      charHArg,
      tx.pure.u64(Math.floor(Date.now() / 1000)),
      tx.pure.u8(1),
      tx.pure.u64(30_000_142),
    ],
  });

  console.log('\n[3] Game server writes Killmail on-chain (Hunter killed Target)…');
  const result = await signAndExec(tx);

  for (const change of result.objectChanges ?? []) {
    if (change.type === 'created' && change.objectType.includes('::killmail::Killmail')) {
      state.killmailId = change.objectId;
      console.log('  Killmail created:', state.killmailId);
    }
  }
  saveState(state);
}

// ── 4. Claim bounty with Killmail proof ────────────────────────────────────
async function claimBounty() {
  if (state.bountyClaimed) { console.log('Bounty already claimed.'); return; }

  const tx          = new Transaction();
  const charHArg    = await sharedImmRef(tx, charH);
  const bountyArg   = await sharedMutRef(tx, state.bountyId);
  const killmailArg = await sharedImmRef(tx, state.killmailId);

  tx.moveCall({
    target: `${PACKAGE_ID}::bounty_contract::claim_bounty`,
    arguments: [
      bountyArg,      // BountyContract (shared mutable)
      killmailArg,    // Killmail proof (shared immutable)
      charHArg,       // Hunter's Character (shared immutable)
      tx.object(CLOCK_ID),
    ],
  });

  console.log('\n[4] Hunter claims bounty — presents Killmail as proof…');
  console.log('  Contract verifies killer/victim on-chain → pays reward directly');
  const result = await signAndExecAs(tx, keypairB);

  for (const event of result.events ?? []) {
    if (event.type.includes('::bounty_contract::BountyClaimed')) {
      console.log('  BountyClaimed!');
      console.log('  reward_mist:', event.parsedJson.reward_mist, '→ Hunter received 0.01 SUI');
    }
  }
  state.bountyClaimed = true;
  saveState(state);
}

// ── Run all steps ──────────────────────────────────────────────────────────
await postBounty();
await acceptBounty();
await createKillmail();
await claimBounty();

console.log('\n✔ Bounty flow complete! Hunter received 0.01 SUI.');
console.log('  Open marketplace — no pre-designated hunter needed.');
console.log('  The Killmail (AdminACL-signed) was the trustless on-chain proof.');
