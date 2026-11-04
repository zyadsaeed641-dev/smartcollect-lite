import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser, workspaceDestination } from "@/lib/auth/context";
import { login } from "@/lib/auth/actions";
import { AuthForm } from "@/components/auth-form";
import { supabaseConfig } from "@/lib/supabase/config";
export const metadata: Metadata = {
  title: "Sign in to your workspace",
  description:
    "Sign in to access your company’s SmartCollect invoice workspace.",
};
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ signed_out?: string }>;
}) {
  const user = await currentUser();
  if (user) redirect(await workspaceDestination(user.id));
  const configured = !!supabaseConfig();
  const { signed_out } = await searchParams;
  return (
    <>
      <div className="eyebrow">WELCOME BACK</div>
      <h1>
        Your workspace awaits<span aria-hidden="true">.</span>
      </h1>
      <p>Sign in to your SmartCollect account.</p>
      {signed_out === "1" && (
        <p role="status" className="form-message">
          You’re signed out.
        </p>
      )}
      {!configured && (
        <p role="alert" className="form-error">
          Sign in is temporarily unavailable. Please try again later.
        </p>
      )}
      <AuthForm action={login} kind="login" disabled={!configured} />
      <p className="auth-options">
        <Link className="auth-link" href="/forgot-password">
          Forgot password?
        </Link>
        <Link className="auth-link" href="/resend-confirmation">
          Resend confirmation email
        </Link>
      </p>
      <p>
        New here?{" "}
        <Link className="auth-link" href="/signup">
          Create an account
        </Link>
      </p>
    </>
  );
}
