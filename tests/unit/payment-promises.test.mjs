import assert from "node:assert/strict";
import { test } from "node:test";
import {
  validPromiseDate, validatePromise, promiseStatus, promiseWatchlist,
  promiseDateLabel, promiseDraft, promiseEligible,
  storedPromises, keepPromise, clearPromise,
} from "../../src/lib/payment-promises.ts";

const id = "00000000-0000-4000-8000-000000000001";
const asOf = "2026-12-06";
const invoice = (overrides = {}) => ({
  id, company_id: "c", client_id: "a", invoice_number: "INV-100", description: "Design work",
  status: "sent", currency: "GBP", total_amount_minor: 10050, paid_amount_minor: 2050,
  issued_on: "2026-11-01", due_on: "2026-11-20", paid_at: null, created_by: null,
  creation_request_id: null, creation_request_fingerprint: null,
  created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-01T10:00:00Z", ...overrides,
});
const promise = (overrides = {}) => ({
  id, invoiceId: id, promisedOn: "2026-12-08", note: "Confirmed by phone",
  recordedAt: "2026-12-05T14:00:00Z", ...overrides,
});

test("promise eligibility and dates require a sent unpaid invoice and a promise date today or later", () => {
  assert.equal(promiseEligible(invoice(), asOf), true);
  assert.equal(promiseEligible(invoice({ due_on: "2026-12-20" }), asOf), false);
  for (const status of ["paid", "draft", "void"]) assert.equal(promiseEligible(invoice({ status }), asOf), false);
  assert.equal(promiseEligible(invoice({ paid_amount_minor: 10050 }), asOf), false);

  assert.equal(validPromiseDate("2026-12-07", "2026-11-01", asOf), true);
  assert.equal(validPromiseDate(asOf, "2026-11-01", asOf), true);
  for (const [value, issued] of [
    ["2026-12-05", "2026-11-01"],
    ["2026-11-01", "2026-11-01"],
    ["2026-12-07", "2026-12-08"], // before the invoice was even issued
    ["2026-13-01", "2026-11-01"],
    ["bad", "2026-11-01"],
    [null, "2026-11-01"],
    [20261207, "2026-11-01"],
    ["2026-12-07", "2026-13-09"],
  ]) assert.equal(validPromiseDate(value, issued, asOf), false);
});

test("promise validation rejects forged fields, control characters and oversized notes", () => {
  const input = promise();
  assert.deepEqual(validatePromise(input), input);
  for (const patch of [
    { id: "bad" }, { invoiceId: null }, { invoiceId: "bad" },
    { promisedOn: "2026-12-8" }, { promisedOn: "2026-12-08T00:00:00Z" },
    { note: 123 }, { note: "a".repeat(501) }, { note: "bad\u0001" },
    { recordedAt: "2026-12-05 14:00:00" }, { recordedAt: "not-a-date" },
    { recordedAt: "2026-12-05T14:00:00+01:00" },
    { company_id: id }, { actor: id },
  ]) assert.equal(validatePromise({ ...input, ...patch }), null);
  assert.equal(validatePromise(null), null);
  assert.equal(validatePromise([input]), null);
  assert.equal(validatePromise({ ...input, extra: 1 }), null);
});

test("promise status is Missed, Due today or Upcoming by calendar date, with readable labels", () => {
  assert.equal(promiseStatus(promise({ promisedOn: "2026-12-05" }), asOf), "Missed");
  assert.equal(promiseStatus(promise({ promisedOn: asOf }), asOf), "Due today");
  assert.equal(promiseStatus(promise({ promisedOn: "2026-12-07" }), asOf), "Upcoming");

  assert.equal(promiseDateLabel("2026-12-05", asOf), "promised 1 day ago");
  assert.equal(promiseDateLabel("2026-12-01", asOf), "promised 5 days ago");
  assert.equal(promiseDateLabel(asOf, asOf), "promised for today");
  assert.equal(promiseDateLabel("2026-12-08", asOf), "promised for 2026-12-08");
});

