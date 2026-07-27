import { FormEvent, useState } from "react";
import type {
  CreateInvoiceInput,
  Invoice,
  UpdateInvoiceInput,
} from "@aurabooks/shared";

interface Props {
  mode: "create" | "edit";
  initial?: Invoice;
  onClose: () => void;
  onSave: (input: CreateInvoiceInput | UpdateInvoiceInput) => Promise<void>;
}

export function InvoiceFormModal({ mode, initial, onClose, onSave }: Props) {
  const [customerName, setCustomerName] = useState(initial?.customerName ?? "");
  const [amount, setAmount] = useState(
    initial ? (initial.amountCents / 100).toFixed(2) : "",
  );
  const [currency, setCurrency] = useState(initial?.currency ?? "USD");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const amountCents = Math.round(Number(amount) * 100);
    if (!Number.isFinite(amountCents) || amountCents <= 0) {
      setError("Enter a valid amount");
      return;
    }

    setSaving(true);
    try {
      await onSave({
        customerName: customerName.trim(),
        amountCents,
        currency: currency.trim().toUpperCase(),
        notes: notes.trim() || undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="invoice-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="invoice-modal-title">
          {mode === "create" ? "New invoice" : `Edit ${initial?.number}`}
        </h2>
        {error && <div className="error-banner">{error}</div>}
        <form className="form-grid" onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="customer">Customer</label>
            <input
              id="customer"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div className="field">
            <label htmlFor="amount">Amount</label>
            <input
              id="amount"
              inputMode="decimal"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="currency">Currency</label>
            <input
              id="currency"
              value={currency}
              maxLength={3}
              onChange={(e) => setCurrency(e.target.value.toUpperCase())}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="notes">Notes</label>
            <textarea
              id="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <div className="form-actions">
            <button className="btn ghost" type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="btn" type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
