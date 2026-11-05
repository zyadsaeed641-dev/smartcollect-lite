import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseCsv,
  suggestMapping,
  checkMapping,
  readInput,
  inputErrors,
  buildPreview,
  csvCell,
  errorsCsv,
  visibleClientReference,
  CSV_MAX_BYTES,
} from "../../src/lib/csv-import.ts";
const header =
  "Client,Invoice Number,Amount,Currency,Issue Date,Due Date,Status,Email,Description";
const data = (
  name = "Acme",
  number = "I-1",
  email = "billing@example.invalid",
  amount = "10.50",
  currency = "GBP",
  status = "Sent",
) => [
  name,
  number,
  amount,
  currency,
  "2026-11-01",
  "2026-11-30",
  status,
  email,
  "Work",
];
const quote = (s) => '"' + String(s).replaceAll('"', '""') + '"';
const file = (rows) =>
  header + "\r\n" + rows.map((r) => r.map(quote).join(",")).join("\r\n");
const client = (
  id,
  name = "Acme",
  email = "billing@example.invalid",
  extra = {},
) => ({
  id,
  name,
  billing_email: email,
  external_reference: null,
  archived_at: null,
  ...extra,
});
function preview(rows, clients = [], numbers = [], choices = {}) {
  const doc = parseCsv(file(rows));
  let n = 0;
  return buildPreview(
    doc,
    suggestMapping(doc.headers),
    clients,
    numbers,
    "company",
    choices,
    () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
  );
}

