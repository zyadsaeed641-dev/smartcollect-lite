import type { Metadata } from "next";
import Link from "next/link";
import { workspaceData } from "@/lib/workspace/queries";
import { ManagementForm } from "@/components/management-form";
import { EmptyState } from "@/components/ui";
export const metadata: Metadata = {
  title: "Create invoice",
  description: "Create an invoice for a client in your company.",
};
export default async function NewInvoice() {
  const { clients, company } = await workspaceData();
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">KEEP YOUR WORK IN FOCUS</div>
          <h1>
            A new invoice<span>.</span>
          </h1>
          <p>Set the amount, dates, and status. No email or payment is sent.</p>
        </div>
      </div>
      <section className="panel editor-panel">
        <h2>Invoice details</h2>
        {clients.some((c) => !c.archived_at) ? (
          <ManagementForm
            kind="invoice"
            clients={clients}
            defaultCurrency={company.default_currency}
          />
        ) : (
          <>
            <EmptyState
              title="Add a client first"
              description="Invoices belong to a client in your company."
            />
            <Link className="primary-button" href="/clients/new">
              Create client
            </Link>
          </>
        )}
      </section>
    </>
  );
}
