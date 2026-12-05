"use client";
import {
  useActionState,
  useEffect,
  useRef,
  useId,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import type { Client, Invoice } from "@/lib/supabase/database";
import type { FormState } from "@/lib/auth/validation";
import {
  amountInput,
  currencies,
  lifecycleStatuses,
  parseAmount,
  todayUTC,
} from "@/lib/ledger";
import { visibleClientReference } from "@/lib/csv-import";
import { createClientRecord, saveInvoice } from "@/lib/workspace/actions";
const subscribeToHydration = () => () => {};
export function ManagementForm({
  kind,
  clients = [],
  invoice,
  defaultCurrency = "GBP",
  suggestedNumber = "",
  creationRequestId,
}: {
  kind: "client" | "invoice";
  clients?: Client[];
  invoice?: Invoice;
  defaultCurrency?: string;
  suggestedNumber?: string;
  creationRequestId?: string;
}) {
  const ready = useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false,
  );
  const [requestId] = useState(creationRequestId);
  const [originalSuggestion] = useState(suggestedNumber);
  const action =
    kind === "client"
      ? createClientRecord
      : saveInvoice.bind(
          null,
          invoice?.id ?? null,
          invoice?.updated_at ?? null,
        );
  // Controlled values survive React's automatic form reset on handled errors.
  const [values, setValues] = useState<Record<string, string>>({
    name: "",
    billing_email: "",
    external_reference: "",
    invoice_number: invoice?.invoice_number ?? suggestedNumber,
    client_mode: clients.some((c) => !c.archived_at) ? "existing" : "new",
    new_client_name: "",
    new_client_billing_email: "",
    new_client_external_reference: "",
    client_id: invoice?.client_id ?? "",
    amount: invoice
      ? amountInput(invoice.total_amount_minor, invoice.currency)
      : "",
    currency:
      invoice?.currency ??
      (currencies.includes(defaultCurrency) ? defaultCurrency : "GBP"),
    issued_on: invoice?.issued_on ?? todayUTC(),
    due_on: invoice?.due_on ?? "",
    status: invoice?.status ?? "draft",
    description: invoice?.description ?? "",
  });
  const [clientQuery, setClientQuery] = useState("");
  const eligible = clients.filter(
    (c) => !c.archived_at || c.id === invoice?.client_id,
  );
  const matches = eligible.filter((c) =>
    `${c.name} ${c.billing_email ?? ""} ${c.external_reference ?? ""}`
      .toLowerCase()
      .includes(clientQuery.toLowerCase()),
  );
  const options = eligible.filter(
    (c) => matches.includes(c) || c.id === values.client_id,
  );
  const newClient =
    kind === "invoice" && !invoice && values.client_mode === "new";
  const change =
    (name: string) =>
    (
      event: React.ChangeEvent<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >,
    ) => {
      const value = event.target.value;
      setValues((v) => ({ ...v, [name]: value }));
    };
  const [state, formAction, pending] = useActionState(action, {} as FormState);
  const feedback = useRef<HTMLDivElement>(null);
  const prefix = useId();
  const fieldIssues: Partial<Record<string, string>> =
    kind === "invoice" && state.error ? {
      amount: parseAmount(values.amount, values.currency) === null
        ? "Enter a positive amount using this currency’s decimal places." : undefined,
      due_on: values.issued_on && values.due_on && values.due_on < values.issued_on
        ? "The due date cannot be earlier than the issue date." : undefined,
    } : {};
  useEffect(() => {
    if (state.error || state.message) feedback.current?.focus();
  }, [state]);
  const field = (
    name: string,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <div className="form-field">
      <label htmlFor={`${prefix}-${name}`}>{label}</label>
      <input
        id={`${prefix}-${name}`}
        name={name}
        {...props}
        aria-invalid={fieldIssues[name] ? true : props["aria-invalid"]}
        aria-describedby={[props["aria-describedby"], fieldIssues[name] && `${prefix}-${name}-error`].filter(Boolean).join(" ") || undefined}
        value={
          name === "invoice_number" && state.savedInvoiceNumber
            ? state.savedInvoiceNumber
            : values[name]
        }
        onChange={change(name)}
      />
      {fieldIssues[name] && <p id={`${prefix}-${name}-error`} className="form-error">{fieldIssues[name]}</p>}
    </div>
  );
  return (
    <form
      action={formAction}
      className="management-form"
      aria-busy={pending || !ready}
      onReset={(event) => event.preventDefault()}
    >
      {kind === "invoice" && !invoice && (
        <>
          <input
            type="hidden"
            name="creation_request_id"
            value={requestId ?? ""}
          />
          <input
            type="hidden"
            name="auto_number"
            value={String(values.invoice_number === originalSuggestion)}
          />
          <input type="hidden" name="client_mode" value={values.client_mode} />
        </>
      )}
      <fieldset disabled={!ready || pending || !!state.message}>
        <legend className="sr-only">
          {kind === "client" ? "Client information" : "Invoice information"}
        </legend>
        {kind === "client" ? (
          <>
            {field("name", "Client name", {
              required: true,
              maxLength: 200,
              autoComplete: "organization",
            })}
            {field("billing_email", "Billing email (optional)", {
              type: "email",
              maxLength: 320,
              autoComplete: "email",
            })}
            {field("external_reference", "Client reference (optional)", {
              maxLength: 200,
              "aria-describedby": `${prefix}-reference-help`,
            })}
            <p id={`${prefix}-reference-help`}>
              Use a unique internal reference if you have one. Clients with the
              same name remain separate records.
            </p>
          </>
        ) : (
          <>
            {field("invoice_number", "Invoice number", {
              required: true,
              maxLength: 100,
            })}
            {!invoice && (
              <div
                className="client-mode"
                role="group"
                aria-label="Client source"
              >
                <button
                  type="button"
                  className="logout-button"
                  aria-pressed={!newClient}
                  onClick={() =>
                    setValues((v) => ({ ...v, client_mode: "existing" }))
                  }
                >
                  Use existing client
                </button>
                <button
                  type="button"
                  className="logout-button"
                  aria-pressed={newClient}
                  onClick={() =>
                    setValues((v) => ({ ...v, client_mode: "new" }))
                  }
                >
                  Create a new client
                </button>
              </div>
            )}
            {newClient ? (
              <div className="inline-client">
                <h3>New client details</h3>
                {field("new_client_name", "Client name", {
                  required: true,
                  maxLength: 200,
                  autoComplete: "organization",
                })}
                {field("new_client_billing_email", "Billing email (optional)", {
                  type: "email",
                  maxLength: 320,
                  autoComplete: "email",
                })}
                {field(
                  "new_client_external_reference",
                  "Client reference (optional)",
                  { maxLength: 200 },
                )}
                <p>
                  The client and invoice will be saved together when you create
                  this invoice.
                </p>
              </div>
            ) : (
              <>
                <div className="form-field">
                  <label htmlFor={`${prefix}-search-clients`}>
                    Search clients
                  </label>
                  <input
                    id={`${prefix}-search-clients`}
                    type="search"
                    value={clientQuery}
                    onChange={(event) => setClientQuery(event.target.value)}
                    placeholder="Name, email, or reference"
                    aria-describedby={`${prefix}-client-results`}
                  />
                </div>
                <p id={`${prefix}-client-results`} role="status">
                  {matches.length}{" "}
                  {matches.length === 1 ? "client matches" : "clients match"}
                  {values.client_id &&
                  !matches.some((c) => c.id === values.client_id)
                    ? ". Your selected client is retained."
                    : "."}
                </p>
                <div className="form-field">
                  <label htmlFor={`${prefix}-client`}>Client</label>
                  <select
                    id={`${prefix}-client`}
                    name="client_id"
                    value={values.client_id}
                    onChange={change("client_id")}
                    required
                  >
                    <option value="" disabled>
                      Choose a client
                    </option>
                    {options.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {visibleClientReference(c.external_reference)
                          ? ` · ${c.external_reference}`
                          : ` · ${c.id.slice(0, 8)}`}
                        {c.archived_at ? " (archived)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
                {!eligible.length && (
                  <p>
                    No clients yet. Choose “Create a new client” to add one
                    here.
                  </p>
                )}
              </>
            )}
            <div className="form-row">
              {field("amount", "Amount", {
                required: true,
                inputMode: "decimal",
                maxLength: 40,
                "aria-describedby": `${prefix}-amount-help`,
              })}
              <div className="form-field">
                <label htmlFor={`${prefix}-currency`}>Currency</label>
                <select
                  id={`${prefix}-currency`}
                  name="currency"
                  value={values.currency}
                  onChange={change("currency")}
                  required
                >
                  {[
                    ...new Set([
                      ...currencies,
                      ...(invoice ? [invoice.currency] : []),
                    ]),
                  ]
                    .sort()
                    .map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                </select>
              </div>
            </div>
            <p id={`${prefix}-amount-help`}>
              Enter a positive amount using the currency’s precision: GBP 10.50,
              JPY 10, or KWD 10.500. Currencies are never combined or converted.
            </p>
            <div className="form-row">
              {field("issued_on", "Issue date", {
                type: "date",
                required: true,
              })}
              {field("due_on", "Due date", {
                type: "date",
                required: true,
              })}
            </div>
            <div className="form-field">
              <label htmlFor={`${prefix}-status`}>Invoice status</label>
              <select
                id={`${prefix}-status`}
                name="status"
                value={values.status}
                onChange={change("status")}
                required
              >
                {lifecycleStatuses.map((s) => (
                  <option key={s} value={s}>
                    {s[0].toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </select>
            </div>
            {(values.status === "draft" || values.status === "void") && (
              <p>{values.status === "void" ? "Void invoices don’t count toward the outstanding balance. Changing an eligible invoice to void clears its recorded paid amount." : "Draft invoices don’t count toward the outstanding balance."}</p>
            )}
            {values.status === "paid" && <p>Records the full amount as paid. This does not process a payment.</p>}
            {invoice?.status === "paid" && values.status !== "paid" && values.status !== "void" && (
              <p>Changing an eligible paid invoice to another status clears its recorded paid amount.</p>
            )}
            <details className="management-details" open={Boolean(invoice?.description) || undefined}>
              <summary>More details</summary>
              <div className="form-field">
                <label htmlFor={`${prefix}-description`}>Description (optional)</label>
                <textarea
                  id={`${prefix}-description`}
                  name="description"
                  maxLength={10000}
                  rows={3}
                  value={values.description}
                  onChange={change("description")}
                />
              </div>
            </details>
          </>
        )}
      </fieldset>
      {state.error && (
        <div ref={feedback} role="alert" tabIndex={-1} className="form-error">
          {state.error}
        </div>
      )}
      {state.message && (
        <div
          ref={feedback}
          role="status"
          tabIndex={-1}
          className="form-message"
        >
          {state.message}
        </div>
      )}
      <div className="form-actions">
        <button
          className="primary-button"
          disabled={!ready || pending || !!state.message}
        >
          {pending
            ? "Saving…"
            : kind === "client"
              ? "Create client"
              : invoice
                ? "Save invoice"
                : "Create invoice"}
        </button>
        <Link
          className="auth-link"
          href={kind === "client" ? "/clients" : "/invoices"}
        >
          {state.message ? "Back to list" : "Cancel"}
        </Link>
      </div>
      <span role="status" className="sr-only">
        {!ready ? "Loading form…" : pending ? "Saving your changes." : ""}
      </span>
    </form>
  );
}
