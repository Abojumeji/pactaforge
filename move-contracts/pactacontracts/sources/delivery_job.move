/// PactaContracts — delivery_job.move
///
/// Open-Marketplace Delivery Job for EVE Frontier — powered by Pacta Core Protocol.
///
/// OPEN MARKETPLACE: Any courier can accept a posted job — no pre-designation needed.
///
/// Flow:
///   1. Employer posts job, locking SUI payment inside the DeliveryJob struct.
///   2. Any courier accepts → a Pacta Agreement is created at that moment:
///        party_a = courier, party_b = employer, condition = COND_A_DEPOSITED
///   3. Courier delivers by depositing the real Item into the Pacta Agreement.
///        → Auto-settle fires → employer is a_recipient (gets the Item)
///        → SUI payment is transferred directly from the job to the courier.
///   4. Employer calls claim_delivered_items → receives the Item from the Agreement.
///   5. Cancel: employer cancels any time if OPEN, or after expiry if ACCEPTED.
module pactacontracts::delivery_job;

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
    inventory::Item,
    storage_unit::StorageUnit,
};
use pacta::pacta::{Self, Agreement};

// ════════════════════════════════════════════════════════════════════════════
// Constants
// ════════════════════════════════════════════════════════════════════════════

const STATUS_OPEN: u8      = 0;
const STATUS_ACCEPTED: u8  = 1;
const STATUS_DELIVERED: u8 = 2;
const STATUS_CLAIMED: u8   = 3;
const STATUS_CANCELLED: u8 = 4;

/// Mirror pacta.move private constants.
const COND_A_DEPOSITED: u8 = 1;
const PARTY_A: u8          = 0;

// ════════════════════════════════════════════════════════════════════════════
// Errors
// ════════════════════════════════════════════════════════════════════════════

#[error(code = 0)]
const ENotCharacterOwner: vector<u8>        = b"Caller does not own this character";
#[error(code = 1)]
const ENotOpen: vector<u8>                  = b"Job is not open for acceptance";
#[error(code = 2)]
const ECannotSelfAssign: vector<u8>         = b"Employer cannot be their own courier";
#[error(code = 3)]
const EJobExpired: vector<u8>               = b"Delivery job has expired";
#[error(code = 4)]
const ENotAccepted: vector<u8>              = b"Job must be accepted before delivery";
#[error(code = 5)]
const ENotCourier: vector<u8>               = b"Only the assigned courier can deliver items";
#[error(code = 6)]
const EItemTypeMismatch: vector<u8>         = b"Delivered item type_id does not match job requirement";
#[error(code = 7)]
const EItemQuantityInsufficient: vector<u8> = b"Delivered item quantity is less than required";
#[error(code = 8)]
const ENotEmployer: vector<u8>              = b"Only the employer can claim delivered items";
#[error(code = 9)]
const ENotDelivered: vector<u8>             = b"Items have not been delivered yet";
#[error(code = 10)]
const ENotPoster: vector<u8>                = b"Only the employer can cancel this job";
#[error(code = 11)]
const EWrongAgreement: vector<u8>           = b"Agreement does not belong to this job";

// ════════════════════════════════════════════════════════════════════════════
// Events
// ════════════════════════════════════════════════════════════════════════════

public struct DeliveryJobPosted has copy, drop {
    job_id:             ID,
    ssu_id:             ID,
    employer_key:       TenantItemId,
    description:        String,
    required_type_id:   u64,
    required_quantity:  u32,
    destination_ssu_id: ID,
    payment_mist:       u64,
    posted_at_secs:     u64,
    expiry_secs:        u64,
}

public struct DeliveryJobAccepted has copy, drop {
    job_id:       ID,
    agreement_id: ID,
    courier_key:  TenantItemId,
}

public struct ItemsDelivered has copy, drop {
    job_id:       ID,
    courier_key:  TenantItemId,
    type_id:      u64,
    quantity:     u32,
    payment_mist: u64,
}

