import type { Invoice } from "./supabase/database";
import { eligibleReminder, messageError } from "./follow-ups.ts";
import { outstandingMinor, moneyMinor, uuid } from "./ledger.ts";

export type PaymentPromise = {
  id: string;
  invoiceId: string;
  promisedOn: string;
  note: string;
  recordedAt: string;
};

export type PromiseStatus = "Due today" | "Missed" | "Upcoming";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;

function calendarDate(value: string) {
  return DATE.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;
}

export function validPromiseDate(value: unknown, issuedOn: string, asOf: string): value is string {
  return typeof value === "string" && calendarDate(value) &&
    calendarDate(issuedOn) && value >= issuedOn && value >= asOf;
}

// Promises only make sense while money is still owed on a sent invoice.
export const promiseEligible = (invoice: Invoice, asOf: string) =>
  eligibleReminder(invoice) && invoice.due_on <= asOf;

export function validatePromise(value: unknown): PaymentPromise | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (Object.keys(row).some((key) => !["id", "invoiceId", "promisedOn", "note", "recordedAt"].includes(key)))
    return null;
  if (!uuid(row.id) || !uuid(row.invoiceId)) return null;
  if (typeof row.promisedOn !== "string" || !calendarDate(row.promisedOn)) return null;
  if (typeof row.note !== "string" || [...row.note].length > 500) return null;
  if (typeof row.recordedAt !== "string" || !TIMESTAMP.test(row.recordedAt)) return null;
  if (/[\u0000-\u001f\u007f]/.test(row.note) || /[\u0000-\u001f\u007f]/.test(row.recordedAt)) return null;
  return row as PaymentPromise;
}

export function promiseStatus(promise: PaymentPromise, asOf: string): PromiseStatus {
  if (promise.promisedOn < asOf) return "Missed";
  return promise.promisedOn === asOf ? "Due today" : "Upcoming";
}

export type PromiseView = {
  promise: PaymentPromise;
  invoice: Invoice;
  status: PromiseStatus;
};

export function activePromise(promises: readonly PaymentPromise[], invoiceId: string, asOf: string): PaymentPromise | undefined {
  return promises.filter((row) => row.invoiceId === invoiceId)
    .sort((a, b) => b.promisedOn.localeCompare(a.promisedOn) || b.recordedAt.localeCompare(a.recordedAt) || b.id.localeCompare(a.id))
    .find((row) => promiseStatus(row, asOf) !== "Missed");
}

// Promises due today or missed, oldest promise date first, matching the
// follow-up queue's oldest-first convention.
export function promiseWatchlist(
  invoices: readonly Invoice[],
  promises: readonly PaymentPromise[],
  asOf: string,
): PromiseView[] {
  return promises
    .filter((row) => {
      const status = promiseStatus(row, asOf);
      if (status === "Upcoming") return false;
      const invoice = invoices.find((item) => item.id === row.invoiceId);
      // A promise only needs attention while the invoice still owes money.
      return invoice ? eligibleReminder(invoice) : false;
    })
    .map((row) => ({
      promise: row,
      invoice: invoices.find((item) => item.id === row.invoiceId)!,
      status: promiseStatus(row, asOf),
    }))
    .sort((a, b) =>
      a.promise.promisedOn.localeCompare(b.promise.promisedOn) ||
      a.invoice.invoice_number.localeCompare(b.invoice.invoice_number) ||
      a.promise.id.localeCompare(b.promise.id));
}

export function promiseDateLabel(promisedOn: string, asOf: string) {
  const status = promiseStatus({ id: "x", invoiceId: "x", promisedOn, note: "", recordedAt: "2026-01-01T00:00:00Z" }, asOf);
  const days = Math.round((Date.parse(asOf + "T00:00:00Z") - Date.parse(promisedOn + "T00:00:00Z")) / 86400000);
  if (status === "Missed") return `promised ${days === 1 ? "1 day" : days + " days"} ago`;
  if (status === "Due today") return "promised for today";
  return `promised for ${promisedOn}`;
}

export type PromiseDraft = { subject: string; body: string };

export function promiseDraft(
  invoice: Invoice,
  client: string,
  company: string,
  promise: PaymentPromise,
  asOf: string,
): PromiseDraft | null {
  if (promise.invoiceId !== invoice.id || !promiseEligible(invoice, asOf) || promise.promisedOn > asOf) return null;
  const number = invoice.invoice_number;
  const amount = `${moneyMinor(outstandingMinor(invoice), invoice.currency)} (${invoice.currency})`;
  const label = promiseDateLabel(promise.promisedOn, asOf);
  const status = promiseStatus(promise, asOf);
  const missed = status === "Missed";
  const subject = missed ? `Payment promised — invoice ${number}` : `Expected payment — invoice ${number}`;
  const body = [
    `Hi ${client},`,
    "",
    missed
      ? `We haven’t yet received the payment of ${amount} for invoice ${number}, which you ${label}.`
      : `This is a gentle note about invoice ${number}, ${label}, with a remaining balance of ${amount}.`,
    "",
    missed
      ? "If the payment has already been made, please let us know so we can update our records. If anything is holding it up, we’re happy to help."
      : `There’s nothing you need to do before ${promise.promisedOn} if the payment is already scheduled. Please let us know if anything has changed.`,
    "",
    "Kind regards,",
    company,
  ].join("\n");
  if (messageError(subject, body)) return null;
  return { subject, body };
}

const prefix = (scope: string) => `smartcollect:payment-promise:v1:${scope}:`;

// Promises are browser-local and scoped to the signed-in user and workspace.
// They do not modify invoices or authorize any server operation.
export function storedPromises(storage: Pick<Storage, "length" | "key" | "getItem">, scope: string): PaymentPromise[] {
  const promises: PaymentPromise[] = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key?.startsWith(prefix(scope))) continue;
    const promise = validatePromise(JSON.parse(storage.getItem(key) ?? "null"));
    if (!promise || key !== prefix(scope) + promise.id) throw new Error("Payment promise recovery data is unavailable.");
    promises.push(promise);
  }
  return promises.sort((a, b) => a.promisedOn.localeCompare(b.promisedOn) || a.id.localeCompare(b.id));
}

export function keepPromise(storage: Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">, scope: string, promise: PaymentPromise) {
  storage.setItem(prefix(scope) + promise.id, JSON.stringify(promise));
}

export function clearPromise(storage: Pick<Storage, "length" | "key" | "getItem" | "removeItem">, scope: string, promiseId: string) {
  storage.removeItem(prefix(scope) + promiseId);
}
