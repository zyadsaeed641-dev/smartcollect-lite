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
import { invoices, money, total } from "@/lib/data";
export default function Dashboard() {
  const outstanding = invoices
    .filter((i) => i.status !== "Paid")
    .reduce((s, i) => s + i.amount, 0);
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">A LITTLE CLARITY FOR YOUR DAY</div>
          <h1>
            Your cash flow, in focus<span>.</span>
          </h1>
          <p>Welcome back, Jamie. Here’s how your agency is doing.</p>
        </div>
        <div className="date-chip">
          <CalendarDays size={16} />3 November 2026
        </div>
      </div>
      <section className="stats" aria-label="Invoice summary">
        <StatCard
          label="Total outstanding"
          value={money(outstanding)}
          detail="Across 5 unpaid invoices"
          tone="green"
          icon={Wallet}
        />
        <StatCard
          label="Overdue"
          value={money(total("Overdue"))}
          detail="2 invoices need a nudge"
          tone="red"
          icon={Clock3}
        />
        <StatCard
          label="Due soon"
          value={money(total("Due soon"))}
          detail="Due in the next 7 days"
          tone="amber"
          icon={CalendarDays}
        />
        <StatCard
          label="Paid this month"
          value={money(total("Paid"))}
          detail="1 invoice paid in November"
          tone="green"
          icon={CircleCheck}
        />
      </section>
      <section className="insight-banner">
        <span className="insight-icon">
          <Sparkles size={22} />
        </span>
        <div>
          <strong>Good work deserves to get paid.</strong>
          <p>
            You have 2 overdue invoices. A friendly follow-up could make all the
            difference.
          </p>
        </div>
        <Link href="/follow-ups">
          Review follow-ups <ArrowRight size={17} />
        </Link>
      </section>
      <section className="panel invoices-panel">
        <div className="panel-heading">
          <div>
            <h2>
              Recent invoices <span className="number-pill">6</span>
            </h2>
            <p>A clear picture of what’s coming in.</p>
          </div>
          <Link className="text-link" href="/invoices">
            View all invoices <ArrowUpRight size={17} />
          </Link>
        </div>
        <InvoiceTable />
      </section>
      <div className="bottom-grid">
        <section className="panel followup-panel">
          <div className="panel-heading">
            <div>
              <h2>
                <Send size={17} /> Upcoming follow-ups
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
          <span className="decorative-star" aria-hidden="true">
            ✳︎
          </span>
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
            Meet your clients <ArrowUpRight size={17} />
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
