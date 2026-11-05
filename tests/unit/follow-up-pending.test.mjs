import assert from "node:assert/strict";
import { test } from "node:test";
import { pendingReminders, keepPendingReminder, clearPendingReminder } from "../../src/lib/follow-up-pending.ts";
const request = { requestId: "00000000-0000-4000-8000-000000000001", invoiceId: "00000000-0000-4000-8000-000000000002", version: "2026-11-05T00:00:00Z", subject: " Exact subject ", body: " Exact body\n ", channel: "email", confirmed: true };
function tab() {
  const values = new Map();
  return { get length() { return values.size; }, key: (index) => [...values.keys()][index] ?? null, getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
}
test("tab recovery preserves the exact operation across reloads, scoped by user and active company", () => {
  const storage = tab();
  keepPendingReminder(storage, "user-a:company-a", request);
  assert.deepEqual(pendingReminders(storage, "user-a:company-a"), [request]);
  assert.deepEqual(pendingReminders(storage, "user-b:company-a"), []);
  assert.deepEqual(pendingReminders(storage, "user-a:company-b"), []);
  assert.deepEqual(pendingReminders(tab(), "user-a:company-a"), []);
  assert.throws(() => keepPendingReminder(storage, "user-a:company-a", { ...request, requestId: "00000000-0000-4000-8000-000000000003" }));
  assert.deepEqual(pendingReminders(storage, "user-a:company-a"), [request]);
});
test("a proven-unused operation can refresh its payload with the same key; only its own success clears it", () => {
  const storage = tab(); keepPendingReminder(storage, "scope", request);
  const reviewed = { ...request, version: "2026-11-06T00:00:00Z", body: "Reviewed balance" };
  keepPendingReminder(storage, "scope", reviewed);
  assert.deepEqual(pendingReminders(storage, "scope"), [reviewed]);
  clearPendingReminder(storage, "scope", { ...request, requestId: "00000000-0000-4000-8000-000000000003" });
  assert.deepEqual(pendingReminders(storage, "scope"), [reviewed]);
  clearPendingReminder(storage, "scope", request);
  assert.deepEqual(pendingReminders(storage, "scope"), []);
});
test("unavailable or malformed tab storage fails closed instead of silently starting a new operation", () => {
  const storage = tab(); keepPendingReminder(storage, "scope", request);
  storage.setItem(storage.key(0), "{}");
  assert.throws(() => pendingReminders(storage, "scope"));
  assert.throws(() => keepPendingReminder(storage, "scope", request));
  assert.throws(() => keepPendingReminder({ ...tab(), setItem: () => { throw new Error("Blocked"); } }, "scope", request));
});
