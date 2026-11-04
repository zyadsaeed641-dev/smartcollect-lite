import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { AuthForm } from "@/components/auth-form";
import { resendConfirmation } from "@/lib/auth/actions";
import { cooldownRemaining } from "@/lib/auth/links";
export const metadata: Metadata = {
  title: "Resend confirmation email",
  description:
    "Request a fresh email confirmation link for your SmartCollect account.",
};
export default async function Resend() {
  return (
    <>
      <div className="eyebrow">LET’S GET YOU STARTED</div>
      <h1>
        Check your inbox<span aria-hidden="true">.</span>
      </h1>
      <p>
        Request a new confirmation email. If you already confirmed your address,
        you can sign in.
      </p>
      <AuthForm
        action={resendConfirmation}
        kind="resend"
        initialRetryAt={cooldownRemaining(
          (await cookies()).get("sc-confirmation-request")?.value,
        )}
      />
      <p>
        <Link className="auth-link" href="/login">
          Sign in
        </Link>
      </p>
    </>
  );
}
