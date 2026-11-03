"use client";
import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Search, ArrowUpRight } from "lucide-react";
import { invoices, money, type Invoice } from "@/lib/data";
import { StatusBadge, EmptyState } from "./ui";
export function InvoiceTable() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const dialogId = useId();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All statuses");
  const filtered = invoices.filter(
    (i) =>
      `${i.client} ${i.id} ${i.project}`
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (status === "All statuses" || i.status === status),
  );
  function closeDialog() {
    dialogRef.current?.close();
    openerRef.current?.focus();
  }
  return (
    <>
      <div className="table-tools">
        <label className="search">
          <Search size={17} aria-hidden="true" />
          <input
            aria-label="Search invoices"
            placeholder="Search invoices or clients…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter invoice status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          {["All statuses", "Overdue", "Due soon", "Outstanding", "Paid"].map(
            (s) => (
              <option key={s}>{s}</option>
            ),
          )}
        </select>
      </div>
      {filtered.length ? (
        <div
          className="table-scroll"
          role="region"
          aria-label="Invoice table"
          tabIndex={0}
        >
          <table>
            <caption className="sr-only">Invoices and payment status</caption>
            <thead>
              <tr>
                <th scope="col">Invoice / Client</th>
                <th scope="col" className="project-cell">
                  Project
                </th>
                <th scope="col" className="amount">
                  Amount
                </th>
                <th scope="col" className="due-cell">
                  Due date
                </th>
                <th scope="col" className="status-cell">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((i) => (
                <tr key={i.id}>
                  <th scope="row">
                    <div className="client-cell">
                      <span
                        className={`client-avatar ${i.tone}`}
                        aria-hidden="true"
                      >
                        {i.initials}
                      </span>
                      <div>
                        <strong>{i.client}</strong>
                        <button
                          className="row-action"
                          aria-label={`View ${i.id}`}
                          aria-haspopup="dialog"
                          onClick={(event) => {
                            openerRef.current = event.currentTarget;
                            // Render the description before the native dialog announces it.
                            flushSync(() => setSelectedInvoice(i));
                            dialogRef.current?.showModal();
                            closeRef.current?.focus();
                          }}
                        >
                          {i.id} <ArrowUpRight size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </th>
                  <td className="project-cell">{i.project}</td>
                  <td className="amount">{money(i.amount)}</td>
                  <td
                    className={`due-cell ${i.status === "Overdue" ? "overdue-date" : ""}`}
                  >
                    {i.due}
                  </td>
                  <td className="status-cell">
                    <StatusBadge status={i.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          title="No invoices found"
          description="Try another client name or change your status filter."
        />
      )}
      <div className="table-footer">
        <span role="status" aria-live="polite" aria-atomic="true">
          Showing {filtered.length} of {invoices.length} invoices
        </span>
        <span>All amounts in GBP</span>
      </div>
      <dialog
        ref={dialogRef}
        className="invoice-dialog"
        aria-labelledby={`${dialogId}-title`}
        aria-describedby={`${dialogId}-description`}
        onClose={() => {
          // Native close events are queued: do not steal focus after the user
          // has already moved to another invoice or reopened the dialog.
          if (
            !dialogRef.current?.open &&
            document.activeElement === document.body
          ) {
            openerRef.current?.focus();
          }
        }}
        onCancel={(event) => {
          event.preventDefault();
          closeDialog();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          const targets = event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]',
          );
          const first = targets[0];
          const last = targets[targets.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
      >
        <h2 id={`${dialogId}-title`}>Invoice details</h2>
        <p id={`${dialogId}-description`}>
          {selectedInvoice &&
            `${selectedInvoice.id} · ${selectedInvoice.client} — ${selectedInvoice.project}. ${money(selectedInvoice.amount)}, due ${selectedInvoice.due}. Status: ${selectedInvoice.status}. Fictional invoice for demonstration only.`}
        </p>
        <button
          type="button"
          ref={closeRef}
          className="primary-button"
          onClick={closeDialog}
        >
          Close
        </button>
      </dialog>
    </>
  );
}
