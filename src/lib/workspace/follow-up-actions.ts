"use server";
import { revalidatePath } from "next/cache";
import { requireWorkspace } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { uuid } from "@/lib/ledger";
import { validateFollowUp, validTimestamp, type FollowUpCursor } from "@/lib/follow-ups";
import type { Client, FollowUp, Invoice } from "@/lib/supabase/database";

export type FollowUpContext = {
  invoice: Invoice;
  client: Client;
  history: FollowUp[];
  next: FollowUpCursor | null;
  historyError?: string;
  now: string;
};
export async function loadFollowUp(invoiceId: string, cursor: FollowUpCursor | null = null): Promise<{ context?: FollowUpContext; error?: string }> {
  const { company } = await requireWorkspace();
  if (!uuid(invoiceId) || (cursor && (!uuid(cursor.id) || !validTimestamp(cursor.at)))) return { error: "Choose an available invoice and try again." };
  try {
    const db = await createClient();
    const { data: invoice, error } = await db.from("invoices").select("*").eq("company_id", company.id).eq("id", invoiceId).maybeSingle();
    if (error || !invoice) return { error: "This invoice is unavailable in your active company." };
    const { data: client, error: clientError } = await db.from("clients").select("*").eq("company_id", company.id).eq("id", invoice.client_id).maybeSingle();
    if (clientError || !client) return { error: "We couldn’t load the client for this invoice. Try again." };
    let query = db.from("follow_up_history").select("id,company_id,invoice_id,channel,outcome,note,subject,request_id,occurred_at,recorded_at,recorded_by").eq("company_id", company.id).eq("invoice_id", invoiceId)
      .order("recorded_at", { ascending: false }).order("id", { ascending: false }).limit(21);
    if (cursor) {
      // Only strictly validated timestamps/UUIDs enter this PostgREST expression.
      query = query.or(`recorded_at.lt.${cursor.at},and(recorded_at.eq.${cursor.at},id.lt.${cursor.id})`);
    }
    const history = await query;
    if (history.error || history.data?.some((row) => !("request_id" in row))) return { context: { invoice, client, history: [], next: null, historyError: "We couldn’t load earlier reminders. Check previous contact before sending. Recording is unavailable until history can be loaded.", now: new Date().toISOString() } };
    const items = history.data.slice(0, 20);
    const last = items.at(-1);
    return { context: { invoice, client, history: items, next: history.data.length > 20 && last ? { at: last.recorded_at, id: last.id } : null, now: new Date().toISOString() } };
  } catch {
    return { error: "We couldn’t load this invoice. Please try again." };
  }
}

export async function recordFollowUp(value: unknown): Promise<{ record?: FollowUp; error?: string; definitive?: boolean }> {
  const { company } = await requireWorkspace();
  const input = validateFollowUp(value);
  if (!input) return { error: "Confirm that you sent this reminder, with a valid subject, message and channel.", definitive: true };
  try {
    const db = await createClient({ writable: true });
    const { data: invoice, error: invoiceError } = await db.from("invoices").select("id").eq("company_id", company.id).eq("id", input.invoiceId).maybeSingle();
    if (invoiceError || !invoice) return { error: "This invoice is unavailable in your active company.", definitive: true };
    const { data, error } = await db.rpc("record_manual_follow_up", {
      p_request_id: input.requestId, p_invoice_id: input.invoiceId, p_invoice_version: input.version,
      p_subject: input.subject, p_body: input.body, p_channel: input.channel, p_confirmed: input.confirmed,
    });
    if (error) {
      if (error.code === "22023") return { error: "This invoice or recording request changed. Review the latest invoice before confirming again. Your edited message is kept.", definitive: true };
      if (error.code === "42501") return { error: "This invoice is unavailable in your active company.", definitive: true };
      return { error: "We couldn’t confirm the record. Keep this reminder open and retry safely with the same details." };
    }
    if (!data?.[0]) return { error: "The record was not confirmed. Retry safely with the same details." };
    revalidatePath("/follow-ups");
    revalidatePath("/");
    return { record: data[0] };
  } catch {
    return { error: "The connection was interrupted. This reminder may already be recorded. Retry safely to check without creating another record." };
  }
}
