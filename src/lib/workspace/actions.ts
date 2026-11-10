"use server";
import { revalidatePath } from "next/cache";
import { companyAccess, readOnlyMessage } from "@/lib/workspace/access";
import { requireWorkspace } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import {
  validateClient,
  validateInvoice,
  validateInvoiceCreation,
  uuid,
} from "@/lib/ledger";
import type { FormState } from "@/lib/auth/validation";
const failed = { error: "We couldn’t save your changes. Please try again." };
function dbError(code?: string): FormState {
  if (code === "23505")
    return {
      error:
        "That invoice number or client reference is already in use in your company.",
    };
  if (code === "23503" || code === "42501")
    return {
      error:
        "That record is unavailable in your active company. Refresh and try again.",
    };
  return failed;
}
export async function createClientRecord(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const { company } = await requireWorkspace();
  if (!(await companyAccess(company.id)).can_write) return { error: readOnlyMessage };
  const input = validateClient(form);
  if (!input)
    return {
      error:
        "Enter a client name (up to 200 characters), a valid optional email, and a reference up to 200 characters.",
    };
  try {
    const db = await createClient({ writable: true });
    const { error } = await db
      .from("clients")
      .insert({ ...input, company_id: company.id });
    if (error) return dbError(error.code);
    revalidatePath("/", "layout");
    return {
      message: "Client created. You can now create an invoice for this client.",
    };
  } catch {
    return failed;
  }
}
export async function saveInvoice(
  id: string | null,
  version: string | null,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const { company } = await requireWorkspace();
  if (!(await companyAccess(company.id)).can_write) return { error: readOnlyMessage };
  if (id === null) {
    const creation = validateInvoiceCreation(form);
    if (!creation)
      return {
        error:
          "Check the invoice number, client details, currency, positive amount, status and dates. The due date must be on or after the issue date; use the currency’s decimal precision.",
      };
    try {
      const db = await createClient({ writable: true });
      const { data, error } = await db.rpc("create_invoice_with_client", {
        p_request_id: creation.request_id,
        p_invoice: creation.invoice,
        p_new_client: creation.new_client,
        p_auto_number: creation.auto_number,
      });
      if (error) {
        if (error.code === "22023")
          return {
            error:
              "This creation request has changed or is invalid. Reload to start a new invoice; your previous save will stay intact.",
          };
        return dbError(error.code);
      }
      if (!data?.[0]) return failed;
      revalidatePath("/", "layout");
      return {
        message: `Invoice created. Number: ${data[0].invoice_number}.`,
        savedInvoiceNumber: data[0].invoice_number,
      };
    } catch {
      return {
        error:
          "We couldn’t confirm the save. Retry with the same details to check it safely; don’t start another invoice.",
      };
    }
  }
  const input = validateInvoice(form);
  if (!input || (id !== null && !uuid(id)))
    return {
      error:
        "Check the invoice number, client, currency, positive amount, status and dates. The due date must be on or after the issue date; use the currency’s decimal precision.",
    };
  try {
    const db = await createClient({ writable: true });
    const { data: client, error: clientError } = await db
      .from("clients")
      .select("id,archived_at")
      .eq("company_id", company.id)
      .eq("id", input.client_id)
      .maybeSingle();
    if (clientError || !client)
      return { error: "Choose a client belonging to your active company." };
    const { data: existing, error: existingError } = id
      ? await db
          .from("invoices")
          .select("*")
          .eq("company_id", company.id)
          .eq("id", id)
          .maybeSingle()
      : { data: null, error: null };
    if (id && (existingError || !existing))
      return { error: "This invoice is unavailable in your active company." };
    if (existing && existing.updated_at !== version)
      return {
        error:
          "This invoice changed since you opened it. Refresh before saving again.",
      };
    if (client.archived_at && existing?.client_id !== client.id)
      return { error: "Choose an active client for this invoice." };
    // Preserve existing partial payment data. This phase adds no payment processing.
    const partial =
      existing && existing.status !== "paid" ? existing.paid_amount_minor : 0;
    if (partial && existing?.currency !== input.currency)
      return {
        error:
          "The currency cannot change while an invoice has a recorded partial payment.",
      };
    if (
      input.status !== "paid" &&
      input.status !== "void" &&
      partial >= input.total_amount_minor
    )
      return {
        error:
          "The invoice total must exceed its existing recorded partial payment.",
      };
    const values = {
      ...input,
      paid_amount_minor:
        input.status === "paid"
          ? input.total_amount_minor
          : input.status === "void"
            ? 0
            : partial,
      paid_at:
        input.status === "paid"
          ? existing?.status === "paid"
            ? existing.paid_at
            : new Date().toISOString()
          : null,
    };
    const result = id
      ? await db
          .from("invoices")
          .update(values)
          .eq("id", id)
          .eq("company_id", company.id)
          .eq("updated_at", existing!.updated_at)
          .select("id")
          .maybeSingle()
      : await db
          .from("invoices")
          .insert({ ...values, company_id: company.id })
          .select("id")
          .single();
    if (result.error) return dbError(result.error.code);
    if (!result.data)
      return {
        error: "This invoice is no longer available. Refresh and try again.",
      };
    revalidatePath("/", "layout");
    return { message: id ? "Invoice updated." : "Invoice created." };
  } catch {
    return failed;
  }
}

export async function markInvoicePaid(
  id: string,
  version: string,
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const { company } = await requireWorkspace();
  if (!(await companyAccess(company.id)).can_write) return { error: readOnlyMessage };
  if (
    !uuid(id) ||
    typeof version !== "string" ||
    form.get("confirm_paid") !== "yes"
  )
    return { error: "Confirm that this invoice has been fully paid." };
  try {
    const db = await createClient({ writable: true });
    const { data: invoice, error } = await db
      .from("invoices")
      .select("*")
      .eq("company_id", company.id)
      .eq("id", id)
      .maybeSingle();
    if (error || !invoice)
      return { error: "This invoice is unavailable in your active company." };
    revalidatePath("/", "layout");
    if (invoice.status === "paid") {
      revalidatePath("/", "layout");
      return { message: "Invoice already marked as paid." };
    }
    if (invoice.status !== "sent")
      return { error: "Only a sent invoice can be marked as paid here." };
    if (invoice.updated_at !== version)
      return {
        error:
          "This invoice changed. Close and reopen its details before marking it as paid.",
      };
    const updated = await db
      .from("invoices")
      .update({
        status: "paid",
        paid_amount_minor: invoice.total_amount_minor,
        paid_at: new Date().toISOString(),
      })
      .eq("company_id", company.id)
      .eq("id", id)
      .eq("status", "sent")
      .eq("updated_at", version)
      .select("id")
      .maybeSingle();
    if (updated.error) return dbError(updated.error.code);
    if (!updated.data) {
      const { data: current } = await db
        .from("invoices")
        .select("status")
        .eq("company_id", company.id)
        .eq("id", id)
        .maybeSingle();
      if (current?.status === "paid")
        return { message: "Invoice already marked as paid." };
      return {
        error:
          "This invoice changed. Close and reopen its details before trying again.",
      };
    }
    revalidatePath("/", "layout");
    return { message: "Invoice marked as paid. Your balances are up to date." };
  } catch {
    return {
      error:
        "We couldn’t confirm the payment record. Reopen the invoice to check its status before trying again.",
    };
  }
}
