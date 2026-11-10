import { companyAccess } from "@/lib/workspace/access";
import Link from "next/link";
import { workspaceData } from "@/lib/workspace/queries";
import { InvoiceTable } from "@/components/invoice-table";
import { ClientsDirectory } from "@/components/clients-directory";
import { EmptyState } from "@/components/ui";
import {
  clientBalances,
  moneyMinor,
  collectionStatus,
  todayUTC,
} from "@/lib/ledger";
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
  const access = await companyAccess(company.id);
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
        {section === "clients" && access.can_write ? (
          <Link className="primary-button" href="/clients/new">
            Create client
          </Link>
        ) : section === "invoices" && access.can_write ? (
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
          {clients.length > 0 && (
            <ClientsDirectory clients={clientBalances(clients, invoices)} />
          )}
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
          <p>{access.can_write ? "Your workspace is active." : "Your trial has ended. Viewing and exports stay available."} No automatic payments are taken.</p>
          <p>To discuss and activate a subscription, <a href="mailto:zyadsaeed641@gmail.com?subject=SmartCollect%20subscription">contact Ziad</a>. Activation is manual after agreement and payment; no subscription is activated by clicking this link.</p>
          <h3>Export your records</h3>
          <div className="workspace-actions">
            <a className="auth-link" href="/export?type=clients">Export clients CSV</a>
            <a className="auth-link" href="/export?type=invoices">Export invoices CSV</a>
            <a className="auth-link" href="/export?type=follow_up_history">Export follow-ups CSV</a>
          </div>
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
