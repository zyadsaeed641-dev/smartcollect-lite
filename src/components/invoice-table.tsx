"use client";
import { useState } from "react";
import { Search, ArrowUpRight } from "lucide-react";
import { invoices, money } from "@/lib/data";
import { StatusBadge, EmptyState } from "./ui";
export function InvoiceTable() {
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
          <Search size={17} />
          <input
            aria-label="Search invoices"
            placeholder="Search invoices or clients…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd>⌕</kbd>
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
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Invoice / Client</th>
                <th>Project</th>
                <th>Amount</th>
                <th>Due date</th>
                <th>Status</th>
                <th>
                  <span className="sr-only">Details</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((i) => (
                <tr key={i.id}>
                  <td>
                    <div className="client-cell">
                      <span className={`client-avatar ${i.tone}`}>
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
                      onClick={() => {
                        const dialog = document.getElementById(
                          "invoice-detail",
                        ) as HTMLDialogElement;
                        dialog.querySelector("[data-detail]")!.textContent =
                          `${i.id} · ${i.client} — ${i.project}. ${money(i.amount)}, due ${i.due}. Status: ${i.status}. Fictional invoice for demonstration only.`;
                        dialog.showModal();
                      }}
                    >
                      <ArrowUpRight size={17} />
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
        <span>
          Showing {filtered.length} of {invoices.length} invoices
        </span>
        <span>All amounts in GBP</span>
      </div>
      <dialog id="invoice-detail" className="invoice-dialog">
        <h2>Invoice details</h2>
        <p data-detail />
        <form method="dialog">
          <button className="primary-button">Close</button>
        </form>
      </dialog>
    </>
  );
}
