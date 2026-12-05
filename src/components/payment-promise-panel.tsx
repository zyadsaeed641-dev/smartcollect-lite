"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Copy, Mail } from "lucide-react";
import type { Client, Invoice } from "@/lib/supabase/database";
import { moneyMinor, outstandingMinor } from "@/lib/ledger";
import { EmptyState } from "./ui";
import { reminderDate, emailDraft, messageError } from "@/lib/follow-ups";
import { promiseWatchlist, promiseDateLabel, promiseDraft, promiseEligible, promiseStatus, storedPromises, keepPromise, clearPromise, validatePromise, validPromiseDate, type PaymentPromise, type PromiseView } from "@/lib/payment-promises";

const STORAGE_ERROR = "We couldn’t read your saved payment promises in this browser. Try again after reloading.";
const SAVE_ERROR = "We couldn’t save this promise in this browser. Nothing was recorded. Try again.";

// Promises on this branch are sample data kept in this browser, scoped to the
// signed-in user and company — the same shape as pending-reminder recovery.
export function PaymentPromisePanel({ invoices, clients, companyName, recoveryScope, now }: {
  invoices: Invoice[]; clients: Client[]; companyName: string; recoveryScope: string; now: string;
}) {
  const asOf = now.slice(0, 10);
  const [promises, setPromises] = useState<PaymentPromise[]>([]);
  const [storageError, setStorageError] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [openFormId, setOpenFormId] = useState<string | null>(null);
  const [invoiceId, setInvoiceId] = useState("");
  const [date, setDate] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const formId = useId();

  useEffect(() => {
    let active = true;
    function read() {
      try {
        setPromises(storedPromises(localStorage, recoveryScope));
        setStorageError(false);
      } catch {
        setStorageError(true);
      }
      setLoaded(true);
    }
    queueMicrotask(() => { if (active) read(); });
    window.addEventListener("storage", read);
    return () => { active = false; window.removeEventListener("storage", read); };
  }, [recoveryScope]);

  const watchlist = useMemo(() => {
    const due = promiseWatchlist(invoices, promises, asOf);
    const upcoming = promises.flatMap((promise): PromiseView[] => {
      const invoice = invoices.find((row) => row.id === promise.invoiceId);
      return invoice && promiseEligible(invoice, asOf) && promiseStatus(promise, asOf) === "Upcoming"
        ? [{ promise, invoice, status: "Upcoming" }] : [];
    });
    return [...due, ...upcoming];
  }, [invoices, promises, asOf]);

  const options = invoices.filter((invoice) => promiseEligible(invoice, asOf) &&
    !promises.some((promise) => promise.invoiceId === invoice.id));

  function save(promise: PaymentPromise) {
    keepPromise(localStorage, recoveryScope, promise);
    setPromises(storedPromises(localStorage, recoveryScope));
    setError("");
  }

  function record(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    const invoice = options.find((row) => row.id === invoiceId);
    if (!invoice || !validPromiseDate(date, invoice.issued_on, asOf)) {
      setError("Choose an eligible invoice and a valid date today or later.");
      return;
    }
    try {
      if (storedPromises(localStorage, recoveryScope).some((row) => row.invoiceId === invoice.id)) {
        setError("This invoice already has a promise. Update the existing one below.");
        return;
      }
      save({ id: crypto.randomUUID(), invoiceId: invoice.id, promisedOn: date, note: "", recordedAt: new Date().toISOString() });
      setInvoiceId(""); setDate(""); setNotice("Payment promise saved.");
    } catch { setError(SAVE_ERROR); }
  }

  if (!loaded) return null;
  return (
    <section className="panel follow-up-workspace" aria-labelledby="promise-watchlist-heading">
      <h2 id="promise-watchlist-heading">Payment promises</h2>
      <p>Track promises for unpaid invoices that are due or overdue. Saved in this browser only; nothing is sent automatically.</p>
      {storageError ? <p role="alert" className="form-error">{STORAGE_ERROR}</p> : <>
        {options.length > 0 && <details className="management-details">
          <summary>Record a payment promise</summary>
          <form className="promise-draft" onSubmit={record}>
            <div className="form-field">
              <label htmlFor={formId + "-invoice"}>Invoice</label>
              <select id={formId + "-invoice"} value={invoiceId} onChange={(event) => setInvoiceId(event.target.value)} required>
                <option value="">Choose an invoice</option>
                {options.map((invoice) => <option key={invoice.id} value={invoice.id}>
                  {invoice.invoice_number} · {clients.find((row) => row.id === invoice.client_id)?.name ?? "Unnamed client"}
                </option>)}
              </select>
            </div>
            <div className="form-field">
              <label htmlFor={formId + "-date"}>Promised payment date</label>
              <input id={formId + "-date"} type="date" min={asOf} value={date} onChange={(event) => setDate(event.target.value)} required />
            </div>
            <button type="submit" className="primary-button">Save promise</button>
          </form>
        </details>}
        {error && <p role="alert" className="form-error">{error}</p>}
        {notice && <p role="status" className="form-message">{notice}</p>}
        {!watchlist.length ? <EmptyState headingLevel={3} title="No payment promises yet"
          description="Record a date after a client tells you when they expect to pay." /> :
          <div className="overdue-list follow-up-queue">
            {watchlist.map((view) => <PromiseCard key={view.promise.id} view={view}
              client={clients.find((row) => row.id === view.invoice.client_id)} companyName={companyName}
              asOf={asOf} openForm={openFormId === view.promise.id}
              onToggleForm={() => setOpenFormId((current) => current === view.promise.id ? null : view.promise.id)}
              onSaved={(promise) => {
                try { save(promise); setOpenFormId(null); setNotice("Payment promise updated."); }
                catch { setError(SAVE_ERROR); }
              }}
              onCleared={() => {
                try {
                  clearPromise(localStorage, recoveryScope, view.promise.id);
                  setPromises(storedPromises(localStorage, recoveryScope));
                  setOpenFormId(null); setError(""); setNotice("Payment promise removed.");
                } catch { setError(SAVE_ERROR); }
              }}
            />)}
          </div>}
      </>}
    </section>
  );
}

