/// PactaContracts — trade_escrow.move
///
/// Trustless Item Trade Escrow for EVE Frontier — powered by Pacta Core Protocol.
///
/// Pure item swap (no SUI). Trader A proposes, deposits their Item into a Pacta
/// Agreement. Trader B accepts, deposits their Item → auto-settle fires immediately.
/// B claims A's item atomically; A claims B's item in a separate tx.
///
/// Neither side can rug:
///   - A's item is locked the moment they propose
///   - B's item goes to A after settle (cannot be withdrawn)
///   - If nobody accepts before expiry, A reclaims their item
///
/// The actual EVE Frontier cargo objects move on-chain. The swap is enforced
/// by the Pacta protocol — not by trust.
module pactacontracts::trade_escrow;

use sui::{
    clock::Clock,
    event,
};
use world::{
    character::Character,
    in_game_id::TenantItemId,
    inventory::Item,
    storage_unit::StorageUnit,
};
use pacta::pacta::{Self, Agreement};

// ════════════════════════════════════════════════════════════════════════════
// Constants
// ════════════════════════════════════════════════════════════════════════════

const STATUS_PROPOSED:  u8 = 0;
const STATUS_SETTLED:   u8 = 1;
const STATUS_CANCELLED: u8 = 2;

/// Mirror pacta.move private constants.
const COND_A_DEPOSITED: u8 = 1;
const COND_B_DEPOSITED: u8 = 2;
const PARTY_A: u8          = 0;
const PARTY_B: u8          = 1;

// ════════════════════════════════════════════════════════════════════════════
// Errors
// ════════════════════════════════════════════════════════════════════════════

#[error(code = 0)]
const ENotCharacterOwner: vector<u8>       = b"Caller does not own this character";
#[error(code = 1)]
const ECannotTradeWithSelf: vector<u8>     = b"Cannot propose a trade with your own character";
#[error(code = 2)]
const ETradeExpired: vector<u8>            = b"Trade offer has expired";
#[error(code = 3)]
const ETradeNotProposed: vector<u8>        = b"Trade is not in proposed state";
#[error(code = 4)]
const EWrongCounterparty: vector<u8>       = b"Trade is designated for a different counterparty";
#[error(code = 5)]
const EItemTypeMismatch: vector<u8>        = b"Deposited item type_id does not match what was agreed";
#[error(code = 6)]
const EItemQuantityInsufficient: vector<u8> = b"Deposited item quantity is less than agreed";
#[error(code = 7)]
const ENotTraderA: vector<u8>              = b"Only trader A can cancel this trade";
#[error(code = 8)]
const EWrongAgreement: vector<u8>          = b"Agreement does not belong to this escrow";

// ════════════════════════════════════════════════════════════════════════════
// Events
// ════════════════════════════════════════════════════════════════════════════

public struct TradeProposed has copy, drop {
    escrow_id:       ID,
    agreement_id:    ID,
    ssu_id:          ID,
    trader_a_key:    TenantItemId,
    trader_b_key:    TenantItemId,
    a_item_type_id:  u64,
    a_item_quantity: u32,
    b_item_type_id:  u64,
    b_item_quantity: u32,
    expiry_secs:     u64,
}

public struct TradeSettled has copy, drop {
    escrow_id:          ID,
    trader_a_key:       TenantItemId,
    trader_b_key:       TenantItemId,
    a_received_type_id: u64,
    b_received_type_id: u64,
}

public struct TradeCancelled has copy, drop {
    escrow_id:    ID,
    trader_a_key: TenantItemId,
}

// ════════════════════════════════════════════════════════════════════════════
// TradeEscrow — shared on-chain object, one per trade
// ════════════════════════════════════════════════════════════════════════════

public struct TradeEscrow has key {
    id:               UID,
    /// ID of the Pacta Agreement holding both items in escrow.
    agreement_id:     ID,
    ssu_id:           ID,
    trader_a_key:     TenantItemId,
    trader_a_address: address,
    a_item_type_id:   u64,
    a_item_quantity:  u32,
    trader_b_key:     TenantItemId,
    b_item_type_id:   u64,
    b_item_quantity:  u32,
    expiry_secs:      u64,
    status:           u8,
}

// ════════════════════════════════════════════════════════════════════════════
// 1. Propose trade
// ════════════════════════════════════════════════════════════════════════════