test("watchlist shows only due-today and missed promises on invoices that still owe money, oldest first", () => {
  const invoices = [
    invoice({ id: "i1", invoice_number: "INV-101", due_on: "2026-11-20" }),
    invoice({ id: "i2", invoice_number: "INV-102", due_on: "2026-11-22" }),
    invoice({ id: "i3", invoice_number: "INV-103", due_on: "2026-11-24", status: "paid" }),
    invoice({ id: "i4", invoice_number: "INV-104", due_on: "2026-11-26" }),
  ];
  const promises = [
    promise({ id: "p1", invoiceId: "i1", promisedOn: "2026-12-08" }), // upcoming: excluded
    promise({ id: "p2", invoiceId: "i2", promisedOn: "2026-12-04" }), // missed
    promise({ id: "p3", invoiceId: "i1", promisedOn: asOf }),         // due today
    promise({ id: "p4", invoiceId: "i3", promisedOn: "2026-12-04" }), // invoice paid: excluded
    promise({ id: "p5", invoiceId: "missing", promisedOn: "2026-12-04" }), // unknown invoice: excluded
    promise({ id: "p6", invoiceId: "i4", promisedOn: "2026-12-02" }), // missed, oldest first
  ];
  const original = structuredClone(promises);
  const list = promiseWatchlist(invoices, promises, asOf);
  assert.deepEqual(list.map((view) => view.promise.id), ["p6", "p2", "p3"]);
  assert.deepEqual(list.map((view) => view.status), ["Missed", "Missed", "Due today"]);
  assert.equal(list.every((view) => view.invoice.id === view.promise.invoiceId), true);
  assert.deepEqual(promises, original);
});

test("promise drafts state the exact outstanding balance and never promise-keep or send anything themselves", () => {
  const missed = promiseDraft(invoice(), "O’Neil & <Partners>", "Bright Agency", promise({ promisedOn: "2026-12-04" }), asOf);
  assert.equal(missed.subject, "Payment promised — invoice INV-100");
  assert.match(missed.body, /£80\.00 \(GBP\)/);
  assert.match(missed.body, /promised 2 days ago/);
  assert.match(missed.body, /O’Neil & <Partners>/);
  assert.match(missed.body, /Bright Agency/);
  assert.doesNotMatch(missed.body, /bank details|payment link|https?:|penalt|legal action|final notice/i);

  const dueToday = promiseDraft(invoice(), "Client", "Agency", promise({ promisedOn: asOf }), asOf);
  assert.equal(dueToday.subject, "Expected payment — invoice INV-100");
  assert.match(dueToday.body, /promised for today/);
  assert.match(dueToday.body, /There’s nothing you need to do before 2026-12-06/);
  assert.doesNotMatch(dueToday.body, /haven’t yet received/);

  assert.equal(promiseDraft(invoice(), "C", "A", promise(), asOf), null);
  for (const status of ["paid", "draft", "void"]) assert.equal(promiseDraft(invoice({ status }), "C", "A", promise(), asOf), null);
  assert.equal(promiseDraft(invoice({ due_on: "2026-12-20" }), "C", "A", promise(), asOf), null);
  assert.equal(promiseDraft(invoice({ paid_amount_minor: 10050 }), "C", "A", promise(), asOf), null);
});

test("browser storage keeps promises scoped and recoverable, and rejects tampered entries", () => {
  const store = new Map();
  const storage = {
    get length() { return store.size; },
    key: (index) => [...store.keys()][index] ?? null,
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => void store.set(key, value),
    removeItem: (key) => void store.delete(key),
  };
  const scope = "user:company";
  const p1 = promise({ id: "00000000-0000-4000-8000-0000000000a1", promisedOn: "2026-12-04" });
  const p2 = promise({ id: "00000000-0000-4000-8000-0000000000a2", promisedOn: "2026-12-08" });
  keepPromise(storage, scope, p1);
  keepPromise(storage, "other-user:company", p2);
  assert.deepEqual(storedPromises(storage, scope), [p1]);
  assert.deepEqual(storedPromises(storage, "other-user:company"), [p2]);
  assert.deepEqual(storedPromises(storage, "no-such-scope"), []);

  clearPromise(storage, scope, p1.id);
  assert.deepEqual(storedPromises(storage, scope), []);

  // A tampered or mismatched entry fails closed rather than being silently dropped.
  keepPromise(storage, scope, p1);
  store.set(`smartcollect:payment-promise:v1:${scope}:00000000-0000-4000-8000-0000000000ff`, JSON.stringify({ ...p1, note: 42 }));
  assert.throws(() => storedPromises(storage, scope));
});
