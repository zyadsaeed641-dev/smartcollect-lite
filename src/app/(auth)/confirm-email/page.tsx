import type { Metadata } from "next";
import Link from "next/link";
import { readLink } from "@/lib/auth/link-cookies";
import { confirmEmail } from "@/lib/auth/actions";
import { AuthForm } from "@/components/auth-form";
export const metadata: Metadata = {
  title: "Confirm your email",
  description:
    "Confirm your SmartCollect email and continue to your workspace.",
  referrer: "no-referrer",
};
export default async function ConfirmEmail() {
  const proof = await readLink("confirmation");
  return (
    <>
      <div className="eyebrow">ONE LAST STEP</div>
      <h1>
        Confirm your email<span aria-hidden="true">.</span>
      </h1>
      <p>
        Confirm your email to sign in and continue to your workspace. The link
        is used only when you press the button.
      </p>
      <AuthForm
        action={confirmEmail}
        kind="confirm"
        initialError={
          proof
            ? undefined
            : "This confirmation link is invalid, expired, or already used. Your email may already be confirmed: try signing in. Otherwise, request a new confirmation email."
        }
      />
      <p>
        <Link className="auth-link" href="/login">
          Sign in
        </Link>{" "}
        ·{" "}
        <Link className="auth-link" href="/resend-confirmation">
          Resend confirmation email
        </Link>
      </p>
    </>
  );
}
