import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { confirmEmail } from "@/lib/auth/actions";
export const metadata: Metadata = {
  title: "Confirm your email",
  description:
    "Confirm your email address to continue to your SmartCollect account.",
  referrer: "no-referrer",
};
export default async function Confirm({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; type?: string; code?: string }>;
}) {
  const { token_hash, type, code } = await searchParams;
  const valid =
    !!code || (!!token_hash && ["email", "signup"].includes(type ?? ""));
  return (
    <>
      <div className="eyebrow">ONE LAST STEP</div>
      <h1>
        Confirm your email<span aria-hidden="true">.</span>
      </h1>
      {valid ? (
        <>
          <p>
            Continue to confirm your email address and sign in. Your link is
            used only after you press the button.
          </p>
          <AuthForm
            action={confirmEmail}
            kind="confirm"
            token={token_hash}
            type={type}
            code={code}
          />
        </>
      ) : (
        <p role="alert" className="form-error">
          This confirmation link is invalid. Return to sign in or use the full
          link from your email.
        </p>
      )}
      <p>
        <Link className="auth-link" href="/login">
          Back to sign in
        </Link>
      </p>
    </>
  );
}
