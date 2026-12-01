"use client";
import { useActionState, useState } from "react";
import { recordPayment, type PaymentState } from "@/lib/workspace/payment-actions";


export function RecordPaymentForm({ id, version, currency, issued, today }: {
  id: string; version: string; currency: string; issued: string; today: string;
}) {
  const key = `smartcollect:pending-payment:${id}`;
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [state, action, pending] = useActionState(async (_previous: PaymentState, form: FormData) => {
    const fingerprint = amount.trim() + "|" + date;
    let request = { id: crypto.randomUUID(), version, fingerprint };
    try {
      const existing = sessionStorage.getItem(key);
      if (existing) {
        const saved = JSON.parse(existing);
        if (saved.fingerprint !== fingerprint) {
          return { error: "A payment is awaiting confirmation in this tab. Retry the same amount and date to check it first." };
        }
        request = saved;
      } else sessionStorage.setItem(key, JSON.stringify(request));
    } catch {
      return { error: "Enable session storage so an interrupted payment can be retried safely." };
    }

    form.set("request", request.id);
    let result: PaymentState;
    try {
      result = await recordPayment(id, request.version, _previous, form);
    } catch {
      return { error: "The connection was interrupted. Retry with the same amount and date to check the record." };
    }
    if (result.complete) {
      try { sessionStorage.removeItem(key); } catch { /* Replaying a saved request cannot duplicate it. */ }
    }
    if (result.message) setAmount("");
    return result;
  }, {});
  return <form action={action} className="panel collection-panel payment-form">
    <h2>Record a payment</h2>
    <label>Amount ({currency})<input name="amount" inputMode="decimal" required maxLength={21}
      value={amount} onChange={event => setAmount(event.target.value)} disabled={pending} /></label>
    <label>Payment date<input name="date" type="date" min={issued} max={today} required
      value={date} onChange={event => setDate(event.target.value)} disabled={pending} /></label>
    <button className="primary-button" disabled={pending}>{pending ? "Recording…" : "Record payment"}</button>
    {state.error && <p className="form-error" role="alert">{state.error}</p>}
    {state.message && <p className="form-message" role="status">{state.message}</p>}
  </form>;
}
