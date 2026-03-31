/// PactaContracts — bounty_contract.move
///
/// Open-Marketplace Bounty for EVE Frontier.
///
/// OPEN MARKETPLACE: Any hunter can accept a posted bounty — no pre-designation needed.
///
/// The SUI reward is locked inside the BountyContract struct.
/// To claim it, the hunter presents a Killmail written by the EVE Frontier
/// game server. The contract verifies on-chain:
///   1. The hunter is the killer in the killmail
///   2. The victim matches the bounty target
///   3. The kill happened AFTER the bounty was posted
///
/// On success, the reward is transferred directly to the hunter. Trustless —
/// the Killmail (AdminACL-signed) is the proof. No poster confirmation needed.
module pactacontracts::bounty_contract;

use std::string::String;
use sui::{
    balance::{Self, Balance},
    clock::Clock,
    coin::{Self, Coin},
    event,
    sui::SUI,
};
use world::{
    character::Character,
    in_game_id::TenantItemId,
    killmail::Killmail,
    storage_unit::StorageUnit,
};

// ════════════════════════════════════════════════════════════════════════════
// Constants
// ════════════════════════════════════════════════════════════════════════════

const STATUS_OPEN: u8      = 0;
const STATUS_ACCEPTED: u8  = 1;
const STATUS_CLAIMED: u8   = 2;
const STATUS_CANCELLED: u8 = 3;

// ════════════════════════════════════════════════════════════════════════════
// Errors
// ════════════════════════════════════════════════════════════════════════════

#[error(code = 0)]
const ENotCharacterOwner: vector<u8>      = b"Caller does not own this character";
#[error(code = 1)]
const ENotOpen: vector<u8>                = b"Bounty is not open for acceptance";
#[error(code = 2)]
const ECannotHuntOwnBounty: vector<u8>    = b"Poster cannot hunt their own bounty";
#[error(code = 3)]
const EBountyExpired: vector<u8>          = b"Bounty has expired";
#[error(code = 4)]
const ENotAccepted: vector<u8>            = b"Bounty has not been accepted yet";
#[error(code = 5)]
const ENotHunter: vector<u8>              = b"Only the assigned hunter can claim this bounty";
#[error(code = 6)]
const EKillmailKillerMismatch: vector<u8> = b"Killmail killer_id does not match hunter character key";
#[error(code = 7)]
const EKillmailVictimMismatch: vector<u8> = b"Killmail victim_id does not match bounty target key";
#[error(code = 8)]
const EKillmailTooOld: vector<u8>         = b"Kill happened before the bounty was posted";
#[error(code = 9)]
const ENotPoster: vector<u8>              = b"Only the original poster can cancel this bounty";

// ════════════════════════════════════════════════════════════════════════════
// Events
// ════════════════════════════════════════════════════════════════════════════

public struct BountyPosted has copy, drop {
    bounty_id:      ID,
    ssu_id:         ID,
    poster_key:     TenantItemId,
    target_key:     TenantItemId,
    description:    String,
    reward_mist:    u64,
    posted_at_secs: u64,
    expiry_secs:    u64,
}

public struct BountyAccepted has copy, drop {
    bounty_id:  ID,
    hunter_key: TenantItemId,
}

public struct BountyClaimed has copy, drop {
    bounty_id:   ID,
    hunter_key:  TenantItemId,
    killmail_id: ID,
    reward_mist: u64,
}

public struct BountyCancelled has copy, drop {
    bounty_id:     ID,
    refunded_mist: u64,
}

// ════════════════════════════════════════════════════════════════════════════
// BountyContract — shared on-chain object, one per bounty
// ════════════════════════════════════════════════════════════════════════════

