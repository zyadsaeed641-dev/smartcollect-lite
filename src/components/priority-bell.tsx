"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Bell } from "lucide-react";
import { moneyMinor } from "@/lib/ledger";
import type { PriorityAlert } from "@/lib/priority-alerts";

const kindLabels: Record<PriorityAlert["kind"], string> = {
  followup: "Follow-up needed",
  overdue: "Overdue",
  "due-soon": "Due soon",
};

function dueLabel(days: number) {
  if (days < 0)
    return `${-days} ${days === -1 ? "day" : "days"} overdue`;
  if (days === 0) return "Due today";
  return `Due in ${days} ${days === 1 ? "day" : "days"}`;
}

export function PriorityBell({
  alerts,
  total,
}: {
  alerts: PriorityAlert[];
  total: number;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target))
        setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={root} className="priority-bell">
      <button
        ref={trigger}
        type="button"
        className="priority-bell-trigger"
        aria-label={
          total
            ? `Notifications: ${total} ${total === 1 ? "invoice needs" : "invoices need"} attention`
            : "Notifications: all caught up"
        }
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((current) => !current)}
      >
        <Bell size={19} aria-hidden="true" />
        {total > 0 && (
          <span className="priority-bell-count" aria-hidden="true">
            {total > 99 ? "99+" : total}
          </span>
        )}
      </button>
      {open && (
        <div
          id={id}
          className="priority-bell-panel"
          role="region"
          aria-label="Priority alerts"
        >
          <div className="priority-bell-heading">
            <div>
              <h2>Priority alerts</h2>
              <p>
                {total
                  ? `Showing ${alerts.length} of ${total} invoices needing attention`
                  : "All caught up"}
              </p>
            </div>
            <button
              type="button"
              className="priority-bell-close"
              onClick={() => {
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              Close
            </button>
          </div>
          {alerts.length ? (
            <ul className="priority-bell-list">
              {alerts.map((alert) => (
                <li key={alert.invoiceId}>
                  <Link
                    href={alert.href}
                    className="priority-bell-alert"
                    onClick={() => setOpen(false)}
                  >
                    <span className={`priority-bell-kind priority-bell-kind--${alert.kind}`}>
                      {kindLabels[alert.kind]}
                    </span>
                    <span className="priority-bell-client">
                      {alert.clientName}
                      <ArrowUpRight size={14} aria-hidden="true" />
                    </span>
                    <span className="priority-bell-meta">
                      {alert.invoiceNumber} · {dueLabel(alert.daysUntilDue)}
                    </span>
                    <strong>
                      {moneyMinor(alert.remainingMinor, alert.currency)}{" "}
                      <span>{alert.currency} remaining</span>
                    </strong>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="priority-bell-empty">
              No overdue or upcoming invoices need attention right now.
            </p>
          )}
          <Link
            href="/invoices"
            className="priority-bell-footer"
            onClick={() => setOpen(false)}
          >
            View all invoices <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      )}
    </div>
  );
}
