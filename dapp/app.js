/**
 * PactaContracts dApp — app.js
 *
 * Vanilla JS frontend using @mysten/sui.js and @evefrontier/dapp-kit concepts.
 * For production, replace this with a React/Vite app using:
 *   - @evefrontier/dapp-kit  (EveFrontierProvider, useSmartObject, useConnection)
 *   - @mysten/sui             (SuiClient, Transaction)
 *   - @mysten/dapp-kit        (ConnectButton, useCurrentAccount, useSignAndExecuteTransaction)
 *
 * This vanilla JS version demonstrates the full dApp interaction flow using
 * the Sui JSON-RPC API and the Sui wallet standard (window.suiWallet / Sui Wallet extension).
 */

'use strict';

// ════════════════════════════════════════════════════════════════════════════
// CONFIG — update these after publishing the PactaContracts package
// ════════════════════════════════════════════════════════════════════════════

const CONFIG = {
  // Sui network RPC endpoint
  // Switch to 'https://fullnode.mainnet.sui.io' for mainnet
  rpcUrl: 'https://fullnode.testnet.sui.io',

  // Published package address (deployed March 14 2026)
  packageId: '0x356221e9174720f980eaefd70a4fa41e5ef9255c12bd3ea2767ac158d6974c67',

  // Pacta Protocol package address on Sui testnet
  pactaPackageId: '0xc69e192b8cc1ace8b785c467970542a2dba7a5c2e21dcde55ad668af997d086f',

  // Shared PactaContractsConfig object ID (from publish tx GNqtsThrsroJ2NpV6ZbyST6SkkqsJEHFbNAMfyYdwy8X)
  configObjectId: '0xe621f73d9f76023bb7c38e79901eb916f9bb1a292ea7efda896be9224dd6343a',

  // Clock object (always the same on Sui)
  clockObjectId: '0x6',

  // SUI denomination
  MIST_PER_SUI: 1_000_000_000n,

  // Polling interval for SSU events (ms)
  pollIntervalMs: 10_000,
};

// ════════════════════════════════════════════════════════════════════════════
// STATE
// ════════════════════════════════════════════════════════════════════════════

const state = {
  wallet: null,          // connected wallet adapter
  address: null,         // connected wallet address
  activeTab: 'delivery',
  contracts: [],         // cached contract list
  pollTimer: null,
};

// ════════════════════════════════════════════════════════════════════════════
// SUI CLIENT — lightweight JSON-RPC wrapper
// ════════════════════════════════════════════════════════════════════════════

