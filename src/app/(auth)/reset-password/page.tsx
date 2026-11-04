import type { Metadata } from "next";
import Link from "next/link";
import { readLink } from "@/lib/auth/link-cookies";
import { AuthForm } from "@/components/auth-form";
import { resetPassword } from "@/lib/auth/actions";
export const metadata: Metadata = {
  title: "Choose a new password",
  description:
    "Securely update your SmartCollect password using your recovery email.",
  referrer: "no-referrer",
};
export default async function Reset() {
  const proof = await readLink("recovery");
  return (
    <>
      <div className="eyebrow">BACK TO YOUR WORKSPACE</div>
      <h1>
        A new password<span aria-hidden="true">.</span>
      </h1>
      <p>
        Choose a new password for the account that received this link. Your
        company and invoice records will stay intact.
      </p>
      <AuthForm
        action={resetPassword}
        kind="reset"
        initialError={
          proof
            ? undefined
            : "Your recovery link is missing, invalid, expired, or already used. Request a new email to reset your password."
        }
      />
      <p>
        <Link className="auth-link" href="/forgot-password">
          Request a new recovery email
        </Link>{" "}
        ·{" "}
        <Link className="auth-link" href="/login">
          Sign in
        </Link>
      </p>
    </>
  );
}
