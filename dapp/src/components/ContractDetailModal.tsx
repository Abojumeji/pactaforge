import { useState } from 'react';
import { useCurrentAccount, useSignAndExecuteTransaction } from '@mysten/dapp-kit';
import {
  buildAcceptDeliveryTx, buildDeliverItemsTx, buildClaimDeliveredItemsTx,
  buildCancelOpenJobTx, buildCancelAcceptedJobTx,
  buildAcceptBountyTx, buildClaimBountyTx,
  buildCancelOpenBountyTx, buildCancelAcceptedBountyTx,
  buildAcceptSettleTradeTx, buildClaimTraderATx, buildCancelTradeTx,
} from '../lib/transactions';
import { itemTypeName, MIST_PER_SUI, DEFAULT_CHARACTER_ID } from '../constants';
import type { AnyContract, TxStatus } from '../types';

interface Props { contract: AnyContract; onClose: () => void; onRefresh: () => void; }

const DELIVERY_STATUS: Record<number, string> = {
  0: 'Open', 1: 'Accepted', 2: 'Delivered', 3: 'Claimed', 4: 'Cancelled',
};
const BOUNTY_STATUS: Record<number, string> = {
  0: 'Open', 1: 'Accepted', 2: 'Claimed', 3: 'Cancelled',
};
const TRADE_STATUS: Record<number, string> = {
  0: 'Proposed', 1: 'Settled', 2: 'Cancelled',
};

function formatSui(mist: bigint): string {
  return (Number(mist) / Number(MIST_PER_SUI)).toFixed(4) + ' SUI';
}

function shortKey(key: { itemId: string; tenant: string }): string {
  return `#${key.itemId} (${key.tenant})`;
}

