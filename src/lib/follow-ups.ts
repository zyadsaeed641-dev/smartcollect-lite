import type { Invoice, FollowUp } from "./supabase/database";
import { moneyMinor, outstandingMinor, uuid } from "./ledger.ts";

export const tones = ["Friendly", "Professional", "Firm but polite"] as const;
export type ReminderTone = typeof tones[number];
export type FollowUpActivity = Pick<FollowUp, "id" | "invoice_id" | "channel" | "outcome" | "recorded_at" | "request_id">;
export type FollowUpCursor = { at: string; id: string };
export type FollowUpRequest = {
  requestId: string; invoiceId: string; version: string;
  subject: string; body: string; channel: "email" | "manual"; confirmed: true;
};
export type FollowUpFailure = { error: string; reviewRequired?: true };
export function recordingFailure(source: "lookup" | "missing" | "rpc", code?: string): FollowUpFailure {
  // Only SC001 is raised AFTER the database holds the request lock and proves
  // this key has no committed record. Missing/denied/invalid are not that proof.
  if (source === "rpc" && code === "SC001") return {
    error: "This invoice changed or no longer needs a reminder. Review the latest invoice before confirming again. Your edited message is kept.", reviewRequired: true,
  };
  if (source === "missing" || (source === "rpc" && code === "42501")) return {
    error: "This invoice is unavailable in your active company. Your original request is kept so a retry cannot create a duplicate. Try again when access is restored.",
  };
  return { error: "We couldn’t confirm the record. It may already be saved. Retry safely with the same details." };
}
export const eligibleReminder = (invoice: Invoice) => invoice.status === "sent" && outstandingMinor(invoice) > 0n;
export function daysFromDue(due: string, asOf: string) {
  return Math.round((Date.parse(asOf + "T00:00:00Z") - Date.parse(due + "T00:00:00Z")) / 86400000);
}
export function dueLabel(due: string, asOf: string) {
  const days = daysFromDue(due, asOf);
  return days > 0 ? `${days} ${days === 1 ? "day" : "days"} overdue` : days === 0 ? "Due today" : `Due in ${-days} ${days === -1 ? "day" : "days"}`;
}
export function reminderQueue(invoices: readonly Invoice[], asOf: string, upcoming = false) {
  return invoices.filter((invoice) => eligibleReminder(invoice) && (upcoming ? invoice.due_on >= asOf : invoice.due_on < asOf))
    .sort((a, b) => a.due_on.localeCompare(b.due_on) || a.invoice_number.localeCompare(b.invoice_number) || a.id.localeCompare(b.id));
}
export const confirmedReminder = (row: FollowUpActivity) => row.outcome === "sent" && row.request_id !== null;
export function latestActivity(rows: readonly FollowUpActivity[], invoiceId: string) {
  return rows.filter((row) => row.invoice_id === invoiceId)
    .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at) || b.id.localeCompare(a.id))[0];
}
export function latestReminder(rows: readonly FollowUpActivity[], invoiceId: string) {
  return latestActivity(rows.filter(confirmedReminder), invoiceId);
}
export function contactAge(at: string, now: string) {
  const days = Math.max(0, Math.floor((Date.parse(now) - Date.parse(at)) / 86400000));
  return days === 0 ? "today" : days === 1 ? "1 day ago" : `${days} days ago`;
}
export const recentReminder = (at: string, now: string) => Date.parse(now) - Date.parse(at) >= 0 && Date.parse(now) - Date.parse(at) < 3 * 86400000;
export const reminderDate = (date: string, timeZone: "UTC" | "Europe/London" = "UTC") => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone }).format(new Date(date));
export const historyDate = (date: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }).format(new Date(date));
const oneLine = (value: string) => value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
export function reminderTemplate(invoice: Invoice, client: string, company: string, tone: ReminderTone, asOf: string, previous?: FollowUpActivity) {
  if (!eligibleReminder(invoice)) return null;
  const overdue = invoice.due_on < asOf;
  const advance = invoice.due_on > asOf;
  const number = oneLine(invoice.invoice_number);
  const date = reminderDate(invoice.due_on);
  const amount = `${moneyMinor(outstandingMinor(invoice), invoice.currency)} (${invoice.currency})`;
  const prior = previous && previous.invoice_id === invoice.id && confirmedReminder(previous) && previous.recorded_at.slice(0, 10) <= asOf
    ? `I’m following up on our reminder of ${reminderDate(previous.recorded_at, "Europe/London")} about invoice ${number}. ` : "";
  const intro = overdue
    ? `Invoice ${number} has a remaining balance of ${amount} and was due on ${date}.`
    : `${tone === "Friendly" ? advance ? "A quick advance reminder" : "A quick reminder" : tone === "Professional" ? advance ? "This is an advance reminder" : "This is a reminder" : "Please note"} that the remaining balance of ${amount} on invoice ${number} is due ${advance ? `on ${date}` : "today"}.`;
  const request = !overdue ? advance ? "There’s nothing you need to do before the due date. Please let us know if you have any questions." : "Please let us know if you have any questions about payment."
    : tone === "Friendly" ? "When you have a moment, could you let us know when payment is expected?"
      : tone === "Professional" ? "Please confirm when we can expect payment, or let us know if you need any further information."
        : "Please arrange payment of the remaining balance, or let us know if there is an issue we can help resolve.";
  const subject = overdue ? `Payment reminder — invoice ${number}` : advance ? `Upcoming payment — invoice ${number}` : `Invoice ${number} — due today`;
  return {
    subject,
    body: `Hi ${oneLine(client)},\n\n${prior}${intro}\n\n${request}${overdue ? " If you’ve already paid, thank you — please let us know so we can check our records." : ""}\n\n${tone === "Friendly" ? "Thanks" : "Kind regards"},\n${oneLine(company)}`,
  };
}
export function messageError(subject: unknown, body: unknown) {
  if (typeof subject !== "string" || !subject.trim() || [...subject].length > 200 || /[\u0000-\u001f\u007f]/.test(subject) || /[\uD800-\uDFFF]/u.test(subject)) return "Enter a subject of 1–200 characters without line breaks or unsupported characters.";
  if (typeof body !== "string" || !body.trim() || [...body].length > 10000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(body) || /[\uD800-\uDFFF]/u.test(body)) return "Enter a message of 1–10,000 characters without unsupported characters.";
  return null;
}
export function validTimestamp(value: unknown): value is string {
  return typeof value === "string" && value.length <= 40 && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));
}
export function validateFollowUp(value: unknown): FollowUpRequest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (Object.keys(row).some((key) => !["requestId", "invoiceId", "version", "subject", "body", "channel", "confirmed"].includes(key)) || !uuid(row.requestId) || !uuid(row.invoiceId) || !validTimestamp(row.version) || row.confirmed !== true || (typeof row.channel !== "string" || !["email", "manual"].includes(row.channel)) || messageError(row.subject, row.body)) return null;
  return row as FollowUpRequest;
}
export function emailDraft(email: string | null | undefined, subject: string, body: string) {
  if (messageError(subject, body)) return { href: null, reason: "Check the subject and message before opening an email draft." };
  if (!email || email.length > 320 || !/^[^\s@<>;,?\u0000-\u001f\u007f]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/.test(email) || /%0[ad]/i.test(email)) return { href: null, reason: "No valid billing email is available. You can still copy the reminder into your usual messaging app." };
  try {
    const href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    return href.length <= 1800 ? { href, reason: "Opens your email app with a draft. Nothing is sent or recorded automatically." } : { href: null, reason: "This message is too long for a reliable email link. Copy it into your email app instead." };
  } catch {
    return { href: null, reason: "This text cannot be opened in an email link. Copy it into your email app instead." };
  }
}
