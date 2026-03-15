/// PactaContracts — pacta_contracts.move
///
/// Core bridge between Pacta Protocol and EVE Frontier Smart Storage Units.
///
/// Key design: state lives in OUR objects, not on the SSU.
/// The SSU is only used for item routing via deposit_item / withdraw_item.
/// Each agreement is a separate shared AgreementRecord object.
///
/// Bitmask reference:
///   COND_A_DEPOSITED = 1  |  COND_B_DEPOSITED = 2
///   COND_A_APPROVED  = 4  |  COND_B_APPROVED  = 8  |  COND_TIMELOCK = 16
module pactacontracts::pacta_contracts;

use pacta::pacta::{Self, Agreement};
use pactacontracts::config;
use sui::clock::Clock;
use sui::coin::Coin;
use sui::object::ID;
use sui::sui::SUI;
use world::access::OwnerCap;
use world::inventory::Item;
use world::character::Character;
use world::storage_unit::StorageUnit;

// ════════════════════════════════════════════════════════════════════════════
// Error codes
// ════════════════════════════════════════════════════════════════════════════

#[error(code = 0)]
const ENotPartyA: vector<u8> = b"Caller is not party A of this agreement";

#[error(code = 1)]
const ENotPartyB: vector<u8> = b"Caller is not party B of this agreement";

#[error(code = 2)]
const EWrongSSU: vector<u8> = b"SSU does not match this agreement record";

#[error(code = 3)]
const EWrongAgreement: vector<u8> = b"Agreement ID does not match this record";

// ════════════════════════════════════════════════════════════════════════════
// AgreementRecord — one shared object per active contract
// ════════════════════════════════════════════════════════════════════════════

/// Shared object created for each PactaContract.
/// Tracks parties, linked SSU, and linked Pacta Agreement.
public struct AgreementRecord has key {
    id: sui::object::UID,
    /// Object ID of the SSU used for item routing.
    ssu_id: ID,
    /// Object ID of the shared Pacta Agreement.
    agreement_id: ID,
    /// Initiating party address.
    party_a: address,
    /// Accepting party address (0x0 = open).
    party_b: address,
    /// Contract type tag: b"delivery", b"bounty", or b"trade".
    contract_type: vector<u8>,
}

// ════════════════════════════════════════════════════════════════════════════
// Extension authorization
// ════════════════════════════════════════════════════════════════════════════

/// Register PactaAuth as an authorized extension on a SSU.
/// Call once per SSU before any PactaContracts operations.
public fun authorize_on_storage_unit(
    storage_unit: &mut StorageUnit,
    owner_cap: &OwnerCap<StorageUnit>,
) {
    storage_unit.authorize_extension<config::PactaAuth>(owner_cap);
}

// ════════════════════════════════════════════════════════════════════════════
// Agreement record lifecycle
// ════════════════════════════════════════════════════════════════════════════

/// Create and share an AgreementRecord for a new contract.
/// Called by each use-case module in its post/propose function.
public(package) fun create_record(
    ssu_id: ID,
    agreement_id: ID,
    party_b: address,
    contract_type: vector<u8>,
    ctx: &mut TxContext,
): ID {
    let record = AgreementRecord {
        id: sui::object::new(ctx),
        ssu_id,
        agreement_id,
        party_a: ctx.sender(),
        party_b,
        contract_type,
    };
    let record_id = sui::object::id(&record);
    sui::transfer::share_object(record);
    record_id
}

/// Update party_b when a worker accepts an open agreement.
public(package) fun accept_record(
    record: &mut AgreementRecord,
    agreement: &mut Agreement,
    ctx: &mut TxContext,
) {
    let worker = ctx.sender();
    record.party_b = worker;
    pacta::set_party_b(agreement, worker, ctx);
}

// ════════════════════════════════════════════════════════════════════════════
// Payment deposit
// ════════════════════════════════════════════════════════════════════════════

/// Deposit SUI payment into the Pacta Agreement (COND_A_DEPOSITED).
public fun deposit_payment(
    record: &AgreementRecord,
    agreement: &mut Agreement,
    payment: Coin<SUI>,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    assert!(record.party_a == ctx.sender(), ENotPartyA);
    assert!(sui::object::id(agreement) == record.agreement_id, EWrongAgreement);
    pacta::deposit_coin<SUI>(agreement, payment, clock, ctx);
}

