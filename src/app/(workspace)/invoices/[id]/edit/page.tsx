import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { workspaceData } from "@/lib/workspace/queries";
import { uuid } from "@/lib/ledger";
import { ManagementForm } from "@/components/management-form";
export const metadata: Metadata = {
  title: "Edit invoice",
  description: "Update an invoice in your active company workspace.",
};
export default async function EditInvoice({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { clients, invoices, company } = await workspaceData();
  const invoice = uuid(id) ? invoices.find((i) => i.id === id) : undefined;
  if (!invoice) notFound();
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">YOUR INVOICE RECORD</div>
          <h1>
            Edit invoice<span>.</span>
          </h1>
          <p>
            Update {invoice.invoice_number}. Changes are saved to your company.
          </p>
        </div>
      </div>
      <section className="panel editor-panel">
        <h2>Invoice details</h2>
        <ManagementForm
          key={invoice.id}
          kind="invoice"
          clients={clients}
          invoice={invoice}
          defaultCurrency={company.default_currency}
        />
      </section>
    </>
  );
}