public struct DeliveredItemsClaimed has copy, drop {
    job_id:       ID,
    employer_key: TenantItemId,
}

public struct DeliveryJobCancelled has copy, drop {
    job_id:        ID,
    refunded_mist: u64,
}

// ════════════════════════════════════════════════════════════════════════════
// DeliveryJob — shared on-chain object, one per job
// ════════════════════════════════════════════════════════════════════════════

public struct DeliveryJob has key {
    id:                 UID,
    /// None until a courier accepts; set to the Pacta Agreement ID on accept.
    agreement_id:       Option<ID>,
    ssu_id:             ID,
    employer_key:       TenantItemId,
    employer_address:   address,
    courier_key:        Option<TenantItemId>,
    /// Human-readable context: what to deliver, pickup/dropoff locations, special instructions.
    description:        String,
    required_type_id:   u64,
    required_quantity:  u32,
    destination_ssu_id: ID,
    /// SUI payment locked here at post time; transferred directly to courier on delivery.
    payment:            Balance<SUI>,
    posted_at_secs:     u64,
    expiry_secs:        u64,
    status:             u8,
}

// ════════════════════════════════════════════════════════════════════════════
// 1. Post delivery job — open marketplace
// ════════════════════════════════════════════════════════════════════════════

/// Employer posts a delivery job. No courier is designated — anyone can accept.
/// Payment is locked inside the DeliveryJob struct.
public fun post_delivery_job(
    storage_unit:       &StorageUnit,
    employer_character: &Character,
    payment:            Coin<SUI>,
    description:        String,
    required_type_id:   u64,
    required_quantity:  u32,
    destination_ssu_id: ID,
    expiry_secs:        u64,
    clock:              &Clock,
    ctx:                &mut TxContext,
) {
    assert!(employer_character.character_address() == ctx.sender(), ENotCharacterOwner);

    let payment_mist   = payment.value();
    let ssu_id         = object::id(storage_unit);
    let employer_key   = employer_character.key();
    let posted_at_secs = clock.timestamp_ms() / 1000;

    let job = DeliveryJob {
        id: object::new(ctx),
        agreement_id: option::none(),
        ssu_id,
        employer_key,
        employer_address: ctx.sender(),
        courier_key: option::none(),
        description,
        required_type_id,
        required_quantity,
        destination_ssu_id,
        payment: payment.into_balance(),
        posted_at_secs,
        expiry_secs,
        status: STATUS_OPEN,
    };

    event::emit(DeliveryJobPosted {
        job_id: object::id(&job),
        ssu_id,
        employer_key,
        description: job.description,
        required_type_id,
        required_quantity,
        destination_ssu_id,
        payment_mist,
        posted_at_secs,
        expiry_secs,
    });

    transfer::share_object(job);
}

// ════════════════════════════════════════════════════════════════════════════
// 2. Accept delivery job — any courier
// ════════════════════════════════════════════════════════════════════════════

/// Any courier can accept an open delivery job.
/// A Pacta Agreement is created at this moment:
///   party_a = courier (will deposit Item)
///   party_b = employer (will receive Item after settle)
///   condition = COND_A_DEPOSITED (auto-settle when courier deposits item)
public fun accept_delivery_job(
    job:               &mut DeliveryJob,
    courier_character: &Character,
    clock:             &Clock,
    ctx:               &mut TxContext,
) {
    assert!(courier_character.character_address() == ctx.sender(), ENotCharacterOwner);
    assert!(job.status == STATUS_OPEN, ENotOpen);
    assert!(courier_character.key() != job.employer_key, ECannotSelfAssign);

    let now_secs = clock.timestamp_ms() / 1000;
    assert!(now_secs < job.expiry_secs, EJobExpired);

    let courier_key  = courier_character.key();

    // Create Pacta Agreement:
    //   party_a = courier (ctx.sender()) — will deposit Item proof
    //   party_b = employer               — receives Item after settle
    //   condition = COND_A_DEPOSITED (0x01)
    //   Auto-settle fires when courier deposits the item.
    let agreement = pacta::create_agreement(
        ctx.sender(),           // party_a = courier
        job.employer_address,   // party_b = employer
        @0x0,
        COND_A_DEPOSITED,
        b"delivery_job",
        job.expiry_secs * 1000,
        0,
        b"EVE Frontier Delivery Job",
        clock,
        ctx,
    );

    let agreement_id = object::id(&agreement);

    job.courier_key  = option::some(courier_key);
    job.agreement_id = option::some(agreement_id);
    job.status       = STATUS_ACCEPTED;

    event::emit(DeliveryJobAccepted { job_id: object::id(job), agreement_id, courier_key });

    transfer::public_share_object(agreement);
}

