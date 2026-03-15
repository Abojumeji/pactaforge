/// PactaContracts — config.move
///
/// Shared configuration object, AdminCap, and PactaAuth witness.
/// PactaAuth is the typed witness that authorizes extension calls on the
/// EVE Frontier SmartStorageUnit (deposit_item / withdraw_item / deposit_to_owned).
module pactacontracts::config;

use sui::dynamic_field as df;

// ════════════════════════════════════════════════════════════════════════════
// Core objects
// ════════════════════════════════════════════════════════════════════════════

/// Shared singleton config object — published once at deploy time.
public struct PactaContractsConfig has key {
    id: sui::object::UID,
}

/// Capability granting write access to PactaContractsConfig.
public struct AdminCap has key, store {
    id: sui::object::UID,
}

/// Typed drop-witness for SSU extension authorization.
/// `pacta_auth()` returns a fresh instance wherever Auth: drop is needed.
public struct PactaAuth has drop {}

// ════════════════════════════════════════════════════════════════════════════
// Init
// ════════════════════════════════════════════════════════════════════════════

fun init(ctx: &mut TxContext) {
    let config = PactaContractsConfig { id: sui::object::new(ctx) };
    sui::transfer::share_object(config);
    let cap = AdminCap { id: sui::object::new(ctx) };
    sui::transfer::transfer(cap, ctx.sender());
}

// ════════════════════════════════════════════════════════════════════════════
// Witness constructor (package-private)
// ════════════════════════════════════════════════════════════════════════════

public(package) fun pacta_auth(): PactaAuth { PactaAuth {} }

// ════════════════════════════════════════════════════════════════════════════
// Dynamic-field rule registry
// ════════════════════════════════════════════════════════════════════════════

public fun has_rule<Key: copy + drop + store>(config: &PactaContractsConfig, key: Key): bool {
    df::exists_(&config.id, key)
}

public fun borrow_rule<Key: copy + drop + store, Value: store>(
    config: &PactaContractsConfig,
    key: Key,
): &Value {
    df::borrow<Key, Value>(&config.id, key)
}

public fun add_rule<Key: copy + drop + store, Value: store>(
    config: &mut PactaContractsConfig,
    _: &AdminCap,
    key: Key,
    value: Value,
) {
    df::add<Key, Value>(&mut config.id, key, value);
}

public fun set_rule<Key: copy + drop + store, Value: drop + store>(
    config: &mut PactaContractsConfig,
    _: &AdminCap,
    key: Key,
    value: Value,
) {
    if (df::exists_(&config.id, key)) {
        let slot = df::borrow_mut<Key, Value>(&mut config.id, key);
        *slot = value;
    } else {
        df::add<Key, Value>(&mut config.id, key, value);
    }
}

public fun remove_rule<Key: copy + drop + store, Value: drop + store>(
    config: &mut PactaContractsConfig,
    _: &AdminCap,
    key: Key,
): Value {
    df::remove<Key, Value>(&mut config.id, key)
}
