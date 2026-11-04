"use server";

import { revalidatePath } from "next/cache";
import { requireWorkspace } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { validateInvoiceCreation } from "@/lib/ledger";

export type ImportRow = {
  requestId: string;
  client: string;
  invoice: string;
  amount: string;
  currency: string;
  issued: string;
  due: string;
  status: string;
  email?: string;
  description?: string;
};
export type ImportResult = { index: number; ok: boolean; message: string };
export type ImportResponse = { results: ImportResult[]; error?: string };

// Server-only enforcement: a preview does not grant permission to write.
export async function importInvoiceRows(rows: ImportRow[]): Promise<ImportResponse> {
  const { company } = await requireWorkspace();
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 50)
    return { results: [], error: "Choose between 1 and 50 invoices per import." };
  if (JSON.stringify(rows).length > 70000)
    return { results: [], error: "This import is too large. Try a smaller CSV." };

  const validated = rows.map((row) => {
    if (!row || typeof row !== "object") return null;
    const properties = ["requestId", "client", "invoice", "amount", "currency", "issued", "due", "status", "email", "description"] as const;
    if (properties.some((key) => row[key] !== undefined && typeof row[key] !== "string"))
      return null;
    if (!row.client?.trim() || [...row.client.trim()].length > 200 || (row.email?.length ?? 0) > 320)
      return null;
    const form = new FormData();
    form.set("creation_request_id", row.requestId ?? "");
    form.set("invoice_number", row.invoice ?? "");
    form.set("amount", row.amount ?? "");
    form.set("currency", row.currency ?? "");
    form.set("issued_on", row.issued ?? "");
    form.set("due_on", row.due ?? "");
    form.set("status", row.status ?? "");
    form.set("description", row.description ?? "");
    form.set("auto_number", "false");
    form.set("client_mode", "new");
    form.set("new_client_name", row.client);
    form.set("new_client_billing_email", row.email ?? "");
    form.set("new_client_external_reference", "");
    return { form, creation: validateInvoiceCreation(form), name: row.client.trim(), email: row.email?.trim() ?? "" };
  });
  if (validated.some((x) => !x?.creation))
    return { results: [], error: "Some rows are invalid. Review the preview and correct the CSV before importing." };

  const db = await createClient({ writable: true });
  const { data: clients, error: clientError } = await db.from("clients")
    .select("id,name,billing_email,archived_at").eq("company_id", company.id);
  const { data: invoices, error: invoiceError } = await db.from("invoices")
    .select("invoice_number").eq("company_id", company.id);
  if (clientError || invoiceError || !clients || !invoices)
    return { results: [], error: "Could not check existing clients and invoice numbers. Nothing was imported." };
  const knownClients = [...clients];
  const knownNumbers = new Set(invoices.map((x) => x.invoice_number.toLowerCase()));
  const results: ImportResult[] = [];

  for (let index = 0; index < rows.length; index++) {
    const item = validated[index]!;
    const creation = item.creation!;
    const numberKey = creation.invoice.invoice_number.toLowerCase();
    if (knownNumbers.has(numberKey)) {
      results.push({ index, ok: false, message: "Invoice number already exists. Skipped to avoid a duplicate." });
      continue;
    }
    const clientMatches = knownClients.filter((c) => c.name.trim().toLowerCase() === item.name.toLowerCase());
    const compatible = clientMatches.filter((c) =>
      !c.archived_at && (!item.email || (c.billing_email ?? "").toLowerCase() === item.email.toLowerCase()));
    if (clientMatches.length > 1 || (clientMatches.length === 1 && !compatible.length)) {
      results.push({ index, ok: false, message: "Client name is ambiguous or the email differs. Review this client manually." });
      continue;
    }
    const match = compatible[0];
    const payload = match
      ? { ...creation.invoice, client_id: match.id }
      : creation.invoice;
    const { data, error } = await db.rpc("create_invoice_with_client", {
      p_request_id: creation.request_id,
      p_invoice: payload,
      p_new_client: match ? null : creation.new_client,
      p_auto_number: false,
    });
    if (error || !data?.[0]) {
      results.push({ index, ok: false, message: error?.code === "23505" ? "Duplicate invoice number." : "Could not import this row. Check its details before retrying." });
      continue;
    }
    knownNumbers.add(numberKey);
    if (!match) {
      const { data: created } = await db.from("clients").select("id,name,billing_email,archived_at")
        .eq("company_id", company.id).eq("id", data[0].client_id ?? "").maybeSingle();
      if (created) knownClients.push(created);
      // The RPC returns an invoice ID; look up its new client when not returned directly.
      else {
        const { data: newInvoice } = await db.from("invoices").select("client_id")
          .eq("company_id", company.id).eq("id", data[0].id).maybeSingle();
        if (newInvoice) {
          const { data: newClient } = await db.from("clients").select("id,name,billing_email,archived_at")
            .eq("company_id", company.id).eq("id", newInvoice.client_id).maybeSingle();
          if (newClient) knownClients.push(newClient);
        }
      }
    }
    results.push({ index, ok: true, message: "Imported" });
  }
  if (results.some((x) => x.ok)) revalidatePath("/", "layout");
  return { results };
}
