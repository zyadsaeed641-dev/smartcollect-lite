import test from "node:test";
import assert from "node:assert/strict";
import { collectionQuestion, collectionRecommendations, outstandingByCurrency } from "../../src/lib/collection.ts";

const invoice = (id, currency, total, due, paid = 0) => ({
  id, currency, status: "sent", total_amount_minor: total, paid_amount_minor: paid, due_on: due,
});
const today = "2026-12-02";

test("priorities account for recent contact and rank balance only within its currency", () => {
  const rows = [
    invoice("old", "GBP", 900, "2026-11-14", 100),
    invoice("recent", "GBP", 1000, "2026-11-14"),
    invoice("yen", "JPY", 100000, "2026-12-03"),
    invoice("future", "GBP", 600, "2027-01-01"),
  ];
  const results = collectionRecommendations(rows, [{ invoice_id: "recent", recorded_at: "2026-12-01T15:00:00Z" }], today);
  assert.deepEqual(results.map(row => row.invoice.id), ["old", "recent", "yen"]);
  assert.match(results[0].reason, /Partial payment/);
  assert.match(results[1].action, /Review recent contact/);
  assert.deepEqual(outstandingByCurrency(rows), [["GBP", 2400n], ["JPY", 100000n]]);
});

test("drafts, void invoices and opaque question values cannot affect collection answers", () => {
  const base = invoice("one", "USD", 200, "2026-10-01");
  assert.deepEqual(outstandingByCurrency([{ ...base, status: "void" }, { ...base, status: "draft" }]), []);
  assert.equal(collectionQuestion("constructor"), "summary");
  assert.equal(collectionQuestion(["week"]), "summary");
});
