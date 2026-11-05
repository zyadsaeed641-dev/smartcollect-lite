import type { Invoice } from "./supabase/database";
import { currencySummaries } from "./ledger.ts";

export type DashboardCurrency = ReturnType<typeof dashboardCurrencies>[number];

// The four KPIs still come from the existing ledger calculation. The extra
// historical column uses the same fully-paid/as-of-date rules, without a month
// cutoff. Amounts stay strings of exact minor units for Server Component props.
export function dashboardCurrencies(
  invoices: readonly Invoice[],
  asOf: string,
  defaultCurrency: string,
) {
  const history = new Map<string, { count: number; paidCount: number; paid: bigint }>();
  for (const invoice of invoices) {
    const entry = history.get(invoice.currency) ?? { count: 0, paidCount: 0, paid: 0n };
    entry.count++;
    if (invoice.status === "paid" && invoice.paid_at && invoice.paid_at.slice(0, 10) <= asOf) {
      entry.paidCount++;
      entry.paid += BigInt(invoice.paid_amount_minor);
    }
    history.set(invoice.currency, entry);
  }
  return currencySummaries(invoices, asOf, defaultCurrency).map((summary) => {
    const entry = history.get(summary.currency);
    return {
      ...summary,
      invoiceCount: entry?.count ?? 0,
      paidToDate: { count: entry?.paidCount ?? 0, amount: (entry?.paid ?? 0n).toString() },
    };
  });
}

const priority = (row: DashboardCurrency) =>
  BigInt(row.outstanding.amount) > 0n ? 0 : BigInt(row.paidThisMonth.amount) > 0n ? 1 : 2;

export function orderedDashboardCurrencies(rows: readonly DashboardCurrency[]) {
  // Compare activity categories, never amounts in different currencies.
  return [...rows].sort((a, b) => priority(a) - priority(b) || a.currency.localeCompare(b.currency));
}

export function selectedDashboardCurrency(
  rows: readonly DashboardCurrency[],
  defaultCurrency: string,
  preferred: string | null = null,
) {
  const match = (code: string | null) => rows.find((row) => row.currency === code);
  return match(preferred) ?? match(defaultCurrency) ?? orderedDashboardCurrencies(rows)[0];
}