public struct BountyContract has key {
    id:             UID,
    ssu_id:         ID,
    poster_key:     TenantItemId,
    poster_address: address,
    /// The victim that must appear in the Killmail.
    target_key:     TenantItemId,
    /// Human-readable context: who the target is, where they operate, why the bounty exists.
    description:    String,
    /// Recorded on accept — used to verify the hunter's Killmail.
    hunter_key:     Option<TenantItemId>,
    /// SUI reward locked at post time; transferred directly to hunter on claim.
    reward:         Balance<SUI>,
    /// Unix seconds when the bounty was posted. Kill must be AFTER this.
    posted_at_secs: u64,
    expiry_secs:    u64,
    status:         u8,
}

// ════════════════════════════════════════════════════════════════════════════
// 1. Post bounty — open marketplace
// ════════════════════════════════════════════════════════════════════════════

/// Poster locks the SUI reward in the BountyContract. No hunter is designated.
/// Any hunter can accept and claim by presenting a valid Killmail.
public fun post_bounty(
    storage_unit:     &StorageUnit,
    poster_character: &Character,
    target_key:       TenantItemId,
    description:      String,
    reward:           Coin<SUI>,
    expiry_secs:      u64,
    clock:            &Clock,
    ctx:              &mut TxContext,
) {
    assert!(poster_character.character_address() == ctx.sender(), ENotCharacterOwner);

    let reward_mist    = reward.value();
    let ssu_id         = object::id(storage_unit);
    let poster_key     = poster_character.key();
    let posted_at_secs = clock.timestamp_ms() / 1000;

    let bounty = BountyContract {
        id: object::new(ctx),
        ssu_id,
        poster_key,
        poster_address: ctx.sender(),
        target_key,
        description,
        hunter_key: option::none(),
        reward: reward.into_balance(),
        posted_at_secs,
        expiry_secs,
        status: STATUS_OPEN,
    };

    event::emit(BountyPosted {
        bounty_id: object::id(&bounty),
        ssu_id,
        poster_key,
        target_key,
        description: bounty.description,
        reward_mist,
        posted_at_secs,
        expiry_secs,
    });

    transfer::share_object(bounty);
}

// ════════════════════════════════════════════════════════════════════════════
// 2. Accept bounty — any hunter
// ════════════════════════════════════════════════════════════════════════════

/// Any hunter can accept an open bounty — records their character key.
public fun accept_bounty(
    bounty:           &mut BountyContract,
    hunter_character: &Character,
    clock:            &Clock,
    ctx:              &mut TxContext,
) {
    assert!(hunter_character.character_address() == ctx.sender(), ENotCharacterOwner);
    assert!(bounty.status == STATUS_OPEN, ENotOpen);
    assert!(hunter_character.key() != bounty.poster_key, ECannotHuntOwnBounty);

    let now_secs = clock.timestamp_ms() / 1000;
    assert!(now_secs < bounty.expiry_secs, EBountyExpired);

    let hunter_key    = hunter_character.key();
    bounty.hunter_key = option::some(hunter_key);
    bounty.status     = STATUS_ACCEPTED;

    event::emit(BountyAccepted { bounty_id: object::id(bounty), hunter_key });
}

// ════════════════════════════════════════════════════════════════════════════
// 3. Claim bounty — Killmail is the proof
// ════════════════════════════════════════════════════════════════════════════

/// Hunter presents a Killmail written by the EVE Frontier game server (AdminACL).
/// The contract verifies the kill on-chain, then transfers the reward directly.
/// No poster confirmation needed — the game server's signature IS the proof.
public fun claim_bounty(
    bounty:           &mut BountyContract,
    killmail:         &Killmail,
    hunter_character: &Character,
    clock:            &Clock,
    ctx:              &mut TxContext,
) {
    assert!(hunter_character.character_address() == ctx.sender(), ENotCharacterOwner);
    assert!(bounty.status == STATUS_ACCEPTED, ENotAccepted);

    let now_secs = clock.timestamp_ms() / 1000;
    assert!(now_secs < bounty.expiry_secs, EBountyExpired);

    let hunter_key = *option::borrow(&bounty.hunter_key);
    assert!(hunter_character.key() == hunter_key, ENotHunter);

    // ── Game server verification (trustless — AdminACL wrote the Killmail) ─
    assert!(killmail.killer_id() == hunter_character.key(), EKillmailKillerMismatch);
    assert!(killmail.victim_id() == bounty.target_key,      EKillmailVictimMismatch);
    assert!(killmail.kill_timestamp() >= bounty.posted_at_secs, EKillmailTooOld);
    // ──────────────────────────────────────────────────────────────────────

    bounty.status = STATUS_CLAIMED;

    let amount      = bounty.reward.value();
    let reward      = coin::from_balance(bounty.reward.split(amount), ctx);
    let reward_mist = reward.value();

    event::emit(BountyClaimed {
        bounty_id:   object::id(bounty),
        hunter_key,
        killmail_id: object::id(killmail),
        reward_mist,
    });
    transfer::public_transfer(reward, ctx.sender());
}

