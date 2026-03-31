import { useState } from 'react';
import { useCurrentAccount, useSignAndExecuteTransaction } from '@mysten/dapp-kit';
import { buildProposeTradeTx } from '../lib/transactions';
import { itemTypeName, DEFAULT_CHARACTER_ID, DEFAULT_SSU_ID } from '../constants';

interface Props { onClose: () => void; onSuccess: () => void; }

const EXPIRY_OPTIONS = [
  { label: '6h',     hours: 6 },
  { label: '24h',    hours: 24 },
  { label: '3 days', hours: 72 },
  { label: '1 week', hours: 168 },
];

const COMMON_ITEMS = [
  { id: 34, name: 'Mineral' },
  { id: 35, name: 'Tritanium' },
  { id: 36, name: 'Pyerite' },
  { id: 37, name: 'Mexallon' },
  { id: 38, name: 'Isogen' },
];

export function ProposeTradeModal({ onClose, onSuccess }: Props) {
  const account = useCurrentAccount();
  const { mutateAsync: signAndExecute } = useSignAndExecuteTransaction();

  const [form, setForm] = useState({
    ssuId:                    localStorage.getItem('pacta_ssu')  ?? DEFAULT_SSU_ID,
    characterId:              localStorage.getItem('pacta_char') ?? DEFAULT_CHARACTER_ID,
    traderBCharacterObjectId: '',
    aItemObjectId:            '',
    bItemTypeId:              '36',
    bItemQuantity:            '200',
    expiryHours:              24,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function set(k: string, v: string | number) {
    setForm(f => ({ ...f, [k]: v }));
    if (k === 'ssuId')       localStorage.setItem('pacta_ssu',  v as string);
    if (k === 'characterId') localStorage.setItem('pacta_char', v as string);
  }

  async function submit() {
    if (!account) return;
    if (!form.ssuId || !form.characterId || !form.traderBCharacterObjectId || !form.aItemObjectId) {
      setError('All fields are required.'); return;
    }
    setBusy(true); setError('');
    try {
      const expirySecs = Math.floor(Date.now() / 1000) + form.expiryHours * 3600;
      const tx = buildProposeTradeTx({
        ssuObjectId:               form.ssuId,
        characterObjectId:         form.characterId,
        traderBCharacterObjectId:  form.traderBCharacterObjectId,
        aItemObjectId:             form.aItemObjectId,
        bItemTypeId:               parseInt(form.bItemTypeId),
        bItemQuantity:             parseInt(form.bItemQuantity),
        expirySecs,
      });
      await signAndExecute({ transaction: tx });
      onSuccess(); onClose();
    } catch (e: any) {
      setError(e?.message ?? 'Transaction failed');
    } finally { setBusy(false); }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-wide" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">⇄ Propose Trade</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="modal-note">
            Your item is locked in escrow immediately. When the counterparty deposits their item,
            both assets swap atomically in a single transaction.
            <strong> Neither party can rug.</strong>
          </div>

          {/* Trade sides */}
          <div className="trade-sides">
            <div className="trade-side">
              <div className="trade-side-title">You Offer</div>
              <div className="form-group">
                <label className="form-label">Your Item Object ID</label>
                <input
                  className="form-input" placeholder="0x... (locked immediately)"
                  value={form.aItemObjectId}
                  onChange={e => set('aItemObjectId', e.target.value)}
                />
                <p className="form-hint">This item will be locked in escrow on submit.</p>
              </div>
            </div>

            <div className="trade-arrow">⇄</div>

            <div className="trade-side">
              <div className="trade-side-title">You Want</div>
              <div className="form-group">
                <label className="form-label">Item Type</label>
                <div className="expiry-pills" style={{ marginBottom: 6 }}>
                  {COMMON_ITEMS.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      className={`expiry-pill ${form.bItemTypeId === String(item.id) ? 'active' : ''}`}
                      onClick={() => set('bItemTypeId', String(item.id))}
                    >
                      {item.name}
                    </button>
                  ))}
                </div>
                <input
                  className="form-input" type="number"
                  value={form.bItemTypeId}
                  onChange={e => set('bItemTypeId', e.target.value)}
                />
                <p className="form-hint">{itemTypeName(parseInt(form.bItemTypeId) || 0)}</p>
              </div>
              <div className="form-group">
                <label className="form-label">Min Quantity</label>
                <input
                  className="form-input" type="number" min="1"
                  value={form.bItemQuantity}
                  onChange={e => set('bItemQuantity', e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Counterparty Character Object ID</label>
            <input
              className="form-input" placeholder="0x... (their on-chain Character object)"
              value={form.traderBCharacterObjectId}
              onChange={e => set('traderBCharacterObjectId', e.target.value)}
            />
            <p className="form-hint">Determines the counterparty's wallet address and in-game identity.</p>
          </div>

          <div className="form-group">
            <label className="form-label">Trade Expires</label>
            <div className="expiry-pills">
              {EXPIRY_OPTIONS.map(o => (
                <button
                  key={o.hours}
                  type="button"
                  className={`expiry-pill ${form.expiryHours === o.hours ? 'active' : ''}`}
                  onClick={() => set('expiryHours', o.hours)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divider" />
          <div className="modal-section-title">Your Identity Objects <span style={{ fontWeight: 400, textTransform: 'none', opacity: .7 }}>(auto-saved)</span></div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label">SSU Object ID</label>
              <input className="form-input" placeholder="0x..." value={form.ssuId} onChange={e => set('ssuId', e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Character Object ID</label>
              <input className="form-input" placeholder="0x..." value={form.characterId} onChange={e => set('characterId', e.target.value)} />
            </div>
          </div>

          {error && <div className="toast toast-error">{error}</div>}
          <button className="btn btn-primary btn-full" disabled={busy || !account} onClick={submit}>
            {busy ? 'Proposing…' : '⇄ Propose Trade — Lock My Item'}
          </button>
        </div>
      </div>
    </div>
  );
}
