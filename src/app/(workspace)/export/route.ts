import { requireWorkspace } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { exportCsv } from "@/lib/export-csv";
const exports = {
  clients: ["id", "name", "billing_email", "external_reference", "archived_at", "created_at", "updated_at"],
  invoices: ["id", "client_id", "invoice_number", "description", "status", "currency", "total_amount_minor", "paid_amount_minor", "issued_on", "due_on", "paid_at", "created_at", "updated_at"],
  follow_up_history: ["id", "invoice_id", "channel", "outcome", "note", "occurred_at", "created_at"],
} as const;
export async function GET(request: Request) {
  const { company } = await requireWorkspace();
  const kind = new URL(request.url).searchParams.get("type");
  if (!kind || !Object.hasOwn(exports, kind)) return new Response("Choose a valid export type.", { status: 400 });
  const table = kind as keyof typeof exports;
  const headers = exports[table];
  const db = await createClient();
  const rows: unknown[][] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db.from(table).select(headers.join(",")).eq("company_id", company.id).order("id").range(offset, offset + 499);
    if (error) return new Response("Export unavailable. Please try again.", { status: 503 });
    for (const row of data) rows.push(headers.map(h => (row as unknown as Record<string, unknown>)[h]));
    if (data.length < 500) break;
    if (rows.length >= 50000) return new Response("This export is too large. Contact support for a complete export.", { status: 413 });
  }
  return new Response(exportCsv(headers, rows), { headers: {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="smartcollect-${table}.csv"`,
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  } });
}
