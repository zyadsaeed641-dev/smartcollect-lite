import "server-only";
import { createClient } from "@/lib/supabase/server";
import { freeProvider, groqEndpoint, groqModel } from "@/lib/reminders/chat";

export const inferenceConfig = () => {
  if (!process.env.NEXT_PUBLIC_SMARTCOLLECT_STAGE_ORIGIN)
    return freeProvider(process.env);
  // A separate, branch-scoped secret opts staging in. Never inherit the production key.
  return freeProvider({
    REMINDER_AI_FREE_TIER: "groq",
    REMINDER_AI_ENDPOINT: groqEndpoint,
    REMINDER_AI_MODEL: groqModel,
    REMINDER_AI_KEY: process.env.SMARTCOLLECT_STAGING_GROQ_KEY,
  });
};

export async function reserveInference(company: string) {
  const db = await createClient();
  const result = await db.rpc("reserve_free_inference", { p_company: company });
  return !result.error && result.data === true;
}
