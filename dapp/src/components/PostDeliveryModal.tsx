import { useState, useEffect } from 'react';
import { useCurrentAccount, useSignAndExecuteTransaction } from '@mysten/dapp-kit';
import { buildPostDeliveryTx } from '../lib/transactions';
import { itemTypeName } from '../constants';
import { useWalletGameObjects } from '../lib/useWalletGameObjects';
import { DEFAULT_CHARACTER_ID, DEFAULT_SSU_ID } from '../constants';

interface Props { onClose: () => void; onSuccess: () => void; }

const EXPIRY_OPTIONS = [
  { label: '24h',    hours: 24 },
  { label: '3 days', hours: 72 },
  { label: '1 week', hours: 168 },
  { label: '2 weeks', hours: 336 },
];

const COMMON_ITEMS = [
  { id: 34, name: 'Mineral' },
  { id: 35, name: 'Tritanium' },
  { id: 36, name: 'Pyerite' },
  { id: 37, name: 'Mexallon' },
  { id: 38, name: 'Isogen' },
];

export function PostDeliveryModal({ onClose, onSuccess }: Props) {
  const account   = useCurrentAccount();

  const { mutateAsync: signAndExecute } = useSignAndExecuteTransaction();
  const { characterId, ssuId, isLoading: objectsLoading, notFound } = useWalletGameObjects();

  const [form, setForm] = useState({
    ssuId:            DEFAULT_SSU_ID,
    characterId:      DEFAULT_CHARACTER_ID,
    paymentSui:       '',
    description:      '',
    requiredTypeId:   '36',
    requiredQuantity: '200',
    expiryHours:      72,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Populate IDs once the wallet query resolves
  useEffect(() => {
    if (characterId) setForm(f => ({ ...f, characterId }));
  }, [characterId]);

  useEffect(() => {
    if (ssuId) setForm(f => ({ ...f, ssuId }));
  }, [ssuId]);

  function set(k: string, v: string | number) {
    setForm(f => ({ ...f, [k]: v }));
  }

  async function submit() {
    if (!account) return;
    if (!form.ssuId || !form.characterId || !form.paymentSui) {
      setError('All fields are required.'); return;
    }
    const paymentSui = parseFloat(form.paymentSui);
    if (paymentSui <= 0) { setError('Payment must be > 0'); return; }

    setBusy(true); setError('');
    try {
      const expirySecs = Math.floor(Date.now() / 1000) + form.expiryHours * 3600;
      const tx = buildPostDeliveryTx({
        ssuObjectId:       form.ssuId,
        characterObjectId: form.characterId,
        paymentSui,
        requiredTypeId:    parseInt(form.requiredTypeId),
        requiredQuantity:  parseInt(form.requiredQuantity),
        destinationSsuId:  form.ssuId,
        expirySecs,
      });
      await signAndExecute({ transaction: tx });
      onSuccess(); onClose();
    } catch (e: any) {
      setError(e?.message ?? 'Transaction failed');
    } finally { setBusy(false); }
  }

  const itemName = itemTypeName(parseInt(form.requiredTypeId) || 0);

  const idStatus = objectsLoading
    ? 'Looking up your Character and SSU…'
    : notFound.character
    ? 'No Character found for this wallet. Enter your Character object ID manually.'
    : null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">⚡ Post Delivery Job</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="modal-note">
            Payment is locked in escrow immediately. Released automatically when the
            courier deposits the required item on-chain.
            <strong> Open marketplace — any courier can accept.</strong>
          </div>

          <div className="form-group">
            <label className="form-label">Description</label>
            <textarea
              className="form-input" rows={3}
              placeholder="e.g. Pick up 200 Pyerite from Aether Station and deliver to my SSU in Stillness system 4."
              value={form.description}
              onChange={e => set('description', e.target.value)}
            />
            <p className="form-hint">Couriers see this before accepting — describe pickup location, context, urgency.</p>
          </div>

          <div className="form-group">
            <label className="form-label">Payment (SUI)</label>
            <input
              className="form-input" type="number" min="0" step="0.01"
              placeholder="e.g. 0.5"
              value={form.paymentSui}
              onChange={e => set('paymentSui', e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Required Item Type</label>
            <div className="expiry-pills" style={{ marginBottom: 6 }}>
              {COMMON_ITEMS.map(item => (
                <button
                  key={item.id}
                  type="button"
                  className={`expiry-pill ${form.requiredTypeId === String(item.id) ? 'active' : ''}`}
                  onClick={() => set('requiredTypeId', String(item.id))}
                >
                  {item.name}
                </button>
              ))}
            </div>
            <input
              className="form-input" type="number"
              value={form.requiredTypeId}
              onChange={e => set('requiredTypeId', e.target.value)}
            />
            <p className="form-hint">{itemName}</p>
          </div>

          <div className="form-group">
            <label className="form-label">Minimum Quantity</label>
            <input
              className="form-input" type="number" min="1"
              value={form.requiredQuantity}
              onChange={e => set('requiredQuantity', e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Job Expires</label>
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
          <div className="modal-section-title">Your Identity Objects</div>

          {idStatus && (
            <p className="form-hint" style={{ marginBottom: 8 }}>{idStatus}</p>
          )}

          <div className="form-group">
            <label className="form-label">SSU Object ID</label>
            <input
              className="form-input"
              placeholder={objectsLoading ? 'Looking up…' : '0x…'}
              value={form.ssuId}
              disabled={objectsLoading}
              onChange={e => set('ssuId', e.target.value)}
            />
            {notFound.ssu && (
              <p className="form-hint" style={{ color: 'var(--warning)' }}>
                No SSU found for this wallet — enter a valid SSU object ID.
              </p>
            )}
          </div>
          <div className="form-group">
            <label className="form-label">Character Object ID</label>
            <input
              className="form-input"
              placeholder={objectsLoading ? 'Looking up…' : '0x…'}
              value={form.characterId}
              disabled={objectsLoading}
              onChange={e => set('characterId', e.target.value)}
            />
          </div>

          {error && <div className="toast toast-error">{error}</div>}
          <button
            className="btn btn-primary btn-full"
            disabled={busy || !account || objectsLoading}
            onClick={submit}
          >
            {busy ? 'Posting…' : '⚡ Post Job — Lock Payment'}
          </button>
        </div>
      </div>
    </div>
  );
}
