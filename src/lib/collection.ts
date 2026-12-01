import { daysFromDue, eligibleReminder } from "./follow-ups.ts";
import type { FollowUpActivity } from "./follow-ups.ts";
import { outstandingMinor } from "./ledger.ts";
import type { Invoice } from "./supabase/database.ts";

export function collectionRecommendations(invoices: Invoice[], history: FollowUpActivity[], today: string, recentPayments: ReadonlyMap<string, string> = new Map()) {
  const activity = new Map<string, { count: number; last: string }>();
  for (const row of history) {
    const previous = activity.get(row.invoice_id);
    const date = row.recorded_at.slice(0, 10);
    activity.set(row.invoice_id, {
      count: (previous?.count ?? 0) + 1,
      last: previous && previous.last > date ? previous.last : date,
    });
  }
  const candidates = invoices.filter(eligibleReminder);
  const highest = new Map<string, bigint>();
  for (const invoice of candidates) {
    const balance = outstandingMinor(invoice);
    if (balance > (highest.get(invoice.currency) ?? 0n)) highest.set(invoice.currency, balance);
  }
  return candidates.flatMap((invoice) => {
    const days = daysFromDue(invoice.due_on, today);
    if (days < -7) return [];
    const followUp = activity.get(invoice.id);
    const recent = !!followUp && daysFromDue(followUp.last, today) < 3;
    const paymentDate = recentPayments.get(invoice.id);
    const largest = outstandingMinor(invoice) === highest.get(invoice.currency);
    const score = (days >= 14 ? 5 : days > 0 ? 3 : 1) + Number(largest) - (recent ? 2 : 0) - Number(!!paymentDate);
    const priority = score >= 5 ? "High" : score >= 3 ? "Medium" : "Low";
    const reason = [
      days > 0 ? `${days} days overdue` : days === 0 ? "Due today" : `Due in ${-days} days`,
      largest ? `Largest outstanding invoice balance in ${invoice.currency}` : null,
      followUp ? `${followUp.count} recorded follow-ups, last on ${followUp.last}` : null,
      paymentDate ? `Payment recorded for ${paymentDate}` : null,
      !paymentDate && invoice.paid_amount_minor > 0 ? "Partial payment reflected in balance" : null,
    ].filter(Boolean).join(" · ");
    const action = recent ? "Review recent contact before following up" : paymentDate ? "Review recent payment before contacting" : days > 0 ? "Prepare a payment reminder" : "Review the upcoming payment";
    return [{ invoice, days, score, priority, reason, action }];
  }).sort((a, b) => b.score - a.score || b.days - a.days || a.invoice.id.localeCompare(b.invoice.id));
}

export function outstandingByCurrency(invoices: Invoice[]) {
  const totals = new Map<string, bigint>();
  for (const invoice of invoices.filter(eligibleReminder)) {
    totals.set(invoice.currency, (totals.get(invoice.currency) ?? 0n) + outstandingMinor(invoice));
  }
  return [...totals].sort(([a], [b]) => a.localeCompare(b));
}

export const collectionQuestions = {
  today: "Who should I contact today?",
  overdue: "Which invoices are overdue?",
  balances: "How much am I waiting to receive?",
  clients: "Which clients have the largest outstanding balances?",
  week: "What payments are expected this week?",
  summary: "Summarize my collection situation",
  draft: "Help me write a payment reminder",
} as const;
export type CollectionQuestion = keyof typeof collectionQuestions;
export function collectionQuestion(value: unknown): CollectionQuestion {
  return typeof value === "string" && Object.hasOwn(collectionQuestions, value) ? value as CollectionQuestion : "summary";
}
