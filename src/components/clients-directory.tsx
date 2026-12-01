"use client";
import Link from "next/link";
import { visibleClientReference } from "@/lib/csv-import";
import { useState } from "react";
import { invoiceCount, initials, moneyMinor } from "@/lib/ledger";
import type { clientBalances } from "@/lib/ledger";

type ClientSummary = ReturnType<typeof clientBalances>[number];

export function ClientsDirectory({ clients, selectedClient }: { clients: ClientSummary[]; selectedClient?: string }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All clients");
  const [order, setOrder] = useState("Name A–Z");
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const search = query.trim().toLocaleLowerCase();
  const filtered = clients.filter((client) => {
    const visibleReference = visibleClientReference(client.external_reference) ? client.external_reference : null;
    const matches =
      !search ||
      [client.name, client.billing_email ?? "", visibleReference ?? ""]
        .join(" ")
        .toLocaleLowerCase()
        .includes(search);
    return (
      (!selectedClient || client.id === selectedClient) && matches &&
      (filter === "All clients" ||
        (filter === "Archived" ? !!client.archived_at : !client.archived_at))
    );
  }).sort((a, b) => {
    const compare =
      order === "Newest added"
        ? b.created_at.localeCompare(a.created_at)
        : order === "Name Z–A"
          ? b.name.localeCompare(a.name)
          : a.name.localeCompare(b.name);
    return compare || a.id.localeCompare(b.id);
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const first = filtered.length ? (currentPage - 1) * pageSize + 1 : 0;
  const visible = filtered.slice(first ? first - 1 : 0, currentPage * pageSize);
  const last = first ? first + visible.length - 1 : 0;

  return (
    <>
      {selectedClient && <Link className="text-link" href="/clients">View all clients</Link>}
      <div className="listing-tools">
        <input
          className="listing-search"
          type="search"
          aria-label="Search clients"
          placeholder="Search client, email or reference…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
        />
        <select
          className="listing-search"
          aria-label="Filter clients"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
            setPage(1);
          }}
        >
          <option>All clients</option>
          <option>Active</option>
          <option>Archived</option>
        </select>
        <select
          className="listing-search"
          aria-label="Sort clients"
          value={order}
          onChange={(event) => {
            setOrder(event.target.value);
            setPage(1);
          }}
        >
          <option>Name A–Z</option>
          <option>Name Z–A</option>
          <option>Newest added</option>
        </select>
      </div>
      <div className="client-grid">
        {visible.map((client) => (
          <article className="panel client-card" key={client.id}>
            <span className="client-avatar green" aria-hidden="true">
              {initials(client.name)}
            </span>
            <h2>{client.name}</h2>
            <p>{invoiceCount(client.invoiceCount)}</p>
            {client.billing_email && (
              <p className="client-contact">{client.billing_email}</p>
            )}
            {visibleClientReference(client.external_reference) && (
                <p>Reference: {client.external_reference}</p>
              )}
            {client.archived_at && <p>Archived client</p>}
            {client.balances.map((balance) => (
              <strong key={balance.currency}>
                {moneyMinor(balance.amount, balance.currency)}{" "}
                <span className="currency-code">{balance.currency}</span>
              </strong>
            ))}
            {!client.balances.length && <p>No invoices yet</p>}
            <small>Outstanding balance</small>
          </article>
        ))}
      </div>
      {clients.length > 0 && filtered.length === 0 && (
        <p className="form-message" role="status">
          No clients match your search or filter. Try another term.
        </p>
      )}
      <div className="table-footer">
        <span role="status" aria-live="polite" aria-atomic="true">
          Showing {first}–{last} of {filtered.length} matching clients ({clients.length} total)
        </span>
      </div>
      {filtered.length > pageSize && (
        <nav className="listing-pagination" aria-label="Client pages">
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
    </>
  );
}
