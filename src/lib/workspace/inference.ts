import "server-only";
import { createClient } from "@/lib/supabase/server";
import { freeProvider } from "@/lib/reminders/chat";

export const inferenceConfig = () => {
  // Staging keeps templates unless explicitly enabled with branch-scoped Functions variables.
  if (
    process.env.NEXT_PUBLIC_SMARTCOLLECT_STAGE_ORIGIN &&
    process.env.SMARTCOLLECT_STAGING_AI !== "enabled"
  ) return {};
  return freeProvider(process.env);
};

export async function reserveInference(company: string) {
  const db = await createClient();
  const result = await db.rpc("reserve_free_inference", { p_company: company });
  return !result.error && result.data === true;
}
