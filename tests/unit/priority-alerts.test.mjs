import assert from "node:assert/strict";
import { test } from "node:test";
import { priorityAlerts } from "../../src/lib/priority-alerts.ts";

const companyId = "11111111-1111-4111-8111-111111111111";
const anotherCompany = "22222222-2222-4222-8222-222222222222";
const clientId = "33333333-3333-4333-8333-333333333333";
const clients = [{
  id: clientId,
  company_id: companyId,
  name: "Copper Studio",
  billing_email: null,
  external_reference: null,
  archived_at: null,
  created_by: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
}];
const invoice = (number, overrides = {}) => ({
  id: `44444444-4444-4444-8444-${String(number).padStart(12, "0")}`,
  company_id: companyId,
  client_id: clientId,
  invoice_number: `INV-${number}`,
  description: "Project work",
  currency: "GBP",
  status: "sent",
  total_amount_minor: 100000,
  paid_amount_minor: 0,
  issued_on: "2026-10-01",
  due_on: "2026-11-07",
  created_at: "2026-10-01T00:00:00Z",
  updated_at: "2026-10-01T00:00:00Z",
  paid_at: null,
  created_by: null,
  creation_request_id: null,
  creation_request_fingerprint: null,
  ...overrides,
});

test("one priority notification per actionable invoice, using outstanding amount", () => {
  const invoices = [
    invoice(1, { due_on: "2026-10-30", paid_amount_minor: 25000 }),
    invoice(2, { due_on: "2026-11-07" }),
    invoice(3, { due_on: "2026-11-08" }),
    invoice(4, { due_on: "2026-11-15" }),
    invoice(5, { due_on: "2026-11-16" }),
    invoice(6, { status: "paid", paid_amount_minor: 100000 }),
    invoice(7, { status: "void" }),
    invoice(8, { status: "draft" }),
    invoice(9, { paid_amount_minor: 100000 }),
  ];
  const result = priorityAlerts(invoices, clients, companyId, "2026-11-08");
  assert.equal(result.total, 4);
  assert.deepEqual(result.alerts.map((a) => [a.invoiceNumber, a.kind]), [
    ["INV-1", "followup"],
    ["INV-2", "overdue"],
    ["INV-3", "due-soon"],
    ["INV-4", "due-soon"],
  ]);
  assert.equal(result.alerts[0].remainingMinor, "75000");
  assert.equal(result.alerts[0].clientName, "Copper Studio");
  assert.equal(result.alerts[0].href, `/invoices/${invoices[0].id}/edit`);
  assert.equal(invoices[0].paid_amount_minor, 25000, "source records not mutated");
});

test("up to five alerts, ranked by follow-up urgency, lateness and same-currency outstanding balance", () => {
  const invoices = [
    invoice(1, { due_on: "2026-11-12", total_amount_minor: 500000 }),
    invoice(2, { due_on: "2026-11-06" }),
    invoice(3, { due_on: "2026-10-21", total_amount_minor: 10000 }),
    invoice(4, { due_on: "2026-10-31" }),
    invoice(5, { due_on: "2026-11-08" }),
    invoice(6, { due_on: "2026-10-31", total_amount_minor: 400000 }),
    invoice(7, { due_on: "2026-11-09" }),
    invoice(8, { due_on: "2026-11-14" }),
  ];
  const result = priorityAlerts(invoices, clients, companyId, "2026-11-08");
  assert.equal(result.total, 8);
  assert.equal(result.alerts.length, 5);
  assert.deepEqual(result.alerts.map((a) => a.invoiceNumber), [
    "INV-3", "INV-6", "INV-4", "INV-2", "INV-5",
  ]);
});

test("company boundary is enforced even if an upstream query accidentally mixes records", () => {
  const others = [
    ...clients,
    { ...clients[0], id: "55555555-5555-4555-8555-555555555555", company_id: anotherCompany, name: "Private competing agency" },
  ];
  const hidden = invoice(2, {
    company_id: anotherCompany,
    client_id: others[1].id,
    invoice_number: "PRIVATE-INVOICE",
  });
  const result = priorityAlerts([invoice(1), hidden], others, companyId, "2026-11-08");
  assert.equal(result.total, 1);
  assert.equal(result.alerts[0].clientName, "Copper Studio");
  assert.equal(result.alerts[0].invoiceNumber, "INV-1");
  assert.ok(!JSON.stringify(result).includes("Private competing agency"));
});

test("empty, invalid reporting date, all settled and future-only return no badge", () => {
  assert.deepEqual(priorityAlerts([], clients, companyId, "2026-11-08"), { total: 0, alerts: [] });
  assert.deepEqual(priorityAlerts([invoice(1)], clients, companyId, "not-a-date"), { total: 0, alerts: [] });
  assert.deepEqual(
    priorityAlerts([invoice(1, { status: "paid" }), invoice(2, { due_on: "2026-12-01" })], clients, companyId, "2026-11-08"),
    { total: 0, alerts: [] },
  );
});
