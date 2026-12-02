"use server";
import { revalidatePath } from "next/cache";
import { requireWorkspace } from "@/lib/auth/context";
import type { FormState } from "@/lib/auth/validation";
import { parseAmount, uuid } from "@/lib/ledger";
import { validTimestamp } from "@/lib/follow-ups";
import { createClient } from "@/lib/supabase/server";

export type PaymentState = FormState & { complete?: boolean };

export async function recordPayment(id: string, version: string, _state: FormState, form: FormData): Promise<PaymentState> {
  const { company } = await requireWorkspace();
  const request = form.get("request");
  const rawAmount = form.get("amount");
  const date = form.get("date");
  if (!uuid(id) || !uuid(request) || !validTimestamp(version) || typeof rawAmount !== "string" ||
    typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date))
    return { error: "Enter a valid amount and payment date.", complete: true };
  try {
    const db = await createClient({ writable: true });
    const { data: invoice, error: lookupError } = await db.from("invoices").select("currency").eq("company_id", company.id).eq("id", id).maybeSingle();
    if (lookupError) return { error: "Could not confirm the invoice. Retry with the same amount and date." };
    if (!invoice) return { error: "This invoice is unavailable.", complete: true };
    const amount = parseAmount(rawAmount.trim(), invoice.currency);
    if (!amount) return { error: "Enter a positive amount with the precision of the invoice currency.", complete: true };
    const { data, error } = await db.rpc("record_invoice_payment", {
      p_request: request, p_company: company.id, p_invoice: id, p_version: version, p_amount: amount, p_date: date,
    });
    if (error?.code === "SC003") return { error: "This invoice changed. Refresh and check the payment history before submitting again.", complete: true };
    if (error?.code === "22023" || error?.code === "22008")
      return { error: "Use a date from invoice issue through today and an amount within the remaining balance.", complete: true };
    if (error || !data) return { error: "We couldn’t confirm the record. Check the history or retry with the same details." };
    revalidatePath("/", "layout");
    return { message: "Payment recorded.", complete: true };
  } catch {
    return { error: "The connection was interrupted. Retry with the same details to check the record." };
  }
}
