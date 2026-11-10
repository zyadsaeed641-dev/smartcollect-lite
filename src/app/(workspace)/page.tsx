import { companyAccess } from "@/lib/workspace/access";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  ArrowRight,
  Sparkles,
  Send,
} from "lucide-react";
import { EmptyState } from "@/components/ui";
import { DashboardFinances } from "@/components/dashboard-finances";
import { dashboardCurrencies } from "@/lib/dashboard-currencies";
import { InvoiceTable } from "@/components/invoice-table";
import { workspaceData } from "@/lib/workspace/queries";
import {
  todayUTC,
  collectionStatus,
} from "@/lib/ledger";

export const metadata: Metadata = {
  description:
    "Track outstanding balances, overdue invoices, and recent payments in your company workspace.",
  title: {
    absolute: "Dashboard — Invoice and cash flow overview | SmartCollect Lite",
  },
};
export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{
    welcome?: string;
    confirmed?: string;
    password_reset?: string;
  }>;
}) {
  const { user, company, invoices, clients } = await workspaceData();
  const access = await companyAccess(company.id);
  const reportingDate = todayUTC();
  const overdueCount = invoices.filter(
    (i) => collectionStatus(i, reportingDate) === "Overdue",
  ).length;
  const { welcome, confirmed, password_reset } = await searchParams;
  return (
    <>
      {confirmed === "1" && (
        <p className="form-message" role="status">
          Your email is confirmed. You’re signed in.
        </p>
      )}
      {password_reset === "1" && (
        <p className="form-message" role="status">
          Your password has been updated. You’re signed in.
        </p>
      )}
      {welcome === "1" && (
        <p role="status" className="form-message">
          Your company workspace is ready. Add a client and your first invoice
          to get started.
        </p>
      )}
      <div className="page-heading">
        <div>
          <div className="eyebrow">A LITTLE CLARITY FOR YOUR DAY</div>
          <h1>
            Your cash flow, in focus<span>.</span>
          </h1>
          <p>Your company’s balances, recent invoices, and next follow-ups.</p>
        </div>
        <div className="date-chip">
          <CalendarDays size={16} aria-hidden="true" />
          {new Intl.DateTimeFormat("en-GB", {
            day: "numeric",
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          }).format(new Date(reportingDate))}
        </div>
      </div>
      <DashboardFinances
        key={`${user.id}:${company.id}`}
        rows={dashboardCurrencies(invoices, reportingDate, company.default_currency)}
        defaultCurrency={company.default_currency}
        userId={user.id}
        companyId={company.id}
        asOf={reportingDate}
      />
      <section className="insight-banner">
        <span className="insight-icon">
          <Sparkles size={22} aria-hidden="true" />
        </span>
        <div>
          <strong>Good work deserves to get paid.</strong>
          <p>
            You have {overdueCount} overdue{" "}
            {overdueCount === 1 ? "invoice" : "invoices"}. A friendly follow-up
            could make all the difference.
          </p>
        </div>
        <Link href="/follow-ups">
          Review follow-ups <ArrowRight size={17} aria-hidden="true" />
        </Link>
      </section>
      {access.can_write && <div className="workspace-actions">
        <Link className="primary-button" href="/invoices/new">
          Create invoice
        </Link>
        <Link className="auth-link" href="/clients/new">
          Create client
        </Link>
      </div>}
      <section className="panel invoices-panel">
        <div className="panel-heading">
          <div>
            <h2>
              Recent invoices{" "}
              <span className="number-pill">{invoices.length}</span>
            </h2>
            <p>A clear picture of what’s coming in.</p>
          </div>
          <Link className="text-link" href="/invoices">
            View all invoices <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
        </div>
        <InvoiceTable
          items={invoices.slice(0, 8)}
          clients={clients}
          asOf={reportingDate}
          preview
        />
      </section>
      <div className="bottom-grid">
        <section className="panel followup-panel">
          <div className="panel-heading">
            <div>
              <h2>
                <Send size={17} aria-hidden="true" /> Upcoming follow-ups
              </h2>
              <p>Your next gentle nudges, all in one place.</p>
            </div>
            <span className="subtle-pill">Manual mode</span>
          </div>
          <EmptyState
            title="Nothing scheduled. A little breathing room."
            description="Your scheduled follow-ups will appear here. For now, you’re in control of every conversation."
          />
        </section>
        <section className="balance-card">
          <div className="eyebrow">A HEALTHIER CASH FLOW</div>
          <svg
            className="decorative-star"
            aria-hidden="true"
            viewBox="0 0 100 100"
            fill="none"
          >
            <path
              d="M50 8v84M8 50h84M20 20l60 60M20 80l60-60"
              stroke="currentColor"
              strokeWidth="9"
            />
          </svg>
          <h2>
            More time for
            <br />
            your next big idea.
          </h2>
          <p>
            Keep your invoices organised and your client relationships feeling
            human.
          </p>
          <Link href="/clients">
            Meet your clients <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
        </section>
      </div>
      <p className="workspace-note">
        Your company’s invoice records. Paid statuses are recorded manually; no
        payments or emails are sent.
      </p>
    </>
  );
}