// ════════════════════════════════════════════════════════════════════════════
// 4a. Cancel OPEN bounty — poster reclaims immediately (no one accepted yet)
// ════════════════════════════════════════════════════════════════════════════

/// Poster can cancel an OPEN bounty at any time before it is accepted.
public fun cancel_open_bounty(
    bounty:           &mut BountyContract,
    poster_character: &Character,
    ctx:              &mut TxContext,
) {
    assert!(poster_character.character_address() == ctx.sender(), ENotCharacterOwner);
    assert!(poster_character.key() == bounty.poster_key, ENotPoster);
    assert!(bounty.status == STATUS_OPEN, ENotOpen);

    bounty.status = STATUS_CANCELLED;

    let amount        = bounty.reward.value();
    let refund        = coin::from_balance(bounty.reward.split(amount), ctx);
    let refunded_mist = refund.value();

    event::emit(BountyCancelled { bounty_id: object::id(bounty), refunded_mist });
    transfer::public_transfer(refund, bounty.poster_address);
}

// ════════════════════════════════════════════════════════════════════════════
// 4b. Cancel ACCEPTED bounty — after expiry if hunter didn't claim
// ════════════════════════════════════════════════════════════════════════════

/// Poster cancels after expiry when a hunter accepted but never claimed.
public fun cancel_accepted_bounty(
    bounty:           &mut BountyContract,
    poster_character: &Character,
    clock:            &Clock,
    ctx:              &mut TxContext,
) {
    assert!(poster_character.character_address() == ctx.sender(), ENotCharacterOwner);
    assert!(poster_character.key() == bounty.poster_key, ENotPoster);
    assert!(bounty.status == STATUS_ACCEPTED, ENotAccepted);

    let now_secs = clock.timestamp_ms() / 1000;
    assert!(now_secs >= bounty.expiry_secs, EBountyExpired);

    bounty.status = STATUS_CANCELLED;

    let amount        = bounty.reward.value();
    let refund        = coin::from_balance(bounty.reward.split(amount), ctx);
    let refunded_mist = refund.value();

    event::emit(BountyCancelled { bounty_id: object::id(bounty), refunded_mist });
    transfer::public_transfer(refund, bounty.poster_address);
}

// ════════════════════════════════════════════════════════════════════════════
// View functions
// ════════════════════════════════════════════════════════════════════════════

public fun bounty_status(b: &BountyContract): u8                       { b.status }
public fun bounty_reward_mist(b: &BountyContract): u64                 { b.reward.value() }
public fun bounty_target_key(b: &BountyContract): TenantItemId         { b.target_key }
public fun bounty_description(b: &BountyContract): String              { b.description }
public fun bounty_poster_key(b: &BountyContract): TenantItemId         { b.poster_key }
public fun bounty_posted_at(b: &BountyContract): u64                   { b.posted_at_secs }
public fun bounty_expiry(b: &BountyContract): u64                      { b.expiry_secs }
public fun bounty_ssu_id(b: &BountyContract): ID                       { b.ssu_id }
public fun bounty_hunter_key(b: &BountyContract): Option<TenantItemId> { b.hunter_key }
