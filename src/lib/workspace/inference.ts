import "server-only";
import { createClient } from "@/lib/supabase/server";
import { freeProvider } from "@/lib/reminders/chat";

export const inferenceConfig = () => process.env.NEXT_PUBLIC_SMARTCOLLECT_STAGE_ORIGIN ? {} : freeProvider(process.env);

export async function reserveInference(company: string) {
  const db = await createClient();
  const result = await db.rpc("reserve_free_inference", { p_company: company });
  return !result.error && result.data === true;
}
