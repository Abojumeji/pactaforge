/// PactaContracts — bounty_contract.move
///
/// Trustless Bounty. Reward locked in Pacta escrow, released only after
/// poster/arbiter confirms kill or objective completion.
///
/// Bitmask: COND_A_DEPOSITED | COND_A_APPROVED = 5
module pactacontracts::bounty_contract;

use pacta::pacta::{Self, Agreement};
use pactacontracts::pacta_contracts::{Self, AgreementRecord};
use sui::clock::Clock;
use sui::coin::Coin;
use sui::object::ID;
use sui::sui::SUI;
use world::character::Character;
use world::storage_unit::StorageUnit;

// ════════════════════════════════════════════════════════════════════════════
// Errors
// ════════════════════════════════════════════════════════════════════════════

#[error(code = 0)]
const EAlreadyAccepted: vector<u8> = b"Bounty already has a hunter";

#[error(code = 1)]
const ECannotHuntOwnBounty: vector<u8> = b"Poster cannot accept their own bounty";

#[error(code = 2)]
const EWrongRecord: vector<u8> = b"BountyContract does not match AgreementRecord";

// ════════════════════════════════════════════════════════════════════════════
// BountyContract object — one per bounty, shared on-chain
// ════════════════════════════════════════════════════════════════════════════

public struct BountyContract has key {
    id: sui::object::UID,
    record_id: ID,
    description: vector<u8>,
    /// Target character address (0x0 = any valid target).
    target_character: address,
    target_system_id: u64,
    reward_mist: u64,
    expiry_ms: u64,
    /// Tribe ID of poster (0 = individual).
    poster_tribe_id: u32,
    accepted: bool,
}

// ════════════════════════════════════════════════════════════════════════════
// 1. Post bounty
// ════════════════════════════════════════════════════════════════════════════

public fun post_bounty(
    storage_unit: &StorageUnit,
    agreement: &mut Agreement,
    reward: Coin<SUI>,
    description: vector<u8>,
    target_character: address,
    target_system_id: u64,
    expiry_ms: u64,
    poster_tribe_id: u32,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    let reward_amount = reward.value();
    let ssu_id = sui::object::id(storage_unit);
    let agreement_id = sui::object::id(agreement);

    let record_id = pacta_contracts::create_record(
        ssu_id,
        agreement_id,
        @0x0,
        b"bounty",
        ctx,
    );

    pacta::deposit_coin<SUI>(agreement, reward, clock, ctx);

    let bounty = BountyContract {
        id: sui::object::new(ctx),
        record_id,
        description,
        target_character,
        target_system_id,
        reward_mist: reward_amount,
        expiry_ms,
        poster_tribe_id,
        accepted: false,
    };
    sui::transfer::share_object(bounty);
}

// ════════════════════════════════════════════════════════════════════════════
// 2. Accept bounty
// ════════════════════════════════════════════════════════════════════════════

public fun accept_bounty(
    bounty: &mut BountyContract,
    record: &mut AgreementRecord,
    agreement: &mut Agreement,
    _character: &Character,
    ctx: &mut TxContext,
) {
    assert!(!bounty.accepted, EAlreadyAccepted);
    assert!(pacta_contracts::record_party_a(record) != ctx.sender(), ECannotHuntOwnBounty);
    assert!(sui::object::id(record) == bounty.record_id, EWrongRecord);

    pacta_contracts::accept_record(record, agreement, ctx);
    bounty.accepted = true;
}

// ════════════════════════════════════════════════════════════════════════════
// 3. Confirm completion and release reward
// ════════════════════════════════════════════════════════════════════════════

public fun confirm_completion(
    bounty: &BountyContract,
    record: &AgreementRecord,
    agreement: &mut Agreement,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    assert!(sui::object::id(record) == bounty.record_id, EWrongRecord);
    pacta_contracts::approve_and_settle(record, agreement, clock, ctx);
}

// ════════════════════════════════════════════════════════════════════════════
// View functions
// ════════════════════════════════════════════════════════════════════════════

public fun bounty_description(b: &BountyContract): vector<u8>  { b.description }
public fun bounty_target(b: &BountyContract): address           { b.target_character }
public fun bounty_system(b: &BountyContract): u64               { b.target_system_id }
public fun bounty_reward(b: &BountyContract): u64               { b.reward_mist }
public fun bounty_expiry(b: &BountyContract): u64               { b.expiry_ms }
public fun bounty_accepted(b: &BountyContract): bool            { b.accepted }
public fun bounty_tribe(b: &BountyContract): u32                { b.poster_tribe_id }
public fun bounty_record_id(b: &BountyContract): ID             { b.record_id }
