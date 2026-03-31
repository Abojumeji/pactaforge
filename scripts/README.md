# PactaContracts Test Scripts

End-to-end testnet scripts demonstrating all three contract types against
the deployed PactaContracts package on Sui testnet.

## Setup

```bash
cd scripts
npm install
```

## Running

Execute scripts **in order**. Each script saves its output (object IDs) to
`state.json`, which subsequent scripts read.

### Step 1 — Create test characters

```bash
node 1-setup-chars.mjs
```

Creates 4 EVE Frontier Characters owned by your wallet:
- **Alice** (game_id=1001) — employer / bounty-poster / trader A
- **Target** (game_id=1002) — bounty target
- **Hunter** (game_id=1003) — bounty hunter
- **Bob** (game_id=1004) — courier / trader B

Also discovers the world package ID and shared object IDs (EnergyConfig, FuelConfig).

### Step 2 — Create SSU + mint items

```bash
node 2-setup-ssu.mjs
```

- Anchors a NetworkNode + StorageUnit for Alice
- Deposits fuel and brings the NetworkNode online
- Brings the StorageUnit online
- Mints Tritanium (type=35, qty=100) and Pyerite (type=36, qty=200) via AdminACL
- Withdraws both as real `world::inventory::Item` objects into your wallet

After this you have two on-chain Item objects ready for delivery and trade tests.

### Step 3 — Bounty contract

```bash
node 3-test-bounty.mjs
```

Full flow:
1. Alice posts 0.1 SUI bounty on Target
2. Hunter accepts
3. **Admin writes Killmail on-chain** (simulates EVE Frontier game server)
4. Hunter presents Killmail → contract verifies killer/victim/timestamp → reward released

### Step 4 — Delivery job

```bash
node 4-test-delivery.mjs
```

Full flow:
1. Alice posts 0.5 SUI delivery job (wants 200 Pyerite)
2. Bob accepts
3. Bob deposits real Pyerite Item → contract verifies type_id + quantity → payment released
4. Alice claims the deposited Pyerite

### Step 5 — Trade escrow

```bash
node 5-test-trade.mjs
```

Full flow:
1. Alice proposes trade: Tritanium ↔ Pyerite — her item is **locked immediately**
2. Bob accepts: deposits Pyerite → **atomic swap** in a single transaction

## Notes

- Scripts keep Characters, NetworkNode, and StorageUnit as **owned objects** for
  simplicity. In production the game server calls `share_character`,
  `share_network_node`, `share_storage_unit` so they become globally accessible.
- `state.json` persists all object IDs across runs. Delete it to start fresh.
- If a script fails partway, re-run it — each step checks `state.json` and skips
  already-completed actions.
