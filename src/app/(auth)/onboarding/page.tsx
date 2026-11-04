import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentCompany, requireUser } from "@/lib/auth/context";
import { createCompany } from "@/lib/auth/actions";
import { AuthForm } from "@/components/auth-form";
import { LogoutButton } from "@/components/logout-button";
export const metadata: Metadata = {
  title: "Set up your company",
  description:
    "Create your company workspace to start exploring SmartCollect’s invoice dashboard.",
};
export default async function Onboarding({
  searchParams,
}: {
  searchParams: Promise<{ confirmed?: string; password_reset?: string }>;
}) {
  const notice = await searchParams;
  const user = await requireUser();
  if (await currentCompany(user.id)) redirect("/");
  return (
    <>
      {notice.confirmed === "1" && (
        <p className="form-message" role="status">
          Your email is confirmed. You’re signed in.
        </p>
      )}
      {notice.password_reset === "1" && (
        <p className="form-message" role="status">
          Your password has been updated. You’re signed in.
        </p>
      )}
      <div className="eyebrow">YOUR NEXT CHAPTER</div>
      <h1>
        A home for your work<span aria-hidden="true">.</span>
      </h1>
      <p>
        Signed in as <strong>{user.email}</strong>. You don’t belong to a
        company yet.
      </p>
      <AuthForm action={createCompany} kind="company" />
      <p>
        Expecting an invitation? Ask your company owner to add your registered
        account.
      </p>
      <details className="account-details">
        <summary>Your account ID</summary>
        <p>{user.id}</p>
      </details>
      <LogoutButton />
    </>
  );
}
