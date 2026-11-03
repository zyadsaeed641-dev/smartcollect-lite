"use client";
import { useId, useRef, useState } from "react";
import { Search, ArrowUpRight } from "lucide-react";
import { invoices, money } from "@/lib/data";
import { StatusBadge, EmptyState } from "./ui";
export function InvoiceTable() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const detailRef = useRef<HTMLParagraphElement>(null);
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
          aria-label="Invoices, scroll horizontally for more columns"
          tabIndex={0}
        >
          <table>
            <caption className="sr-only">Invoices and payment status</caption>
            <thead>
              <tr>
                <th scope="col">Invoice / Client</th>
                <th scope="col">Project</th>
                <th scope="col">Amount</th>
                <th scope="col">Due date</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Details</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((i) => (
                <tr key={i.id}>
                  <td>
                    <div className="client-cell">
                      <span
                        className={`client-avatar ${i.tone}`}
                        aria-hidden="true"
                      >
                        {i.initials}
                      </span>
                      <div>
                        <strong>{i.client}</strong>
                        <span>{i.id}</span>
                      </div>
                    </div>
                  </td>
                  <td className="project-cell">{i.project}</td>
                  <td className="amount">{money(i.amount)}</td>
                  <td className={i.status === "Overdue" ? "overdue-date" : ""}>
                    {i.due}
                  </td>
                  <td>
                    <StatusBadge status={i.status} />
                  </td>
                  <td>
                    <button
                      className="row-action"
                      aria-label={`View ${i.id}`}
                      aria-haspopup="dialog"
                      onClick={() => {
                        if (!dialogRef.current || !detailRef.current) return;
                        detailRef.current.textContent = `${i.id} · ${i.client} — ${i.project}. ${money(i.amount)}, due ${i.due}. Status: ${i.status}. Fictional invoice for demonstration only.`;
                        dialogRef.current.showModal();
                      }}
                    >
                      <ArrowUpRight size={17} aria-hidden="true" />
                    </button>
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
      >
        <h2 id={`${dialogId}-title`}>Invoice details</h2>
        <p id={`${dialogId}-description`} ref={detailRef} />
        <form method="dialog">
          <button className="primary-button">Close</button>
        </form>
      </dialog>
    </>
  );
}
