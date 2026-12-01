import "server-only";
import { cache } from "react";
import { workspaceData } from "./queries";
import { createClient } from "@/lib/supabase/server";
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
