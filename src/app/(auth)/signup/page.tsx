import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/context";
import { signup } from "@/lib/auth/actions";
import { AuthForm } from "@/components/auth-form";
import { siteOrigin, supabaseConfig } from "@/lib/supabase/config";
export const metadata: Metadata = {
  title: "Create your SmartCollect account",
  description:
    "Create a SmartCollect account and take the first step towards your company workspace.",
};
export default async function Signup() {
  if (await currentUser()) redirect("/onboarding");
  const configured = !!supabaseConfig() && !!siteOrigin();
  return (
    <>
      <div className="eyebrow">A CALMER WORKSPACE</div>
      <h1>
        Make room for clarity<span aria-hidden="true">.</span>
      </h1>
      <p>Create your account, then set up your company.</p>
      {!configured && (
        <p role="alert" className="form-error">
          Account creation is temporarily unavailable. Please try again later.
        </p>
      )}
      <AuthForm action={signup} kind="signup" disabled={!configured} />
      <p>
        Already have an account?{" "}
        <Link href="/login" className="auth-link">
          Sign in
        </Link>
      </p>
    </>
  );
}
