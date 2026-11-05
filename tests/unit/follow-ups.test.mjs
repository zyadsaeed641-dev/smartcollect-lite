import assert from "node:assert/strict";
import { test } from "node:test";
import { tones, reminderQueue, dueLabel, eligibleReminder, reminderTemplate, validateFollowUp, messageError, emailDraft, latestActivity, latestReminder, contactAge, recentReminder, recordingFailure } from "../../src/lib/follow-ups.ts";

const id = "00000000-0000-4000-8000-000000000001";
const asOf = "2026-11-05";
const invoice = (overrides = {}) => ({ id, invoice_number: "INV-100", status: "sent", currency: "GBP", total_amount_minor: 10050, paid_amount_minor: 2050, due_on: "2026-11-01", updated_at: "2026-11-01T12:00:00.123456+00:00", ...overrides });
const history = (overrides = {}) => ({ id: "event", invoice_id: id, channel: "email", outcome: "sent", request_id: id, recorded_at: "2026-11-03T12:00:00Z", ...overrides });

test("follow-up queues contain only sent positive balances, prioritize oldest overdue and separate upcoming", () => {
  const rows = [invoice({ id: "later", due_on: "2026-11-04" }), invoice({ id: "oldest", due_on: "2026-10-01" }), invoice({ status: "paid" }), invoice({ status: "draft" }), invoice({ status: "void" }), invoice({ total_amount_minor: 2050 }), invoice({ id: "today", due_on: asOf }), invoice({ id: "future", due_on: "2026-12-01" })];
  const original = structuredClone(rows);
  assert.deepEqual(reminderQueue(rows, asOf).map((row) => row.id), ["oldest", "later"]);
  assert.deepEqual(reminderQueue(rows, asOf, true).map((row) => row.id), ["today", "future"]);
  assert.equal(eligibleReminder(invoice({ status: "paid" })), false);
  assert.deepEqual(rows, original);
});
test("due labels handle today, singular/plural, leap days and UTC calendar boundaries", () => {
  assert.equal(dueLabel(asOf, asOf), "Due today");
  assert.equal(dueLabel("2026-11-04", asOf), "1 day overdue");
  assert.equal(dueLabel("2026-11-03", asOf), "2 days overdue");
  assert.equal(dueLabel("2026-11-06", asOf), "Due in 1 day");
  assert.equal(dueLabel("2026-11-07", asOf), "Due in 2 days");
  assert.equal(dueLabel("2024-02-29", "2024-03-01"), "1 day overdue");
  assert.equal(dueLabel("2026-10-24", "2026-10-26"), "2 days overdue");
});
test("all overdue tones use the exact remaining balance, with no invented contact/payment instructions", () => {
  const messages = tones.map((tone) => reminderTemplate(invoice(), "O’Neil & <Partners>", "Bright Agency", tone, asOf));
  assert.equal(new Set(messages.map((row) => row.body)).size, 3);
  for (const template of messages) {
    assert.match(template.body, /£80\.00 \(GBP\)/);
    assert.doesNotMatch(template.body, /£100\.50|attached|bank details|payment link|https?:|previous|earlier reminder|reminder of|penalt|legal action|final notice/i);
    assert.match(template.body, /O’Neil & <Partners>/);
    assert.match(template.body, /1 November 2026/);
    assert.match(template.body, /Bright Agency/);
  }
});
test("upcoming tones are distinct, gentle and never demand payment before the due date", () => {
  const messages = tones.map((tone) => reminderTemplate(invoice({ due_on: "2026-11-08" }), "Client", "Agency", tone, asOf));
  assert.equal(new Set(messages.map((row) => row.body)).size, 3);
  for (const template of messages) {
    assert.match(template.body, /nothing you need to do before the due date/);
    assert.match(template.subject, /Upcoming/);
    assert.doesNotMatch(template.body, /overdue|please arrange payment|already paid/i);
  }
  assert.match(reminderTemplate(invoice({ due_on: asOf }), "Client", "Agency", "Friendly", asOf).body, /due today/);
  assert.doesNotMatch(reminderTemplate(invoice({ due_on: asOf }), "Client", "Agency", "Friendly", asOf).body, /advance/);
});
test("templates reference prior reminders only for the same invoice's confirmed, nonfuture history", () => {
  assert.match(reminderTemplate(invoice({ due_on: "2026-07-01" }), "Client", "Agency", "Friendly", "2026-07-04", history({ recorded_at: "2026-07-03T23:30:00Z" })).body, /our reminder of 4 July 2026/);
  assert.match(reminderTemplate(invoice(), "Client", "Agency", "Friendly", asOf, history()).body, /our reminder of 3 November 2026/);
  for (const previous of [history({ request_id: null }), history({ outcome: "logged" }), history({ outcome: "failed" }), history({ invoice_id: "other" }), history({ recorded_at: "2026-11-06T00:00:00Z" })])
    assert.doesNotMatch(reminderTemplate(invoice(), "Client", "Agency", "Friendly", asOf, previous).body, /our reminder of/);
});
test("currency-aware templates preserve USD, JPY and KWD precision and never include a gross paid portion", () => {
  for (const [currency, total, paid, expected] of [["USD", 10050, 2050, "US$80.00"], ["JPY", 100, 20, "JP¥80"], ["KWD", 10005, 5, "KWD 10.000"]]) {
    const result = reminderTemplate(invoice({ currency, total_amount_minor: total, paid_amount_minor: paid }), "Client", "Agency", "Professional", asOf);
    assert.ok(result.body.includes(expected));
    assert.ok(result.body.includes(`(${currency})`));
  }
  for (const status of ["paid", "draft", "void"]) assert.equal(reminderTemplate(invoice({ status }), "Client", "Agency", "Friendly", asOf), null);
});
test("unusual names stay plain text; invoice subject header controls are removed without truncating Unicode numbers", () => {
  const number = "😀".repeat(100);
  const result = reminderTemplate(invoice({ invoice_number: number }), "<script>alert(1)</script> & O’Neil", "Agency\r\nName", "Friendly", asOf);
  assert.ok(result.subject.endsWith(number));
  assert.equal(messageError(result.subject, result.body), null);
  assert.match(result.body, /<script>alert\(1\)<\/script>/);
  const header = reminderTemplate(invoice({ invoice_number: "INV\r\nBcc: bad" }), "Client", "Agency", "Friendly", asOf);
  assert.doesNotMatch(header.subject, /[\r\n]/);
});
test("message validation preserves exact edits and Unicode while enforcing bounds/control safety", () => {
  assert.equal(messageError("  Edited subject  ", "  Exact body\n\twith spaces  "), null);
  assert.equal(messageError("😀".repeat(200), "😀".repeat(10000)), null);
  for (const [subject, body] of [["", "Body"], ["Subject", " \n\t"], ["a".repeat(201), "Body"], ["Subject", "a".repeat(10001)], ["Injected\nBcc", "Body"], ["Subject", "Bad\u0001"], [null, "Body"]]) assert.ok(messageError(subject, body));
});
test("record validation requires explicit confirmation and rejects forged identities/audit fields", () => {
  const input = { requestId: id, invoiceId: id, version: invoice().updated_at, subject: "  Exact subject ", body: " Exact\nbody ", channel: "email", confirmed: true };
  assert.deepEqual(validateFollowUp(input), input);
  for (const patch of [{ confirmed: false }, { channel: "phone" }, { invoiceId: "bad" }, { requestId: null }, { version: "bad" }, { company_id: id }, { actor: id }, { occurred_at: "2026-11-01" }, { recorded_at: "2026-11-01" }]) assert.equal(validateFollowUp({ ...input, ...patch }), null);
});
test("email drafts encode edited text and recipient safely; no extra recipients/headers can be injected", () => {
  const subject = "Invoice & questions? #100";
  const body = "Hello,\nAmount: £80.00\n&bcc=someone@example.invalid";
  const result = emailDraft("billing+accounts@example.invalid", subject, body);
  const url = new URL(result.href);
  assert.equal(url.protocol, "mailto:");
  assert.equal(decodeURIComponent(url.pathname), "billing+accounts@example.invalid");
  assert.equal(url.searchParams.get("subject"), subject);
  assert.equal(url.searchParams.get("body"), body);
  assert.deepEqual([...url.searchParams.keys()], ["subject", "body"]);
  for (const email of [null, "bad", "a@example.invalid?bcc=evil", "a\r\n@example.invalid", "%0a@example.invalid"]) assert.equal(emailDraft(email, subject, body).href, null);
  assert.equal(emailDraft("a@example.invalid", "Bad\r\nSubject", body).href, null);
});
test("long or malformed email draft URLs degrade to copy guidance without losing the message", () => {
  const body = "😀".repeat(1000);
  assert.equal(emailDraft("a@example.invalid", "Subject", body).href, null);
  assert.match(emailDraft("a@example.invalid", "Subject", body).reason, /Copy it/);
  assert.equal(emailDraft("a@example.invalid", "Subject", "\ud800").href, null);
});
test("recent-contact guidance uses confirmed server history and does not mutate the input", () => {
  const rows = [history({ id: "old", recorded_at: "2026-10-01T00:00:00Z" }), history({ id: "new" }), history({ id: "log", request_id: null, recorded_at: "2026-11-04T00:00:00Z" })];
  const original = structuredClone(rows);
  assert.equal(latestReminder(rows, id).id, "new");
  assert.equal(latestActivity(rows, id).id, "log");
  assert.equal(contactAge("2026-11-05T01:00:00Z", "2026-11-05T12:00:00Z"), "today");
  assert.equal(contactAge("2026-11-03T12:00:00Z", "2026-11-05T12:00:00Z"), "2 days ago");
  assert.equal(recentReminder("2026-11-03T12:00:00Z", "2026-11-05T12:00:00Z"), true);
  assert.equal(recentReminder("2026-11-02T12:00:00Z", "2026-11-05T12:00:00Z"), false);
  assert.equal(recentReminder("2026-11-06T12:00:00Z", "2026-11-05T12:00:00Z"), false);
  assert.deepEqual(rows, original);
});

test("only a locked, proven-unused request allows review; lookup and RPC failures retain uncertain submissions", () => {
  for (const source of ["lookup", "missing", "rpc"])
    for (const code of [undefined, "57014", "08006", "PGRST000", "42501", "22023", "SC001"])
      assert.equal(recordingFailure(source, code).reviewRequired, source === "rpc" && code === "SC001" ? true : undefined);
  assert.match(recordingFailure("lookup", "57014").error, /may already be saved/);
  assert.match(recordingFailure("missing").error, /original request is kept/);
});
