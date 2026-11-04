import {
  validateClient,
  validateInvoiceCreation,
  parseAmount,
  currencies,
} from "./ledger.ts";
export const CSV_MAX_BYTES = 256 * 1024;
export const CSV_MAX_ROWS = 200;
export const IMPORT_BATCH_SIZE = 10;
export const IMPORT_BATCH_MAX_BYTES = 160000;
export const fields = [
  "client",
  "invoice",
  "amount",
  "currency",
  "issued",
  "due",
  "status",
  "email",
  "description",
] as const;
export type ImportField = (typeof fields)[number];
export type Mapping = Partial<Record<ImportField, number>>;
export const fieldLabels: Record<ImportField, string> = {
  client: "Client name",
  invoice: "Invoice number",
  amount: "Amount",
  currency: "Currency",
  issued: "Issue date",
  due: "Due date",
  status: "Status",
  email: "Billing email (optional)",
  description: "Description (optional)",
};
const aliases: Record<ImportField, string[]> = {
  client: [
    "client",
    "clientname",
    "customer",
    "customername",
    "company",
    "companyname",
  ],
  invoice: [
    "invoicenumber",
    "invoiceid",
    "invoice#",
    "invoiceno",
    "invoicenum",
  ],
  amount: ["amount", "total", "invoicetotal", "totalamount"],
  currency: ["currency", "currencycode"],
  issued: ["issuedate", "invoicedate", "issuedon"],
  due: ["duedate", "paymentdue", "dueon"],
  status: ["status", "invoicestatus"],
  email: ["email", "billingemail", "clientemail", "customeremail"],
  description: ["description", "project", "details"],
};
export const requiredFields: ImportField[] = fields.filter(
  (f) => f !== "email" && f !== "description",
);
const headerKey = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9#]/g, "");
export class CsvError extends Error {}
export type CsvRecord = { line: number; cells: string[] };
export type CsvDocument = {
  headers: string[];
  records: CsvRecord[];
  warnings: string[];
  blankRows: number;
};
export function parseCsv(source: string): CsvDocument {
  if (
    typeof source !== "string" ||
    new TextEncoder().encode(source).length > CSV_MAX_BYTES
  )
    throw new CsvError(
      "Use a CSV smaller than 256 KB. Split larger files into smaller imports.",
    );
  const text = source.replace(/^\uFEFF/, "");
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uFFFD]/.test(text))
    throw new CsvError(
      "This file contains unsupported characters. Export it as CSV UTF-8 and try again.",
    );
  let cell = "",
    cells: string[] = [],
    line = 1,
    start = 1,
    quoted = false,
    closed = false;
  const rows: CsvRecord[] = [];
  let blankRows = 0;
  function push() {
    cells.push(cell);
    if (cells.length > 30)
      throw new CsvError(
        "Use at most 30 columns. Remove unused columns and try again.",
      );
    cell = "";
    closed = false;
  }
  function row() {
    push();
    if (cells.some((c) => c.trim())) rows.push({ line: start, cells });
    else {
      if (!rows.length && cells.length > 1)
        throw new CsvError(
          "Add column headings to the first nonblank CSV row.",
        );
      blankRows++;
    }
    cells = [];
    if (rows.length > CSV_MAX_ROWS + 1)
      throw new CsvError(
        "Import at most 200 invoice rows at a time. Split this CSV into smaller files.",
      );
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else {
        if (c === "\r") {
          if (text[i + 1] === "\n") i++;
          cell += "\n";
          line++;
        } else {
          cell += c;
          if (c === "\n") line++;
        }
      }
    } else if (c === ",") push();
    else if (c === "\r" || c === "\n") {
      row();
      if (c === "\r" && text[i + 1] === "\n") i++;
      line++;
      start = line;
    } else if (closed) {
      if (c !== " " && c !== "\t")
        throw new CsvError(
          `Line ${line}: unexpected text after a closing quote. Put commas between columns.`,
        );
    } else if (c === '"') {
      if (cell.length)
        throw new CsvError(
          `Line ${line}: a quote appears inside an unquoted value. Wrap the whole value in quotes and double any quotes inside it.`,
        );
      quoted = true;
    } else cell += c;
    if (cell.length > 10000)
      throw new CsvError(
        `Line ${start}: a value is too long. Keep each value under 10,000 characters.`,
      );
  }
  if (quoted)
    throw new CsvError(
      `Line ${start}: a quoted value is not closed. Check the quotation marks.`,
    );
  if (cell.length || cells.length || closed) row();
  if (!rows.length)
    throw new CsvError(
      "This CSV is empty. Download the sample template to get started.",
    );
  const headers = rows.shift()!.cells;
  if (headers.length === 1 && /[;\t]/.test(headers[0]))
    throw new CsvError(
      "Use comma-separated CSV UTF-8, rather than semicolons or tabs. Export using the sample template’s format.",
    );
  if (!rows.length)
    throw new CsvError(
      "This CSV has headings but no invoices. Add at least one invoice row.",
    );
  const warnings: string[] = [];
  const seen = new Set<string>();
  headers.forEach((h, i) => {
    const key = headerKey(h);
    if (!key)
      warnings.push(
        `Column ${i + 1} has no heading. Choose its meaning below if needed.`,
      );
    else if (seen.has(key))
      warnings.push(
        `“${h}” appears more than once. Choose the intended column explicitly.`,
      );
    seen.add(key);
  });
  return { headers, records: rows, warnings, blankRows };
}
export function suggestMapping(headers: readonly string[]): Mapping {
  const mapping: Mapping = {};
  for (const f of fields) {
    const matches = headers
      .map((h, i) => (aliases[f].includes(headerKey(h)) ? i : -1))
      .filter((i) => i >= 0);
    if (matches.length === 1) mapping[f] = matches[0];
  }
  return mapping;
}
export function checkMapping(mapping: unknown, count: number): string | null {
  if (!mapping || typeof mapping !== "object" || Array.isArray(mapping))
    return "Choose the matching CSV columns first.";
  const m = mapping as Mapping;
  const used = new Set<number>();
  for (const f of fields) {
    const index = m[f];
    if (index === undefined) {
      if (requiredFields.includes(f))
        return `Choose a column for ${fieldLabels[f].toLowerCase()}.`;
      continue;
    }
    if (!Number.isInteger(index) || index < 0 || index >= count)
      return "Choose valid CSV columns.";
    if (used.has(index))
      return "Each CSV column can be used only once. Review the column matches.";
    used.add(index);
  }
  return null;
}
export type ImportInput = {
  client: string;
  invoice: string;
  amount: string;
  currency: string;
  issued: string;
  due: string;
  status: string;
  email: string;
  description: string;
};
export function csvDate(raw: string) {
  const value = raw.trim();
  const uk = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  return uk ? `${uk[3]}-${uk[2]}-${uk[1]}` : value;
}
export function readInput(record: CsvRecord, mapping: Mapping): ImportInput {
  const values = Object.fromEntries(
    fields.map((f) => [
      f,
      (mapping[f] === undefined
        ? ""
        : (record.cells[mapping[f]!] ?? "")
      ).trim(),
    ]),
  ) as ImportInput;
  return {
    ...values,
    currency: values.currency.toUpperCase(),
    status: values.status.toLowerCase(),
    issued: csvDate(values.issued),
    due: csvDate(values.due),
  };
}
export function creationForm(
  input: ImportInput,
  requestId: string,
  clientId: string | null,
  reference = "",
) {
  const f = new FormData();
  for (const [key, value] of Object.entries({
    creation_request_id: requestId,
    invoice_number: input.invoice,
    amount: input.amount,
    currency: input.currency,
    issued_on: input.issued,
    due_on: input.due,
    status: input.status,
    description: input.description,
    auto_number: "false",
    client_mode: clientId ? "existing" : "new",
    client_id: clientId ?? "",
    new_client_name: input.client,
    new_client_billing_email: input.email,
    new_client_external_reference: reference,
  }))
    f.set(key, value);
  return f;
}
export function inputErrors(input: ImportInput) {
  const errors: string[] = [];
  const client = new FormData();
  client.set("name", input.client);
  client.set("billing_email", input.email);
  client.set("external_reference", "");
  if (!validateClient(client))
    errors.push(
      "Add a client name of 1–200 characters and a valid optional billing email.",
    );
  if (!input.invoice || [...input.invoice].length > 100)
    errors.push("Add an invoice number of 1–100 characters.");
  if (!["draft", "sent", "paid", "void"].includes(input.status))
    errors.push(
      "Use Draft, Sent, Paid or Void. Overdue is calculated from the due date.",
    );
  if (!currencies.includes(input.currency))
    errors.push(
      "Choose a supported three-letter currency code, such as GBP, EUR or USD.",
    );
  else if (parseAmount(input.amount, input.currency) === null)
    errors.push(
      "Use a positive plain amount with the currency’s decimal precision. Remove currency symbols and thousands separators (for example, 1234.56 for GBP).",
    );
  const validDate = (value: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    value.slice(0, 4) !== "0000" &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
  if (!validDate(input.issued))
    errors.push("Use a real issue date in YYYY-MM-DD or UK DD/MM/YYYY format.");
  if (!validDate(input.due))
    errors.push("Use a real due date in YYYY-MM-DD or UK DD/MM/YYYY format.");
  if (
    validDate(input.issued) &&
    validDate(input.due) &&
    input.due < input.issued
  )
    errors.push("The due date must be on or after the issue date.");
  if ([...input.description].length > 10000)
    errors.push("Shorten the description to 10,000 characters or fewer.");
  const test = validateInvoiceCreation(
    creationForm(input, "00000000-0000-4000-8000-000000000001", null),
  );
  if (!test && errors.length === 0)
    errors.push(
      "Check the positive amount and currency precision (GBP 12.50, JPY 12), dates (YYYY-MM-DD or DD/MM/YYYY), and description length (10,000 characters). Due date must be on or after issue date. Remove currency symbols and thousands separators.",
    );
  return errors;
}
export const normalizeName = (s: string) =>
  s.trim().replace(/\s+/g, " ").toLowerCase();
export const normalizeEmail = (s: string | null) =>
  s?.trim().toLowerCase() ?? "";
export const identityKey = (input: Pick<ImportInput, "client" | "email">) =>
  normalizeName(input.client) + "\u0000" + normalizeEmail(input.email);
export type ClientOption = {
  id: string;
  name: string;
  billing_email: string | null;
  external_reference: string | null;
  archived_at: string | null;
};
export type ClientRecipe =
  | { kind: "existing"; id: string; reviewed: boolean }
  | { kind: "new"; separate: boolean }
  | { kind: "from-row"; leader: string };
export type PlannedRow = {
  line: number;
  requestId: string;
  input: ImportInput;
  client: ClientRecipe;
};
export type PreviewRow = {
  line: number;
  input: ImportInput;
  outcome: "ready" | "duplicate" | "attention";
  messages: string[];
};
export type ClientGroup = {
  key: string;
  name: string;
  email: string;
  count: number;
  choice: string;
  message: string;
};
export type ImportPreview = {
  companyId: string;
  rows: PreviewRow[];
  plan: PlannedRow[];
  groups: ClientGroup[];
  clients: ClientOption[];
  blankRows: number;
};
export type RowResult = {
  line: number;
  outcome: "imported" | "already" | "duplicate" | "attention" | "retry";
  message: string;
};
export type ImportResponse = { results: RowResult[]; error?: string };
// Prefixing dangerous cells protects Excel/Sheets even when whitespace precedes a formula.
export function csvCell(value: unknown) {
  let s = String(value ?? "");
  if (
    /^[\s\uFEFF\u200B-\u200F\u202A-\u202E\u2060-\u206F]*[=+\-@]/u.test(s) ||
    /^[\t\r\n]/.test(s)
  )
    s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
export function errorsCsv(
  rows: readonly { line: number; input: ImportInput; message: string }[],
) {
  return (
    "\uFEFF" +
    [
      ["Source line", "Invoice number", "Client", "Reason"],
      ...rows.map((r) => [r.line, r.input.invoice, r.input.client, r.message]),
    ]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n")
  );
}
export function visibleClientReference(reference: string | null) {
  return reference?.startsWith("csv-import:") ? null : reference;
}
export function buildPreview(
  doc: CsvDocument,
  mapping: Mapping,
  clients: ClientOption[],
  numbers: readonly string[],
  companyId: string,
  resolutions: Record<string, string> = {},
  newId = () => crypto.randomUUID(),
): ImportPreview {
  const inputs = doc.records.map((r) => readInput(r, mapping));
  const counts = new Map<string, number>();
  for (const i of inputs)
    if (i.invoice) counts.set(i.invoice, (counts.get(i.invoice) ?? 0) + 1);
  const known = new Set(numbers);
  const rows: PreviewRow[] = doc.records.map((record, index) => {
    const input = inputs[index];
    const messages = inputErrors(input);
    if (record.cells.length !== doc.headers.length)
      messages.push(
        `This line has ${record.cells.length} columns; the headings have ${doc.headers.length}. Check commas and quotation marks.`,
      );
    const duplicate =
      !!input.invoice &&
      (known.has(input.invoice) || (counts.get(input.invoice) ?? 0) > 1);
    if (duplicate)
      messages.push(
        known.has(input.invoice)
          ? "This invoice number already exists in your company. It will be skipped."
          : "This invoice number appears more than once in the CSV. Keep one copy or give the invoices different numbers.",
      );
    return {
      line: record.line,
      input,
      outcome: duplicate
        ? "duplicate"
        : messages.length
          ? "attention"
          : "ready",
      messages,
    };
  });
  const grouped = new Map<string, PreviewRow[]>();
  for (const row of rows)
    if (row.outcome === "ready") {
      const key = identityKey(row.input);
      grouped.set(key, [...(grouped.get(key) ?? []), row]);
    }
  const groups: ClientGroup[] = [];
  const plan: PlannedRow[] = [];
  for (const [key, items] of grouped) {
    const input = items[0].input;
    const names = clients.filter(
      (c) => normalizeName(c.name) === normalizeName(input.client),
    );
    const emails = input.email
      ? clients.filter(
          (c) =>
            normalizeEmail(c.billing_email) === normalizeEmail(input.email),
        )
      : [];
    const csvEmailConflict =
      !!input.email &&
      [...grouped.values()].some(
        (other) =>
          normalizeEmail(other[0].input.email) ===
            normalizeEmail(input.email) &&
          normalizeName(other[0].input.client) !== normalizeName(input.client),
      );
    const csvNameConflict = [...grouped.values()].some(
      (other) =>
        normalizeName(other[0].input.client) === normalizeName(input.client) &&
        normalizeEmail(other[0].input.email) !== normalizeEmail(input.email),
    );
    let automatic: ClientRecipe | null = null;
    let reason = "";
    if (csvEmailConflict)
      reason =
        "This email is used with different client names in the CSV. Review the client identity.";
    else if (
      input.email &&
      emails.length === 1 &&
      normalizeName(emails[0].name) === normalizeName(input.client) &&
      !emails[0].archived_at
    )
      automatic = { kind: "existing", id: emails[0].id, reviewed: false };
    else if (csvNameConflict)
      reason =
        "This client name is used with different billing emails in the CSV. Review which clients these invoices belong to.";
    else if (
      !names.length &&
      !emails.length &&
      (input.email || items.length === 1)
    )
      automatic = { kind: "new", separate: false };
    else if (!input.email && !names.length)
      reason =
        "Several rows share this name without an email. Confirm that they belong to one new client, or add emails to distinguish them.";
    else
      reason =
        "The client name or email is ambiguous, differs from existing details, or belongs to an archived client. Choose the intended client explicitly.";
    const choice = resolutions[key] ?? (automatic ? "auto" : "");
    let recipe: ClientRecipe | null =
      choice === "auto"
        ? automatic
        : choice === "new"
          ? { kind: "new", separate: true }
          : null;
    if (choice.startsWith("existing:")) {
      const id = choice.slice(9);
      const selected = clients.find((c) => c.id === id && !c.archived_at);
      if (selected)
        recipe = { kind: "existing", id: selected.id, reviewed: true };
    }
    const message =
      recipe?.kind === "existing"
        ? `Use existing client: ${clients.find((c) => c.id === recipe.id)?.name}. Existing client details will be kept.`
        : recipe?.kind === "new"
          ? "Create one new client for these invoices."
          : reason || "Choose a valid client match.";
    groups.push({
      key,
      name: input.client,
      email: input.email,
      count: items.length,
      choice,
      message,
    });
    let leader = "";
    for (const row of items) {
      if (!recipe) {
        row.outcome = "attention";
        row.messages.push(message);
        continue;
      }
      const requestId = newId();
      const client =
        recipe.kind === "new" && leader
          ? { kind: "from-row" as const, leader }
          : recipe;
      plan.push({ line: row.line, requestId, input: row.input, client });
      if (recipe.kind === "new" && !leader) leader = requestId;
      row.messages.push(message);
    }
  }
  plan.sort((a, b) => a.line - b.line);
  return { companyId, rows, plan, groups, clients, blankRows: doc.blankRows };
}

export function splitImportBatches(rows: readonly PlannedRow[]) {
  const batches: PlannedRow[][] = [];
  let current: PlannedRow[] = [];
  for (const row of rows) {
    if (
      current.length &&
      (current.length >= IMPORT_BATCH_SIZE ||
        new TextEncoder().encode(JSON.stringify([...current, row])).length >
          IMPORT_BATCH_MAX_BYTES)
    ) {
      batches.push(current);
      current = [];
    }
    current.push(row);
  }
  if (current.length) batches.push(current);
  return batches;
}
