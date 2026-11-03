import assert from "node:assert/strict";
import { test } from "node:test";
import {
  groupClients,
  invoiceCount,
  invoiceSummary,
  invoices,
} from "../../src/lib/data.ts";

test("mock invoice totals and counts reconcile", () => {
  assert.deepEqual(invoiceSummary(invoices), {
    outstanding: { count: 5, amount: 9450 },
    overdue: { count: 2, amount: 3250 },
    dueSoon: { count: 2, amount: 3000 },
    paidThisMonth: { count: 1, amount: 1650 },
  });
  const clients = groupClients(invoices);
  assert.equal(
    clients.reduce((sum, c) => sum + c.invoiceCount, 0),
    invoices.length,
  );
  assert.equal(
    clients.reduce((sum, c) => sum + c.outstandingBalance, 0),
    9450,
  );
});

test("summaries react to additions and use payment date rather than due date", () => {
  const base = invoices[0];
  const items = [
    { ...base, id: "one", amount: 125, status: "Outstanding" },
    { ...base, id: "two", amount: 75, status: "Paid", paidOn: "2026-11-03" },
    { ...base, id: "three", amount: 50, status: "Paid", paidOn: "2026-10-31" },
    { ...base, id: "four", amount: 99, status: "Paid", paidOn: "2026-11-04" },
    { ...base, id: "five", amount: 20, status: "Paid" },
  ];
  assert.deepEqual(invoiceSummary(items), {
    outstanding: { count: 1, amount: 125 },
    overdue: { count: 0, amount: 0 },
    dueSoon: { count: 0, amount: 0 },
    paidThisMonth: { count: 1, amount: 75 },
  });
  assert.deepEqual(invoiceSummary(items, "2026-10-31").paidThisMonth, {
    count: 1,
    amount: 50,
  });
});

test("client IDs group repeat invoices and distinguish clients with the same name", () => {
  const first = { ...invoices[0], client: "Shared studio", amount: 100 };
  const repeat = {
    ...first,
    id: "repeat",
    client: "Renamed studio",
    amount: 200,
  };
  const paid = { ...first, id: "paid", status: "Paid", amount: 500 };
  const namesake = {
    ...first,
    id: "namesake",
    clientId: "different-client",
    amount: 75,
  };
  const before = structuredClone([first, repeat, paid, namesake]);
  const groups = groupClients(before);
  assert.deepEqual(
    groups.map(({ id, invoiceCount, outstandingBalance }) => ({
      id,
      invoiceCount,
      outstandingBalance,
    })),
    [
      { id: first.clientId, invoiceCount: 3, outstandingBalance: 300 },
      { id: "different-client", invoiceCount: 1, outstandingBalance: 75 },
    ],
  );
  assert.deepEqual(
    before,
    [first, repeat, paid, namesake],
    "grouping must not mutate invoices",
  );
});

test("empty data and paid-only clients have zero outstanding balances", () => {
  assert.deepEqual(groupClients([]), []);
  assert.deepEqual(invoiceSummary([]), {
    outstanding: { count: 0, amount: 0 },
    overdue: { count: 0, amount: 0 },
    dueSoon: { count: 0, amount: 0 },
    paidThisMonth: { count: 0, amount: 0 },
  });
  assert.equal(
    groupClients([{ ...invoices[0], status: "Paid" }])[0].outstandingBalance,
    0,
  );
  assert.equal(invoiceCount(0), "0 invoices");
  assert.equal(invoiceCount(1), "1 invoice");
  assert.equal(invoiceCount(2), "2 invoices");
});