/// Generic fungible token deposit.
public fun deposit_payment_coin<T>(
    record: &AgreementRecord,
    agreement: &mut Agreement,
    payment: Coin<T>,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    assert!(record.party_a == ctx.sender(), ENotPartyA);
    assert!(sui::object::id(agreement) == record.agreement_id, EWrongAgreement);
    pacta::deposit_coin<T>(agreement, payment, clock, ctx);
}

// ════════════════════════════════════════════════════════════════════════════
// Approval and settlement
// ════════════════════════════════════════════════════════════════════════════

/// Party A approves and triggers settlement.
/// Pacta auto-routes the payment to party B.
public fun approve_and_settle(
    record: &AgreementRecord,
    agreement: &mut Agreement,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    assert!(record.party_a == ctx.sender(), ENotPartyA);
    assert!(sui::object::id(agreement) == record.agreement_id, EWrongAgreement);
    pacta::approve(agreement, clock, ctx);
    let receipt = pacta::settle_with_receipt(agreement, clock, ctx);
    pacta::consume_settlement_receipt(receipt);
}

// ════════════════════════════════════════════════════════════════════════════
// Item routing via SSU
// ════════════════════════════════════════════════════════════════════════════

/// Deposit a game item into the SSU vault under PactaAuth.
/// Caller must be party A or party B of the record.
public fun deposit_item_to_vault(
    record: &AgreementRecord,
    storage_unit: &mut StorageUnit,
    character: &Character,
    item: Item,
    ctx: &mut TxContext,
) {
    let caller = ctx.sender();
    assert!(caller == record.party_a || caller == record.party_b, ENotPartyA);
    assert!(sui::object::id(storage_unit) == record.ssu_id, EWrongSSU);
    storage_unit.deposit_item<config::PactaAuth>(
        character,
        item,
        config::pacta_auth(),
        ctx,
    );
}

/// Withdraw an item from the SSU vault and deliver to counterparty's inventory.
public fun release_item_to_counterparty(
    record: &AgreementRecord,
    storage_unit: &mut StorageUnit,
    recipient_character: &Character,
    item_type_id: u64,
    quantity: u32,
    ctx: &mut TxContext,
) {
    let caller = ctx.sender();
    assert!(caller == record.party_a || caller == record.party_b, ENotPartyA);
    assert!(sui::object::id(storage_unit) == record.ssu_id, EWrongSSU);
    let item = storage_unit.withdraw_item<config::PactaAuth>(
        recipient_character,
        config::pacta_auth(),
        item_type_id,
        quantity,
        ctx,
    );
    storage_unit.deposit_to_owned<config::PactaAuth>(
        recipient_character,
        item,
        config::pacta_auth(),
        ctx,
    );
}

// ════════════════════════════════════════════════════════════════════════════
// Cancellation
// ════════════════════════════════════════════════════════════════════════════

public fun cancel_agreement(
    record: &AgreementRecord,
    agreement: &mut Agreement,
    ctx: &mut TxContext,
) {
    assert!(record.party_a == ctx.sender(), ENotPartyA);
    assert!(sui::object::id(agreement) == record.agreement_id, EWrongAgreement);
    pacta::cancel(agreement, ctx);
}

public fun cancel_expired_agreement(
    record: &AgreementRecord,
    agreement: &mut Agreement,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    assert!(sui::object::id(agreement) == record.agreement_id, EWrongAgreement);
    let _ = record;
    pacta::cancel_expired(agreement, clock, ctx);
}

// ════════════════════════════════════════════════════════════════════════════
// View helpers
// ════════════════════════════════════════════════════════════════════════════

public fun record_ssu_id(r: &AgreementRecord): ID           { r.ssu_id }
public fun record_agreement_id(r: &AgreementRecord): ID     { r.agreement_id }
public fun record_party_a(r: &AgreementRecord): address     { r.party_a }
public fun record_party_b(r: &AgreementRecord): address     { r.party_b }
public fun record_contract_type(r: &AgreementRecord): vector<u8> { r.contract_type }

// ════════════════════════════════════════════════════════════════════════════
// Package-private guards
// ════════════════════════════════════════════════════════════════════════════

public(package) fun assert_party_a(record: &AgreementRecord, ctx: &TxContext) {
    assert!(record.party_a == ctx.sender(), ENotPartyA);
}

public(package) fun assert_party_b(record: &AgreementRecord, ctx: &TxContext) {
    assert!(record.party_b == ctx.sender(), ENotPartyB);
}
