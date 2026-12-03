"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { siteOrigin, supabaseConfig } from "@/lib/supabase/config";
import { currentCompany, requireUser, workspaceDestination } from "./context";
import { companyName, credentials, type FormState } from "./validation";

import { cookies } from "next/headers";
import { consumeLink } from "./link-cookies";
import {
  emailAddress,
  newPassword,
  cooldownRemaining,
  hasRecoveryMethod,
  emailRequestFeedback,
  emailSendingLimited,
} from "./links";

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
  let userId: string | undefined;
  try {
    const supabase = await createClient({ writable: true });
    const { data, error } = await supabase.auth.signInWithPassword(values);
    userId = data.user?.id;
    if (error || !userId)
      return {
        error:
          "We couldn’t sign you in. Check your email, password and email confirmation, then try again.",
      };
  } catch {
    return unavailable;
  }
  revalidatePath("/", "layout");
  redirect(await workspaceDestination(userId!));
}

export async function signup(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = credentials(form, true);
  if (!values)
    return {
      error: "Use a valid email address and a password of at least 12 characters and at most 72 bytes.",
    };
  const origin = siteOrigin();
  if (!supabaseConfig() || !origin) return unavailable;
  let signedIn: string | undefined;
  try {
    const supabase = await createClient({ writable: true });
    const { data, error } = await supabase.auth.signUp({
      ...values,
      options: { emailRedirectTo: new URL("/auth/confirm", origin).toString() },
    });
    if (error) {
      if (emailSendingLimited(error))
        return {
          error:
            "Confirmation emails are temporarily limited. Please wait before trying again, or sign in if you already have an account.",
        };
      return {
        error:
          "We couldn’t create your account. Try again later, or sign in if you already have an account.",
      };
    }
    signedIn = data.session ? data.user?.id : undefined;
  } catch {
    return unavailable;
  }
  if (!signedIn)
    return {
      message:
        "Check your email for a confirmation link. If this address can be registered, you’ll receive a message shortly. Open the link to confirm your address and continue to your workspace.",
    };
  revalidatePath("/", "layout");
  redirect(await workspaceDestination(signedIn));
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

const confirmationError = {
  error:
    "This confirmation link is invalid, expired, or already used. Your email may already be confirmed: try signing in. If you still need to confirm, request a new confirmation email.",
  terminal: true,
};
export async function confirmEmail(
  _previous: FormState,
  _form: FormData,
): Promise<FormState> {
  void _previous;
  void _form;
  if (!supabaseConfig()) return unavailable;
  const proof = await consumeLink("confirmation");
  if (!proof) return confirmationError;
  let userId: string | undefined;
  try {
    const supabase = await createClient({ writable: true });
    const result =
      "code" in proof
        ? await supabase.auth.exchangeCodeForSession(proof.code)
        : await supabase.auth.verifyOtp(proof);
    if (result.error || !result.data.session || !result.data.user)
      return confirmationError;
    userId = result.data.user.id;
  } catch {
    return confirmationError;
  }
  revalidatePath("/", "layout");
  const destination = await workspaceDestination(userId);
  redirect(destination + "?confirmed=1");
}

// Generic responses deliberately do not reveal whether an account exists.
// Provider failures are logged without email addresses or tokens. Supabase
// still enforces the authoritative delivery limits.
async function requestEmail(
  kind: "confirmation" | "recovery",
  form: FormData,
): Promise<FormState> {
  const email = emailAddress(form);
  if (!email) return { error: "Enter a valid email address." };
  const origin = siteOrigin();
  if (!origin || !supabaseConfig())
    return {
      error:
        "Email requests are temporarily unavailable. Please try again later.",
    };
  const store = await cookies();
  const name =
    kind === "confirmation" ? "sc-confirmation-request" : "sc-recovery-request";
  const existing = cooldownRemaining(store.get(name)?.value);
  const retryAt = existing || Date.now() + 60_000;
  const result = {
    message: emailRequestFeedback(kind),
    retryAt,
  };
  if (existing) return result;
  store.set(name, String(retryAt), {
    httpOnly: true,
    secure: origin.startsWith("https:"),
    sameSite: "lax",
    path: "/",
    maxAge: 60,
  });
  try {
    const supabase = await createClient({ writable: true });
    const response =
      kind === "confirmation"
        ? await supabase.auth.resend({
            type: "signup",
            email,
            options: {
              emailRedirectTo: new URL("/auth/confirm", origin).toString(),
            },
          })
        : await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: new URL("/auth/recovery", origin).toString(),
          });
    if (response.error) {
      // Never log submitted addresses, tokens or full provider messages.
      console.warn("[auth-email] Provider rejected request", {
        purpose: kind,
        status: response.error.status,
        code: response.error.code ?? "unknown",
      });
    }
    // Keep feedback identical for successful, rejected and unknown-account cases.
    return result;
  } catch {
    return {
      error:
        "We couldn’t request an email right now. Please wait a minute and try again.",
      retryAt,
    };
  }
}
export async function resendConfirmation(_previous: FormState, form: FormData) {
  return requestEmail("confirmation", form);
}
export async function requestPasswordReset(
  _previous: FormState,
  form: FormData,
) {
  return requestEmail("recovery", form);
}

const recoveryError = {
  error:
    "This recovery link is invalid, expired, or already used. Request a new recovery email, or sign in if you know your password.",
  terminal: true,
};
export async function resetPassword(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const password = newPassword(form);
  if (!password)
    return {
      error:
        "Use a password of at least 12 characters and at most 72 bytes and enter the same password in both fields.",
    };
  if (!supabaseConfig()) return unavailable;
  const proof = await consumeLink("recovery");
  if (!proof) return recoveryError;
  let userId: string;
  try {
    const supabase = await createClient({ writable: true });
    const result =
      "code" in proof
        ? await supabase.auth.exchangeCodeForSession(proof.code)
        : await supabase.auth.verifyOtp({ ...proof, type: "recovery" });
    if (result.error || !result.data.session || !result.data.user)
      return recoveryError;
    if ("code" in proof) {
      // A caller-controlled query/cookie or redirectType does not prove recovery.
      const claims = await supabase.auth.getClaims();
      if (claims.error || !hasRecoveryMethod(claims.data?.claims))
        return recoveryError;
    }
    const updated = await supabase.auth.updateUser({ password });
    if (updated.error || !updated.data.user)
      return {
        error:
          "We couldn’t update your password. Request a new recovery email and choose a different password, then try again.",
        terminal: true,
      };
    userId = updated.data.user.id;
  } catch {
    return {
      error:
        "We couldn’t complete the reset. Request a new recovery email and try again.",
      terminal: true,
    };
  }
  revalidatePath("/", "layout");
  redirect((await workspaceDestination(userId)) + "?password_reset=1");
}