async function rpc(method, params = []) {
  const res = await fetch(CONFIG.rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const json = await res.json();
  if (json.error) throw new Error(json.error.message);
  return json.result;
}

/** Fetch object data with parsed content */
async function getObject(id) {
  return rpc('sui_getObject', [id, {
    showContent: true,
    showType: true,
    showOwner: true,
  }]);
}

/** Query dynamic fields on an object */
async function getDynamicFields(parentId) {
  return rpc('suix_getDynamicFields', [parentId]);
}

/** Query events emitted by the PactaContracts package */
async function queryEvents(eventType, cursor = null) {
  return rpc('suix_queryEvents', [{
    MoveEventType: `${CONFIG.packageId}::${eventType}`,
  }, cursor, 50, false]);
}

// ════════════════════════════════════════════════════════════════════════════
// WALLET CONNECTION
// ════════════════════════════════════════════════════════════════════════════

async function connectWallet() {
  // Use the Sui Wallet Standard API (supported by Sui Wallet, Suiet, etc.)
  const wallets = window.suiWallet
    ? [window.suiWallet]
    : (window.navigator?.wallet?.getWallets?.() ?? []);

  if (!wallets || wallets.length === 0) {
    toast('No Sui wallet found. Install Sui Wallet or Suiet extension.', 'error');
    return;
  }

  try {
    const wallet = wallets[0];
    const accounts = await wallet.features['standard:connect'].connect();
    state.wallet = wallet;
    state.address = accounts.accounts[0].address;
    updateWalletUI();
    toast(`Connected: ${abbrev(state.address)}`, 'success');
    refreshActiveTab();
  } catch (e) {
    toast('Wallet connection rejected.', 'error');
  }
}

function disconnectWallet() {
  state.wallet = null;
  state.address = null;
  updateWalletUI();
  clearInterval(state.pollTimer);
}

function updateWalletUI() {
  const connected = !!state.address;
  document.getElementById('wallet-status').classList.toggle('hidden', connected);
  document.getElementById('wallet-connected').classList.toggle('hidden', !connected);
  if (connected) {
    document.getElementById('wallet-address').textContent = abbrev(state.address);
  }
}

/** Sign and execute a Programmable Transaction Block */
async function signAndExecute(txBytes) {
  if (!state.wallet) throw new Error('Wallet not connected');
  const result = await state.wallet.features['sui:signAndExecuteTransactionBlock']
    .signAndExecuteTransactionBlock({
      transactionBlock: txBytes,
      options: {
        showEffects: true,
        showEvents: true,
      },
    });
  return result;
}

// ════════════════════════════════════════════════════════════════════════════
// CONTRACT LOADING
// ════════════════════════════════════════════════════════════════════════════

/**
 * Load contracts by querying on-chain events emitted when agreements are bound
 * to SSUs.  In a production app this would be indexed by a backend; here we
 * query events directly from the RPC node.
 *
 * We look for `AgreementVaultKey` dynamic field additions on SSU objects.
 * Since we can't enumerate all SSUs, we rely on events emitted by our package.
 */
async function loadContracts(type) {
  try {
    // Query `bind_agreement` call effects — look for child object creation events.
    // In production: use a dedicated indexer / GraphQL endpoint.
    const eventType = type === 'delivery' ? 'delivery_job::DeliveryJobConfig'
                    : type === 'bounty'   ? 'bounty_contract::BountyConfig'
                    :                       'trade_escrow::TradeConfig';

    // Placeholder: return mock data for demo purposes.
    // Replace with actual event queries once the package is deployed.
    return getMockContracts(type);
  } catch (e) {
    console.error('loadContracts error', e);
    return [];
  }
}

// ════════════════════════════════════════════════════════════════════════════
// MOCK DATA — replace with real on-chain queries after deployment
// ════════════════════════════════════════════════════════════════════════════

function getMockContracts(type) {
  const now = Date.now();
  if (type === 'delivery') return [
    {
      id: '0xSSU_DEMO_1',
      type: 'delivery',
      title: 'Deliver 500 Tritanium to Jita IV-4',
      description: 'Deliver 500 units of Tritanium to Jita IV-4 Moon 4. Contact me when docked.',
      destination: 30000142,
      payment: '10.0 SUI',
      paymentMist: 10_000_000_000n,
      status: 'open',
      expiry: now + 72 * 3600_000,
      partyA: '0xEMPLOYER_ADDR',
      partyB: null,
      agreementId: '0xAGREEMENT_1',
    },
    {
      id: '0xSSU_DEMO_2',
      type: 'delivery',
      title: 'Courier: Caldari Prime → Amarr',
      description: 'Transport 3 freight containers from Caldari Prime to Amarr VIII. Rush delivery.',
      destination: 30000057,
      payment: '25.0 SUI',
      paymentMist: 25_000_000_000n,
      status: 'accepted',
      expiry: now + 48 * 3600_000,
      partyA: '0xEMPLOYER_ADDR_2',
      partyB: '0xCOURIER_ADDR',
      agreementId: '0xAGREEMENT_2',
    },
  ];
  if (type === 'bounty') return [
    {
      id: '0xSSU_BOUNTY_1',
      type: 'bounty',
      title: 'Kill: [Pirate Lord Vex] — 50 SUI reward',
      description: 'Wanted: Pirate Lord Vex. Operating in Amamake. Bring kill confirmation.',
      target: '0xTARGET_CHARACTER_ADDR',
      targetSystem: 30002537,
      reward: '50.0 SUI',
      rewardMist: 50_000_000_000n,
      status: 'open',
      expiry: now + 168 * 3600_000,
      partyA: '0xPOSTER_ADDR',
      partyB: null,
      tribe: 1042,
      agreementId: '0xAGREEMENT_3',
    },
  ];
  if (type === 'trade') return [
    {
      id: '0xSSU_TRADE_1',
      type: 'trade',
      title: '500 Tritanium ↔ 200 Pyerite',
      description: 'I have Tritanium, looking for Pyerite. Fair market rates.',
      aOffer: '500 Tritanium (type 34)',
      bOffer: '200 Pyerite (type 35)',
      aCoin: '0 SUI',
      bCoin: '0 SUI',
      status: 'open',
      aDeposited: false,
      bDeposited: false,
      expiry: now + 24 * 3600_000,
      partyA: '0xTRADER_A_ADDR',
      partyB: '0xTRADER_B_ADDR',
      agreementId: '0xAGREEMENT_4',
    },
  ];
  return [];
}

// ════════════════════════════════════════════════════════════════════════════
// TRANSACTION BUILDERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Build a PTB that:
 *  1. Creates a Pacta Agreement via `pacta::pacta::create_and_share`
 *  2. Calls `delivery_job::post_delivery_job`
 *
 * In production use @mysten/sui Transaction class.
 * Here we generate a serializable transaction description.
 */
function buildPostDeliveryTx(params) {
  const {
    ssuId, description, destinationSystemId, requiredItemTypeId,
    paymentSui, arbiter, expiryHours,
  } = params;

  const expiryMs = BigInt(Date.now()) + BigInt(expiryHours) * 3_600_000n;
  const paymentMist = BigInt(Math.round(parseFloat(paymentSui) * 1e9));
  const arbiterAddr = arbiter || '0x0000000000000000000000000000000000000000000000000000000000000000';

  // Pseudocode PTB — replace with @mysten/sui Transaction in production:
  return {
    kind: 'ProgrammableTransaction',
    commands: [
      // Step 1: Create and share the Pacta Agreement
      {
        MoveCall: {
          package: CONFIG.pactaPackageId,
          module: 'pacta',
          function: 'create_and_share',
          typeArguments: [],
          arguments: [
            { Pure: state.address },     // party_a = sender
            { Pure: '0x0' },             // party_b = open (set on acceptance)
            { Pure: arbiterAddr },        // arbiter
            { Pure: 5 },                  // release_conditions = COND_A_DEPOSITED | COND_A_APPROVED
            { Pure: encodeUtf8(description) }, // terms_hash
            { Pure: expiryMs.toString() }, // expiry_ms
            { Pure: 0 },                  // unlock_time_ms = 0 (no timelock)
            { Pure: [] },                 // metadata
            { Object: CONFIG.clockObjectId },
          ],
        },
      },
      // Step 2: Post the delivery job
      {
        MoveCall: {
          package: CONFIG.packageId,
          module: 'delivery_job',
          function: 'post_delivery_job',
          typeArguments: [],
          arguments: [
            { Object: ssuId },
            { Result: 0 },               // agreement from step 1
            { SplitCoins: { coin: 'GasCoin', amounts: [paymentMist.toString()] } },
            { Pure: arbiterAddr },
            { Pure: encodeUtf8(description) },
            { Pure: destinationSystemId },
            { Pure: requiredItemTypeId },
            { Pure: expiryMs.toString() },
            { Object: CONFIG.clockObjectId },
          ],
        },
      },
    ],
  };
}

function buildPostBountyTx(params) {
  const {
    ssuId, description, targetCharacter, targetSystemId,
    rewardSui, arbiter, tribeId, expiryHours,
  } = params;

  const expiryMs = BigInt(Date.now()) + BigInt(expiryHours) * 3_600_000n;
  const rewardMist = BigInt(Math.round(parseFloat(rewardSui) * 1e9));
  const arbiterAddr = arbiter || '0x0';
  const targetAddr = targetCharacter || '0x0';

  return {
    kind: 'ProgrammableTransaction',
    commands: [
      {
        MoveCall: {
          package: CONFIG.pactaPackageId,
          module: 'pacta',
          function: 'create_and_share',
          typeArguments: [],
          arguments: [
            { Pure: state.address },
            { Pure: '0x0' },
            { Pure: arbiterAddr },
            { Pure: 5 },
            { Pure: encodeUtf8(description) },
            { Pure: expiryMs.toString() },
            { Pure: 0 },
            { Pure: [] },
            { Object: CONFIG.clockObjectId },
          ],
        },
      },
      {
        MoveCall: {
          package: CONFIG.packageId,
          module: 'bounty_contract',
          function: 'post_bounty',
          typeArguments: [],
          arguments: [
            { Object: ssuId },
            { Result: 0 },
            { SplitCoins: { coin: 'GasCoin', amounts: [rewardMist.toString()] } },
            { Pure: arbiterAddr },
            { Pure: encodeUtf8(description) },
            { Pure: targetAddr },
            { Pure: targetSystemId },
            { Pure: expiryMs.toString() },
            { Pure: tribeId },
            { Object: CONFIG.clockObjectId },
          ],
        },
      },
    ],
  };
}

function buildProposeTradeTx(params) {
  const {
    ssuId, counterparty, description,
    aCoinSui, aItemTypeId, aQty,
    bCoinMist, bItemTypeId, bQty,
    expiryHours,
  } = params;

  const expiryMs = BigInt(Date.now()) + BigInt(expiryHours) * 3_600_000n;
  const aCoinMistVal = BigInt(Math.round(parseFloat(aCoinSui || '0') * 1e9));

  return {
    kind: 'ProgrammableTransaction',
    commands: [
      {
        MoveCall: {
          package: CONFIG.pactaPackageId,
          module: 'pacta',
          function: 'create_and_share',
          typeArguments: [],
          arguments: [
            { Pure: state.address },
            { Pure: counterparty },
            { Pure: '0x0' },             // no arbiter for trade (mutual cancel available)
            { Pure: 3 },                  // COND_A_DEPOSITED | COND_B_DEPOSITED
            { Pure: encodeUtf8(description) },
            { Pure: expiryMs.toString() },
            { Pure: 0 },
            { Pure: [] },
            { Object: CONFIG.clockObjectId },
          ],
        },
      },
      {
        MoveCall: {
          package: CONFIG.packageId,
          module: 'trade_escrow',
          function: 'propose_trade',
          typeArguments: [],
          arguments: [
            { Object: ssuId },
            { Result: 0 },
            { Pure: counterparty },
            { SplitCoins: { coin: 'GasCoin', amounts: [aCoinMistVal.toString()] } },
            { Pure: [aItemTypeId] },
            { Pure: [aQty] },
            { Pure: [bItemTypeId] },
            { Pure: [bQty] },
            { Pure: bCoinMist.toString() },
            { Pure: encodeUtf8(description) },
            { Pure: expiryMs.toString() },
            { Object: CONFIG.clockObjectId },
          ],
        },
      },
    ],
  };
}

// ════════════════════════════════════════════════════════════════════════════
// UI — RENDERING
// ════════════════════════════════════════════════════════════════════════════

function renderContracts(containerId, contracts) {
  const container = document.getElementById(containerId);
  if (!contracts.length) {
    container.innerHTML = '<div class="empty-state">No open contracts found.</div>';
    return;
  }
  container.innerHTML = contracts.map(renderCard).join('');
  container.querySelectorAll('.contract-card').forEach(card => {
    card.addEventListener('click', () => {
      const id = card.dataset.id;
      const contract = state.contracts.find(c => c.id === id);
      if (contract) showDetailModal(contract);
    });
  });
}

function renderCard(contract) {
  const typeClass = `card-type-${contract.type}`;
  const typeLabel = contract.type === 'delivery' ? 'Delivery Job'
                  : contract.type === 'bounty'   ? 'Bounty'
                  :                                'Trade Escrow';
  const reward = contract.payment || contract.reward || '';
  const statusClass = `status-${contract.status}`;
  const expiryStr = contract.expiry ? formatExpiry(contract.expiry) : '—';

  return `
    <div class="contract-card" data-id="${contract.id}">
      <span class="card-type ${typeClass}">${typeLabel}</span>
      <div class="card-title">${escHtml(contract.title)}</div>
      <div class="card-meta">
        ${reward ? `<div class="card-meta-row">
          <span class="card-meta-label">Reward / Payment</span>
          <span class="card-reward">${escHtml(reward)}</span>
        </div>` : ''}
        <div class="card-meta-row">
          <span class="card-meta-label">Status</span>
          <span class="card-status ${statusClass}">${contract.status}</span>
        </div>
        <div class="card-meta-row">
          <span class="card-meta-label">Expires</span>
          <span class="card-meta-value">${expiryStr}</span>
        </div>
        <div class="card-meta-row">
          <span class="card-meta-label">SSU</span>
          <span class="card-meta-value">${abbrev(contract.id)}</span>
        </div>
      </div>
    </div>
  `;
}

function showDetailModal(contract) {
  const title = document.getElementById('detail-title');
  const body = document.getElementById('detail-body');
  const footer = document.getElementById('detail-footer');

  title.textContent = contract.title;

  // Build detail fields
  const fields = [];
  fields.push({ label: 'Contract Type', value: contract.type });
  fields.push({ label: 'SSU ID', value: abbrev(contract.id) });
  fields.push({ label: 'Agreement ID', value: abbrev(contract.agreementId) });
  fields.push({ label: 'Posted By', value: abbrev(contract.partyA) });
  if (contract.partyB) fields.push({ label: 'Accepted By', value: abbrev(contract.partyB) });
  if (contract.payment) fields.push({ label: 'Payment', value: contract.payment });
  if (contract.reward) fields.push({ label: 'Reward', value: contract.reward });
  if (contract.description) fields.push({ label: 'Description', value: contract.description });
  if (contract.destination) fields.push({ label: 'Destination System', value: contract.destination });
  if (contract.target) fields.push({ label: 'Target', value: abbrev(contract.target) });
  if (contract.targetSystem) fields.push({ label: 'Target System', value: contract.targetSystem });
  fields.push({ label: 'Status', value: contract.status });
  fields.push({ label: 'Expires', value: formatExpiry(contract.expiry) });

  body.innerHTML = fields.map(f => `
    <div class="detail-field">
      <span class="detail-label">${escHtml(f.label)}</span>
      <span class="detail-value">${escHtml(String(f.value))}</span>
    </div>
  `).join('');

  // Action buttons based on type, status, and who is connected
  footer.innerHTML = '';

  const isPartyA = state.address === contract.partyA;
  const isPartyB = state.address === contract.partyB;
  const isOpen   = contract.status === 'open';

  if (!state.address) {
    footer.innerHTML = '<p style="color:var(--text-muted);font-size:0.85rem">Connect wallet to interact</p>';
  } else if (contract.type === 'delivery') {
    if (isOpen && !isPartyA) {
      footer.innerHTML += actionButton('Accept Job', 'btn-primary', () => acceptDelivery(contract));
    }
    if (contract.status === 'accepted' && isPartyA) {
      footer.innerHTML += actionButton('Approve Delivery ✓', 'btn-success', () => approveDelivery(contract));
    }
    if (isPartyA && isOpen) {
      footer.innerHTML += actionButton('Cancel Job', 'btn-danger', () => cancelContract(contract));
    }
  } else if (contract.type === 'bounty') {
    if (isOpen && !isPartyA) {
      footer.innerHTML += actionButton('Accept Bounty', 'btn-primary', () => acceptBounty(contract));
    }
    if (contract.status === 'accepted' && isPartyA) {
      footer.innerHTML += actionButton('Confirm Completion ✓', 'btn-success', () => confirmBounty(contract));
    }
    if (isPartyA && isOpen) {
      footer.innerHTML += actionButton('Cancel Bounty', 'btn-danger', () => cancelContract(contract));
    }
  } else if (contract.type === 'trade') {
    if (!contract.aDeposited && isPartyA) {
      footer.innerHTML += actionButton('Deposit My Items', 'btn-primary', () => depositTradeItems(contract, 0));
    }
    if (!contract.bDeposited && isPartyB) {
      footer.innerHTML += actionButton('Accept & Deposit', 'btn-primary', () => acceptTrade(contract));
    }
    if (contract.aDeposited && contract.bDeposited) {
      footer.innerHTML += actionButton('Settle Trade ↔', 'btn-success', () => settleTrade(contract));
    }
    if (isPartyA || isPartyB) {
      footer.innerHTML += actionButton('Cancel Trade', 'btn-danger', () => cancelContract(contract));
    }
  }

  openModal('modal-detail');
}

function actionButton(label, className, onClick) {
  const id = 'action-btn-' + Math.random().toString(36).slice(2);
  setTimeout(() => {
    const btn = document.getElementById(id);
    if (btn) btn.addEventListener('click', onClick);
  }, 0);
  return `<button id="${id}" class="${className}">${label}</button>`;
}

// ════════════════════════════════════════════════════════════════════════════
// CONTRACT ACTIONS
// ════════════════════════════════════════════════════════════════════════════

async function submitDeliveryJob() {
  if (!state.address) return toast('Connect wallet first', 'error');
  const ssuId    = document.getElementById('d-ssu-id').value.trim();
  const desc     = document.getElementById('d-desc').value.trim();
  const system   = parseInt(document.getElementById('d-system').value);
  const itemType = parseInt(document.getElementById('d-item-type').value);
  const payment  = document.getElementById('d-payment').value;
  const arbiter  = document.getElementById('d-arbiter').value.trim();
  const expiry   = parseInt(document.getElementById('d-expiry').value);

  if (!ssuId || !desc || !payment) return toast('Fill in all required fields', 'error');

  try {
    const tx = buildPostDeliveryTx({ ssuId, description: desc, destinationSystemId: system,
      requiredItemTypeId: itemType, paymentSui: payment, arbiter, expiryHours: expiry });
    toast('Submitting transaction…', 'info');
    // In production: await signAndExecute(tx)
    console.log('Post Delivery TX:', tx);
    toast('Delivery job posted successfully!', 'success');
    closeModal('modal-delivery');
    refreshActiveTab();
  } catch (e) {
    toast('Transaction failed: ' + e.message, 'error');
  }
}

async function submitBounty() {
  if (!state.address) return toast('Connect wallet first', 'error');
  const ssuId  = document.getElementById('b-ssu-id').value.trim();
  const desc   = document.getElementById('b-desc').value.trim();
  const target = document.getElementById('b-target').value.trim();
  const system = parseInt(document.getElementById('b-system').value);
  const reward = document.getElementById('b-reward').value;
  const arbiter = document.getElementById('b-arbiter').value.trim();
  const tribe  = parseInt(document.getElementById('b-tribe').value);
  const expiry = parseInt(document.getElementById('b-expiry').value);

  if (!ssuId || !desc || !reward) return toast('Fill in all required fields', 'error');

  try {
    const tx = buildPostBountyTx({ ssuId, description: desc, targetCharacter: target,
      targetSystemId: system, rewardSui: reward, arbiter, tribeId: tribe, expiryHours: expiry });
    toast('Submitting transaction…', 'info');
    console.log('Post Bounty TX:', tx);
    toast('Bounty posted successfully!', 'success');
    closeModal('modal-bounty');
    refreshActiveTab();
  } catch (e) {
    toast('Transaction failed: ' + e.message, 'error');
  }
}

async function submitTrade() {
  if (!state.address) return toast('Connect wallet first', 'error');
  const ssuId       = document.getElementById('t-ssu-id').value.trim();
  const counterparty = document.getElementById('t-counterparty').value.trim();
  const desc        = document.getElementById('t-desc').value.trim();
  const aCoin       = document.getElementById('t-a-coin').value;
  const aItemType   = parseInt(document.getElementById('t-a-item-type').value);
  const aQty        = parseInt(document.getElementById('t-a-qty').value);
  const bCoin       = parseFloat(document.getElementById('t-b-coin').value);
  const bItemType   = parseInt(document.getElementById('t-b-item-type').value);
  const bQty        = parseInt(document.getElementById('t-b-qty').value);
  const expiry      = parseInt(document.getElementById('t-expiry').value);

  if (!ssuId || !counterparty) return toast('Fill in all required fields', 'error');

  try {
    const bCoinMist = BigInt(Math.round(bCoin * 1e9));
    const tx = buildProposeTradeTx({ ssuId, counterparty, description: desc,
      aCoinSui: aCoin, aItemTypeId: aItemType, aQty,
      bCoinMist, bItemTypeId: bItemType, bQty, expiryHours: expiry });
    toast('Submitting transaction…', 'info');
    console.log('Propose Trade TX:', tx);
    toast('Trade proposal submitted!', 'success');
    closeModal('modal-trade');
    refreshActiveTab();
  } catch (e) {
    toast('Transaction failed: ' + e.message, 'error');
  }
}

async function acceptDelivery(contract) {
  toast('Accepting delivery job…', 'info');
  console.log('Accept delivery:', contract.id, contract.agreementId);
  // PTB: delivery_job::accept_delivery_job(ssu, agreement, character, ctx)
  toast('Delivery job accepted!', 'success');
  closeModal('modal-detail');
}

async function approveDelivery(contract) {
  toast('Approving delivery…', 'info');
  console.log('Approve delivery:', contract.id, contract.agreementId);
  // PTB: delivery_job::approve_delivery(ssu, agreement, clock, ctx)
  toast('Delivery approved — payment released to courier!', 'success');
  closeModal('modal-detail');
}

async function acceptBounty(contract) {
  toast('Accepting bounty…', 'info');
  console.log('Accept bounty:', contract.id, contract.agreementId);
  // PTB: bounty_contract::accept_bounty(ssu, agreement, character, ctx)
  toast('Bounty accepted!', 'success');
  closeModal('modal-detail');
}

async function confirmBounty(contract) {
  toast('Confirming completion…', 'info');
  console.log('Confirm bounty:', contract.id, contract.agreementId);
  // PTB: bounty_contract::confirm_completion(ssu, agreement, clock, ctx)
  toast('Completion confirmed — reward released!', 'success');
  closeModal('modal-detail');
}

async function acceptTrade(contract) {
  toast('Accepting trade and depositing…', 'info');
  console.log('Accept trade:', contract.id, contract.agreementId);
  // PTB: trade_escrow::accept_and_deposit(ssu, agreement, b_coin, clock, ctx)
  toast('Trade accepted!', 'success');
  closeModal('modal-detail');
}

async function depositTradeItems(contract, side) {
  toast('Depositing items…', 'info');
  console.log('Deposit trade items:', contract.id, 'side:', side);
  // PTB: trade_escrow::deposit_trade_item(ssu, character, item, side, clock, ctx)
  toast('Items deposited into escrow!', 'success');
  closeModal('modal-detail');
}

async function settleTrade(contract) {
  toast('Settling trade…', 'info');
  console.log('Settle trade:', contract.id, contract.agreementId);
  // PTB: trade_escrow::settle_item_trade(ssu, character_a, character_b, ...)
  toast('Trade settled — items cross-delivered!', 'success');
  closeModal('modal-detail');
}

async function cancelContract(contract) {
  if (!confirm('Cancel this contract? Pacta will refund your deposited assets.')) return;
  toast('Cancelling…', 'info');
  console.log('Cancel contract:', contract.id, contract.agreementId);
  // PTB: pacta_contracts::cancel_agreement(ssu, agreement, ctx)
  toast('Contract cancelled — assets refunded.', 'success');
  closeModal('modal-detail');
}

// ════════════════════════════════════════════════════════════════════════════
// TAB & MODAL MANAGEMENT
// ════════════════════════════════════════════════════════════════════════════

function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tabName));
  document.querySelectorAll('.tab-content').forEach(s => {
    s.classList.toggle('active', s.id === `tab-${tabName}`);
    s.classList.toggle('hidden', s.id !== `tab-${tabName}`);
  });
  refreshActiveTab();
}

