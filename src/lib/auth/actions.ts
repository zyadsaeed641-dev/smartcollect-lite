"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { siteOrigin, supabaseConfig } from "@/lib/supabase/config";
import { currentCompany, requireUser } from "./context";
import {
  companyName,
  credentials,
  confirmationPayload,
  type FormState,
} from "./validation";

const unavailable = {
  error: "Sign in is temporarily unavailable. Please try again later.",
};

export async function login(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = credentials(form);
  if (!values) return { error: "Enter a valid email address and password." };
  if (!supabaseConfig()) return unavailable;
  try {
    const supabase = await createClient({ writable: true });
    const { error } = await supabase.auth.signInWithPassword(values);
    if (error)
      return {
        error:
          "We couldn’t sign you in. Check your email, password and email confirmation, then try again.",
      };
  } catch {
    return unavailable;
  }
  revalidatePath("/", "layout");
  redirect("/onboarding");
}

export async function signup(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = credentials(form, true);
  if (!values)
    return {
      error: "Use a valid email address and a password of 12–128 characters.",
    };
  const origin = siteOrigin();
  if (!supabaseConfig() || !origin) return unavailable;
  let signedIn = false;
  try {
    const supabase = await createClient({ writable: true });
    const { data, error } = await supabase.auth.signUp({
      ...values,
      options: { emailRedirectTo: new URL("/auth/confirm", origin).toString() },
    });
    if (error)
      return {
        error:
          "We couldn’t create your account. Try again later, or sign in if you already have an account.",
      };
    signedIn = !!data.session;
  } catch {
    return unavailable;
  }
  if (!signedIn)
    return {
      message:
        "Check your email for a confirmation link. If this address can be registered, you’ll receive a message shortly. You can then sign in.",
    };
  revalidatePath("/", "layout");
  redirect("/onboarding");
}

export async function logout(): Promise<FormState> {
  if (!supabaseConfig()) redirect("/login");
  try {
    const supabase = await createClient({ writable: true });
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) return { error: "We couldn’t sign you out. Please try again." };
  } catch {
    return { error: "We couldn’t sign you out. Please try again." };
  }
  revalidatePath("/", "layout");
  redirect("/login?signed_out=1");
}

export async function createCompany(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  if (await currentCompany(user.id)) redirect("/");
  const name = companyName(form);
  if (!name)
    return { error: "Enter a company name between 1 and 200 characters." };
  try {
    const supabase = await createClient({ writable: true });
    // The existing RPC assigns the owner from auth.uid() and generates the UUID.
    // Ignore any submitted company/user IDs; no membership table writes are made.
    const { data, error } = await supabase.rpc("create_company", {
      p_name: name,
    });
    if (error || !data)
      return {
        error:
          "We couldn’t create your company. Please try again. If you were invited to a company, ask its owner to check your membership.",
      };
  } catch {
    return { error: "We couldn’t create your company. Please try again." };
  }
  revalidatePath("/", "layout");
  redirect("/?welcome=1");
}

export async function confirmEmail(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  if (!supabaseConfig()) return unavailable;
  const payload = confirmationPayload(form);
  if (!payload)
    return {
      error:
        "This confirmation link is invalid. Return to sign in or sign up again to request a new email.",
    };
  try {
    const supabase = await createClient({ writable: true });
    const { error } =
      "code" in payload
        ? await supabase.auth.exchangeCodeForSession(payload.code)
        : await supabase.auth.verifyOtp(payload);
    if (error)
      return {
        error:
          "This confirmation link has expired or was already used. Return to sign in, or sign up again to request a new email.",
      };
  } catch {
    return unavailable;
  }
  revalidatePath("/", "layout");
  redirect("/onboarding");
}
