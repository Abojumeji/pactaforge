import { Transaction } from '@mysten/sui/transactions';
import { PACKAGE_ID, CLOCK_ID, MIST_PER_SUI } from '../constants';

// ─────────────────────────────────────────────────────────────────────────────
// Delivery Job
// ─────────────────────────────────────────────────────────────────────────────

// post_delivery_job(ssu, employer_character, payment, type_id, quantity, dest_ssu, expiry, clock)
// Open marketplace — no courier_address param
export function buildPostDeliveryTx({
  ssuObjectId, characterObjectId,
  paymentSui, requiredTypeId, requiredQuantity, destinationSsuId, expirySecs,
}: {
  ssuObjectId: string; characterObjectId: string;
  paymentSui: number; requiredTypeId: number; requiredQuantity: number;
  destinationSsuId: string; expirySecs: number;
}): Transaction {
  const tx = new Transaction();
  const [payment] = tx.splitCoins(tx.gas, [BigInt(Math.round(paymentSui * Number(MIST_PER_SUI)))]);
  tx.moveCall({
    target: `${PACKAGE_ID}::delivery_job::post_delivery_job`,
    arguments: [
      tx.object(ssuObjectId),
      tx.object(characterObjectId),
      payment,
      tx.pure.u64(requiredTypeId),
      tx.pure.u32(requiredQuantity),
      tx.pure.id(destinationSsuId),
      tx.pure.u64(expirySecs),
      tx.object(CLOCK_ID),
    ],
  });
  return tx;
}

// accept_delivery_job(job, courier_character, clock) — creates Agreement internally
export function buildAcceptDeliveryTx({
  jobObjectId, characterObjectId,
}: { jobObjectId: string; characterObjectId: string }): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::delivery_job::accept_delivery_job`,
    arguments: [tx.object(jobObjectId), tx.object(characterObjectId), tx.object(CLOCK_ID)],
  });
  return tx;
}

// deliver_items(job, agreement, item, courier_character, clock)
export function buildDeliverItemsTx({
  jobObjectId, agreementObjectId, itemObjectId, characterObjectId,
}: {
  jobObjectId: string; agreementObjectId: string;
  itemObjectId: string; characterObjectId: string;
}): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::delivery_job::deliver_items`,
    arguments: [
      tx.object(jobObjectId), tx.object(agreementObjectId),
      tx.object(itemObjectId), tx.object(characterObjectId), tx.object(CLOCK_ID),
    ],
  });
  return tx;
}

// claim_delivered_items(job, agreement, employer_character, clock)
export function buildClaimDeliveredItemsTx({
  jobObjectId, agreementObjectId, characterObjectId,
}: {
  jobObjectId: string; agreementObjectId: string; characterObjectId: string;
}): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::delivery_job::claim_delivered_items`,
    arguments: [
      tx.object(jobObjectId), tx.object(agreementObjectId),
      tx.object(characterObjectId), tx.object(CLOCK_ID),
    ],
  });
  return tx;
}

// cancel_open_job(job, employer_character, ctx) — OPEN status, no agreement needed
export function buildCancelOpenJobTx({
  jobObjectId, characterObjectId,
}: { jobObjectId: string; characterObjectId: string }): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::delivery_job::cancel_open_job`,
    arguments: [tx.object(jobObjectId), tx.object(characterObjectId)],
  });
  return tx;
}

// cancel_accepted_job(job, agreement, employer_character, clock) — ACCEPTED status, after expiry
export function buildCancelAcceptedJobTx({
  jobObjectId, agreementObjectId, characterObjectId,
}: {
  jobObjectId: string; agreementObjectId: string; characterObjectId: string;
}): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::delivery_job::cancel_accepted_job`,
    arguments: [
      tx.object(jobObjectId), tx.object(agreementObjectId),
      tx.object(characterObjectId), tx.object(CLOCK_ID),
    ],
  });
  return tx;
}

// ─────────────────────────────────────────────────────────────────────────────
// Bounty Contract
// ─────────────────────────────────────────────────────────────────────────────

// post_bounty(ssu, poster_character, target_key, reward, expiry, clock)
// Open marketplace — no hunter_address param
// targetCharacterObjectId: the on-chain Character object ID of the target
export function buildPostBountyTx({
  ssuObjectId, characterObjectId, targetCharacterObjectId, rewardSui, expirySecs,
}: {
  ssuObjectId: string; characterObjectId: string;
  targetCharacterObjectId: string;
  rewardSui: number; expirySecs: number;
}): Transaction {
  const tx = new Transaction();
  const [reward] = tx.splitCoins(tx.gas, [BigInt(Math.round(rewardSui * Number(MIST_PER_SUI)))]);
  // Derive TenantItemId from the target's Character object on-chain (same approach as scripts)
  const targetKey = tx.moveCall({
    target: `${PACKAGE_ID}::character::key`,
    arguments: [tx.object(targetCharacterObjectId)],
  });
  tx.moveCall({
    target: `${PACKAGE_ID}::bounty_contract::post_bounty`,
    arguments: [
      tx.object(ssuObjectId), tx.object(characterObjectId),
      targetKey, reward, tx.pure.u64(expirySecs), tx.object(CLOCK_ID),
    ],
  });
  return tx;
}

// accept_bounty(bounty, hunter_character, clock)
export function buildAcceptBountyTx({
  bountyObjectId, characterObjectId,
}: { bountyObjectId: string; characterObjectId: string }): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::bounty_contract::accept_bounty`,
    arguments: [tx.object(bountyObjectId), tx.object(characterObjectId), tx.object(CLOCK_ID)],
  });
  return tx;
}