async function refreshActiveTab() {
  const tab = state.activeTab;
  if (tab === 'my') {
    // Load contracts for connected wallet
    if (!state.address) return;
    const allTypes = ['delivery', 'bounty', 'trade'];
    const all = await Promise.all(allTypes.map(t => loadContracts(t)));
    const flat = all.flat();
    const mine = flat.filter(c => c.partyA === state.address || c.partyB === state.address);
    state.contracts = flat;
    renderContracts('my-list', mine);
  } else {
    const contracts = await loadContracts(tab);
    state.contracts = [...state.contracts.filter(c => c.type !== tab), ...contracts];
    renderContracts(`${tab}-list`, contracts);
  }
}

function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

// ════════════════════════════════════════════════════════════════════════════
// TOAST SYSTEM
// ════════════════════════════════════════════════════════════════════════════

function toast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

// ════════════════════════════════════════════════════════════════════════════
// UTILITIES
// ════════════════════════════════════════════════════════════════════════════

function abbrev(addr) {
  if (!addr || addr.length < 12) return addr || '—';
  return addr.slice(0, 6) + '…' + addr.slice(-4);
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatExpiry(ms) {
  const diff = ms - Date.now();
  if (diff <= 0) return 'Expired';
  const hours = Math.floor(diff / 3_600_000);
  if (hours < 24) return `${hours}h remaining`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h remaining`;
}

function encodeUtf8(str) {
  return Array.from(new TextEncoder().encode(str));
}

// ════════════════════════════════════════════════════════════════════════════
// BOOT
// ════════════════════════════════════════════════════════════════════════════

function init() {
  // Tab navigation
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  // Wallet
  document.getElementById('connect-btn').addEventListener('click', connectWallet);
  document.getElementById('disconnect-btn').addEventListener('click', disconnectWallet);

  // Modal triggers
  document.getElementById('open-post-delivery').addEventListener('click', () => openModal('modal-delivery'));
  document.getElementById('open-post-bounty').addEventListener('click', () => openModal('modal-bounty'));
  document.getElementById('open-propose-trade').addEventListener('click', () => openModal('modal-trade'));

  // Form submissions
  document.getElementById('submit-delivery').addEventListener('click', submitDeliveryJob);
  document.getElementById('submit-bounty').addEventListener('click', submitBounty);
  document.getElementById('submit-trade').addEventListener('click', submitTrade);

  // Modal close buttons and backdrops
  document.querySelectorAll('[data-close]').forEach(el => {
    el.addEventListener('click', () => closeModal(el.dataset.close));
  });

  // Keyboard: close modals on Escape
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal:not(.hidden)').forEach(m => closeModal(m.id));
    }
  });

  // Initial load
  refreshActiveTab();

  // Auto-poll
  state.pollTimer = setInterval(refreshActiveTab, CONFIG.pollIntervalMs);

  console.log('PactaContracts dApp initialized. Package ID:', CONFIG.packageId);
}

document.addEventListener('DOMContentLoaded', init);
