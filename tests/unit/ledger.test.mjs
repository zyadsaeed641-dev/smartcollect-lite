import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseAmount,
  moneyMinor,
  amountInput,
  validateInvoice,
  validateClient,
  currencySummaries,
  clientBalances,
  collectionStatus,
} from "../../src/lib/ledger.ts";
const id = "00000000-0000-4000-8000-000000000001";
const invoice = (overrides = {}) => ({
  id,
  client_id: id,
  currency: "GBP",
  status: "sent",
  total_amount_minor: 10050,
  paid_amount_minor: 0,
  issued_on: "2026-01-01",
  due_on: "2026-02-01",
  paid_at: null,
  ...overrides,
});
const form = (values) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};
const valid = {
  invoice_number: "INV-1",
  client_id: id,
  description: "",
  amount: "100.50",
  currency: "GBP",
  issued_on: "2026-01-01",
  due_on: "2026-02-01",
  status: "sent",
};
test("amounts use exact minor units, currency precision and safe bounds", () => {
  for (const [value, currency, result] of [
    ["0.01", "GBP", 1],
    ["12.30", "GBP", 1230],
    ["10", "JPY", 10],
    ["10.005", "KWD", 10005],
    ["90071992547409.91", "GBP", Number.MAX_SAFE_INTEGER],
  ])
    assert.equal(parseAmount(value, currency), result);
  for (const value of [
    "0",
    "-1",
    "1e2",
    "NaN",
    "Infinity",
    "1.234",
    "1,000",
    "90071992547409.92",
  ])
    assert.equal(parseAmount(value, "GBP"), null);
  assert.equal(parseAmount("1.1", "JPY"), null);
  assert.equal(parseAmount("1", "ABC"), null);
  assert.equal(amountInput(10005, "KWD"), "10.005");
  assert.equal(moneyMinor("9007199254740991", "GBP"), "£90,071,992,547,409.91");
  assert.match(moneyMinor(10005, "KWD"), /10\.005/);
  assert.match(moneyMinor(10, "JPY"), /10$/);
});
test("client validation bounds names, emails and references and ignores identities", () => {
  const good = validateClient(
    form({
      name: " Same name ",
      billing_email: "a@example.invalid",
      external_reference: " REF ",
      company_id: id,
      created_by: id,
    }),
  );
  assert.deepEqual(good, {
    name: "Same name",
    billing_email: "a@example.invalid",
    external_reference: "REF",
  });
  for (const bad of [
    { name: "" },
    { name: "x".repeat(201) },
    { billing_email: "invalid" },
    { external_reference: "x".repeat(201) },
  ])
    assert.equal(
      validateClient(
        form({ name: "A", billing_email: "", external_reference: "", ...bad }),
      ),
      null,
    );
});
test("invoice validation rejects forged/invalid fields and impossible or inverted dates", () => {
  const good = validateInvoice(
    form({
      ...valid,
      company_id: id,
      paid_amount_minor: "999999",
      paid_at: "forged",
    }),
  );
  assert.equal(good.total_amount_minor, 10050);
  assert.equal(good.company_id, undefined);
  assert.equal(good.paid_amount_minor, undefined);
  for (const bad of [
    { client_id: "bad" },
    { invoice_number: "" },
    { invoice_number: "x".repeat(101) },
    { description: "x".repeat(10001) },
    { currency: "gbp" },
    { amount: "0" },
    { status: "overdue" },
    { issued_on: "2026-02-30" },
    { due_on: "2025-12-31" },
    { issued_on: "0000-01-01" },
  ])
    assert.equal(validateInvoice(form({ ...valid, ...bad })), null);
});
test("collection status derives only sent invoices using UTC boundaries", () => {
  const asOf = "2026-02-01";
  assert.equal(
    collectionStatus(invoice({ due_on: "2026-01-31" }), asOf),
    "Overdue",
  );
  for (const due_on of ["2026-02-01", "2026-02-08"])
    assert.equal(collectionStatus(invoice({ due_on }), asOf), "Due soon");
  assert.equal(
    collectionStatus(invoice({ due_on: "2026-02-09" }), asOf),
    "Outstanding",
  );
  for (const [status, label] of [
    ["draft", "Draft"],
    ["void", "Void"],
    ["paid", "Paid"],
  ])
    assert.equal(collectionStatus(invoice({ status }), asOf), label);
});
test("totals separate currencies, subtract partial payments, exclude drafts/void and use paid dates", () => {
  const rows = [
    invoice({ paid_amount_minor: 50 }),
    invoice({ currency: "USD", total_amount_minor: 300 }),
    invoice({ status: "draft" }),
    invoice({ status: "void" }),
    invoice({
      status: "paid",
      paid_amount_minor: 10050,
      paid_at: "2026-02-01T10:00:00Z",
    }),
    invoice({
      status: "paid",
      paid_amount_minor: 10050,
      paid_at: "2026-01-31T10:00:00Z",
    }),
    invoice({
      status: "paid",
      paid_amount_minor: 10050,
      paid_at: "2026-02-02T10:00:00Z",
    }),
  ];
  const [gbp, usd] = currencySummaries(rows, "2026-02-01");
  assert.deepEqual(gbp.outstanding, { count: 1, amount: "10000" });
  assert.deepEqual(gbp.dueSoon, gbp.outstanding);
  assert.deepEqual(gbp.paidThisMonth, { count: 1, amount: "10050" });
  assert.equal(usd.outstanding.amount, "300");
  assert.equal(
    currencySummaries([
      invoice({ total_amount_minor: Number.MAX_SAFE_INTEGER }),
      invoice({ total_amount_minor: Number.MAX_SAFE_INTEGER }),
    ])[0].outstanding.amount,
    "18014398509481982",
  );
  assert.equal(
    currencySummaries([], "2026-02-01", "GBP")[0].outstanding.amount,
    "0",
  );
});
test("client grouping uses stable IDs, retains clients without invoices and separates currency balances", () => {
  const other = "00000000-0000-4000-8000-000000000002";
  const clients = [
    { id, name: "Same name" },
    { id: other, name: "Same name" },
    { id: "empty", name: "No invoices" },
  ];
  const groups = clientBalances(clients, [
    invoice(),
    invoice({ currency: "USD" }),
    invoice({ client_id: other, status: "paid", paid_amount_minor: 10050 }),
  ]);
  assert.deepEqual(
    groups.map((g) => g.invoiceCount),
    [2, 1, 0],
  );
  assert.deepEqual(groups[0].balances, [
    { currency: "GBP", amount: "10050" },
    { currency: "USD", amount: "10050" },
  ]);
  assert.equal(groups[1].balances[0].amount, "0");
  assert.deepEqual(groups[2].balances, []);
});