/// Trader A deposits their Item into a Pacta Agreement and specifies what they want.
/// The item is locked the moment this call succeeds. Trade is open until expiry.
public fun propose_trade(
    storage_unit:        &StorageUnit,
    trader_a_character:  &Character,
    trader_b_character:  &Character,   // counterparty — provides key + wallet address
    a_item:              Item,
    b_item_type_id:      u64,
    b_item_quantity:     u32,
    expiry_secs:         u64,
    clock:               &Clock,
    ctx:                 &mut TxContext,
) {
    assert!(trader_a_character.character_address() == ctx.sender(), ENotCharacterOwner);

    let trader_a_key   = trader_a_character.key();
    let trader_b_key   = trader_b_character.key();
    let trader_b_addr  = trader_b_character.character_address();
    assert!(trader_a_key != trader_b_key, ECannotTradeWithSelf);

    let now_secs = clock.timestamp_ms() / 1000;
    assert!(expiry_secs > now_secs, ETradeExpired);

    let ssu_id         = object::id(storage_unit);
    let a_item_type_id = a_item.type_id();
    let a_item_quantity= a_item.quantity();
    let expiry_ms      = expiry_secs * 1000;

    // Create Pacta Agreement:
    //   party_a = trader A (Alice)  — deposits Item_A
    //   party_b = trader B (Bob)    — deposits Item_B
    //   condition = COND_A_DEPOSITED | COND_B_DEPOSITED (0x03)
    //   Pure item swap — no SUI. Auto-settle fires when both items are in.
    let mut agreement = pacta::create_agreement(
        ctx.sender(),
        trader_b_addr,
        @0x0,                                   // no arbiter
        COND_A_DEPOSITED | COND_B_DEPOSITED,    // 0x03
        b"trade_escrow",
        expiry_ms,
        0,                                      // immediate claims after settle
        b"EVE Frontier Item Swap",
        clock,
        ctx,
    );

    // Trader A (party_a) deposits Item_A — sets a_deposited = true
    pacta::deposit_object<Item>(&mut agreement, a_item, clock, ctx);

    let agreement_id = object::id(&agreement);

    let escrow = TradeEscrow {
        id: object::new(ctx),
        agreement_id,
        ssu_id,
        trader_a_key,
        trader_a_address: ctx.sender(),
        a_item_type_id,
        a_item_quantity,
        trader_b_key,
        b_item_type_id,
        b_item_quantity,
        expiry_secs,
        status: STATUS_PROPOSED,
    };

    event::emit(TradeProposed {
        escrow_id: object::id(&escrow),
        agreement_id,
        ssu_id,
        trader_a_key,
        trader_b_key,
        a_item_type_id,
        a_item_quantity,
        b_item_type_id,
        b_item_quantity,
        expiry_secs,
    });

    transfer::public_share_object(agreement);
    transfer::share_object(escrow);
}

// ════════════════════════════════════════════════════════════════════════════
// 2. Accept and settle — atomic swap (B's half)
// ════════════════════════════════════════════════════════════════════════════

/// Trader B deposits their Item. Auto-settle fires immediately (both deposits in).
/// B claims A's item atomically in this same call.
/// A calls claim_trader_a() in a separate tx to receive B's item.
public fun accept_and_settle(
    escrow:             &mut TradeEscrow,
    agreement:          &mut Agreement,
    trader_b_character: &Character,
    b_item:             Item,
    clock:              &Clock,
    ctx:                &mut TxContext,
) {
    assert!(trader_b_character.character_address() == ctx.sender(), ENotCharacterOwner);
    assert!(escrow.status == STATUS_PROPOSED, ETradeNotProposed);
    assert!(trader_b_character.key() == escrow.trader_b_key, EWrongCounterparty);
    assert!(object::id(agreement) == escrow.agreement_id, EWrongAgreement);

    let now_secs = clock.timestamp_ms() / 1000;
    assert!(now_secs < escrow.expiry_secs, ETradeExpired);

    // ── Game verification — B's item must match A's specified terms ────────
    assert!(b_item.type_id() == escrow.b_item_type_id,     EItemTypeMismatch);
    assert!(b_item.quantity() >= escrow.b_item_quantity,   EItemQuantityInsufficient);
    // ──────────────────────────────────────────────────────────────────────

    let a_received_type_id = b_item.type_id();
    let b_received_type_id = escrow.a_item_type_id;

    escrow.status = STATUS_SETTLED;

    // Trader B (party_b) deposits Item_B → sets b_deposited = true
    // → COND_A_DEPOSITED & COND_B_DEPOSITED both met → auto-settle fires
    // → a_recipient = party_b (Bob), b_recipient = party_a (Alice)
    pacta::deposit_object<Item>(agreement, b_item, clock, ctx);

    // B is a_recipient → claim A's item (PARTY_A, index 0) immediately
    let item_a: Item = pacta::claim_object<Item>(agreement, PARTY_A, 0, clock, ctx);

    event::emit(TradeSettled {
        escrow_id:          object::id(escrow),
        trader_a_key:       escrow.trader_a_key,
        trader_b_key:       escrow.trader_b_key,
        a_received_type_id,
        b_received_type_id,
    });

    // Deliver A's item to trader B
    transfer::public_transfer(item_a, ctx.sender());
}