// claim_bounty(bounty, killmail, hunter_character, clock) — no agreement needed
export function buildClaimBountyTx({
  bountyObjectId, killmailObjectId, characterObjectId,
}: {
  bountyObjectId: string; killmailObjectId: string; characterObjectId: string;
}): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::bounty_contract::claim_bounty`,
    arguments: [
      tx.object(bountyObjectId),
      tx.object(killmailObjectId), tx.object(characterObjectId), tx.object(CLOCK_ID),
    ],
  });
  return tx;
}

// cancel_open_bounty(bounty, poster_character, ctx) — OPEN status
export function buildCancelOpenBountyTx({
  bountyObjectId, characterObjectId,
}: { bountyObjectId: string; characterObjectId: string }): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::bounty_contract::cancel_open_bounty`,
    arguments: [tx.object(bountyObjectId), tx.object(characterObjectId)],
  });
  return tx;
}

// cancel_accepted_bounty(bounty, poster_character, clock) — ACCEPTED status, after expiry
export function buildCancelAcceptedBountyTx({
  bountyObjectId, characterObjectId,
}: { bountyObjectId: string; characterObjectId: string }): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::bounty_contract::cancel_accepted_bounty`,
    arguments: [tx.object(bountyObjectId), tx.object(characterObjectId), tx.object(CLOCK_ID)],
  });
  return tx;
}

// ─────────────────────────────────────────────────────────────────────────────
// Trade Escrow — pure item swap, no SUI
// ─────────────────────────────────────────────────────────────────────────────

// propose_trade(ssu, trader_a_character, trader_b_character, a_item, b_type_id, b_quantity, expiry, clock)
export function buildProposeTradeTx({
  ssuObjectId, characterObjectId, traderBCharacterObjectId,
  aItemObjectId, bItemTypeId, bItemQuantity, expirySecs,
}: {
  ssuObjectId: string; characterObjectId: string; traderBCharacterObjectId: string;
  aItemObjectId: string; bItemTypeId: number; bItemQuantity: number; expirySecs: number;
}): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::trade_escrow::propose_trade`,
    arguments: [
      tx.object(ssuObjectId), tx.object(characterObjectId),
      tx.object(traderBCharacterObjectId), tx.object(aItemObjectId),
      tx.pure.u64(bItemTypeId), tx.pure.u32(bItemQuantity),
      tx.pure.u64(expirySecs), tx.object(CLOCK_ID),
    ],
  });
  return tx;
}

// accept_and_settle(escrow, agreement, trader_b_character, b_item, clock)
export function buildAcceptSettleTradeTx({
  escrowObjectId, agreementObjectId, characterObjectId, bItemObjectId,
}: {
  escrowObjectId: string; agreementObjectId: string;
  characterObjectId: string; bItemObjectId: string;
}): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::trade_escrow::accept_and_settle`,
    arguments: [
      tx.object(escrowObjectId), tx.object(agreementObjectId),
      tx.object(characterObjectId), tx.object(bItemObjectId), tx.object(CLOCK_ID),
    ],
  });
  return tx;
}

// claim_trader_a(escrow, agreement, trader_a_character, clock)
export function buildClaimTraderATx({
  escrowObjectId, agreementObjectId, characterObjectId,
}: {
  escrowObjectId: string; agreementObjectId: string; characterObjectId: string;
}): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::trade_escrow::claim_trader_a`,
    arguments: [
      tx.object(escrowObjectId), tx.object(agreementObjectId),
      tx.object(characterObjectId), tx.object(CLOCK_ID),
    ],
  });
  return tx;
}

// cancel_trade(escrow, agreement, trader_a_character, clock)
export function buildCancelTradeTx({
  escrowObjectId, agreementObjectId, characterObjectId,
}: {
  escrowObjectId: string; agreementObjectId: string; characterObjectId: string;
}): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: `${PACKAGE_ID}::trade_escrow::cancel_trade`,
    arguments: [
      tx.object(escrowObjectId), tx.object(agreementObjectId),
      tx.object(characterObjectId), tx.object(CLOCK_ID),
    ],
  });
  return tx;
}

