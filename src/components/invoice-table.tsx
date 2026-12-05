"use client";
import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Search, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { Invoice, Client } from "@/lib/supabase/database";
import { moneyMinor, collectionStatus, initials } from "@/lib/ledger";
import { MarkPaidForm } from "./mark-paid-form";
import { StatusBadge, EmptyState } from "./ui";
export function InvoiceTable({
  items,
  clients,
  asOf,
  preview = false,
}: {
  items: Invoice[];
  clients: Client[];
  asOf: string;
  preview?: boolean;
}) {
  const clientNames = new Map(clients.map((client) => [client.id, client.name]));
  const invoices = items.map((i) => ({
    ...i,
    client: clientNames.get(i.client_id) ?? "Unavailable client",
    collection: collectionStatus(i, asOf),
  }));
  const searchRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedInvoice = invoices.find((i) => i.id === selectedId) ?? null;
  const dialogId = useId();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All statuses");
  const [order, setOrder] = useState("Newest first");
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const filtered = invoices
    .filter(
      (i) =>
        `${i.client} ${i.invoice_number} ${i.description}`
          .toLowerCase()
          .includes(query.toLowerCase()) &&
        (status === "All statuses" ||
          i.collection === status ||
          i.status === status.toLowerCase()),
    )
    .sort((a, b) => {
      const compare =
        order === "Due date: soonest"
          ? a.due_on.localeCompare(b.due_on)
          : order === "Oldest first"
            ? a.created_at.localeCompare(b.created_at)
            : b.created_at.localeCompare(a.created_at);
      return compare || a.id.localeCompare(b.id);
    });
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visible = preview
    ? filtered
    : filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const first = filtered.length ? (currentPage - 1) * pageSize + 1 : 0;
  const last = filtered.length ? first + visible.length - 1 : 0;
  function closeDialog() {
    dialogRef.current?.close();
    setSelectedId(null);
    if (openerRef.current?.isConnected) openerRef.current.focus();
    else searchRef.current?.focus();
  }
  return (
    <>
      {!preview && <div className="table-tools">
        <label className="search">
          <Search size={17} aria-hidden="true" />
          <input
            ref={searchRef}
            aria-label="Search invoices"
            placeholder="Search invoices or clients…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <select
          aria-label="Filter invoice status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          {[
            "All statuses",
            "Draft",
            "Sent",
            "Overdue",
            "Due soon",
            "Outstanding",
            "Paid",
            "Void",
          ].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="Sort invoices"
          value={order}
          onChange={(e) => {
            setOrder(e.target.value);
            setPage(1);
          }}
        >
          <option>Newest first</option>
          <option>Oldest first</option>
          <option>Due date: soonest</option>
        </select>
      </div>}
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
                  Description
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
              {visible.map((i) => (
                <tr key={i.id}>
                  <th scope="row">
                    <div className="client-cell">
                      <span
                        className={`client-avatar ${"green"}`}
                        aria-hidden="true"
                      >
                        {initials(i.client)}
                      </span>
                      <div>
                        <strong>{i.client}</strong>
                        <button
                          className="row-action"
                          aria-label={`View ${i.invoice_number}`}
                          aria-haspopup="dialog"
                          onClick={(event) => {
                            openerRef.current = event.currentTarget;
                            // Render the description before the native dialog announces it.
                            flushSync(() => setSelectedId(i.id));
                            dialogRef.current?.showModal();
                            closeRef.current?.focus();
                          }}
                        >
                          {i.invoice_number}{" "}
                          <ArrowUpRight size={14} aria-hidden="true" />
                        </button>
                        <small className="invoice-due-mobile">Due {i.due_on}</small>
                      </div>
                    </div>
                  </th>
                  <td className="project-cell">{i.description || "—"}</td>
                  <td className="amount">
                    {moneyMinor(i.total_amount_minor, i.currency)}
                    <small className="currency-code">{i.currency}</small>
                  </td>
                  <td
                    className={`due-cell ${i.collection === "Overdue" ? "overdue-date" : ""}`}
                  >
                    {i.due_on}
                  </td>
                  <td className="status-cell">
                    <StatusBadge status={i.collection} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
        <EmptyState
          title={items.length ? "No invoices found" : "No invoices yet"}
          description={
            items.length
              ? "Try another client name or change your status filter."
              : "Create your first invoice to start tracking your company’s balances."
          }
        />
          {!items.length && !preview && (
            <div className="empty-state-actions">
              <Link className="primary-button" href="/invoices/new">Create first invoice</Link>
              <Link className="logout-button" href="/invoices/import">Import an invoice CSV</Link>
            </div>
          )}
        </>
      )}
      <div className="table-footer">
        <span role="status" aria-live="polite" aria-atomic="true">
          {preview
            ? `Showing ${visible.length} recent invoices`
            : filtered.length === 0
              ? `Showing 0 of ${invoices.length} invoices`
              : `Showing ${first}–${last} of ${filtered.length} matching invoices (${invoices.length} total)`}
        </span>
        <span>Amounts shown in each invoice’s currency</span>
      </div>
      {!preview && filtered.length > pageSize && (
        <nav className="listing-pagination" aria-label="Invoice pages">
          <button
            type="button"
            className="logout-button"
            disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}
          >
            Previous
          </button>
          <span aria-live="polite" aria-atomic="true">
            Page {currentPage} of {totalPages}
          </span>
          <button
            type="button"
            className="logout-button"
            disabled={currentPage === totalPages}
            onClick={() => setPage(currentPage + 1)}
          >
            Next
          </button>
        </nav>
      )}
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
            if (openerRef.current?.isConnected) openerRef.current.focus();
            else searchRef.current?.focus();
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
            `${selectedInvoice.invoice_number} · ${selectedInvoice.client} — ${selectedInvoice.description}. ${moneyMinor(selectedInvoice.total_amount_minor, selectedInvoice.currency)} (${selectedInvoice.currency}), issued ${selectedInvoice.issued_on}, due ${selectedInvoice.due_on}. Invoice status: ${selectedInvoice.status}. Collection status: ${selectedInvoice.collection}.`}
        </p>
        {selectedInvoice &&
          ["sent", "paid"].includes(selectedInvoice.status) && (
            <MarkPaidForm key={selectedInvoice.id} invoice={selectedInvoice} />
          )}
        {selectedInvoice && ["sent", "paid"].includes(selectedInvoice.status) && (
          <Link className="auth-link dialog-edit" href={`/invoices/${selectedInvoice.id}/payments`}>Payments and history</Link>
        )}
        {selectedInvoice?.collection === "Overdue" && (
          <Link className="auth-link dialog-edit" href={`/follow-ups#reminder-${selectedInvoice.id}`}>
            Prepare payment reminder
          </Link>
        )}
        {selectedInvoice && (
          <Link
            className="auth-link dialog-edit"
            href={`/invoices/${selectedInvoice.id}/edit`}
          >
            Edit invoice
          </Link>
        )}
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