function PromiseCard({ view, client, companyName, asOf, openForm, onToggleForm, onSaved, onCleared }: {
  view: PromiseView;
  client: Client | undefined;
  companyName: string;
  asOf: string;
  openForm: boolean;
  onToggleForm: () => void;
  onSaved: (promise: PaymentPromise) => void;
  onCleared: () => void;
}) {
  const { promise, invoice } = view;
  const missed = view.status === "Missed";
  return (
    <article className="follow-up-card" aria-label={`${invoice.invoice_number} — promise ${view.status.toLowerCase()}`}>
      <div>
        <h3>{client?.name ?? "Unavailable client"}</h3>
        <p className="follow-up-number">{invoice.invoice_number}</p>
        <p>Due {reminderDate(invoice.due_on)}</p>
        <p className="follow-up-last">
          <span className={missed ? "follow-up-overdue" : ""}>
            {`${promiseStatus(promise, asOf)} · ${promiseDateLabel(promise.promisedOn, asOf)}`}
          </span>
          {promise.note ? ` — ${promise.note}` : ""}
        </p>
      </div>
      <div className="follow-up-card-action">
        <strong>{moneyMinor(outstandingMinor(invoice), invoice.currency)} <span>{invoice.currency}</span></strong>
        <button type="button" className="logout-button" aria-expanded={openForm} onClick={onToggleForm}>
          {openForm ? "Hide promise details" : view.status === "Upcoming" ? "Manage promise" : "Draft follow-up reminder"}
        </button>
      </div>
      {openForm && <PromiseDraftSection invoice={invoice} client={client?.name ?? "Client"} companyName={companyName} promise={promise} billingEmail={client?.billing_email} asOf={asOf} onSaved={onSaved} onCleared={onCleared} />}
    </article>
  );
}