test("CSV parser handles UTF-8 BOM, quoted commas, escaped quotes, multiline CRLF and blank lines", () => {
  const doc = parseCsv(
    "\uFEFF" +
      file([data("Acme, Ltd"), [...data("Quotes", "I-2"), "extra"]]).replace(
        '"Acme, Ltd"',
        '"Acme, ""Ltd"""',
      ) +
      "\r\n\r\n",
  );
  assert.equal(doc.records[0].cells[0], 'Acme, "Ltd"');
  assert.equal(doc.blankRows, 1);
  assert.equal(doc.records.length, 2);
  const multi = parseCsv(
    'Client,Description\r\nAcme,"one\r\ntwo"\r\nOther,three',
  );
  assert.equal(multi.records[0].cells[1], "one\ntwo");
  assert.equal(multi.records[1].line, 4);
});
test("parser rejects malformed quotes, unsupported characters, wrong separators, empty and oversized files", () => {
  for (const text of [
    'a,b\n"unclosed',
    'a,b\nA"bad,B',
    'a,b\n"A"tail,B',
    "a,b\nA,\u0000",
    ",,,\nA,B,C,D",
    "a,b\nA,\uFFFD",
    "a;b\nx;y",
    "",
    "a,b\n",
    "a,b\n" + "x".repeat(10001),
    "x".repeat(CSV_MAX_BYTES + 1),
  ])
    assert.throws(() => parseCsv(text));
  assert.throws(
    () =>
      parseCsv(
        header +
          "\n" +
          Array.from({ length: 201 }, (_, i) =>
            data("Acme", "I-" + i).join(","),
          ).join("\n"),
      ),
    /200/,
  );
  assert.equal(
    parseCsv(
      file(Array.from({ length: 200 }, (_, i) => data("Acme", "I-" + i))),
    ).records.length,
    200,
  );
  assert.throws(
    () => parseCsv(Array.from({ length: 31 }, () => "H").join(",") + "\nrow"),
    /30 columns/,
  );
});
test("column aliases are suggested, ambiguities and duplicate headings require manual choices", () => {
  const aliases = [
    "Customer Name",
    "Invoice #",
    "Invoice Total",
    "Currency",
    "Invoice Date",
    "Payment Due",
    "Status",
    "Billing Email",
    "Description",
  ];
  assert.deepEqual(suggestMapping(aliases), {
    client: 0,
    invoice: 1,
    amount: 2,
    currency: 3,
    issued: 4,
    due: 5,
    status: 6,
    email: 7,
    description: 8,
  });
  const doc = parseCsv("Client,Customer,Amount,Total,Amount\nA,A,1,1,1");
  const m = suggestMapping(doc.headers);
  assert.equal(m.client, undefined);
  assert.equal(m.amount, undefined);
  assert.equal(doc.warnings.length, 1);
  assert.match(checkMapping(m, 5), /Choose a column/);
  const complete = suggestMapping(header.split(","));
  assert.equal(checkMapping(complete, 9), null);
  assert.match(checkMapping({ ...complete, email: 0 }, 9), /only once/);
  assert.match(checkMapping({ ...complete, amount: 999 }, 9), /valid CSV/);
});
test("CSV dates, statuses and money validate without guessing amounts or US dates", () => {
  const doc = parseCsv(file([data()]));
  const m = suggestMapping(doc.headers);
  const i = readInput(doc.records[0], m);
  assert.deepEqual(inputErrors(i), []);
  assert.deepEqual(
    inputErrors({ ...i, issued: "2026-02-30" }).some((x) =>
      x.includes("issue date"),
    ),
    true,
  );
  assert.ok(
    inputErrors({ ...i, due: "2026-10-31" }).some((x) =>
      x.includes("on or after"),
    ),
  );
  for (const [amount, currency] of [
    ["1,000.00", "GBP"],
    ["£10", "GBP"],
    ["0", "GBP"],
    ["1.1", "JPY"],
    ["1.1234", "KWD"],
  ])
    assert.ok(inputErrors({ ...i, amount, currency }).length);
  assert.deepEqual(inputErrors({ ...i, amount: "1.123", currency: "KWD" }), []);
  assert.deepEqual(
    inputErrors({ ...i, amount: "10", currency: "JPY", status: "paid" }),
    [],
  );
  assert.ok(
    inputErrors({ ...i, status: "overdue" }).some((e) => e.includes("Sent")),
  );
  const uk = readInput(
    {
      line: 2,
      cells: data().map((v, index) =>
        index === 4 ? "03/04/2026" : index === 5 ? "30/04/2026" : v,
      ),
    },
    m,
  );
  assert.equal(uk.issued, "2026-04-03");
  assert.equal(uk.due, "2026-04-30");
  assert.deepEqual(inputErrors(uk), []);
});
test("duplicates are found in the CSV and database and malformed-width rows are never ready", () => {
  const p = preview(
    [
      data("A", "DUP"),
      data("B", "DUP"),
      data("C", "EXISTS"),
      data("D", "OK"),
      [...data("E", "WIDTH"), "extra"],
    ],
    [],
    ["EXISTS"],
  );
  assert.deepEqual(
    p.rows.map((r) => r.outcome),
    ["duplicate", "duplicate", "duplicate", "ready", "attention"],
  );
  assert.equal(p.plan.length, 1);
  assert.equal(p.plan[0].input.invoice, "OK");
});
test("exact name/email identities reuse clients, names alone and email conflicts require review", () => {
  assert.equal(preview([data()], [client("a")]).plan[0].client.id, "a");
  for (const clients of [
    [client("a", "Acme", "other@example.invalid")],
    [client("a", "Different")],
    [client("a"), client("b")],
    [client("a", "Acme", null)],
    [
      client("a", "Acme", "billing@example.invalid", {
        archived_at: "2026-01-01",
      }),
    ],
  ])
    assert.equal(preview([data()], clients).rows[0].outcome, "attention");
  assert.equal(
    preview([data("Acme", "I-1", "")], [client("a", "Acme", null)]).rows[0]
      .outcome,
    "attention",
  );
  assert.equal(
    preview(
      [data()],
      [client("a"), client("b", "Acme", "other@example.invalid")],
    ).plan[0].client.id,
    "a",
  );
});
test("new same-client groups create one leader and subsequent rows refer to it across batches", () => {
  const p = preview(
    Array.from({ length: 12 }, (_, i) => data("Acme", "I-" + i)),
  );
  assert.equal(p.plan.length, 12);
  assert.deepEqual(p.plan[0].client, { kind: "new", separate: false });
  assert.ok(
    p.plan
      .slice(1)
      .every(
        (r) =>
          r.client.kind === "from-row" &&
          r.client.leader === p.plan[0].requestId,
      ),
  );
  assert.equal(new Set(p.plan.map((r) => r.requestId)).size, 12);
});
test("new repeated names without emails need explicit grouping and separate same-name emails stay separate", () => {
  const p = preview([data("A", "I-1", ""), data("A", "I-2", "")]);
  assert.equal(p.plan.length, 0);
  const reviewed = preview(
    [data("A", "I-1", ""), data("A", "I-2", "")],
    [],
    [],
    { [p.groups[0].key]: "new" },
  );
  assert.equal(reviewed.plan.length, 2);
  assert.equal(reviewed.plan[1].client.kind, "from-row");
  assert.equal(reviewed.plan[0].client.separate, true);
  const different = preview([
    data("A", "I-1", "one@example.invalid"),
    data("A", "I-2", "two@example.invalid"),
  ]);
  assert.equal(different.plan.length, 0);
  const chosen = Object.fromEntries(
    different.groups.map((g) => [g.key, "new"]),
  );
  const distinct = preview(
    [
      data("A", "I-1", "one@example.invalid"),
      data("A", "I-2", "two@example.invalid"),
    ],
    [],
    [],
    chosen,
  );
  assert.equal(distinct.plan.length, 2);
  assert.ok(
    distinct.plan.every((r) => r.client.kind === "new" && r.client.separate),
  );
  const conflict = preview([
    data("A", "I-1", "same@example.invalid"),
    data("B", "I-2", "same@example.invalid"),
  ]);
  assert.equal(conflict.plan.length, 0);
});
test("manual matching is explicit and cannot reference a foreign or archived client", () => {
  const clients = [
    client("a", "Acme", "other@example.invalid"),
    client("archived", "Acme", "old@example.invalid", {
      archived_at: "2026-01-01",
    }),
  ];
  const p = preview([data()], clients);
  const key = p.groups[0].key;
  assert.deepEqual(
    preview([data()], clients, [], { [key]: "existing:a" }).plan[0].client,
    { kind: "existing", id: "a", reviewed: true },
  );
  assert.equal(
    preview([data()], clients, [], { [key]: "existing:foreign" }).plan.length,
    0,
  );
  assert.equal(
    preview([data()], clients, [], { [key]: "existing:archived" }).plan.length,
    0,
  );
});
test("downloaded CSV escapes formulas, leading whitespace, commas and newlines safely", () => {
  for (const value of [
    "=1+1",
    "+cmd",
    "-1",
    "@SUM(A1)",
    " \t=cmd",
    "\r\nformula",
  ])
    assert.ok(csvCell(value).startsWith("\"'"));
  assert.equal(csvCell('Acme, "Ltd"'), '"Acme, ""Ltd"""');
  const out = errorsCsv([
    {
      line: 2,
      input: { ...data(), invoice: '=HYPERLINK("bad")', client: "@bad" },
      message: "Fix, then retry\nNo changes",
    },
  ]);
  assert.ok(out.startsWith("\uFEFF"));
  assert.ok(out.includes("'@bad"));
  assert.ok(out.includes("'=HYPERLINK"));
  assert.ok(out.includes("Fix, then retry\nNo changes"));
  assert.equal(visibleClientReference("csv-import:hash"), null);
  assert.equal(visibleClientReference("CRM-1"), "CRM-1");
});

test("batch splitting respects both row count and UTF-8 payload size without losing rows", async () => {
  const { splitImportBatches, IMPORT_BATCH_MAX_BYTES } = await import(
    "../../src/lib/csv-import.ts"
  );
  const big = Array.from({ length: 8 }, (_, i) => {
    const values = data("Acme", "BIG-" + i);
    values[8] = "界".repeat(10000);
    return values;
  });
  const p = preview(big);
  const batches = splitImportBatches(p.plan);
  assert.equal(batches.length, 2);
  assert.equal(batches.flat().length, 8);
  for (const batch of batches) {
    assert.ok(batch.length <= 10);
    assert.ok(
      new TextEncoder().encode(JSON.stringify(batch)).length <=
        IMPORT_BATCH_MAX_BYTES,
    );
  }
});
