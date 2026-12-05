import Link from "next/link";
import { workspaceData } from "@/lib/workspace/queries";
import { InvoiceTable } from "@/components/invoice-table";
import { ClientsDirectory } from "@/components/clients-directory";
import { EmptyState } from "@/components/ui";
import {
  clientBalances,
  todayUTC,
} from "@/lib/ledger";
import { FollowUpsPanel } from "./follow-ups-panel";
import { PaymentPromisePanel } from "./payment-promise-panel";
import { followUpData } from "@/lib/workspace/follow-up-queries";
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
    "Prepare a polite reminder, send it yourself, then record it here.",
  clients:
    "See each client’s invoice count and outstanding balance at a glance.",
  settings: "Review your company, account details, and workspace settings.",
};
export async function WorkspaceSection({ section, selectedClient }: { section: SectionName; selectedClient?: string }) {
  const followUps = section === "follow-ups" ? await followUpData() : null;
  const { user, company, clients, invoices } = followUps ?? await workspaceData();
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
              <p>Search by client, invoice number, or description.</p>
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
              <div className="empty-state-actions">
                <Link className="primary-button" href="/clients/new">Create first client</Link>
              </div>
            </section>
          )}
          {clients.length > 0 && <ClientsDirectory clients={clientBalances(clients, invoices)} selectedClient={selectedClient} />}
        </>
      ) : section === "follow-ups" ? (
        <>
          <PaymentPromisePanel key={`${user.id}:${company.id}`} invoices={invoices} clients={clients} companyName={company.name} recoveryScope={`${user.id}:${company.id}`} now={new Date().toISOString()} />
          <FollowUpsPanel invoices={invoices} clients={clients} companyName={company.name} recoveryScope={`${user.id}:${company.id}`} activity={followUps?.activity ?? []} historyAvailable={followUps?.historyAvailable ?? false} now={new Date().toISOString()} />
        </>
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
              <dd>Record payments you received elsewhere. SmartCollect does not process payments. Draft reminders here and send them yourself.</dd>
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