function PromiseDraftSection({ invoice, client, companyName, promise, billingEmail, asOf, onSaved, onCleared }: {
  invoice: Invoice; client: string; companyName: string; promise: PaymentPromise;
  billingEmail: string | null | undefined; asOf: string;
  onSaved: (promise: PaymentPromise) => void;
  onCleared: () => void;
}) {
  const id = useId();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [date, setDate] = useState(promise.promisedOn);
  const [note, setNote] = useState(promise.note);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const draft = promiseDraft(invoice, client, companyName, promise, asOf);
  const invalid = messageError(subject, body);
  const email = emailDraft(billingEmail, subject, body);

  function applyDraft() {
    if (!draft) { setError("This invoice no longer owes money, so no promise draft is available."); return; }
    setSubject(draft.subject); setBody(draft.body); setError(""); setMessage("Draft ready. Review it, then send it yourself.");
  }

  function savePromise() {
    if (!validPromiseDate(date, invoice.issued_on, asOf)) { setError("Choose a valid date today or later."); return; }
    const next = validatePromise({
      id: promise.id, invoiceId: invoice.id, promisedOn: date,
      note: note.trim(), recordedAt: promise.recordedAt,
    });
    if (!next) { setError(SAVE_ERROR); return; }
    onSaved(next);
  }

  return (
    <div className="promise-draft">
      <h3>Promise details</h3>
      <div className="form-field">
        <label htmlFor={`${id}-date`}>Promised payment date</label>
        <input id={`${id}-date`} type="date" value={date} min={asOf} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div className="form-field">
        <label htmlFor={`${id}-note`}>Note (optional; avoid personal details)</label>
        <input id={`${id}-note`} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="workspace-actions reminder-copy-actions">
        <button type="button" className="logout-button" onClick={savePromise}>Update promise</button>
        <button type="button" className="logout-button" onClick={onCleared}>Remove promise</button>
      </div>
      <h3>Follow-up draft</h3>
      {draft ? !subject ? <>
        <p className="reminder-helper">A polite draft for the missed or due-today promise. Preparing it does not send anything.</p>
        <button type="button" className="primary-button" onClick={applyDraft}>Prepare draft</button>
      </> : <>
        <div className="form-field">
          <label htmlFor={`${id}-subject`}>Subject <span className="reminder-limit">200 characters maximum</span></label>
          <input id={`${id}-subject`} value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} />
        </div>
        <div className="form-field">
          <label htmlFor={`${id}-body`}>Message <span className="reminder-limit">10,000 characters maximum</span></label>
          <textarea id={`${id}-body`} rows={11} value={body} maxLength={10000} onChange={(e) => setBody(e.target.value)} />
        </div>
        {invalid && <p className="csv-warning">{invalid}</p>}
        <div className="workspace-actions reminder-copy-actions">
          <button type="button" className="primary-button" disabled={!!invalid} onClick={() => void navigator.clipboard.writeText(body).catch(() => setError("Copy unavailable. Select the message and press Ctrl+C (⌘+C on Mac)."))}>
            <Copy size={16} aria-hidden="true" /> Copy message
          </button>
          <button type="button" className="logout-button" disabled={!subject} onClick={() => void navigator.clipboard.writeText(subject).catch(() => setError("Copy unavailable. Select the subject and press Ctrl+C (⌘+C on Mac)."))}>Copy subject</button>
          {email.href && !invalid && <a className="logout-button" href={email.href}><Mail size={16} aria-hidden="true" /> Open email draft</a>}
        </div>
        <p className="reminder-helper">{email.reason}</p>
      </> : <p className="reminder-helper">Follow-up drafts are available when the promise is due or missed.</p>}
      {error && <p role="alert" className="form-error">{error}</p>}
      {message && <p role="status" className="form-message">{message}</p>}
    </div>
  );
}
