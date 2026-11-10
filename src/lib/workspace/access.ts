import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export const readOnlyMessage =
  "Your trial has ended. You can still view and export your data. Contact us to activate your subscription before making changes.";

export const companyAccess = cache(async (companyId: string) => {
  const db = await createClient();
  const { data, error } = await db.rpc("get_company_access", { p_company_id: companyId });
  if (error || !data || data.length !== 1)
    throw new Error("We couldn’t verify workspace access. Please try again.");
  return data[0];
});
