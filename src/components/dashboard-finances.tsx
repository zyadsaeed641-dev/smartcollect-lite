"use client";

import { useCallback, useId, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Wallet, Clock3, CalendarDays, CircleCheck } from "lucide-react";
import { StatCard } from "./ui";
import { moneyMinor, invoiceCount } from "@/lib/ledger";
import {
  orderedDashboardCurrencies,
  selectedDashboardCurrency,
  type DashboardCurrency,
} from "@/lib/dashboard-currencies";

const changeEvent = "smartcollect:dashboard-currency";
function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(changeEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(changeEvent, onChange);
  };
}
const serverPreference = () => null;

function financialValue(amount: string, currency: string) {
  const formatted = moneyMinor(amount, currency);
  const digits = formatted.search(/[0-9]/);
  // Allow long currency prefixes to wrap before the number on narrow cards,
  // rather than splitting a small amount in the middle of its decimal places.
  // <wbr> leaves the exact formatted text and copy/paste value unchanged.
  return digits > 0
    ? <>{formatted.slice(0, digits)}<wbr />{formatted.slice(digits)}</>
    : formatted;
}

export function DashboardFinances({
  rows,
  defaultCurrency,
  companyId,
  userId,
  asOf,
}: {
  rows: DashboardCurrency[];
  defaultCurrency: string;
  companyId: string;
  userId: string;
  asOf: string;
}) {
  const id = useId();
  const preferenceKey = `smartcollect:dashboard-currency:${userId}:${companyId}`;
  const readPreference = useCallback(() => {
    try {
      const value = window.sessionStorage.getItem(preferenceKey);
      return value?.length === 3 && /^[A-Z]{3}$/.test(value) ? value : null;
    } catch {
      return null;
    }
  }, [preferenceKey]);
  // A server snapshot avoids hydration mismatches; storage is a display
  // preference only and is never used for a query or company authorization.
  const remembered = useSyncExternalStore(subscribe, readPreference, serverPreference);
  const [choice, setChoice] = useState(() => ({
    key: preferenceKey,
    currency: selectedDashboardCurrency(rows, defaultCurrency)?.currency ?? defaultCurrency,
    manual: false,
  }));
  // Keep even the initial automatic choice during a live data refresh. Paying
  // the last invoice should show its zero balance, not jump to another currency.
  const preferred = choice.key === preferenceKey && choice.manual
    ? choice.currency
    : rows.some((row) => row.currency === remembered)
      ? remembered
      : choice.key === preferenceKey ? choice.currency : null;
  const summary = selectedDashboardCurrency(rows, defaultCurrency, preferred);
  const ordered = orderedDashboardCurrencies(rows);
  const unpaid = ordered.filter((row) => BigInt(row.outstanding.amount) > 0n);
  const other = ordered.filter((row) => BigInt(row.outstanding.amount) === 0n);
  const month = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(new Date(asOf));
  const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(asOf));
  function chooseCurrency(currency: string) {
    if (!rows.some((row) => row.currency === currency)) return;
    setChoice({ key: preferenceKey, currency, manual: true });
    try {
      window.sessionStorage.setItem(preferenceKey, currency);
      window.dispatchEvent(new Event(changeEvent));
    } catch {
      // The control still works when browser storage is unavailable.
    }
  }
  if (!summary) return null; // The server always supplies the configured fallback.
  const options = (items: DashboardCurrency[]) => items.map((row) => (
    <option key={row.currency} value={row.currency}>
      {row.currency}{row.currency === defaultCurrency ? " — company default" : ""}
    </option>
  ));
  return (
    <section className="dashboard-finances" aria-labelledby={`${id}-title`}>
      <div className="dashboard-currency-toolbar">
        <div>
          <h2 id={`${id}-title`}>Your balances</h2>
          <p id={`${id}-help`}>One currency at a time. No conversion or combined totals.</p>
        </div>
        <div className="form-field dashboard-currency-control">
          <label htmlFor={`${id}-currency`}>Dashboard currency</label>
          <select id={`${id}-currency`} value={summary.currency} aria-describedby={`${id}-help`} onChange={(event) => chooseCurrency(event.target.value)}>
            {unpaid.length > 0 && <optgroup label="Unpaid balances">{options(unpaid)}</optgroup>}
            {other.length > 0 && <optgroup label="No outstanding balance">{options(other)}</optgroup>}
          </select>
        </div>
      </div>
      {!rows.some((row) => row.currency === defaultCurrency) && (
        <p className="dashboard-default-note">Your company default is {defaultCurrency}. There are no invoices in that currency yet.</p>
      )}
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        Showing {summary.currency}. Total outstanding {moneyMinor(summary.outstanding.amount, summary.currency)}.
        Overdue {moneyMinor(summary.overdue.amount, summary.currency)}.
        Due soon {moneyMinor(summary.dueSoon.amount, summary.currency)}.
        Paid this month {moneyMinor(summary.paidThisMonth.amount, summary.currency)}.
      </p>
      <section id={`${id}-summary`} className="currency-summary" aria-label={`Invoice summary ${summary.currency}`}>
        <h3 className="currency-heading">{summary.currency} overview</h3>
        <div className="stats">
          <StatCard label="Total outstanding" value={financialValue(summary.outstanding.amount, summary.currency)}
            detail={summary.outstanding.count ? `Across ${summary.outstanding.count} unpaid ${summary.outstanding.count === 1 ? "invoice" : "invoices"}` : "No unpaid invoices"} tone="green" icon={Wallet} />
          <StatCard label="Overdue" value={financialValue(summary.overdue.amount, summary.currency)}
            detail={summary.overdue.count ? `${invoiceCount(summary.overdue.count)} ${summary.overdue.count === 1 ? "needs" : "need"} a nudge` : "No overdue invoices"} tone="red" icon={Clock3} />
          <StatCard label="Due soon" value={financialValue(summary.dueSoon.amount, summary.currency)}
            detail={summary.dueSoon.count ? `${invoiceCount(summary.dueSoon.count)} due soon` : "Nothing due within 7 days"} tone="amber" icon={CalendarDays} />
          <StatCard label="Paid this month" value={financialValue(summary.paidThisMonth.amount, summary.currency)}
            detail={summary.paidThisMonth.count ? `${invoiceCount(summary.paidThisMonth.count)} paid in ${month}` : `No fully paid invoices in ${month}`} tone="green" icon={CircleCheck} />
        </div>
        {summary.invoiceCount === 0 ? (
          <p className="dashboard-balance-note">No invoices yet. Your {summary.currency} totals will appear here. <Link className="auth-link" href="/invoices/new">Create your first invoice</Link>.</p>
        ) : BigInt(summary.outstanding.amount) === 0n && (
          <p className="dashboard-balance-note">No outstanding balance in {summary.currency}. {unpaid.length ? "Choose a currency with an unpaid balance to see what needs attention." : "Your invoice and payment records are kept in All currencies and Invoices."}</p>
        )}
      </section>
      <details className="dashboard-all-currencies">
        <summary>All currencies <span>({rows.length})</span></summary>
        <p id={`${id}-table-help`}>Each row is a separate currency. Select a currency to view its four cards. Scroll the table for more currencies or columns.</p>
        <div className="table-scroll dashboard-currency-scroll" tabIndex={0} role="region" aria-label="All currency balances" aria-describedby={`${id}-table-help`}>
          <table className="dashboard-currency-table">
            <caption className="sr-only">Balances and recorded payments by currency as of {date}</caption>
            <thead>
              <tr>
                <th scope="col">Currency</th>
                <th scope="col">Outstanding</th>
                <th scope="col">Paid this month</th>
                <th scope="col">Paid invoices to date</th>
              </tr>
            </thead>
            <tbody>
              {ordered.map((row) => (
                <tr key={row.currency}>
                  <th scope="row">
                    <button type="button" className="dashboard-currency-button" aria-label={`Show ${row.currency} summary`} aria-pressed={row.currency === summary.currency} aria-controls={`${id}-summary`} onClick={() => chooseCurrency(row.currency)}>{row.currency}</button>
                    <span className="currency-code">{invoiceCount(row.invoiceCount)}</span>
                  </th>
                  <td>{moneyMinor(row.outstanding.amount, row.currency)}</td>
                  <td>{moneyMinor(row.paidThisMonth.amount, row.currency)}</td>
                  <td>{moneyMinor(row.paidToDate.amount, row.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="dashboard-payment-note">Paid totals cover fully paid invoices recorded up to {date}. Outstanding balances deduct any recorded part payments. Older payments stay in “Paid invoices to date” and your invoice records. The currency selector changes these cards only; invoice lists still show all currencies.</p>
      </details>
    </section>
  );
}
