import "server-only";
import { cache } from "react";
import { workspaceData } from "./queries";
import { createClient } from "@/lib/supabase/server";
import { todayUTC } from "@/lib/ledger";
import type { FollowUpActivity } from "@/lib/follow-ups";

export const followUpData = cache(async () => {
  const workspace = await workspaceData();
  const db = await createClient();
  const activity: FollowUpActivity[] = [];
  // Only metadata is sent with the queue. Exact messages load per invoice.
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db.from("follow_up_history")
      .select("id,invoice_id,channel,outcome,recorded_at,request_id")
      .eq("company_id", workspace.company.id)
      .order("id")
      .range(offset, offset + 499);
    if (error) return { ...workspace, activity: [] as FollowUpActivity[], historyAvailable: false };
    activity.push(...data);
    if (data.length < 500) break;
  }
  return { ...workspace, activity, historyAvailable: true };
});

// Keep payment metadata out of the follow-up composer payload.
export const recentPaymentsForCollection = cache(async () => {
  const { company } = await workspaceData();
  const db = await createClient();
  const daysAgo = new Date();
  daysAgo.setUTCDate(daysAgo.getUTCDate() - 2);
  const recent = new Map<string, string>();
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db.from("invoice_payments").select("id,invoice_id,payment_date")
      .eq("company_id", company.id).gte("payment_date", daysAgo.toISOString().slice(0, 10))
      .lte("payment_date", todayUTC()).order("id").range(offset, offset + 499);
    if (error) return new Map<string, string>();
    for (const row of data) {
      if (row.payment_date > (recent.get(row.invoice_id) ?? "")) recent.set(row.invoice_id, row.payment_date);
    }
    if (data.length < 500) return recent;
  }
});
