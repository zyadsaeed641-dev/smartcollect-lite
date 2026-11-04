import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { supabaseConfig } from "@/lib/supabase/config";

export const currentUser = cache(async () => {
  if (!supabaseConfig()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    if (
      error.name === "AuthSessionMissingError" ||
      error.status === 400 ||
      error.status === 401 ||
      error.status === 403
    )
      return null;
    throw new Error("We couldn’t verify your session. Please try again.");
  }
  return data.user;
});

export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}

export const currentCompany = cache(async (userId: string) => {
  const supabase = await createClient();
  const { data: membership, error } = await supabase
    .from("company_memberships")
    .select("id,company_id")
    .eq("user_id", userId)
    .order("created_at")
    .order("id")
    .limit(1)
    .maybeSingle();
  if (error)
    throw new Error("We couldn’t load your workspace. Please try again.");
  if (!membership) return null;
  const { data: company, error: companyError } = await supabase
    .from("companies")
    .select("id,name,owner_user_id,default_currency,created_at,updated_at")
    .eq("id", membership.company_id)
    .single();
  if (companyError || !company)
    throw new Error("We couldn’t load your workspace. Please try again.");
  return company;
});

export async function requireWorkspace() {
  const user = await requireUser();
  const company = await currentCompany(user.id);
  if (!company) redirect("/onboarding");
  return { user, company };
}

export async function workspaceDestination(userId: string) {
  return (await currentCompany(userId)) ? "/" : "/onboarding";
}
