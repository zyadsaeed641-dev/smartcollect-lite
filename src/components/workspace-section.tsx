import { requireWorkspace } from "@/lib/auth/context";
import { InvoiceTable } from "@/components/invoice-table";
import { EmptyState } from "@/components/ui";
import { invoices, money, groupClients, invoiceCount } from "@/lib/data";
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
  settings:
    "Review your company, account details, and demo workspace settings.",
};
export async function WorkspaceSection({ section }: { section: SectionName }) {
  const { user, company } = await requireWorkspace();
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
        <span className="subtle-pill">Mock data only</span>
      </div>
      {section === "invoices" ? (
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>All invoices</h2>
              <p>Search and filter your fictional invoice collection.</p>
            </div>
          </div>
          <InvoiceTable />
        </section>
      ) : section === "clients" ? (
        <div className="client-grid">
          {groupClients(invoices).map((client) => (
            <article className="panel client-card" key={client.id}>
              <span
                className={`client-avatar ${client.tone}`}
                aria-hidden="true"
              >
                {client.initials}
              </span>
              <h2>{client.name}</h2>
              <p>{invoiceCount(client.invoiceCount)}</p>
              <strong>{money(client.outstandingBalance)}</strong>
              <small>Outstanding balance</small>
            </article>
          ))}
        </div>
      ) : section === "follow-ups" ? (
        <section className="panel">
          <EmptyState
            headingLevel={2}
            title="No follow-ups scheduled"
            description="This demo uses manual follow-ups only. Automated emails are not connected."
          />
          <div className="overdue-list">
            <h2>Ready for a friendly nudge</h2>
            {invoices
              .filter((i) => i.status === "Overdue")
              .map((i) => (
                <div key={i.id}>
                  <span>
                    {i.client} <small>{i.id}</small>
                  </span>
                  <strong>{money(i.amount)}</strong>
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
              <dt>Demo currency</dt>
              <dd>GBP (£)</dd>
            </div>
            <div>
              <dt>Workspace mode</dt>
              <dd>Demo · fictional data</dd>
            </div>
            <div>
              <dt>Integrations</dt>
              <dd>Account sign-in enabled · invoice data is fictional</dd>
            </div>
          </dl>
          <p>Settings are read-only in this demo.</p>
        </section>
      )}
    </>
  );
}
