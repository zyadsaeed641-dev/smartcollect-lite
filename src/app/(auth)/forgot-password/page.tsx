import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { AuthForm } from "@/components/auth-form";
import { requestPasswordReset } from "@/lib/auth/actions";
import { cooldownRemaining } from "@/lib/auth/links";
export const metadata: Metadata = {
  title: "Reset your password",
  description:
    "Request a secure password recovery email for your SmartCollect account.",
};
export default async function Forgot() {
  return (
    <>
      <div className="eyebrow">A FRESH START</div>
      <h1>
        Forgot your password<span aria-hidden="true">?</span>
      </h1>
      <p>
        Enter your email address. We’ll send a recovery link if the account can
        receive one.
      </p>
      <AuthForm
        action={requestPasswordReset}
        kind="forgot"
        initialRetryAt={cooldownRemaining(
          (await cookies()).get("sc-recovery-request")?.value,
        )}
      />
      <p>
        <Link className="auth-link" href="/login">
          Back to sign in
        </Link>
      </p>
    </>
  );
}
