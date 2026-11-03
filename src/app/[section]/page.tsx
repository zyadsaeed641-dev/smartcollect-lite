import { notFound } from "next/navigation";
import { InvoiceTable } from "@/components/invoice-table";
import { EmptyState } from "@/components/ui";
import { invoices, money } from "@/lib/data";
export function generateStaticParams() {
  return ["invoices", "follow-ups", "clients", "settings"].map((section) => ({
    section,
  }));
}
export default async function Section({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  const titles: Record<string, string> = {
    invoices: "Your invoices",
    "follow-ups": "Follow-ups",
    clients: "Your clients",
    settings: "Workspace settings",
  };
  if (!titles[section]) notFound();
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">STUDIO WORKSPACE</div>
          <h1>
            {titles[section]}
            <span>.</span>
          </h1>
          <p>All the essentials, with room to breathe.</p>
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
          {invoices.map((i) => (
            <article className="panel client-card" key={i.id}>
              <span className={`client-avatar ${i.tone}`}>{i.initials}</span>
              <h2>{i.client}</h2>
              <p>{i.project}</p>
              <strong>{money(i.amount)}</strong>
              <small>
                {i.status === "Paid" ? "Paid invoice" : "Open invoice"}
              </small>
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
          <h2>Studio workspace</h2>
          <dl>
            <div>
              <dt>Owner</dt>
              <dd>Jamie Davis</dd>
            </div>
            <div>
              <dt>Currency</dt>
              <dd>GBP (£)</dd>
            </div>
            <div>
              <dt>Workspace mode</dt>
              <dd>Demo · fictional data</dd>
            </div>
            <div>
              <dt>Integrations</dt>
              <dd>No services connected</dd>
            </div>
          </dl>
          <p>Settings are read-only in this demo.</p>
        </section>
      )}
    </>
  );
}
