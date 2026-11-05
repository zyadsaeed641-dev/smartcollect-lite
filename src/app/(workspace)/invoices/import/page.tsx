import type { Metadata } from "next";
import { requireWorkspace } from "@/lib/auth/context";
import { CsvImporter } from "@/components/csv-importer";
export const metadata: Metadata = {
  title: "Import invoices from CSV",
  description:
    "Match columns, review clients and safely import your company invoices from CSV.",
};
export default async function ImportInvoices() {
  await requireWorkspace();
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">LESS ADMIN, MORE CLARITY</div>
          <h1>
            Import your invoices<span>.</span>
          </h1>
          <p>Bring invoices from your spreadsheet into one clear workspace.</p>
        </div>
      </div>
      <CsvImporter />
    </>
  );
}
