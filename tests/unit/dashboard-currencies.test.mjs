import assert from "node:assert/strict";
import { test } from "node:test";
import { dashboardCurrencies, orderedDashboardCurrencies, selectedDashboardCurrency } from "../../src/lib/dashboard-currencies.ts";
import { currencySummaries, moneyMinor } from "../../src/lib/ledger.ts";

const asOf = "2026-11-05";
const invoice = (overrides = {}) => ({
  currency: "GBP", status: "sent", total_amount_minor: 10050,
  paid_amount_minor: 0, paid_at: null, issued_on: "2026-10-01", due_on: "2026-11-01", ...overrides,
});
const paid = (overrides = {}) => invoice({ status: "paid", paid_amount_minor: 10050, paid_at: "2026-11-05T01:00:00Z", ...overrides });

test("dashboard's four KPIs exactly preserve the existing per-currency ledger results", () => {
  const invoices = [
    invoice({ paid_amount_minor: 50 }), invoice({ due_on: "2026-11-12" }),
    invoice({ due_on: "2026-11-13" }), invoice({ status: "draft" }), invoice({ status: "void" }),
    invoice({ currency: "USD", total_amount_minor: 900 }), paid(),
    paid({ paid_at: "2026-10-31T23:59:59Z" }), paid({ paid_at: "2026-11-06T00:00:00Z" }),
  ];
  const before = structuredClone(invoices);
  const rows = dashboardCurrencies(invoices, asOf, "GBP");
  assert.deepEqual(rows.map(({ currency, outstanding, overdue, dueSoon, paidThisMonth }) => ({ currency, outstanding, overdue, dueSoon, paidThisMonth })), currencySummaries(invoices, asOf, "GBP"));
  assert.equal(rows[0].outstanding.amount, "30100");
  assert.equal(rows[0].overdue.amount, "10000");
  assert.equal(rows[0].dueSoon.amount, "10050");
  assert.equal(rows[0].paidThisMonth.amount, "10050");
  assert.deepEqual(invoices, before);
});

test("one currency and no invoices give exactly one useful summary including configured zeroes", () => {
  for (const currency of ["GBP", "JPY", "KWD"]) {
    const rows = dashboardCurrencies([], asOf, currency);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].invoiceCount, 0);
    assert.equal(selectedDashboardCurrency(rows, currency).currency, currency);
    for (const key of ["outstanding", "overdue", "dueSoon", "paidThisMonth", "paidToDate"])
      assert.deepEqual(rows[0][key], { count: 0, amount: "0" });
  }
  assert.equal(dashboardCurrencies([invoice()], asOf, "GBP").length, 1);
});

test("company default with activity wins initially, even when paid-only; remembered choice wins over default", () => {
  const rows = dashboardCurrencies([paid(), invoice({ currency: "USD" })], asOf, "GBP");
  assert.equal(selectedDashboardCurrency(rows, "GBP").currency, "GBP");
  assert.equal(selectedDashboardCurrency(rows, "GBP", "USD").currency, "USD");
  assert.equal(orderedDashboardCurrencies(rows)[0].currency, "USD");
});

test("inactive default chooses unpaid, then this month's payment, then history without comparing cross-currency amounts", () => {
  const rows = dashboardCurrencies([
    invoice({ currency: "USD", total_amount_minor: 1000000000 }), invoice({ currency: "EUR", total_amount_minor: 1 }),
    paid({ currency: "JPY", paid_at: "2026-10-01T00:00:00Z" }),
  ], asOf, "GBP");
  assert.equal(selectedDashboardCurrency(rows, "GBP").currency, "EUR");
  assert.equal(selectedDashboardCurrency(rows, "GBP", "BAD").currency, "EUR");
  const history = dashboardCurrencies([paid({ currency: "EUR", paid_at: "2026-10-01T00:00:00Z" }), paid({ currency: "USD" })], asOf, "GBP");
  assert.equal(selectedDashboardCurrency(history, "GBP").currency, "USD");
  assert.equal(selectedDashboardCurrency(history.slice(0, 1), "GBP").currency, "EUR");
});

