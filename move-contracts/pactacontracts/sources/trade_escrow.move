/// PactaContracts — trade_escrow.move
///
/// Trustless Trade Escrow. Both parties deposit items/coins into escrow.
/// Neither can rug — items cross-deliver atomically on settlement.
///
/// Bitmask: COND_A_DEPOSITED | COND_B_DEPOSITED = 3
module pactacontracts::trade_escrow;

use pacta::pacta::{Self, Agreement};
use pactacontracts::pacta_contracts::{Self, AgreementRecord};
use sui::clock::Clock;
use sui::coin::Coin;
use sui::object::ID;
use sui::sui::SUI;
use world::character::Character;
use world::inventory::Item;
use world::storage_unit::StorageUnit;

// ════════════════════════════════════════════════════════════════════════════
// Errors
// ════════════════════════════════════════════════════════════════════════════

#[error(code = 0)]
const EAlreadyAccepted: vector<u8> = b"Trade already has a counterparty";

#[error(code = 1)]
const ENotBothDeposited: vector<u8> = b"Both sides must deposit items first";

#[error(code = 2)]
const EWrongRecord: vector<u8> = b"TradeEscrow does not match AgreementRecord";

#[error(code = 3)]
const EInvalidSide: vector<u8> = b"Side must be 0 (party_a) or 1 (party_b)";

// ════════════════════════════════════════════════════════════════════════════
// TradeEscrow object — one per trade, shared on-chain
// ════════════════════════════════════════════════════════════════════════════

public struct TradeEscrow has key {
    id: sui::object::UID,
    record_id: ID,
    description: vector<u8>,
    /// What trader A is offering (item types and quantities).
    a_item_type_ids: vector<u64>,
    a_quantities: vector<u32>,
    a_coin_mist: u64,
    /// What trader B must deposit.
    b_item_type_ids: vector<u64>,
    b_quantities: vector<u32>,
    b_coin_mist: u64,
    /// Deposit tracking.
    a_items_deposited: bool,
    b_items_deposited: bool,
    expiry_ms: u64,
}

// ════════════════════════════════════════════════════════════════════════════
// 1. Propose trade
// ════════════════════════════════════════════════════════════════════════════

public fun propose_trade(
    storage_unit: &StorageUnit,
    agreement: &mut Agreement,
    counterparty: address,
    a_coin: Coin<SUI>,
    a_item_type_ids: vector<u64>,
    a_quantities: vector<u32>,
    b_item_type_ids: vector<u64>,
    b_quantities: vector<u32>,
    b_coin_mist: u64,
    description: vector<u8>,
    expiry_ms: u64,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    let a_coin_amount = a_coin.value();
    let ssu_id = sui::object::id(storage_unit);
    let agreement_id = sui::object::id(agreement);

    let record_id = pacta_contracts::create_record(
        ssu_id,
        agreement_id,
        counterparty,
        b"trade",
        ctx,
    );

    // Deposit trader A's coin leg → COND_A_DEPOSITED.
    pacta::deposit_coin<SUI>(agreement, a_coin, clock, ctx);

    let escrow = TradeEscrow {
        id: sui::object::new(ctx),
        record_id,
        description,
        a_item_type_ids,
        a_quantities,
        a_coin_mist: a_coin_amount,
        b_item_type_ids,
        b_quantities,
        b_coin_mist,
        a_items_deposited: false,
        b_items_deposited: false,
        expiry_ms,
    };
    sui::transfer::share_object(escrow);
}

// ════════════════════════════════════════════════════════════════════════════
// 2. Accept and deposit coin leg (trader B)
// ════════════════════════════════════════════════════════════════════════════

public fun accept_and_deposit(
    escrow: &mut TradeEscrow,
    record: &mut AgreementRecord,
    agreement: &mut Agreement,
    b_coin: Coin<SUI>,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    assert!(sui::object::id(record) == escrow.record_id, EWrongRecord);
    assert!(!escrow.a_items_deposited && !escrow.b_items_deposited, EAlreadyAccepted);

    // Register trader B.
    pacta_contracts::accept_record(record, agreement, ctx);

    // Deposit trader B's coin leg → COND_B_DEPOSITED.
    pacta::deposit_coin<SUI>(agreement, b_coin, clock, ctx);

    // Attempt coin settlement immediately.
    let receipt = pacta::settle_with_receipt(agreement, clock, ctx);
    pacta::consume_settlement_receipt(receipt);
}

// ════════════════════════════════════════════════════════════════════════════
// 3. Deposit items (both parties)
// ════════════════════════════════════════════════════════════════════════════

/// `side`: 0 = trader A depositing, 1 = trader B depositing.
public fun deposit_trade_item(
    escrow: &mut TradeEscrow,
    record: &AgreementRecord,
    storage_unit: &mut StorageUnit,
    character: &Character,
    item: Item,
    side: u8,
    ctx: &mut TxContext,
) {
    assert!(sui::object::id(record) == escrow.record_id, EWrongRecord);
    assert!(side == 0 || side == 1, EInvalidSide);

    if (side == 0) {
        pacta_contracts::assert_party_a(record, ctx);
    } else {
        pacta_contracts::assert_party_b(record, ctx);
    };

    pacta_contracts::deposit_item_to_vault(record, storage_unit, character, item, ctx);

    if (side == 0) { escrow.a_items_deposited = true }
    else           { escrow.b_items_deposited = true };
}

// ════════════════════════════════════════════════════════════════════════════
// 4. Settle item leg — cross-deliver
// ════════════════════════════════════════════════════════════════════════════

public fun settle_item_trade(
    escrow: &TradeEscrow,
    record: &AgreementRecord,
    storage_unit: &mut StorageUnit,
    character_a: &Character,
    character_b: &Character,
    a_type_id: u64, a_qty: u32,
    b_type_id: u64, b_qty: u32,
    ctx: &mut TxContext,
) {
    assert!(sui::object::id(record) == escrow.record_id, EWrongRecord);
    assert!(escrow.a_items_deposited && escrow.b_items_deposited, ENotBothDeposited);

    // Give A's item to B.
    pacta_contracts::release_item_to_counterparty(
        record, storage_unit, character_b, a_type_id, a_qty, ctx,
    );
    // Give B's item to A.
    pacta_contracts::release_item_to_counterparty(
        record, storage_unit, character_a, b_type_id, b_qty, ctx,
    );
}

// ════════════════════════════════════════════════════════════════════════════
// Cancellation
// ════════════════════════════════════════════════════════════════════════════

public fun cancel_trade(
    escrow: &TradeEscrow,
    record: &AgreementRecord,
    agreement: &mut Agreement,
    ctx: &mut TxContext,
) {
    assert!(sui::object::id(record) == escrow.record_id, EWrongRecord);
    pacta_contracts::cancel_agreement(record, agreement, ctx);
}

// ════════════════════════════════════════════════════════════════════════════
// View functions
// ════════════════════════════════════════════════════════════════════════════

public fun trade_description(e: &TradeEscrow): vector<u8>    { e.description }
public fun trade_a_deposited(e: &TradeEscrow): bool          { e.a_items_deposited }
public fun trade_b_deposited(e: &TradeEscrow): bool          { e.b_items_deposited }
public fun trade_expiry(e: &TradeEscrow): u64                { e.expiry_ms }
public fun trade_record_id(e: &TradeEscrow): ID              { e.record_id }
