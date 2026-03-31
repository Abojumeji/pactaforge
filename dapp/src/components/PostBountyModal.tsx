import { useState } from "react";
import {
  useCurrentAccount,
  useSignAndExecuteTransaction,
} from "@mysten/dapp-kit";
import { buildPostBountyTx } from "../lib/transactions";
import { DEFAULT_CHARACTER_ID, DEFAULT_SSU_ID } from "../constants";

// Demo target — Character 1002 (Target) on testnet open-marketplace deployment
const DEMO_TARGET_CHARACTER_ID =
  "0xacb116b92a6bd8d7fa0e2c6395449eb69d97b777f430e661a59bc73aea9bfd05";

interface Props {
  onClose: () => void;
  onSuccess: () => void;
}

const EXPIRY_OPTIONS = [
  { label: "24h", hours: 24 },
  { label: "3 days", hours: 72 },
  { label: "1 week", hours: 168 },
  { label: "2 weeks", hours: 336 },
];

export function PostBountyModal({ onClose, onSuccess }: Props) {
  const account = useCurrentAccount();
  const { mutateAsync: signAndExecute } = useSignAndExecuteTransaction();

  const [form, setForm] = useState({
    ssuId: DEFAULT_SSU_ID,
    characterId: DEFAULT_CHARACTER_ID,
    rewardSui: "",
    targetCharacterObjectId: DEMO_TARGET_CHARACTER_ID,
    description: "",
    expiryHours: 168,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function set(k: string, v: string | number) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function submit() {
    if (!account) return;
    if (
      !form.ssuId ||
      !form.characterId ||
      !form.rewardSui ||
      !form.targetCharacterObjectId
    ) {
      setError("All fields are required.");
      return;
    }
    const rewardSui = parseFloat(form.rewardSui);
    if (rewardSui <= 0) {
      setError("Reward must be > 0");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const expirySecs =
        Math.floor(Date.now() / 1000) + form.expiryHours * 3600;
      const tx = buildPostBountyTx({
        ssuObjectId: form.ssuId,
        characterObjectId: form.characterId,
        targetCharacterObjectId: form.targetCharacterObjectId,
        rewardSui,
        expirySecs,
      });
      await signAndExecute({ transaction: tx });
      onSuccess();
      onClose();
    } catch (e: any) {
      setError(e?.message ?? "Transaction failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">🎯 Post Bounty</h2>
          <button className="modal-close" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="modal-body">
          <div className="modal-note">
            Reward is locked on-chain immediately. Any hunter can accept — open
            marketplace.
          </div>

          <div className="form-group">
            <label className="form-label">Reward Amount (SUI)</label>
            <input
              className="form-input"
              type="number"
              min="0"
              step="0.1"
              placeholder="e.g. 25"
              value={form.rewardSui}
              onChange={(e) => set("rewardSui", e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Description</label>
            <textarea
              className="form-input"
              rows={3}
              placeholder="e.g. Griefed our mining op. 25 SUI for a confirmed kill."
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Target Character Object ID</label>
            <input
              className="form-input"
              value={form.targetCharacterObjectId}
              onChange={(e) => set("targetCharacterObjectId", e.target.value)}
            />
            <p className="form-hint">
              On-chain Character object ID of the target player
            </p>
          </div>

          <div className="form-group">
            <label className="form-label">Bounty Expires</label>
            <div className="expiry-pills">
              {EXPIRY_OPTIONS.map((o) => (
                <button
                  key={o.hours}
                  type="button"
                  className={`expiry-pill ${form.expiryHours === o.hours ? "active" : ""}`}
                  onClick={() => set("expiryHours", o.hours)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divider" />
          <div className="modal-section-title">Your Identity Objects</div>

          <div className="form-group">
            <label className="form-label">SSU Object ID</label>
            <input
              className="form-input"
              value={form.ssuId}
              onChange={(e) => set("ssuId", e.target.value)}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Character Object ID</label>
            <input
              className="form-input"
              value={form.characterId}
              onChange={(e) => set("characterId", e.target.value)}
            />
          </div>

          {error && <div className="toast toast-error">{error}</div>}
          <button
            className="btn btn-primary btn-full"
            disabled={busy || !account}
            onClick={submit}
          >
            {busy ? "Posting…" : "🎯 Post Bounty — Lock Reward"}
          </button>
        </div>
      </div>
    </div>
  );
}
