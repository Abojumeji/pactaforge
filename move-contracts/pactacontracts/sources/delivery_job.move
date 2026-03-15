/// PactaContracts — delivery_job.move
///
/// Trustless Delivery Job. Payment locked in Pacta escrow, released only after
/// employer approval. Each job is a separate shared DeliveryJob object.
///
/// Bitmask: COND_A_DEPOSITED | COND_A_APPROVED = 5
module pactacontracts::delivery_job;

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
const EAlreadyAccepted: vector<u8> = b"Delivery job already has a courier";

#[error(code = 1)]
const ECannotSelfAssign: vector<u8> = b"Employer cannot be their own courier";

#[error(code = 2)]
const EWrongRecord: vector<u8> = b"DeliveryJob does not match AgreementRecord";

// ════════════════════════════════════════════════════════════════════════════
// DeliveryJob object — one per job, shared on-chain
// ════════════════════════════════════════════════════════════════════════════

public struct DeliveryJob has key {
    id: sui::object::UID,
    /// Links to the base AgreementRecord
    record_id: ID,
    description: vector<u8>,
    destination_system_id: u64,
    required_item_type_id: u64,
    payment_mist: u64,
    expiry_ms: u64,
    accepted: bool,
}

// ════════════════════════════════════════════════════════════════════════════
// 1. Post job
// ════════════════════════════════════════════════════════════════════════════

/// Post a delivery job.
/// Caller must have already called `pacta::create_and_share` in the same PTB.
/// Creates a shared DeliveryJob + AgreementRecord, locks payment in Pacta escrow.
public fun post_delivery_job(
    storage_unit: &StorageUnit,
    agreement: &mut Agreement,
    payment: Coin<SUI>,
    description: vector<u8>,
    destination_system_id: u64,
    required_item_type_id: u64,
    expiry_ms: u64,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    let payment_amount = payment.value();
    let ssu_id = sui::object::id(storage_unit);
    let agreement_id = sui::object::id(agreement);

    // Create the base AgreementRecord (shared object).
    let record_id = pacta_contracts::create_record(
        ssu_id,
        agreement_id,
        @0x0,       // open — any courier can accept
        b"delivery",
        ctx,
    );

    // Lock payment in Pacta → COND_A_DEPOSITED.
    pacta::deposit_coin<SUI>(agreement, payment, clock, ctx);

    // Create and share the DeliveryJob.
    let job = DeliveryJob {
        id: sui::object::new(ctx),
        record_id,
        description,
        destination_system_id,
        required_item_type_id,
        payment_mist: payment_amount,
        expiry_ms,
        accepted: false,
    };
    sui::transfer::share_object(job);
}

// ════════════════════════════════════════════════════════════════════════════
// 2. Accept job
// ════════════════════════════════════════════════════════════════════════════

public fun accept_delivery_job(
    job: &mut DeliveryJob,
    record: &mut AgreementRecord,
    agreement: &mut Agreement,
    _character: &Character,
    ctx: &mut TxContext,
) {
    assert!(!job.accepted, EAlreadyAccepted);
    assert!(pacta_contracts::record_party_a(record) != ctx.sender(), ECannotSelfAssign);
    assert!(sui::object::id(record) == job.record_id, EWrongRecord);

    pacta_contracts::accept_record(record, agreement, ctx);
    job.accepted = true;
}

// ════════════════════════════════════════════════════════════════════════════
// 3. Approve and settle
// ════════════════════════════════════════════════════════════════════════════

/// Employer approves delivery. Pacta auto-routes payment to courier.
public fun approve_delivery(
    job: &mut DeliveryJob,
    record: &AgreementRecord,
    agreement: &mut Agreement,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    assert!(sui::object::id(record) == job.record_id, EWrongRecord);
    pacta_contracts::approve_and_settle(record, agreement, clock, ctx);
}

// ════════════════════════════════════════════════════════════════════════════
// View functions
// ════════════════════════════════════════════════════════════════════════════

public fun job_description(job: &DeliveryJob): vector<u8>  { job.description }
public fun job_destination(job: &DeliveryJob): u64         { job.destination_system_id }
public fun job_payment(job: &DeliveryJob): u64             { job.payment_mist }
public fun job_accepted(job: &DeliveryJob): bool           { job.accepted }
public fun job_expiry(job: &DeliveryJob): u64              { job.expiry_ms }
public fun job_record_id(job: &DeliveryJob): ID            { job.record_id }
