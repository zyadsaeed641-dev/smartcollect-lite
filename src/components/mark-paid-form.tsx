"use client";
import { useWriteAccess, ReadOnlyNotice } from "./workspace-access";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import type { Invoice } from "@/lib/supabase/database";
import type { FormState } from "@/lib/auth/validation";
import { markInvoicePaid } from "@/lib/workspace/actions";
import { moneyMinor } from "@/lib/ledger";
function EditableMarkPaidForm({ invoice }: { invoice: Invoice }) {
  const [version] = useState(invoice.updated_at);
  const [state, action, pending] = useActionState(
    markInvoicePaid.bind(null, invoice.id, version),
    {} as FormState,
  );
  const feedback = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const paid = invoice.status === "paid";
  const wasPaid = useRef(paid);
  useEffect(() => {
    if (state.error || state.message || (paid && !wasPaid.current))
      feedback.current?.focus();
    wasPaid.current = paid;
  }, [state, paid]);
  return (
    <form action={action} className="mark-paid-form" aria-busy={pending}>
      {state.error && !paid && (
        <p ref={feedback} tabIndex={-1} className="form-error" role="alert">
          {state.error}
        </p>
      )}
      {(state.message || paid) && (
        <p ref={feedback} tabIndex={-1} className="form-message" role="status">
          {state.message ?? "Invoice is paid. Your balances are up to date."}
        </p>
      )}
      {!paid && invoice.status === "sent" && (
        <>
          <p id={`${id}-help`}>
            Record {moneyMinor(invoice.total_amount_minor, invoice.currency)} (
            {invoice.currency}) as fully paid. No payment will be processed.
          </p>
          <label className="paid-confirmation">
            <input
              type="checkbox"
              name="confirm_paid"
              value="yes"
              required
              disabled={pending}
              aria-describedby={`${id}-help`}
            />
            I confirm this invoice is fully paid
          </label>
          <button type="submit" className="primary-button" disabled={pending}>
            {pending ? "Saving…" : "Mark as Paid"}
          </button>
        </>
      )}
    </form>
  );
}

export function MarkPaidForm(props: React.ComponentProps<typeof EditableMarkPaidForm>) {
  const canWrite = useWriteAccess();
  return canWrite ? <EditableMarkPaidForm {...props} /> : <ReadOnlyNotice />;
}
