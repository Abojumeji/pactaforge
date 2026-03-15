# PactaContracts — Demo Video Script

**Recommended length:** 3–5 minutes
**Format:** Screen recording with voiceover

---

## Opening (0:00–0:30)

> *Show: the dApp homepage with the EVE Frontier dark theme*

**Voiceover:**
"In EVE Frontier, the economy is player-driven — but courier jobs, bounties, and trades between strangers still rely on social trust. If you pay someone to deliver cargo, they can just log off with your SUI. If you list a trade, the other side can bail. PactaContracts fixes this. It's a Smart Storage Unit mod that wraps every economic agreement in a Pacta Protocol escrow — a Sui smart contract that holds funds until both sides fulfil their obligations. No trust required."

---

## Scene 1 — Delivery Job (0:30–1:30)

> *Show: Delivery tab, click "Post Delivery Job", fill the form*

**Voiceover:**
"Scenario one: Delivery Job. An employer wants 500 Tritanium delivered to Jita IV-4.

They open the dApp, click Post Delivery Job, enter the destination system ID, the required item type, and lock 10 SUI as payment. Under the hood, this fires two Sui transactions:

First — a Pacta Agreement is created on-chain with condition bitmask 5. That means funds release only when the employer has deposited AND approved.

Second — a DeliveryJob shared object is created, linked to the employer's Smart Storage Unit.

> *Show: Sui testnet explorer — transaction, DeliveryJob object fields*

The payment is now in Pacta escrow. The employer cannot cancel unilaterally once a courier accepts.

A courier sees the open job, clicks Accept. They're now party B on the agreement. They do the delivery in-game.

When the courier docks and delivers the cargo, the employer clicks Approve. Pacta sees bitmask 5 satisfied and auto-routes 10 SUI to the courier's address. No arbiter needed, no manual withdrawal — it settles automatically."

---

## Scene 2 — Bounty Contract (1:30–2:30)

> *Show: Bounty tab, click "Post Bounty"*

**Voiceover:**
"Scenario two: Bounty Contract. A tribe wants to put a 50 SUI bounty on a pirate lord operating in Amamake.

They post a bounty from their SSU, specifying the target character's address and the target solar system. The reward is locked in Pacta escrow immediately.

> *Show: BountyContract shared object on explorer*

A hunter accepts. They track down the target in-game and get the kill.

The poster — satisfied the target is eliminated — clicks Confirm. Same mechanism as delivery: COND_A_APPROVED fires, settle_with_receipt routes 50 SUI to the hunter instantly.

If the poster refuses to confirm despite proof, either party can raise a Pacta dispute. The designated arbiter — set at contract creation — reviews and resolves it. The arbiter can only send funds to one of the two parties. They cannot steal."

---

## Scene 3 — Trade Escrow (2:30–3:30)

> *Show: Trade tab, click "Propose Trade"*

**Voiceover:**
"Scenario three: Trade Escrow. Two traders — no trust, different corps — want to swap 500 Tritanium for 200 Pyerite.

Trader A proposes the trade from their SSU: deposits their SUI coin leg and specifies the item terms for both sides. Condition bitmask is 3 — both sides must deposit.

Trader B sees the proposal, accepts, and deposits their coin leg. Pacta sees both sides deposited and auto-settles the coin crossing.

> *Show: TradeEscrow object fields: a_items_deposited, b_items_deposited*

Both traders then deposit their items into the SSU vault — protected by the PactaAuth witness. Neither side can withdraw items unilaterally.

Once both item sides are confirmed, settle_item_trade fires: Trader A's Tritanium goes to B's inventory, B's Pyerite goes to A's inventory. Atomic. No rug possible."

---

## Closing (3:30–4:00)

> *Show: Move source files, then Sui explorer showing the live package*

**Voiceover:**
"PactaContracts is live on Sui testnet. Package ID:

`0x356221e9...c67`

The contracts are open source — five Move modules, zero custom escrow logic. All settlement is delegated to the Pacta Protocol, an independently-auditable Sui primitive.

Any EVE Frontier SSU owner can integrate these contracts. The dApp is a vanilla JS frontend that runs in any browser with a Sui wallet extension.

This is trustless economic coordination inside a space MMO. Thank you."

---

## Recording Tips

1. **Show the explorer** — after each action, cut to `testnet.suivision.xyz` and show the transaction / object fields. This proves real on-chain activity.
2. **Use two browser windows** — one for party A, one for party B (use two different Sui wallet accounts). This makes the dual-party flow clear.
3. **Keep the terminal visible** during the build/publish step if you include a dev section.
4. **Captions** — add subtitles for the voiceover. Many judges watch on mute.

---

## Hackathon Submission Checklist

- [ ] Demo video recorded and uploaded (YouTube / Loom / X)
- [ ] GitHub repo public
- [ ] README up to date with live package ID
- [ ] Package ID in submission: `0x356221e9174720f980eaefd70a4fa41e5ef9255c12bd3ea2767ac158d6974c67`
- [ ] Transaction proof in submission: `GNqtsThrsroJ2NpV6ZbyST6SkkqsJEHFbNAMfyYdwy8X`
- [ ] Submitted before **March 31, 2026**
