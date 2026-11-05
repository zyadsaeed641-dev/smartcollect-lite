import { Inbox, ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import type { CollectionStatus } from "@/lib/ledger";
export function StatusBadge({ status }: { status: CollectionStatus }) {
  return (
    <span className={`badge ${status.toLowerCase().replace(" ", "-")}`}>
      <span />
      {status}
    </span>
  );
}
export function EmptyState({
  title,
  description,
  headingLevel = 3,
}: {
  title: string;
  description: string;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className="empty-state">
      <span className="empty-icon" aria-hidden="true">
        <Inbox size={23} />
      </span>
      <Heading>{title}</Heading>
      <p>{description}</p>
    </div>
  );
}
export function StatCard({
  label,
  value,
  detail,
  tone,
  icon: Icon,
}: {
  label: string;
  value: ReactNode;
  detail: string;
  tone: string;
  icon: typeof ArrowUpRight;
}) {
  return (
    <article className="stat-card">
      <div className="stat-top">
        <span>{label}</span>
        <span className={`stat-icon ${tone}`} aria-hidden="true">
          <Icon size={18} />
        </span>
      </div>
      <strong className="stat-value">{value}</strong>
      <p>
        <span className={`stat-dot ${tone}`} aria-hidden="true" />
        {detail}
      </p>
    </article>
  );
}
