# PactaContracts

**Trustless economic agreements for EVE Frontier, powered by the Pacta Protocol on Sui.**

Built for the [EVE Frontier × Sui Network Hackathon](https://x.com/SuiNetwork) — March 2026 ($80,000 prize pool).

---

## What It Does

EVE Frontier's economy is fully player-driven — but off-chain coordination (courier jobs, bounties, trades) still relies on social trust and can be rugged. PactaContracts puts those agreements on-chain using Smart Storage Units (SSUs) as the physical anchor point.

| Contract Type | Problem Solved | Settlement Condition |
|---|---|---|
| **Delivery Job** | Employer locks SUI payment; courier paid only after employer confirms delivery | `COND_A_DEPOSITED \| COND_A_APPROVED` |
| **Bounty Contract** | Tribe locks reward; hunter paid only after kill/objective confirmed by poster | `COND_A_DEPOSITED \| COND_A_APPROVED` |
| **Trade Escrow** | Both players deposit atomically; neither can rug — assets cross-deliver on settlement | `COND_A_DEPOSITED \| COND_B_DEPOSITED` |

---

## Live Deployment (Sui Testnet)

| Object | ID |
|---|---|
| **Package** | `0xbfac3030cd03b7263f6f6a0a17cc6caa95fbdec9447cdaa3846cd7362b668973` |
| **AdminACL** | `0xc4d8dfb694fd8fa5fa87eb8eb68d15d2b36c0d10d54eb9a2cfe7d49c7cb48df3` |
| **KillmailRegistry** | `0x9a82c6ba5bfc020afc31d85ab364760742099295463975091e10cdb8294f1ab6` |
| **ObjectRegistry** | `0xbbf588241457eb1078630aac22f45d3e5b7d2dffecf4ae0edb5f1c819c7f1f5f` |
| **Pacta Protocol** | `0xc69e192b8cc1ace8b785c467970542a2dba7a5c2e21dcde55ad668af997d086f` |

Verify on [Sui Testnet Explorer](https://testnet.suivision.xyz/package/0xbfac3030cd03b7263f6f6a0a17cc6caa95fbdec9447cdaa3846cd7362b668973).

---

## Architecture

Each contract is its own **shared Sui object** — independent of the SSU's internal storage. The SSU's object ID is recorded in the contract as an anchor, so the in-game assembly is the source of truth for where the contract lives.

```
Player posts contract
        │
        ▼
 DeliveryJob / BountyContract / TradeEscrow   ← shared Sui object
        │ records ssu_id, party_a, party_b
        │
        ▼
  AgreementRecord                             ← shared Sui object
        │ holds reference to Pacta Agreement
        │
        ▼
  Pacta Protocol Agreement                   ← shared Sui object (audited escrow)
  ├── SUI coin escrow (payment / reward)
  ├── Condition bitmask (deposited / approved)
  ├── Optional arbiter for dispute resolution
  └── settle_with_receipt() → auto-routes funds
```

### Module Layout

```
move-contracts/pactacontracts/sources/
├── config.move           PactaContractsConfig (shared), AdminCap, PactaAuth witness
├── pacta_contracts.move  AgreementRecord — bridges Pacta Agreement to SSU context
├── delivery_job.move     DeliveryJob shared object + post/accept/approve flow
├── bounty_contract.move  BountyContract shared object + post/accept/confirm flow
└── trade_escrow.move     TradeEscrow shared object + propose/accept/settle flow

dapp/
├── index.html            Single-page UI (EVE-themed dark design)
├── styles.css            Responsive CSS
└── app.js                Sui wallet integration + PTB transaction builders
```

---

## How It Works

### Delivery Job

1. **Employer** calls `delivery_job::post_delivery_job(storage_unit, agreement, payment, description, destination_system_id, required_item_type_id, expiry_ms, clock, ctx)`:
   - Creates a shared `DeliveryJob` object linked to the SSU
   - Creates an `AgreementRecord` referencing the Pacta Agreement
   - Locks SUI payment in Pacta escrow → `COND_A_DEPOSITED` set

2. **Courier** calls `delivery_job::accept_delivery_job(job, record, agreement, character, ctx)`:
   - Registers as `party_b` on the agreement and job
   - Job marked as accepted

3. **Courier** completes delivery in-game.

4. **Employer** calls `delivery_job::approve_delivery(job, record, agreement, clock, ctx)`:
   - Sets `COND_A_APPROVED` → bitmask 5 satisfied
   - `settle_with_receipt()` fires: payment auto-routes to courier's address

5. **Expiry / Dispute**: If unresolved, `cancel_expired` self-refunds the employer. Arbiter path available for disputes.

### Bounty Contract

Same flow as Delivery Job via the `bounty_contract` module. Tribe bounties use a Sui multisig address for the tribe wallet — no extra on-chain complexity.

### Trade Escrow

1. **Trader A** calls `trade_escrow::propose_trade(storage_unit, agreement, counterparty, a_coin, a_item_type_ids, a_quantities, b_item_type_ids, b_quantities, b_coin_mist, expiry_ms, clock, ctx)`:
   - Creates a shared `TradeEscrow` object with both sides' terms
   - Locks Trader A's SUI coin leg → `COND_A_DEPOSITED`

2. **Trader B** calls `trade_escrow::accept_trade(escrow, record, agreement, b_coin, clock, ctx)`:
   - Deposits their coin leg → `COND_B_DEPOSITED`
   - Pacta auto-settles coin legs when both are deposited

3. Both call `trade_escrow::deposit_trade_item(escrow, record, storage_unit, character, item, side, ctx)` to lock items in the SSU vault under `PactaAuth` — neither party can withdraw unilaterally.

4. Either party (or a bot) calls `trade_escrow::settle_item_trade(...)`:
   - Items cross-delivered: A's items → B, B's items → A
   - Escrow object cleaned up

---

## Quick Start — Run the dApp

```bash
cd dapp
npx serve .
# or just open index.html in your browser
```

The dApp connects to Sui testnet via JSON-RPC. Install a Sui wallet browser extension (Sui Wallet or Suiet), then connect.

---

## Build & Deploy Your Own Instance

### Prerequisites

- Sui CLI ≥ v1.67.2 — [install guide](https://docs.sui.io/guides/developer/getting-started/sui-install)
- A Sui testnet address with at least 1 SUI (use the [faucet](https://faucet.sui.io))

### 1. Clone

```bash
git clone <this-repo>
cd pactaforge/move-contracts/pactacontracts
```

### 2. Build

```bash
sui move build
```

### 3. Publish

```bash
sui client publish --gas-budget 700000000 --with-unpublished-dependencies
```

Note the `Package ID` and `PactaContractsConfig` object ID from the output.

### 4. Update dApp Config

Edit `dapp/app.js`:

```js
const CONFIG = {
  packageId:      '0xYOUR_PACKAGE_ID',
  configObjectId: '0xYOUR_CONFIG_OBJECT_ID',
  // rest stays the same
};
```

### 5. Serve

```bash
cd dapp && npx serve .
```

---

## Pacta Protocol — Why It Matters

PactaContracts delegates **all** asset custody and settlement to Pacta, an independently-deployed escrow primitive on Sui. This means:

- No custom escrow code to audit in PactaContracts
- Pacta's `settle_with_receipt()` is the only way funds move
- Arbiter (optional) can only route to one of the two parties — can never steal

| Pacta Function | Role in PactaContracts |
|---|---|
| `create_and_share(...)` | Creates the shared Agreement object |
| `deposit_coin<T>(...)` | Locks SUI payment / reward / trade coin |
| `approve(...)` | Records employer/poster approval |
| `set_party_b(...)` | Fills open contract with accepted counterparty |
| `settle_with_receipt(...)` | Auto-routes assets when conditions met |
| `cancel / cancel_expired` | Refunds all assets to party A |
| `raise_dispute / conclude_dispute` | Arbiter resolution path |

**Bitmask constants:**

```
COND_A_DEPOSITED = 1   (employer/poster has locked funds)
COND_B_DEPOSITED = 2   (counterparty has locked their side)
COND_A_APPROVED  = 4   (employer/poster has confirmed completion)
COND_B_APPROVED  = 8
COND_TIMELOCK    = 16
```

---

## Security Notes

- **No custom escrow** — asset custody handled entirely by Pacta Protocol
- **PactaAuth witness** — `PactaAuth has drop {}` is only constructible inside this package; it's the typed capability required to call SSU extension functions
- **Shared object per agreement** — each `DeliveryJob`, `BountyContract`, and `TradeEscrow` is its own independent shared object; no global state to corrupt
- **Cancellation safety** — Pacta hardcodes self-refund on cancel; no admin key can redirect funds
- **Arbiter scope** — arbiter can only settle or cancel, never extract

---

## Links

- [EVE Frontier builder docs](https://github.com/evefrontier/builder-documentation)
- [EVE Frontier builder-scaffold](https://github.com/evefrontier/builder-scaffold)
- [Pacta Protocol](https://pactalab.vercel.app)
- [Pacta source](https://github.com/Abojumeji/pacta-core-protocol)
- [Sui Move docs](https://docs.sui.io)
- [Sui Testnet Explorer](https://testnet.suivision.xyz)

---

*PactaContracts is an independent community mod. Not affiliated with CCP Games or the Pacta Protocol team.*