export function ContractDetailModal({ contract, onClose, onRefresh }: Props) {
  const account = useCurrentAccount();
  const { mutateAsync: signAndExecute } = useSignAndExecuteTransaction();

  const [characterId, setCharacterId] = useState(
    () => localStorage.getItem('pacta_char') ?? DEFAULT_CHARACTER_ID
  );
  const [itemObjectId, setItemObjectId] = useState('');
  const [killmailId, setKillmailId] = useState('');
  const [txStatus, setTxStatus] = useState<TxStatus>({ state: 'idle' });

  function saveChar(v: string) {
    setCharacterId(v);
    localStorage.setItem('pacta_char', v);
  }

  async function run(tx: any) {
    if (!account) return;
    setTxStatus({ state: 'pending' });
    try {
      const result = await signAndExecute({ transaction: tx });
      setTxStatus({ state: 'success', digest: result.digest });
      onRefresh();
    } catch (e: any) {
      setTxStatus({ state: 'error', error: e?.message ?? 'Transaction failed' });
    }
  }

  function renderCharInput() {
    return (
      <div className="form-group">
        <label className="form-label">Your Character Object ID <span className="form-hint-inline">(saved)</span></label>
        <input
          className="form-input"
          placeholder="0x..."
          value={characterId}
          onChange={e => saveChar(e.target.value)}
        />
      </div>
    );
  }

  function renderActions() {
    if (!account) return <p className="modal-note">Connect wallet to interact.</p>;

    if (contract.type === 'delivery') {
      const j = contract;
      const agId = j.agreementId ?? '';
      return (
        <div className="action-group">
          {renderCharInput()}
          {j.status === 0 && (
            <button className="btn btn-primary" disabled={!characterId}
              onClick={() => run(buildAcceptDeliveryTx({ jobObjectId: j.id, characterObjectId: characterId }))}>
              Accept Job — Open to Anyone
            </button>
          )}
          {j.status === 1 && (
            <>
              <div className="form-group">
                <label className="form-label">
                  Item Object ID to Deliver ({itemTypeName(j.requiredTypeId)} × {j.requiredQuantity})
                </label>
                <input className="form-input" placeholder="0x..." value={itemObjectId} onChange={e => setItemObjectId(e.target.value)} />
              </div>
              <button className="btn btn-success" disabled={!characterId || !itemObjectId || !agId}
                onClick={() => run(buildDeliverItemsTx({
                  jobObjectId: j.id, agreementObjectId: agId, itemObjectId, characterObjectId: characterId,
                }))}>
                Deliver Items — Collect {formatSui(j.paymentMist)}
              </button>
            </>
          )}
          {j.status === 2 && (
            <button className="btn btn-primary" disabled={!characterId || !agId}
              onClick={() => run(buildClaimDeliveredItemsTx({
                jobObjectId: j.id, agreementObjectId: agId, characterObjectId: characterId,
              }))}>
              Claim Delivered Items
            </button>
          )}
          {j.status === 0 && (
            <button className="btn btn-danger" disabled={!characterId}
              onClick={() => run(buildCancelOpenJobTx({
                jobObjectId: j.id, characterObjectId: characterId,
              }))}>
              Cancel Job
            </button>
          )}
          {j.status === 1 && (
            <button className="btn btn-danger" disabled={!characterId || !agId}
              onClick={() => run(buildCancelAcceptedJobTx({
                jobObjectId: j.id, agreementObjectId: agId, characterObjectId: characterId,
              }))}>
              Cancel (after expiry)
            </button>
          )}
        </div>
      );
    }

    if (contract.type === 'bounty') {
      const b = contract;
      return (
        <div className="action-group">
          {renderCharInput()}
          {b.status === 0 && (
            <button className="btn btn-primary" disabled={!characterId}
              onClick={() => run(buildAcceptBountyTx({ bountyObjectId: b.id, characterObjectId: characterId }))}>
              Accept Bounty — Open to Anyone
            </button>
          )}
          {b.status === 1 && (
            <>
              <div className="form-group">
                <label className="form-label">Killmail Object ID</label>
                <input className="form-input" placeholder="0x..." value={killmailId} onChange={e => setKillmailId(e.target.value)} />
                <p className="modal-note">
                  The game server writes this on-chain. Contract reads killer_id, victim_id, timestamp — no trust needed.
                </p>
              </div>
              <button className="btn btn-success" disabled={!characterId || !killmailId}
                onClick={() => run(buildClaimBountyTx({
                  bountyObjectId: b.id,
                  killmailObjectId: killmailId, characterObjectId: characterId,
                }))}>
                Claim {formatSui(b.rewardMist)} — Kill is the Proof
              </button>
            </>
          )}
          {b.status === 0 && (
            <button className="btn btn-danger" disabled={!characterId}
              onClick={() => run(buildCancelOpenBountyTx({
                bountyObjectId: b.id, characterObjectId: characterId,
              }))}>
              Cancel Bounty
            </button>
          )}
          {b.status === 1 && (
            <button className="btn btn-danger" disabled={!characterId}
              onClick={() => run(buildCancelAcceptedBountyTx({
                bountyObjectId: b.id, characterObjectId: characterId,
              }))}>
              Cancel (after expiry)
            </button>
          )}
        </div>
      );
    }

    if (contract.type === 'trade') {
      const t = contract;
      return (
        <div className="action-group">
          {renderCharInput()}
          {t.status === 0 && (
            <>
              <div className="form-group">
                <label className="form-label">
                  Your Item Object ID ({itemTypeName(t.bItemTypeId)} × {t.bItemQuantity})
                </label>
                <input className="form-input" placeholder="0x..." value={itemObjectId} onChange={e => setItemObjectId(e.target.value)} />
                <p className="form-hint">Must match the type and quantity trader A specified.</p>
              </div>
              <button className="btn btn-success" disabled={!characterId || !itemObjectId}
                onClick={() => run(buildAcceptSettleTradeTx({
                  escrowObjectId: t.id, agreementObjectId: t.agreementId,
                  characterObjectId: characterId, bItemObjectId: itemObjectId,
                }))}>
                Accept — Swap Instantly
              </button>
              <button className="btn btn-danger" disabled={!characterId}
                onClick={() => run(buildCancelTradeTx({
                  escrowObjectId: t.id, agreementObjectId: t.agreementId, characterObjectId: characterId,
                }))}>
                Cancel (after expiry)
              </button>
            </>
          )}
          {t.status === 1 && (
            <button className="btn btn-primary" disabled={!characterId}
              onClick={() => run(buildClaimTraderATx({
                escrowObjectId: t.id, agreementObjectId: t.agreementId, characterObjectId: characterId,
              }))}>
              Claim Your Item (Trader A)
            </button>
          )}
        </div>
      );
    }
  }

  function renderDetails() {
    if (contract.type === 'delivery') {
      const j = contract;
      return (
        <>
          <div className="detail-row"><span>Status</span><span>{DELIVERY_STATUS[j.status] ?? j.status}</span></div>
          {j.description && <div className="detail-row detail-description"><span>Description</span><span>{j.description}</span></div>}
          <div className="detail-row"><span>Payment</span><span>{formatSui(j.paymentMist)}</span></div>
          <div className="detail-row"><span>Required Item</span><span>{itemTypeName(j.requiredTypeId)} × {j.requiredQuantity}</span></div>
          <div className="detail-row"><span>Employer</span><span className="mono">{shortKey(j.employerKey)}</span></div>
          {j.courierKey && <div className="detail-row"><span>Courier</span><span className="mono">{shortKey(j.courierKey)}</span></div>}
          <div className="detail-row"><span>Expires</span><span>{new Date(Number(j.expirySecs) * 1000).toLocaleString()}</span></div>
          <div className="detail-row detail-proof"><span>Proof</span><span>Item deposit verified on-chain (type_id + quantity) via Pacta</span></div>
        </>
      );
    }
    if (contract.type === 'bounty') {
      const b = contract;
      return (
        <>
          <div className="detail-row"><span>Status</span><span>{BOUNTY_STATUS[b.status] ?? b.status}</span></div>
          {b.description && <div className="detail-row detail-description"><span>Description</span><span>{b.description}</span></div>}
          <div className="detail-row"><span>Reward</span><span>{formatSui(b.rewardMist)}</span></div>
          <div className="detail-row"><span>Target</span><span className="mono">{shortKey(b.targetKey)}</span></div>
          <div className="detail-row"><span>Poster</span><span className="mono">{shortKey(b.posterKey)}</span></div>
          {b.hunterKey && <div className="detail-row"><span>Hunter</span><span className="mono">{shortKey(b.hunterKey)}</span></div>}
          <div className="detail-row"><span>Expires</span><span>{new Date(Number(b.expirySecs) * 1000).toLocaleString()}</span></div>
          <div className="detail-row detail-proof"><span>Proof</span><span>Killmail — game server certifies the kill on-chain</span></div>
        </>
      );
    }
    if (contract.type === 'trade') {
      const t = contract;
      return (
        <>
          <div className="detail-row"><span>Status</span><span>{TRADE_STATUS[t.status] ?? t.status}</span></div>
          <div className="detail-row"><span>A Offers</span><span>{itemTypeName(t.aItemTypeId)} × {t.aItemQuantity}</span></div>
          <div className="detail-row"><span>A Wants</span><span>{itemTypeName(t.bItemTypeId)} × {t.bItemQuantity}</span></div>
          <div className="detail-row"><span>Trader A</span><span className="mono">{shortKey(t.traderAKey)}</span></div>
          <div className="detail-row"><span>Counterparty</span><span className="mono">{shortKey(t.traderBKey)}</span></div>
          <div className="detail-row"><span>Expires</span><span>{new Date(Number(t.expirySecs) * 1000).toLocaleString()}</span></div>
          <div className="detail-row detail-proof"><span>Settlement</span><span>Atomic swap via Pacta — single transaction, no trust needed</span></div>
        </>
      );
    }
  }

  const title = contract.type === 'delivery' ? 'Delivery Job'
    : contract.type === 'bounty' ? 'Bounty Contract'
    : 'Trade Escrow';

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">{title}</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="detail-grid">{renderDetails()}</div>
          <div className="modal-divider" />
          <h3 className="modal-section-title">Actions</h3>
          {renderActions()}

          {txStatus.state === 'pending' && (
            <div className="toast toast-pending">Submitting transaction…</div>
          )}
          {txStatus.state === 'success' && (
            <div className="toast toast-success">
              Success!{' '}
              <a href={`https://suiscan.xyz/testnet/tx/${txStatus.digest}`} target="_blank" rel="noreferrer">
                View on SuiScan
              </a>
            </div>
          )}
          {txStatus.state === 'error' && (
            <div className="toast toast-error">{txStatus.error}</div>
          )}
        </div>
      </div>
    </div>
  );
}
