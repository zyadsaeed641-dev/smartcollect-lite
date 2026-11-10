import Link from "next/link";
import { companyAccess } from "@/lib/workspace/access";

export async function TrialStatus({ companyId }: { companyId: string }) {
  const access = await companyAccess(companyId);
  const end = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(access.ends_at));
  return <section className="trial-status" aria-label="Workspace access">
    <div><strong>{access.access_state === "active" ? "Subscription active" : access.access_state === "trial" ? `${access.days_remaining} ${access.days_remaining === 1 ? "day" : "days"} left in your free trial` : "Your workspace is read-only"}</strong>
      <p>{access.can_write ? `Access until ${end} UTC. No automatic charges.` : "Your trial has ended. You can still view and export your records."}</p></div>
    <Link className="auth-link" href="/settings">Access &amp; exports</Link>
  </section>;
}
