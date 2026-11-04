import type { Client, Invoice, InvoiceStatus } from "./supabase/database";
export const currencies = Intl.supportedValuesOf("currency");
export const lifecycleStatuses = ["draft", "sent", "paid", "void"] as const;
export const uuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const todayUTC = () => new Date().toISOString().slice(0, 10);
export function currencyDigits(currency: string) {
  return (
    new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
    }).resolvedOptions().maximumFractionDigits ?? 2
  );
}
export function moneyMinor(value: number | string | bigint, currency: string) {
  const digits = currencyDigits(currency);
  const scale = 10n ** BigInt(digits);
  const minor = BigInt(value);
  const fraction = (minor % scale).toString().padStart(digits, "0");
  return new Intl.NumberFormat("en-GB", { style: "currency", currency })
    .formatToParts(minor / scale)
    .map((p) => (p.type === "fraction" ? fraction : p.value))
    .join("");
}
export function amountInput(value: number, currency: string) {
  const digits = currencyDigits(currency);
  const scale = 10n ** BigInt(digits);
  const minor = BigInt(value);
  return `${minor / scale}${digits ? "." + (minor % scale).toString().padStart(digits, "0") : ""}`;
}
export function parseAmount(value: string, currency: string) {
  if (!currencies.includes(currency)) return null;
  const digits = currencyDigits(currency);
  if (
    !new RegExp(`^\\d{1,16}${digits ? `(\\.\\d{1,${digits}})?` : ""}$`).test(
      value,
    )
  )
    return null;
  const [whole, fraction = ""] = value.split(".");
  const minor =
    BigInt(whole) * 10n ** BigInt(digits) +
    BigInt(fraction.padEnd(digits, "0") || "0");
  return minor > 0n && minor <= BigInt(Number.MAX_SAFE_INTEGER)
    ? Number(minor)
    : null;
}
function text(form: FormData, field: string, max: number, required = false) {
  const raw = form.get(field);
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  return [...value].length <= max && (!required || value.length > 0)
    ? value
    : null;
}
export function validateClient(form: FormData) {
  const name = text(form, "name", 200, true);
  const email = text(form, "billing_email", 320);
  const reference = text(form, "external_reference", 200);
  if (
    !name ||
    email === null ||
    reference === null ||
    (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  )
    return null;
  return {
    name,
    billing_email: email || null,
    external_reference: reference || null,
  };
}
function date(value: string | null): value is string {
  return (
    !!value &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    value.slice(0, 4) !== "0000" &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export function invoiceFields(form: FormData) {
  const invoice_number = text(form, "invoice_number", 100, true);
  const description = text(form, "description", 10000);
  const currency = text(form, "currency", 3, true);
  const amount = text(form, "amount", 40, true);
  const issued_on = text(form, "issued_on", 10, true);
  const due_on = text(form, "due_on", 10, true);
  const status = form.get("status");
  const total_amount_minor =
    currency && amount ? parseAmount(amount, currency) : null;
  if (
    !invoice_number ||
    description === null ||
    !currency ||
    total_amount_minor === null ||
    !date(issued_on) ||
    !date(due_on) ||
    due_on < issued_on ||
    !lifecycleStatuses.includes(status as InvoiceStatus)
  )
    return null;
  return {
    invoice_number,
    description,
    currency,
    total_amount_minor,
    issued_on,
    due_on,
    status: status as InvoiceStatus,
  };
}
export function validateInvoice(form: FormData) {
  const fields = invoiceFields(form);
  const client_id = form.get("client_id");
  return fields && uuid(client_id) ? { ...fields, client_id } : null;
}
export function validateInvoiceCreation(form: FormData) {
  const fields = invoiceFields(form);
  const request_id = form.get("creation_request_id");
  const mode = form.get("client_mode") ?? "existing";
  const auto = form.get("auto_number");
  if (
    !fields ||
    !uuid(request_id) ||
    !["existing", "new"].includes(String(mode)) ||
    !["true", "false"].includes(String(auto))
  )
    return null;
  if (mode === "existing") {
    const client_id = form.get("client_id");
    return uuid(client_id)
      ? {
          request_id,
          invoice: { ...fields, client_id },
          new_client: null,
          auto_number: auto === "true",
        }
      : null;
  }
  const clientForm = new FormData();
  for (const key of ["name", "billing_email", "external_reference"]) {
    const value = form.get("new_client_" + key);
    if (typeof value !== "string") return null;
    clientForm.set(key, value);
  }
  const new_client = validateClient(clientForm);
  return new_client
    ? {
        request_id,
        invoice: { ...fields, client_id: null },
        new_client,
        auto_number: auto === "true",
      }
    : null;
}
export function suggestInvoiceNumber(numbers: readonly string[]) {
  let highest = BigInt(0);
  for (const number of numbers) {
    const match = /^INV-([0-9]+)$/.exec(number);
    if (match && BigInt(match[1]) > highest) highest = BigInt(match[1]);
  }
  const next = (highest + BigInt(1)).toString().padStart(4, "0");
  return next.length <= 96 ? "INV-" + next : "";
}
export type CollectionStatus =
  | "Draft"
  | "Overdue"
  | "Due soon"
  | "Outstanding"
  | "Paid"
  | "Void";
export function collectionStatus(
  invoice: Invoice,
  asOf = todayUTC(),
): CollectionStatus {
  if (invoice.status !== "sent")
    return { draft: "Draft", paid: "Paid", void: "Void" }[
      invoice.status
    ] as CollectionStatus;
  if (invoice.due_on < asOf) return "Overdue";
  const soon = new Date(asOf + "T00:00:00Z");
  soon.setUTCDate(soon.getUTCDate() + 7);
  return invoice.due_on <= soon.toISOString().slice(0, 10)
    ? "Due soon"
    : "Outstanding";
}
export function outstandingMinor(invoice: Invoice) {
  return invoice.status === "sent"
    ? BigInt(invoice.total_amount_minor) - BigInt(invoice.paid_amount_minor)
    : 0n;
}
export function currencySummaries(
  invoices: readonly Invoice[],
  asOf = todayUTC(),
  fallback?: string,
) {
  const codes = [...new Set(invoices.map((i) => i.currency))].sort();
  if (!codes.length && fallback) codes.push(fallback);
  const sum = (items: readonly Invoice[], amount: (i: Invoice) => bigint) => ({
    count: items.length,
    amount: items.reduce((a, i) => a + amount(i), 0n).toString(),
  });
  return codes.map((currency) => {
    const group = invoices.filter((i) => i.currency === currency);
    return {
      currency,
      outstanding: sum(
        group.filter((i) => i.status === "sent"),
        outstandingMinor,
      ),
      overdue: sum(
        group.filter((i) => collectionStatus(i, asOf) === "Overdue"),
        outstandingMinor,
      ),
      dueSoon: sum(
        group.filter((i) => collectionStatus(i, asOf) === "Due soon"),
        outstandingMinor,
      ),
      paidThisMonth: sum(
        group.filter(
          (i) =>
            i.status === "paid" &&
            i.paid_at &&
            i.paid_at.slice(0, 7) === asOf.slice(0, 7) &&
            i.paid_at.slice(0, 10) <= asOf,
        ),
        (i) => BigInt(i.paid_amount_minor),
      ),
    };
  });
}
export function clientBalances(
  clients: readonly Client[],
  invoices: readonly Invoice[],
) {
  return clients.map((client) => {
    const items = invoices.filter((i) => i.client_id === client.id);
    return {
      ...client,
      invoiceCount: items.length,
      balances: currencySummaries(items).map((s) => ({
        currency: s.currency,
        amount: s.outstanding.amount,
      })),
    };
  });
}
export const invoiceCount = (n: number) =>
  `${n} ${n === 1 ? "invoice" : "invoices"}`;
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((s) => Array.from(s)[0] ?? "")
    .slice(0, 2)
    .join("")
    .toUpperCase();