test("twenty currencies are retained; unpaid options lead while historical paid-only records stay available", () => {
  const codes = ["AED", "AUD", "BRL", "CAD", "CHF", "CNY", "DKK", "EUR", "GBP", "HKD", "INR", "JPY", "KWD", "MXN", "NOK", "NZD", "SEK", "SGD", "USD", "ZAR"];
  const invoices = codes.map((currency, index) => index < 3 ? invoice({ currency }) : paid({ currency, paid_at: "2026-10-01T00:00:00Z" }));
  const rows = dashboardCurrencies(invoices, asOf, "GBP");
  const ordered = orderedDashboardCurrencies(rows);
  assert.equal(ordered.length, 20);
  assert.deepEqual(ordered.slice(0, 3).map((row) => row.currency), codes.slice(0, 3));
  assert.equal(rows.reduce((total, row) => total + row.invoiceCount, 0), 20);
  const historical = rows.find((row) => row.currency === "USD");
  assert.equal(historical.outstanding.amount, "0");
  assert.equal(historical.paidThisMonth.amount, "0");
  assert.equal(historical.paidToDate.amount, "10050");
});

test("paying the last invoice retains its currency for an existing selection and exposes its zero balance", () => {
  const before = dashboardCurrencies([invoice({ currency: "EUR" }), invoice({ currency: "USD" })], asOf, "GBP");
  const preferred = selectedDashboardCurrency(before, "GBP").currency;
  const after = dashboardCurrencies([paid({ currency: "EUR" }), invoice({ currency: "USD" })], asOf, "GBP");
  assert.equal(selectedDashboardCurrency(after, "GBP", preferred).currency, "EUR");
  assert.equal(after.find((row) => row.currency === preferred).outstanding.amount, "0");
  assert.equal(after.find((row) => row.currency === preferred).paidThisMonth.amount, "10050");
  assert.equal(selectedDashboardCurrency(after, "GBP").currency, "USD");
});

test("paid history excludes future dates and partial/draft/void invoices; stored amounts and timestamps are not mutated", () => {
  const rows = [paid(), paid({ paid_at: "2026-10-01T00:00:00Z" }), paid({ paid_at: "2026-11-06T00:00:00Z" }), invoice({ paid_amount_minor: 50 }), invoice({ status: "draft" }), invoice({ status: "void" })];
  const original = structuredClone(rows);
  const [summary] = dashboardCurrencies(rows, asOf, "GBP");
  assert.deepEqual(summary.paidToDate, { count: 2, amount: "20100" });
  assert.deepEqual(summary.paidThisMonth, { count: 1, amount: "10050" });
  assert.deepEqual(summary.outstanding, { count: 1, amount: "10000" });
  assert.deepEqual(rows, original);
});

test("currency precision and totals beyond Number.MAX_SAFE_INTEGER stay exact in every overview", () => {
  const rows = dashboardCurrencies([
    invoice({ total_amount_minor: Number.MAX_SAFE_INTEGER }), invoice({ total_amount_minor: Number.MAX_SAFE_INTEGER }),
    paid({ total_amount_minor: Number.MAX_SAFE_INTEGER, paid_amount_minor: Number.MAX_SAFE_INTEGER }),
    paid({ total_amount_minor: Number.MAX_SAFE_INTEGER, paid_amount_minor: Number.MAX_SAFE_INTEGER }),
    paid({ currency: "JPY", total_amount_minor: 123, paid_amount_minor: 123 }),
    invoice({ currency: "KWD", total_amount_minor: 10005 }),
  ], asOf, "GBP");
  const gbp = rows.find((row) => row.currency === "GBP");
  assert.equal(gbp.outstanding.amount, "18014398509481982");
  assert.equal(gbp.paidThisMonth.amount, "18014398509481982");
  assert.equal(gbp.paidToDate.amount, "18014398509481982");
  assert.equal(moneyMinor(gbp.outstanding.amount, "GBP"), "£180,143,985,094,819.82");
  assert.match(moneyMinor(rows.find((row) => row.currency === "JPY").paidToDate.amount, "JPY"), /123$/);
  assert.match(moneyMinor(rows.find((row) => row.currency === "KWD").outstanding.amount, "KWD"), /10\.005$/);
});