// ════════════════════════════════════════════════════════════════════════════
// 3. Deliver items — Item deposit is the proof
// ════════════════════════════════════════════════════════════════════════════

/// Courier deposits the real Item into the Pacta Agreement.
/// → COND_A_DEPOSITED met → auto-settle: a_recipient = employer, b_recipient = courier
/// → Item stays in Agreement for employer to claim.
/// → SUI payment transferred directly from job to courier.
public fun deliver_items(
    job:               &mut DeliveryJob,
    agreement:         &mut Agreement,
    item:              Item,
    courier_character: &Character,
    clock:             &Clock,
    ctx:               &mut TxContext,
) {
    assert!(courier_character.character_address() == ctx.sender(), ENotCharacterOwner);
    assert!(job.status == STATUS_ACCEPTED, ENotAccepted);
    assert!(option::borrow(&job.agreement_id) == &object::id(agreement), EWrongAgreement);

    let now_secs = clock.timestamp_ms() / 1000;
    assert!(now_secs < job.expiry_secs, EJobExpired);

    let courier_key = *option::borrow(&job.courier_key);
    assert!(courier_character.key() == courier_key, ENotCourier);

    // ── Game verification ────────────────────────────────────────────────
    assert!(item.type_id() == job.required_type_id,   EItemTypeMismatch);
    assert!(item.quantity() >= job.required_quantity, EItemQuantityInsufficient);
    // ────────────────────────────────────────────────────────────────────

    job.status = STATUS_DELIVERED;

    // Courier (party_a) deposits Item → COND_A_DEPOSITED met → auto-settle fires
    // After settle: a_recipient = party_b (employer), b_recipient = party_a (courier)
    // Employer can call claim_object(PARTY_A, 0) to receive the Item.
    pacta::deposit_object<Item>(agreement, item, clock, ctx);

    // Pay courier directly from locked payment (not through Pacta)
    let amount        = job.payment.value();
    let payment       = coin::from_balance(job.payment.split(amount), ctx);
    let payment_mist  = payment.value();

    event::emit(ItemsDelivered {
        job_id:      object::id(job),
        courier_key,
        type_id:     job.required_type_id,
        quantity:    job.required_quantity,
        payment_mist,
    });
    transfer::public_transfer(payment, ctx.sender());
}

// ════════════════════════════════════════════════════════════════════════════
// 4. Employer claims the delivered Item
// ════════════════════════════════════════════════════════════════════════════

/// After delivery, employer claims the Item from the settled Pacta Agreement.
/// After settle: a_recipient = party_b (employer) → employer claims PARTY_A's deposit.
public fun claim_delivered_items(
    job:                &mut DeliveryJob,
    agreement:          &mut Agreement,
    employer_character: &Character,
    clock:              &Clock,
    ctx:                &mut TxContext,
) {
    assert!(employer_character.character_address() == ctx.sender(), ENotCharacterOwner);
    assert!(employer_character.key() == job.employer_key, ENotEmployer);
    assert!(job.status == STATUS_DELIVERED, ENotDelivered);
    assert!(option::borrow(&job.agreement_id) == &object::id(agreement), EWrongAgreement);

    job.status = STATUS_CLAIMED;

    // Employer is a_recipient → claims courier's Item (deposited as PARTY_A, index 0)
    let item: Item = pacta::claim_object<Item>(agreement, PARTY_A, 0, clock, ctx);

    event::emit(DeliveredItemsClaimed {
        job_id:       object::id(job),
        employer_key: job.employer_key,
    });
    transfer::public_transfer(item, ctx.sender());
}