// ════════════════════════════════════════════════════════════════════════════
// 3. Trader A claims B's item
// ════════════════════════════════════════════════════════════════════════════

/// After settlement, Alice claims the Item that Bob deposited.
/// After settle: b_recipient = party_a (Alice) → Alice claims PARTY_B's item.
public fun claim_trader_a(
    escrow:             &mut TradeEscrow,
    agreement:          &mut Agreement,
    trader_a_character: &Character,
    clock:              &Clock,
    ctx:                &mut TxContext,
) {
    assert!(trader_a_character.character_address() == ctx.sender(), ENotCharacterOwner);
    assert!(trader_a_character.key() == escrow.trader_a_key, ENotTraderA);
    assert!(object::id(agreement) == escrow.agreement_id, EWrongAgreement);

    // Alice is b_recipient → claim courier's (PARTY_B) item at index 0
    let item_b: Item = pacta::claim_object<Item>(agreement, PARTY_B, 0, clock, ctx);
    transfer::public_transfer(item_b, ctx.sender());
}

// ════════════════════════════════════════════════════════════════════════════
// 4. Cancel trade — trader A reclaims after expiry
// ════════════════════════════════════════════════════════════════════════════

/// Cancel after expiry — A reclaims their locked Item via Pacta cancel_expired.
public fun cancel_trade(
    escrow:             &mut TradeEscrow,
    agreement:          &mut Agreement,
    trader_a_character: &Character,
    clock:              &Clock,
    ctx:                &mut TxContext,
) {
    assert!(trader_a_character.character_address() == ctx.sender(), ENotCharacterOwner);
    assert!(trader_a_character.key() == escrow.trader_a_key, ENotTraderA);
    assert!(escrow.status == STATUS_PROPOSED, ETradeNotProposed);
    assert!(object::id(agreement) == escrow.agreement_id, EWrongAgreement);

    escrow.status = STATUS_CANCELLED;

    // Permissionless cancel after expiry_ms
    pacta::cancel_expired(agreement, clock, ctx);

    // After cancel: a_recipient = party_a (Alice) → Alice reclaims her item
    let item_a: Item = pacta::claim_object<Item>(agreement, PARTY_A, 0, clock, ctx);

    event::emit(TradeCancelled {
        escrow_id:    object::id(escrow),
        trader_a_key: escrow.trader_a_key,
    });
    transfer::public_transfer(item_a, escrow.trader_a_address);
}

// ════════════════════════════════════════════════════════════════════════════
// View functions
// ════════════════════════════════════════════════════════════════════════════

public fun trade_status(e: &TradeEscrow): u8               { e.status }
public fun trade_agreement_id(e: &TradeEscrow): ID         { e.agreement_id }
public fun trade_ssu_id(e: &TradeEscrow): ID               { e.ssu_id }
public fun trade_trader_a_key(e: &TradeEscrow): TenantItemId{ e.trader_a_key }
public fun trade_trader_b_key(e: &TradeEscrow): TenantItemId{ e.trader_b_key }
public fun trade_a_item_type(e: &TradeEscrow): u64         { e.a_item_type_id }
public fun trade_a_item_qty(e: &TradeEscrow): u32          { e.a_item_quantity }
public fun trade_b_item_type(e: &TradeEscrow): u64         { e.b_item_type_id }
public fun trade_b_item_qty(e: &TradeEscrow): u32          { e.b_item_quantity }
public fun trade_expiry(e: &TradeEscrow): u64              { e.expiry_secs }
