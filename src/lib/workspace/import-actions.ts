"use server";
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { companyAccess, readOnlyMessage } from "@/lib/workspace/access";
import { requireWorkspace } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { uuid, validateInvoiceCreation } from "@/lib/ledger";
import {
  buildPreview,
  parseCsv,
  checkMapping,
  creationForm,
  inputErrors,
  identityKey,
  normalizeName,
  normalizeEmail,
  CSV_MAX_BYTES,
  IMPORT_BATCH_SIZE,
  IMPORT_BATCH_MAX_BYTES,
  CsvError,
  type Mapping,
  type ClientOption,
  type PlannedRow,
  type ImportPreview,
  type ImportResponse,
  type RowResult,
  fields,
} from "@/lib/csv-import";
type KnownInvoice = {
  id: string;
  client_id: string;
  invoice_number: string;
  creation_request_id: string | null;
};
async function companyRecords(
  db: Awaited<ReturnType<typeof createClient>>,
  company: string,
) {
  const clients: ClientOption[] = [];
  const invoices: KnownInvoice[] = [];
  for (let offset = 0; ; offset += 500) {
    const r = await db
      .from("clients")
      .select("id,name,billing_email,external_reference,archived_at")
      .eq("company_id", company)
      .order("id")
      .range(offset, offset + 499);
    if (r.error) throw new Error("lookup");
    clients.push(...r.data);
    if (r.data.length < 500) break;
  }
  for (let offset = 0; ; offset += 500) {
    const r = await db
      .from("invoices")
      .select("id,client_id,invoice_number,creation_request_id")
      .eq("company_id", company)
      .order("id")
      .range(offset, offset + 499);
    if (r.error) throw new Error("lookup");
    invoices.push(...r.data);
    if (r.data.length < 500) break;
  }
  return { clients, invoices };
}
export async function previewCsvImport(
  csv: string,
  mapping: Mapping,
  resolutions: Record<string, string> = {},
): Promise<{ preview?: ImportPreview; error?: string }> {
  const { company } = await requireWorkspace();
  if (!(await companyAccess(company.id)).can_write) return { error: readOnlyMessage };
  try {
    if (
      typeof csv !== "string" ||
      new TextEncoder().encode(csv).length > CSV_MAX_BYTES
    )
      return { error: "Choose a CSV smaller than 256 KB." };
    if (
      !resolutions ||
      typeof resolutions !== "object" ||
      Array.isArray(resolutions) ||
      Object.keys(resolutions).length > 200 ||
      Object.values(resolutions).some(
        (v) => typeof v !== "string" || v.length > 80,
      ) ||
      JSON.stringify(resolutions).length > 150000
    )
      return { error: "Review the client choices and try again." };
    const doc = parseCsv(csv);
    const mappingError = checkMapping(mapping, doc.headers.length);
    if (mappingError) return { error: mappingError };
    const db = await createClient();
    const records = await companyRecords(db, company.id);
    return {
      preview: buildPreview(
        doc,
        mapping,
        records.clients,
        records.invoices.map((i) => i.invoice_number),
        company.id,
        resolutions,
      ),
    };
  } catch (error) {
    return {
      error:
        error instanceof CsvError
          ? error.message
          : "We couldn’t check your company records. Nothing was saved. Please try again.",
    };
  }
}
function validBatch(rows: unknown): rows is PlannedRow[] {
  if (!Array.isArray(rows) || !rows.length || rows.length > IMPORT_BATCH_SIZE)
    return false;
  try {
    if (
      new TextEncoder().encode(JSON.stringify(rows)).length >
      IMPORT_BATCH_MAX_BYTES
    )
      return false;
  } catch {
    return false;
  }
  const ids = new Set<string>();
  const lines = new Set<number>();
  return rows.every((row) => {
    if (
      !row ||
      typeof row !== "object" ||
      !uuid(row.requestId) ||
      ids.has(row.requestId) ||
      !Number.isInteger(row.line) ||
      lines.has(row.line) ||
      row.line < 2 ||
      row.line > CSV_MAX_BYTES ||
      !row.input ||
      typeof row.input !== "object" ||
      fields.some(
        (f) =>
          typeof row.input[f] !== "string" ||
          row.input[f].length > 10000 ||
          /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uFFFD]/.test(
            row.input[f],
          ),
      )
    )
      return false;
    ids.add(row.requestId);
    lines.add(row.line);
    if (inputErrors(row.input).length) return false;
    const c = row.client;
    if (!c || typeof c !== "object") return false;
    return c.kind === "existing"
      ? uuid(c.id) && typeof c.reviewed === "boolean"
      : c.kind === "new"
        ? typeof c.separate === "boolean"
        : c.kind === "from-row"
          ? uuid(c.leader) && c.leader !== row.requestId
          : false;
  });
}
export async function importInvoiceRows(
  companyId: string,
  rows: PlannedRow[],
): Promise<ImportResponse> {
  const { company } = await requireWorkspace();
  if (!(await companyAccess(company.id)).can_write) return { error: readOnlyMessage, results: [] };
  if (companyId !== company.id)
    return {
      results: [],
      error:
        "Your active company changed. Review this import again before saving.",
    };
  if (!validBatch(rows))
    return {
      results: [],
      error:
        "This import batch is invalid or too large. Review the CSV again; nothing in this batch was saved.",
    };
  const db = await createClient({ writable: true });
  let records: Awaited<ReturnType<typeof companyRecords>>;
  try {
    records = await companyRecords(db, company.id);
  } catch {
    return {
      results: [],
      error:
        "Could not check your company records. This batch was not attempted; retry safely.",
    };
  }
  const results: RowResult[] = [];
  for (const row of rows) {
    const result = (outcome: RowResult["outcome"], message: string) =>
      results.push({ line: row.line, outcome, message });
    const replay = records.invoices.find(
      (i) => i.creation_request_id === row.requestId,
    );
    if (
      !replay &&
      records.invoices.some((i) => i.invoice_number === row.input.invoice)
    ) {
      result(
        "duplicate",
        "Invoice number already exists. Skipped without changing it.",
      );
      continue;
    }
    let clientId: string | null = null;
    let reference = "";
    if (row.client.kind === "existing") {
      const id = row.client.id;
      const client = records.clients.find((c) => c.id === id);
      if (!client || (!replay && client.archived_at)) {
        result(
          "attention",
          "This client is unavailable in your active company. Review the client match.",
        );
        continue;
      }
      if (
        !replay &&
        !row.client.reviewed &&
        (normalizeName(client.name) !== normalizeName(row.input.client) ||
          !row.input.email ||
          normalizeEmail(client.billing_email) !==
            normalizeEmail(row.input.email))
      ) {
        result(
          "attention",
          "The client details changed. Review this match before importing.",
        );
        continue;
      }
      if (
        !replay &&
        !row.client.reviewed &&
        records.clients.filter(
          (c) =>
            normalizeEmail(c.billing_email) === normalizeEmail(row.input.email),
        ).length !== 1
      ) {
        result(
          "attention",
          "More than one client now has this email. Review the match again.",
        );
        continue;
      }
      clientId = client.id;
    } else if (row.client.kind === "from-row") {
      const leaderId = row.client.leader;
      let leader = records.invoices.find(
        (i) => i.creation_request_id === leaderId,
      );
      if (!leader) {
        const r = await db
          .from("invoices")
          .select("id,client_id,invoice_number,creation_request_id")
          .eq("company_id", company.id)
          .eq("creation_request_id", leaderId)
          .maybeSingle();
        if (r.data) {
          leader = r.data;
          records.invoices.push(r.data);
        }
      }
      if (!leader) {
        result(
          "retry",
          "The first invoice for this new client was not confirmed. Retry this import to check it safely.",
        );
        continue;
      }
      let client = records.clients.find((c) => c.id === leader!.client_id);
      if (!client) {
        const r = await db
          .from("clients")
          .select("id,name,billing_email,external_reference,archived_at")
          .eq("company_id", company.id)
          .eq("id", leader.client_id)
          .maybeSingle();
        if (r.data) {
          client = r.data;
          records.clients.push(r.data);
        }
      }
      if (
        !client ||
        !client.external_reference?.startsWith("csv-import:") ||
        client.archived_at ||
        normalizeName(client.name) !== normalizeName(row.input.client) ||
        normalizeEmail(client.billing_email) !== normalizeEmail(row.input.email)
      ) {
        result(
          "attention",
          "The new client’s details changed or do not match. Review this group before importing.",
        );
        continue;
      }
      clientId = client.id;
    } else {
      reference =
        "csv-import:" +
        (row.client.separate
          ? row.requestId
          : createHash("sha256").update(identityKey(row.input)).digest("hex"));
      if (
        !replay &&
        records.clients.some(
          (c) =>
            c.external_reference === reference ||
            normalizeName(c.name) === normalizeName(row.input.client) ||
            (!!row.input.email &&
              normalizeEmail(c.billing_email) ===
                normalizeEmail(row.input.email)),
        ) &&
        !row.client.separate
      ) {
        result(
          "attention",
          "A matching client appeared after preview. Review the preview again to choose that client.",
        );
        continue;
      }
    }
    const creation = validateInvoiceCreation(
      creationForm(row.input, row.requestId, clientId, reference),
    );
    if (!creation) {
      result(
        "attention",
        "Check this row’s client, amount, currency, status and dates.",
      );
      continue;
    }
    try {
      const { data, error } = await db.rpc("create_invoice_with_client", {
        p_request_id: creation.request_id,
        p_invoice: creation.invoice,
        p_new_client: creation.new_client,
        p_auto_number: false,
      });
      if (error || !data?.[0]) {
        result(
          error?.code === "23505"
            ? "duplicate"
            : error?.code === "22023" ||
                error?.code === "42501" ||
                error?.code === "23503"
              ? "attention"
              : "retry",
          error?.code === "23505"
            ? "The invoice number or client match changed during import. Nothing from this row was saved. Review the preview again."
            : error?.code === "22023"
              ? "This saved request differs from the preview. Review the CSV again; the existing invoice was not changed."
              : error?.code === "42501" || error?.code === "23503"
                ? "This client is unavailable in your active company. Review the client match."
                : "We couldn’t confirm this save. Retry with the same preview to check it safely.",
        );
        continue;
      }
      // The established RPC returns invoice ID/number, NOT client_id.
      const saved = await db
        .from("invoices")
        .select("id,client_id,invoice_number,creation_request_id")
        .eq("company_id", company.id)
        .eq("id", data[0].id)
        .maybeSingle();
      if (saved.data) {
        records.invoices = records.invoices.filter(
          (i) => i.id !== saved.data!.id,
        );
        records.invoices.push(saved.data);
      }
      result(
        replay ? "already" : "imported",
        replay
          ? "Already imported by this request. No changes made."
          : "Imported successfully.",
      );
    } catch {
      result(
        "retry",
        "We couldn’t confirm this save. Retry with the same preview to check it safely.",
      );
    }
  }
  revalidatePath("/", "layout");
  return { results };
}