// ════════════════════════════════════════════════════════════════════════════
// 5a. Cancel OPEN job — employer reclaims immediately (no one accepted yet)
// ════════════════════════════════════════════════════════════════════════════

/// Employer can cancel an OPEN job at any time (before any courier accepts).
public fun cancel_open_job(
    job:                &mut DeliveryJob,
    employer_character: &Character,
    ctx:                &mut TxContext,
) {
    assert!(employer_character.character_address() == ctx.sender(), ENotCharacterOwner);
    assert!(employer_character.key() == job.employer_key, ENotPoster);
    assert!(job.status == STATUS_OPEN, ENotOpen);

    job.status = STATUS_CANCELLED;

    let amount        = job.payment.value();
    let refund        = coin::from_balance(job.payment.split(amount), ctx);
    let refunded_mist = refund.value();

    event::emit(DeliveryJobCancelled { job_id: object::id(job), refunded_mist });
    transfer::public_transfer(refund, job.employer_address);
}

// ════════════════════════════════════════════════════════════════════════════
// 5b. Cancel ACCEPTED job — after expiry if courier didn't deliver
// ════════════════════════════════════════════════════════════════════════════

/// Employer cancels after expiry when the courier accepted but didn't deliver.
/// The Pacta Agreement (no deposits inside) is cancelled via cancel_expired.
public fun cancel_accepted_job(
    job:                &mut DeliveryJob,
    agreement:          &mut Agreement,
    employer_character: &Character,
    clock:              &Clock,
    ctx:                &mut TxContext,
) {
    assert!(employer_character.character_address() == ctx.sender(), ENotCharacterOwner);
    assert!(employer_character.key() == job.employer_key, ENotPoster);
    assert!(job.status == STATUS_ACCEPTED, ENotAccepted);
    assert!(option::borrow(&job.agreement_id) == &object::id(agreement), EWrongAgreement);

    job.status = STATUS_CANCELLED;

    // Cancel the Agreement (STATE_CREATED, no deposits — just transitions state)
    pacta::cancel_expired(agreement, clock, ctx);

    let amount        = job.payment.value();
    let refund        = coin::from_balance(job.payment.split(amount), ctx);
    let refunded_mist = refund.value();

    event::emit(DeliveryJobCancelled { job_id: object::id(job), refunded_mist });
    transfer::public_transfer(refund, job.employer_address);
}

// ════════════════════════════════════════════════════════════════════════════
// View functions
// ════════════════════════════════════════════════════════════════════════════

public fun job_status(j: &DeliveryJob): u8                              { j.status }
public fun job_agreement_id(j: &DeliveryJob): Option<ID>               { j.agreement_id }
public fun job_payment_mist(j: &DeliveryJob): u64                      { j.payment.value() }
public fun job_description(j: &DeliveryJob): String                    { j.description }
public fun job_required_type_id(j: &DeliveryJob): u64                  { j.required_type_id }
public fun job_required_quantity(j: &DeliveryJob): u32                 { j.required_quantity }
public fun job_destination_ssu(j: &DeliveryJob): ID                    { j.destination_ssu_id }
public fun job_expiry(j: &DeliveryJob): u64                            { j.expiry_secs }
public fun job_ssu_id(j: &DeliveryJob): ID                             { j.ssu_id }
public fun job_employer_key(j: &DeliveryJob): TenantItemId             { j.employer_key }
public fun job_courier_key(j: &DeliveryJob): Option<TenantItemId>      { j.courier_key }