test("invoice number suggestions handle manual formats, padding and very large suffixes", async () => {
  const { suggestInvoiceNumber } = await import("../../src/lib/ledger.ts");
  assert.equal(suggestInvoiceNumber([]), "INV-0001");
  assert.equal(
    suggestInvoiceNumber(["INV-0002", "INV-0099", "CUSTOM-900", "INV-0020"]),
    "INV-0100",
  );
  assert.equal(
    suggestInvoiceNumber(["INV-9007199254740993"]),
    "INV-9007199254740994",
  );
  assert.equal(suggestInvoiceNumber(["INV-" + "9".repeat(96)]), "");
});
test("inline creation validates both records and ignores client-supplied company/author/payment fields", async () => {
  const { validateInvoiceCreation } = await import("../../src/lib/ledger.ts");
  const input = {
    ...valid,
    creation_request_id: id,
    client_mode: "new",
    auto_number: "true",
    new_client_name: " Acme ",
    new_client_billing_email: "a@example.invalid",
    new_client_external_reference: "ACME",
    company_id: id,
    paid_amount_minor: "99999",
  };
  const good = validateInvoiceCreation(form(input));
  assert.equal(good.new_client.name, "Acme");
  assert.equal(good.invoice.client_id, null);
  assert.equal(good.invoice.company_id, undefined);
  assert.equal(good.invoice.paid_amount_minor, undefined);
  for (const bad of [
    { creation_request_id: "invalid" },
    { new_client_name: "" },
    { new_client_billing_email: "bad" },
    { amount: "-1" },
    { client_mode: "forged" },
    { auto_number: "maybe" },
  ])
    assert.equal(validateInvoiceCreation(form({ ...input, ...bad })), null);
  assert.equal(
    validateInvoiceCreation(
      form({
        ...valid,
        creation_request_id: id,
        client_mode: "existing",
        auto_number: "false",
      }),
    ).invoice.client_id,
    id,
  );
});
