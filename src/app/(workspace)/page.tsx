import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
} from "lucide-react";
import { DashboardFinances } from "@/components/dashboard-finances";
import { dashboardCurrencies } from "@/lib/dashboard-currencies";
import { InvoiceTable } from "@/components/invoice-table";
import { followUpData, recentPaymentsForCollection } from "@/lib/workspace/follow-up-queries";
import { CollectionRecommendations } from "@/components/collection-recommendations";
import { collectionRecommendations } from "@/lib/collection";
import {
  todayUTC,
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
  const { user, company, invoices, clients, activity, historyAvailable } = await followUpData();
  const recentPayments = await recentPaymentsForCollection();
  const reportingDate = todayUTC();
  const actions = collectionRecommendations(invoices, activity, reportingDate, recentPayments).slice(0, 4);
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
      <CollectionRecommendations rows={actions} clients={clients} historyAvailable={historyAvailable} />
      <div className="workspace-actions">
        <Link className="primary-button" href="/invoices/new">
          Create invoice
        </Link>
        <Link className="auth-link" href="/clients/new">
          Create client
        </Link>
      </div>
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
      <p className="workspace-note">
        Your company’s invoice records. Paid statuses are recorded manually; no
        payments or emails are sent.
      </p>
    </>
  );
}
