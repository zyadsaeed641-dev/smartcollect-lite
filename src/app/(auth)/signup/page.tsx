import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser, workspaceDestination } from "@/lib/auth/context";
import { signup } from "@/lib/auth/actions";
import { AuthForm } from "@/components/auth-form";
import { siteOrigin, supabaseConfig } from "@/lib/supabase/config";
export const metadata: Metadata = {
  title: "Create your SmartCollect account",
  description:
    "Create a SmartCollect account and take the first step towards your company workspace.",
};
export default async function Signup() {
  const user = await currentUser();
  if (user) redirect(await workspaceDestination(user.id));
  const configured = !!supabaseConfig() && !!siteOrigin();
  return (
    <>
      <div className="eyebrow">A CALMER WORKSPACE</div>
      <h1>
        Make room for clarity<span aria-hidden="true">.</span>
      </h1>
      <p>Create an account with your email and password. We’ll send you a
        confirmation link before setting up your company.</p>
      <p className="auth-next-step">
        Create account → Confirm email → Set up company
      </p>
      {!configured && (
        <p role="alert" className="form-error">
          Account creation is temporarily unavailable. Please try again later.
        </p>
      )}
      <AuthForm action={signup} kind="signup" disabled={!configured} />
      <p className="auth-options">
        <Link className="auth-link" href="/resend-confirmation">
          Resend confirmation email
        </Link>
      </p>
      <p>
        Already have an account?{" "}
        <Link href="/login" className="auth-link">
          Sign in
        </Link>
      </p>
    </>
  );
}
