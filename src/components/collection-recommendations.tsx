import Link from "next/link";
import type { Client } from "@/lib/supabase/database";
import type { collectionRecommendations } from "@/lib/collection";
import { moneyMinor, outstandingMinor } from "@/lib/ledger";

export function CollectionRecommendations({ rows, clients, historyAvailable, title = "Recommended Actions Today" }: {
  rows: ReturnType<typeof collectionRecommendations>;
  clients: Client[];
  historyAvailable: boolean;
  title?: string;
}) {
  const names = new Map(clients.map(client => [client.id, client.name]));
  return (
    <section className="panel collection-panel">
      <h2>{title}</h2>
      {!historyAvailable && <p role="status">Follow-up history is currently unavailable. Priorities use the invoice records.</p>}
      {rows.length === 0 ? <p>No matching unpaid invoices need attention.</p> :
        <ul className="collection-list">{rows.map(({ invoice, days, priority, reason, action }) =>
          <li key={invoice.id}>
            <div>
              <strong>{names.get(invoice.client_id) ?? "Client"} · {invoice.invoice_number}</strong>
              <p>{reason}</p>
              <p>{action}</p>
            </div>
            <div className="collection-amount">
              <strong>{moneyMinor(outstandingMinor(invoice), invoice.currency)} {invoice.currency}</strong>
              <span className="subtle-pill">{priority} priority</span>
              <Link className="auth-link" href={days > 0 ? `/follow-ups#reminder-${invoice.id}` : `/invoices/${invoice.id}/edit`}>
                {days > 0 ? "Generate reminder" : "Review invoice"}
              </Link>
            </div>
          </li>
        )}</ul>}
    </section>
  );
}
