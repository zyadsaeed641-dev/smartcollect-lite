import Link from "next/link";
import { workspaceData } from "@/lib/workspace/queries";
import { InvoiceTable } from "@/components/invoice-table";
import { EmptyState } from "@/components/ui";
import {
  clientBalances,
  moneyMinor,
  invoiceCount,
  initials,
  collectionStatus,
  todayUTC,
} from "@/lib/ledger";
import { visibleClientReference } from "@/lib/csv-import";
const titles: Record<string, string> = {
  invoices: "Your invoices",
  "follow-ups": "Follow-ups",
  clients: "Your clients",
  settings: "Workspace settings",
};
export const sectionPageTitles = {
  invoices: "Invoices — Search and payment status",
  "follow-ups": "Follow-ups — Overdue invoice reminders",
  clients: "Clients — Invoice counts and balances",
  settings: "Settings — Studio workspace preferences",
};
export type SectionName = keyof typeof sectionPageTitles;
export const sectionDescriptions: Record<SectionName, string> = {
  invoices:
    "Find an invoice, check its status, and see what’s still outstanding.",
  "follow-ups":
    "See overdue invoices and decide which client conversations need a nudge.",
  clients:
    "See each client’s invoice count and outstanding balance at a glance.",
  settings: "Review your company, account details, and workspace settings.",
};
export async function WorkspaceSection({ section }: { section: SectionName }) {
  const { user, company, clients, invoices } = await workspaceData();
  const asOf = todayUTC();
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">STUDIO WORKSPACE</div>
          <h1>
            {titles[section]}
            <span>.</span>
          </h1>
          <p>{sectionDescriptions[section]}</p>
        </div>
        {section === "clients" ? (
          <Link className="primary-button" href="/clients/new">
            Create client
          </Link>
        ) : section === "invoices" ? (
          <div className="csv-page-actions">
            <Link className="logout-button" href="/invoices/import">
              Import CSV
            </Link>
            <Link className="primary-button" href="/invoices/new">
              Create invoice
            </Link>
          </div>
        ) : (
          <span className="subtle-pill">Company data</span>
        )}
      </div>
      {section === "invoices" ? (
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>All invoices</h2>
              <p>
                Search your company’s invoices by client, number, or
                description.
              </p>
            </div>
          </div>
          <InvoiceTable items={invoices} clients={clients} asOf={asOf} />
        </section>
      ) : section === "clients" ? (
        <>
          {!clients.length && (
            <section className="panel">
              <EmptyState
                headingLevel={2}
                title="No clients yet"
                description="Create your first client to start managing invoices."
              />
            </section>
          )}
          <div className="client-grid">
            {clientBalances(clients, invoices).map((client) => (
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
        </>
      ) : section === "follow-ups" ? (
        <section className="panel">
          <EmptyState
            headingLevel={2}
            title="No follow-ups scheduled"
            description="Review overdue invoices below. Follow-ups are manual; automated emails are not connected."
          />
          <div className="overdue-list">
            <h2>Ready for a friendly nudge</h2>
            {invoices
              .filter((i) => collectionStatus(i, asOf) === "Overdue")
              .map((i) => (
                <div key={i.id}>
                  <span>
                    {clients.find((c) => c.id === i.client_id)?.name}{" "}
                    <small>{i.invoice_number}</small>
                  </span>
                  <strong>
                    {moneyMinor(
                      BigInt(i.total_amount_minor) -
                        BigInt(i.paid_amount_minor),
                      i.currency,
                    )}{" "}
                    ({i.currency})
                  </strong>
                </div>
              ))}
          </div>
        </section>
      ) : (
        <section className="panel settings-panel">
          <h2>{company.name}</h2>
          <dl>
            <div>
              <dt>Signed in as</dt>
              <dd>{user.email}</dd>
            </div>
            <div>
              <dt>Default currency</dt>
              <dd>{company.default_currency}</dd>
            </div>
            <div>
              <dt>Workspace mode</dt>
              <dd>Company workspace</dd>
            </div>
            <div>
              <dt>Integrations</dt>
              <dd>Payments and automated emails are not connected</dd>
            </div>
          </dl>
          <p>
            Company settings are read-only. Client and invoice records are saved
            to your company workspace.
          </p>
        </section>
      )}
    </>
  );
}
