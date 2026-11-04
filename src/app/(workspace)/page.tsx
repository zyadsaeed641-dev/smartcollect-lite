import type { Metadata } from "next";
import { requireWorkspace } from "@/lib/auth/context";
import Link from "next/link";
import {
  ArrowUpRight,
  Wallet,
  Clock3,
  CircleCheck,
  CalendarDays,
  ArrowRight,
  Sparkles,
  Send,
} from "lucide-react";
import { StatCard, EmptyState } from "@/components/ui";
import { InvoiceTable } from "@/components/invoice-table";
import {
  invoices,
  money,
  invoiceSummary,
  invoiceCount,
  reportingDate,
  reportingMonth,
} from "@/lib/data";

export const metadata: Metadata = {
  description:
    "Track outstanding balances, overdue invoices, and recent payments in your demo agency workspace.",
  title: {
    absolute: "Dashboard — Invoice and cash flow overview | SmartCollect Lite",
  },
};
export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string }>;
}) {
  await requireWorkspace();
  const { welcome } = await searchParams;
  const summary = invoiceSummary(invoices);
  return (
    <>
      {welcome === "1" && (
        <p role="status" className="form-message">
          Your company workspace is ready. The invoices below are fictional demo
          data.
        </p>
      )}
      <div className="page-heading">
        <div>
          <div className="eyebrow">A LITTLE CLARITY FOR YOUR DAY</div>
          <h1>
            Your cash flow, in focus<span>.</span>
          </h1>
          <p>
            Your demo agency’s balances, recent invoices, and next follow-ups.
          </p>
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
      <section className="stats" aria-label="Invoice summary">
        <StatCard
          label="Total outstanding"
          value={money(summary.outstanding.amount)}
          detail={`Across ${summary.outstanding.count} unpaid ${summary.outstanding.count === 1 ? "invoice" : "invoices"}`}
          tone="green"
          icon={Wallet}
        />
        <StatCard
          label="Overdue"
          value={money(summary.overdue.amount)}
          detail={`${invoiceCount(summary.overdue.count)} ${summary.overdue.count === 1 ? "needs" : "need"} a nudge`}
          tone="red"
          icon={Clock3}
        />
        <StatCard
          label="Due soon"
          value={money(summary.dueSoon.amount)}
          detail={`${invoiceCount(summary.dueSoon.count)} due soon`}
          tone="amber"
          icon={CalendarDays}
        />
        <StatCard
          label="Paid this month"
          value={money(summary.paidThisMonth.amount)}
          detail={`${invoiceCount(summary.paidThisMonth.count)} paid in ${reportingMonth}`}
          tone="green"
          icon={CircleCheck}
        />
      </section>
      <section className="insight-banner">
        <span className="insight-icon">
          <Sparkles size={22} aria-hidden="true" />
        </span>
        <div>
          <strong>Good work deserves to get paid.</strong>
          <p>
            You have {summary.overdue.count} overdue{" "}
            {summary.overdue.count === 1 ? "invoice" : "invoices"}. A friendly
            follow-up could make all the difference.
          </p>
        </div>
        <Link href="/follow-ups">
          Review follow-ups <ArrowRight size={17} aria-hidden="true" />
        </Link>
      </section>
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
        <InvoiceTable />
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
      <p className="mock-note">
        Fictional data for a quieter kind of demo. No payments or emails are
        sent.
      </p>
    </>
  );
}
