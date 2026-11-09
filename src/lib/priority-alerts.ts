import type { Client, Invoice } from "./supabase/database";

export type PriorityAlert = {
  invoiceId: string;
  invoiceNumber: string;
  clientName: string;
  kind: "followup" | "overdue" | "due-soon";
  currency: string;
  remainingMinor: string;
  daysUntilDue: number;
  dueOn: string;
  href: string;
};

export type PriorityAlertSummary = {
  total: number;
  alerts: PriorityAlert[];
};

const dayMs = 24 * 60 * 60 * 1000;
const priority = { followup: 0, overdue: 1, "due-soon": 2 };

// A read-only, per-request view of the current company's invoice records.
// "Follow-up needed" is a suggested action for invoices overdue >= 7 days;
// this does not claim that a manual reminder has never been sent.
// One alert per invoice: never duplicate overdue and follow-up suggestions.
export function priorityAlerts(
  invoices: readonly Invoice[],
  clients: readonly Client[],
  companyId: string,
  asOf: string,
): PriorityAlertSummary {
  const today = Date.parse(`${asOf}T00:00:00Z`);
  if (!Number.isFinite(today)) return { total: 0, alerts: [] };

  const clientsById = new Map(
    clients
      .filter((client) => client.company_id === companyId)
      .map((client) => [client.id, client.name]),
  );
  const relevant: PriorityAlert[] = [];

  for (const invoice of invoices) {
    if (invoice.company_id !== companyId || invoice.status !== "sent")
      continue;

    const amount = BigInt(invoice.total_amount_minor) - BigInt(invoice.paid_amount_minor);
    if (amount <= 0n) continue;

    const due = Date.parse(`${invoice.due_on}T00:00:00Z`);
    if (!Number.isFinite(due)) continue;
    const daysUntilDue = Math.round((due - today) / dayMs);
    if (daysUntilDue > 7) continue;

    const kind =
      daysUntilDue <= -7
        ? "followup"
        : daysUntilDue < 0
          ? "overdue"
          : "due-soon";

    relevant.push({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoice_number,
      clientName: clientsById.get(invoice.client_id) ?? "Unknown client",
      kind,
      currency: invoice.currency,
      remainingMinor: amount.toString(),
      daysUntilDue,
      dueOn: invoice.due_on,
      href: `/invoices/${invoice.id}/edit`,
    });
  }

  relevant.sort((a, b) => {
    const category = priority[a.kind] - priority[b.kind];
    if (category) return category;
    // Most overdue or closest due first. Amount breaks ties only inside
    // the same currency; comparing GBP and USD as if equal is misleading.
    if (a.daysUntilDue !== b.daysUntilDue)
      return a.daysUntilDue - b.daysUntilDue;
    if (a.currency === b.currency) {
      const amountA = BigInt(a.remainingMinor);
      const amountB = BigInt(b.remainingMinor);
      if (amountA !== amountB) return amountA > amountB ? -1 : 1;
    }
    return (
      a.dueOn.localeCompare(b.dueOn) ||
      a.currency.localeCompare(b.currency) ||
      a.invoiceId.localeCompare(b.invoiceId)
    );
  });

  return { total: relevant.length, alerts: relevant.slice(0, 5) };
}
