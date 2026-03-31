import type { AnyContract } from '../types';
import { MIST_PER_SUI, itemTypeName } from '../constants';

function formatSui(mist: bigint): string {
  const sui = Number(mist) / Number(MIST_PER_SUI);
  return sui.toFixed(sui < 1 ? 3 : 2) + ' SUI';
}

function formatExpiry(secs: bigint): { label: string; cls: string } {
  if (!secs) return { label: '—', cls: '' };
  const diff = Number(secs) * 1000 - Date.now();
  if (diff <= 0) return { label: 'Expired', cls: 'expiry-expired' };
  const h = Math.floor(diff / 3_600_000);
  if (h < 2)  return { label: `${Math.floor(diff / 60000)}m left`, cls: 'expiry-warn' };
  if (h < 24) return { label: `${h}h left`, cls: 'expiry-warn' };
  return { label: `${Math.floor(h / 24)}d ${h % 24}h left`, cls: '' };
}

const DELIVERY_STATUS: Record<number, { label: string; cls: string }> = {
  0: { label: 'Open',      cls: 'status-open' },
  1: { label: 'Accepted',  cls: 'status-accepted' },
  2: { label: 'Delivered', cls: 'status-delivered' },
  3: { label: 'Claimed',   cls: 'status-claimed' },
  4: { label: 'Cancelled', cls: 'status-cancelled' },
};
const BOUNTY_STATUS: Record<number, { label: string; cls: string }> = {
  0: { label: 'Open',      cls: 'status-open' },
  1: { label: 'Accepted',  cls: 'status-accepted' },
  2: { label: 'Claimed',   cls: 'status-claimed' },
  3: { label: 'Cancelled', cls: 'status-cancelled' },
};
const TRADE_STATUS: Record<number, { label: string; cls: string }> = {
  0: { label: 'Proposed',  cls: 'status-proposed' },
  1: { label: 'Settled',   cls: 'status-settled' },
  2: { label: 'Cancelled', cls: 'status-cancelled' },
};

interface Props {
  contract: AnyContract;
  onClick: () => void;
}

export function ContractCard({ contract, onClick }: Props) {
  const { type, status } = contract;

  const statusMap = type === 'delivery' ? DELIVERY_STATUS
    : type === 'bounty' ? BOUNTY_STATUS
    : TRADE_STATUS;
  const { label: statusLabel, cls: statusCls } = statusMap[status] ?? { label: String(status), cls: 'status-other' };
  const isOpen = status === 0;

  const expiry = formatExpiry(
    contract.type === 'delivery' ? contract.expirySecs
    : contract.type === 'bounty' ? contract.expirySecs
    : contract.expirySecs
  );

  const typeIcon = type === 'delivery' ? '⚡' : type === 'bounty' ? '🎯' : '⇄';
  const typeLabel = type === 'delivery' ? 'Delivery' : type === 'bounty' ? 'Bounty' : 'Trade';

  return (
    <div className={`card ${type}`} onClick={onClick}>
      {/* Top row */}
      <div className="card-top">
        <span className={`type-badge ${type}`}>{typeIcon} {typeLabel}</span>
        <span className={`status-badge ${statusCls}`}>{statusLabel}</span>
      </div>

      {/* Amount / primary value */}
      {type === 'delivery' && (
        <div className="card-amount-row">
          <span className="card-amount">{formatSui(contract.paymentMist)}</span>
          <span className="card-amount-label">Payment</span>
        </div>
      )}
      {type === 'bounty' && (
        <div className="card-amount-row">
          <span className="card-amount">{formatSui(contract.rewardMist)}</span>
          <span className="card-amount-label">Reward</span>
        </div>
      )}
      {type === 'trade' && (
        <div className="card-amount-row">
          <span className="card-amount-swap">
            {itemTypeName(contract.aItemTypeId)} × {contract.aItemQuantity}
            {'  ⇄  '}
            {itemTypeName(contract.bItemTypeId)} × {contract.bItemQuantity}
          </span>
        </div>
      )}

      {/* Description */}
      {'description' in contract && contract.description && (
        <p className="card-description">{contract.description}</p>
      )}

      {/* Meta rows */}
      <div className="card-meta">
        {type === 'delivery' && (
          <>
            <div className="card-meta-row">
              <span className="card-meta-label">Cargo</span>
              <span className="card-meta-value">{itemTypeName(contract.requiredTypeId)} × {contract.requiredQuantity}</span>
            </div>
            <div className="card-meta-row">
              <span className="card-meta-label">Employer</span>
              <span className="card-meta-value">#{contract.employerKey.itemId}</span>
            </div>
          </>
        )}
        {type === 'bounty' && (
          <>
            <div className="card-meta-row">
              <span className="card-meta-label">Target</span>
              <span className="card-meta-value">#{contract.targetKey.itemId} · {contract.targetKey.tenant}</span>
            </div>
            <div className="card-meta-row">
              <span className="card-meta-label">Posted by</span>
              <span className="card-meta-value">#{contract.posterKey.itemId}</span>
            </div>
          </>
        )}
        {type === 'trade' && (
          <>
            <div className="card-meta-row">
              <span className="card-meta-label">Trader A</span>
              <span className="card-meta-value">#{contract.traderAKey.itemId}</span>
            </div>
            <div className="card-meta-row">
              <span className="card-meta-label">Counterparty</span>
              <span className="card-meta-value">#{contract.traderBKey.itemId}</span>
            </div>
          </>
        )}
        <div className="card-meta-row">
          <span className="card-meta-label">Expires</span>
          <span className={`card-meta-value ${expiry.cls}`}>{expiry.label}</span>
        </div>
      </div>

      {/* Footer CTA */}
      <div className="card-footer">
        <button className={`btn btn-sm btn-full ${isOpen ? 'btn-primary' : 'btn-ghost'}`}>
          {isOpen
            ? type === 'trade' ? 'View Trade →' : 'Accept →'
            : 'View Details'}
        </button>
      </div>
    </div>
  );
}
