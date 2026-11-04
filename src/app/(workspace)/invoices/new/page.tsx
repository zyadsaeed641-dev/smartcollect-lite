import type { Metadata } from "next";
import { workspaceData } from "@/lib/workspace/queries";
import { ManagementForm } from "@/components/management-form";
import { suggestInvoiceNumber } from "@/lib/ledger";
import { randomUUID } from "node:crypto";
export const metadata: Metadata = {
  title: "Create invoice",
  description: "Create an invoice for a client in your company.",
};
export default async function NewInvoice() {
  const { clients, company, invoices } = await workspaceData();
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
        <ManagementForm
          kind="invoice"
          clients={clients}
          defaultCurrency={company.default_currency}
          suggestedNumber={suggestInvoiceNumber(
            invoices.map((i) => i.invoice_number),
          )}
          creationRequestId={randomUUID()}
        />
      </section>
    </>
  );
}
