import { test, expect, type Page, type Request } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { registerAccount } from "./auth-helpers";
import { dayOffset } from "./ledger-helpers";
const header = [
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
const row = (
  number: string,
  name = "CSV Client",
  email = "csv@example.invalid",
  amount = "10.50",
  currency = "GBP",
  status = "Draft",
) => [
  name,
  number,
  amount,
  currency,
  "01/11/2026",
  "30/11/2026",
  status,
  email,
  'Design, strategy and "clarity"',
];
const csv = (rows: string[][], headers = header) =>
  "\uFEFF" +
  [headers, ...rows]
    .map((r) => r.map((s) => '"' + s.replaceAll('"', '""') + '"').join(","))
    .join("\r\n");
async function upload(
  page: Page,
  content: string,
  name = "agency-invoices.csv",
) {
  await page.locator("input[type=file]").setInputFiles({
    name,
    mimeType: "text/csv",
    buffer: Buffer.from(content),
  });
  await expect(page.getByText(name, { exact: true })).toBeVisible();
}
async function review(page: Page) {
  await page
    .getByRole("button", { name: "Review import", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Review your invoices", exact: true }),
  ).toBeFocused();
}
async function accessible(page: Page) {
  await expect(page).toHaveTitle(/Import invoices from CSV/);
  const r = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(r.violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}
async function confirm(page: Page, n: number) {
  await page.getByRole("checkbox", { name: /I reviewed this preview/ }).check();
  await page
    .getByRole("button", {
      name: `Import ${n} ${n === 1 ? "invoice" : "invoices"}`,
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("heading", { name: "Import results", exact: true }),
  ).toBeFocused();
}
function actionRequest(request: Request) {
  if (request.method() !== "POST" || !request.headers()["next-action"])
    return null;
  try {
    const args = JSON.parse(request.postData() ?? "null");
    return Array.isArray(args) && Array.isArray(args[1]) ? args : null;
  } catch {
    return null;
  }
}
function actionHeaders(request: Request) {
  return {
    "next-action": request.headers()["next-action"],
    "content-type": request.headers()["content-type"],
    origin: "http://127.0.0.1:3100",
  };
}

test("CSV onboarding, 12-row same-client batches, currency precision, persisted paid state and idempotent retries", async ({
  page,
  context,
}) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  await page.goto("/invoices");
  await expect(
    page.locator(".csv-page-actions").getByRole("link", { name: "Import CSV" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Import CSV", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Import your invoices",
  );
  await accessible(page);
  await expect(page.locator('.csv-steps [aria-current="step"]')).toContainText("Upload");
  const downloadWait = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download sample CSV" }).click();
  const download = await downloadWait;
  expect(
    (await readFile((await download.path())!, "utf8")).includes(
      "Invoice Number",
    ),
  ).toBe(true);
  const rows = Array.from({ length: 12 }, (_, i) =>
    row(
      `BATCH-${i + 1}`,
      "CSV Client",
      "csv@example.invalid",
      i === 11 ? "10" : "10.50",
      i === 11 ? "JPY" : "GBP",
      i === 0 ? "Sent" : i === 1 ? "Paid" : i === 2 ? "Void" : "Draft",
    ),
  );
  for (const index of [0, 1]) {
    rows[index][4] = dayOffset(-7);
    rows[index][5] = dayOffset(-1);
  }
  const content = csv(rows);
  await upload(page, content);
  await expect(
    page.getByText("Columns matched automatically — review or change", {
      exact: true,
    }),
  ).toBeVisible();
  await review(page);
  await expect(page.locator('.csv-steps [aria-current="step"]')).toContainText("Review");
  await expect(
    page.getByRole("button", { name: "Import 12 invoices", exact: true }),
  ).toBeDisabled();
  expect((await account.client.from("clients").select("id")).data).toEqual([]);
  expect((await account.client.from("invoices").select("id")).data).toEqual([]);
  await accessible(page);
  const writes: Request[] = [];
  page.on("request", (r) => {
    if (actionRequest(r)) writes.push(r);
  });
  await page.route("**/invoices/import", async (route) => {
    if (actionRequest(route.request()))
      await new Promise((r) => setTimeout(r, 100));
    await route.continue();
  });
  await confirm(page, 12);
  await expect(page.locator('.csv-steps [aria-current="step"]')).toContainText("Import");
  await expect(page.getByRole("link", { name: "View invoices", exact: true })).toHaveAttribute("href", "/invoices");
  await expect(
    page.getByRole("status").filter({ hasText: "12 of 12 ready invoices" }),
  ).toBeVisible();
  await accessible(page);
  const invoices = await account.client.from("invoices").select("*");
  const clients = await account.client.from("clients").select("*");
  expect(invoices.data).toHaveLength(12);
  expect(clients.data).toHaveLength(1);
  expect(new Set(invoices.data!.map((i) => i.client_id)).size).toBe(1);
  expect(
    invoices.data!.find((i) => i.currency === "JPY")!.total_amount_minor,
  ).toBe(10);
  const paid = invoices.data!.find((i) => i.status === "paid")!;
  expect(paid.paid_amount_minor).toBe(1050);
  expect(paid.paid_at).not.toBeNull();
  expect(writes).toHaveLength(2);
  // Exact server-action replay tests the complete importer, not just the RPC.
  for (const request of writes.slice()) {
    const response = await page.request.post("/invoices/import", {
      headers: actionHeaders(request),
      data: request.postData()!,
    });
    expect(response.ok()).toBe(true);
    expect(
      (await response.text()).includes("Already imported by this request"),
    ).toBe(true);
  }
  expect(
    (await account.client.from("invoices").select("id")).data,
  ).toHaveLength(12);
  expect((await account.client.from("clients").select("id")).data).toHaveLength(
    1,
  );
  expect(
    (
      await account.client
        .from("invoices")
        .select("paid_at")
        .eq("id", paid.id)
        .single()
    ).data!.paid_at,
  ).toBe(paid.paid_at);
  await page.getByRole("button", { name: "Start a new preview" }).click();
  await review(page);
  await expect(
    page.getByRole("button", { name: "Import 0 invoices" }),
  ).toBeDisabled();
  await expect(page.locator(".csv-counts")).toContainText("12Duplicates");
  await page.goto("/follow-ups");
  await expect(page.locator(".overdue-list")).not.toContainText("BATCH-2");
  await expect(page.locator(".overdue-list")).toContainText("BATCH-1");
  await page.goto("/clients");
  await expect(page.locator(".client-card")).toContainText("12 invoices");
  await expect(page.locator(".client-card")).not.toContainText("csv-import:");
});

test("conflicting and name-only clients require review; duplicates and invalid rows are explained and skipped", async ({
  page,
  context,
}) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  const seeded = await account.client
    .from("clients")
    .insert([
      {
        company_id: account.companyId,
        name: "Acme",
        billing_email: "one@example.invalid",
      },
      {
        company_id: account.companyId,
        name: "Acme",
        billing_email: "two@example.invalid",
      },
    ])
    .select("*");
  expect(seeded.error?.code).toBeUndefined();
  const one = seeded.data![0];
  const two = seeded.data![1];
  await account.client.from("invoices").insert({
    company_id: account.companyId,
    client_id: one.id,
    invoice_number: "OLD",
    status: "draft",
    currency: "GBP",
    total_amount_minor: 100,
    issued_on: "2026-11-01",
    due_on: "2026-11-30",
  });
  await page.goto("/invoices/import");
  await upload(
    page,
    csv([
      row("REUSE", "Acme", "one@example.invalid"),
      row("REVIEW", "Acme", "new@example.invalid"),
      row("OLD"),
      row("DUP"),
      row("DUP"),
      row("INVALID", "Bad", "bad@example.invalid", "0"),
    ]),
  );
  await review(page);
  await expect(page.locator(".csv-counts")).toContainText("1Ready to import");
  await expect(
    page.getByText(/different billing emails in the CSV/).first(),
  ).toBeVisible();
  await accessible(page);
  await page
    .getByLabel(/Acme · new@example.invalid/)
    .selectOption(`existing:${two.id}`);
  await expect(
    page.getByRole("button", { name: "Import 1 invoice", exact: true }),
  ).toBeDisabled();
  await review(page);
  await expect(page.locator(".csv-counts")).toContainText("2Ready to import");
  await confirm(page, 2);
  await expect(
    page.getByRole("status").filter({ hasText: "2 of 2 ready invoices" }),
  ).toBeVisible();
  const assigned = await account.client
    .from("invoices")
    .select("client_id")
    .eq("invoice_number", "REVIEW")
    .single();
  expect(assigned.data!.client_id).toBe(two.id);
  expect((await account.client.from("clients").select("id")).data).toHaveLength(
    2,
  );
  expect(
    (await account.client.from("invoices").select("id")).data,
  ).toHaveLength(3);
  await accessible(page);
  const wait = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download skipped rows" }).click();
  const file = await wait;
  const report = await readFile((await file.path())!, "utf8");
  expect(report.includes("OLD")).toBe(true);
  expect(report.includes("DUP")).toBe(true);
  expect(report.includes("INVALID")).toBe(true);
});

test("ambiguous columns can be corrected, drag/drop is supported, and repeated no-email clients need consent", async ({
  page,
  context,
}) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  await page.goto("/invoices/import");
  const headers = [
    "Client",
    "Client",
    "Invoice Number",
    "Amount",
    "Total",
    "Currency",
    "Issue Date",
    "Due Date",
    "Status",
    "Email",
  ];
  const content = csv(
    [
      [
        "No Email",
        "Ignored",
        "N-1",
        "10",
        "999",
        "GBP",
        "2026-11-01",
        "2026-11-30",
        "Draft",
        "",
      ],
      [
        "No Email",
        "Ignored",
        "N-2",
        "10",
        "999",
        "GBP",
        "2026-11-01",
        "2026-11-30",
        "Draft",
        "",
      ],
    ],
    headers,
  );
  const transfer = await page.evaluateHandle((text) => {
    const d = new DataTransfer();
    d.items.add(new File([text], "dropped.csv", { type: "text/csv" }));
    return d;
  }, content);
  await page
    .locator(".csv-dropzone")
    .dispatchEvent("drop", { dataTransfer: transfer });
  await expect(page.getByText("dropped.csv", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Review import" }),
  ).toBeDisabled();
  await expect(page.getByText(/appears more than once/)).toBeVisible();
  await page.getByLabel("Client name *", { exact: true }).selectOption("0");
  await page.getByLabel("Amount *", { exact: true }).selectOption("3");
  await review(page);
  await expect(
    page.getByRole("button", { name: "Import 0 invoices" }),
  ).toBeDisabled();
  await page.getByLabel(/No Email · no email/).selectOption("new");
  await review(page);
  await accessible(page);
  await confirm(page, 2);
  expect((await account.client.from("clients").select("id")).data).toHaveLength(
    1,
  );
  expect(
    (
      await account.client.from("invoices").select("total_amount_minor")
    ).data!.map((i) => i.total_amount_minor),
  ).toEqual([1000, 1000]);
});

test("races produce a clear partial result and a new preview safely imports only remaining rows", async ({
  page,
  context,
}) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  await page.goto("/invoices/import");
  await upload(
    page,
    csv([
      row("RACE", "First client", "first@example.invalid"),
      row("INDEPENDENT", "Other client", "other@example.invalid"),
    ]),
  );
  await review(page);
  const raced = await account.client
    .from("clients")
    .insert({
      company_id: account.companyId,
      name: "First client",
      billing_email: "first@example.invalid",
    })
    .select("id")
    .single();
  expect(raced.error?.code).toBeUndefined();
  await confirm(page, 2);
  await expect(
    page.getByRole("status").filter({ hasText: "1 of 2 ready invoices" }),
  ).toBeVisible();
  await expect(
    page.getByText(/matching client appeared after preview/),
  ).toBeVisible();
  expect((await account.client.from("clients").select("id")).data).toHaveLength(
    2,
  );
  expect(
    (await account.client.from("invoices").select("id")).data,
  ).toHaveLength(1);
  await page.getByRole("button", { name: "Start a new preview" }).click();
  await review(page);
  await confirm(page, 1);
  expect((await account.client.from("clients").select("id")).data).toHaveLength(
    2,
  );
  expect(
    (await account.client.from("invoices").select("id")).data,
  ).toHaveLength(2);
  await accessible(page);
});

test("server batches reject forged company/client selectors, oversized batches and unauthenticated writes", async ({
  page,
  context,
  browser,
}) => {
  const a = await registerAccount({ company: true });
  const b = await registerAccount({ company: true });
  const foreign = await b.client
    .from("clients")
    .insert({
      company_id: b.companyId,
      name: "Private B",
      billing_email: "b@example.invalid",
    })
    .select("id")
    .single();
  expect(foreign.error?.code).toBeUndefined();
  await context.addCookies(a.cookies());
  await page.goto("/invoices/import");
  await upload(page, csv([row("AUTH-1")]));
  await review(page);
  let write: Request | undefined;
  page.on("request", (r) => {
    if (actionRequest(r)) write = r;
  });
  await confirm(page, 1);
  expect(write).toBeDefined();
  const original = actionRequest(write!)!;
  const headers = actionHeaders(write!);
  const wrongCompany = [b.companyId, original[1]];
  let response = await page.request.post("/invoices/import", {
    headers,
    data: JSON.stringify(wrongCompany),
  });
  expect((await response.text()).includes("active company changed")).toBe(true);
  const admit = await b.client.rpc("add_company_member", {
    p_company_id: b.companyId,
    p_user_id: a.userId,
  });
  expect(admit.error?.code).toBeUndefined();
  const forged = structuredClone(original);
  forged[1][0].requestId = randomUUID();
  forged[1][0].input.invoice = "FOREIGN";
  forged[1][0].client = {
    kind: "existing",
    id: foreign.data!.id,
    reviewed: true,
  };
  response = await page.request.post("/invoices/import", {
    headers,
    data: JSON.stringify(forged),
  });
  expect(
    (await response.text()).includes("unavailable in your active company"),
  ).toBe(true);
  const tooMany = [
    a.companyId,
    Array.from({ length: 11 }, () => ({
      ...original[1][0],
      requestId: randomUUID(),
    })),
  ];
  response = await page.request.post("/invoices/import", {
    headers,
    data: JSON.stringify(tooMany),
  });
  expect((await response.text()).includes("invalid or too large")).toBe(true);
  const fresh = await browser.newContext();
  response = await fresh.request.post("http://127.0.0.1:3100/invoices/import", {
    headers,
    data: write!.postData()!,
    maxRedirects: 0,
  });
  expect([200, 303]).toContain(response.status());
  expect((await response.text()).includes("Imported successfully")).toBe(false);
  expect(
    (
      response.headers()["x-action-redirect"] ??
      response.headers()["location"] ??
      ""
    ).includes("/login"),
  ).toBe(true);
  await fresh.close();
  expect((await b.client.from("invoices").select("id")).data).toEqual([]);
  expect(
    (await a.client.from("invoices").select("id").eq("company_id", a.companyId))
      .data,
  ).toHaveLength(1);
});

test("malformed/oversized files stay unsaved and downloadable errors cannot execute spreadsheet formulas", async ({
  page,
  context,
}) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  await page.goto("/invoices/import");
  await page.locator("input[type=file]").setInputFiles({
    name: "wrong.xlsx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("bad"),
  });
  await expect(page.locator("main [role=alert]")).toContainText(".csv");
  await page.locator("input[type=file]").setInputFiles({
    name: "large.csv",
    mimeType: "text/csv",
    buffer: Buffer.alloc(256 * 1024 + 1, 65),
  });
  await expect(page.locator("main [role=alert]")).toContainText("256 KB");
  await page.locator("input[type=file]").setInputFiles({
    name: "broken.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(header.join(",") + '\n"unclosed'),
  });
  await expect(page.locator("main [role=alert]")).toContainText("not closed");
  await upload(
    page,
    csv([
      row(
        '=HYPERLINK("bad")',
        "@Formula name",
        "formula@example.invalid",
        "bad",
      ),
    ]),
  );
  await review(page);
  await accessible(page);
  const wait = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download errors CSV" }).click();
  const d = await wait;
  const exported = await readFile((await d.path())!, "utf8");
  expect(exported.includes("'=HYPERLINK")).toBe(true);
  expect(exported.includes("'@Formula name")).toBe(true);
  expect((await account.client.from("clients").select("id")).data).toEqual([]);
  expect((await account.client.from("invoices").select("id")).data).toEqual([]);
});

test("a lost response after commit can be retried from the same preview without another invoice or client", async ({
  page,
  context,
}) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  await page.goto("/invoices/import");
  await upload(
    page,
    csv([
      row(
        "UNCERTAIN",
        "Retry client",
        "retry@example.invalid",
        "25.00",
        "GBP",
        "Paid",
      ),
    ]),
  );
  await review(page);
  let interrupt = true;
  await page.route("**/invoices/import", async (route) => {
    if (interrupt && actionRequest(route.request())) {
      interrupt = false;
      await route.fetch();
      await route.abort("failed");
    } else await route.continue();
  });
  await confirm(page, 1);
  await expect(
    page.getByRole("status").filter({ hasText: "0 of 1 ready invoice" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Retry safely", exact: true }),
  ).toBeVisible();
  const saved = await account.client
    .from("invoices")
    .select("id,paid_at")
    .single();
  expect(saved.error?.code).toBeUndefined();
  expect((await account.client.from("clients").select("id")).data).toHaveLength(
    1,
  );
  await page.getByRole("button", { name: "Retry safely", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "1 of 1 ready invoice" }),
  ).toBeVisible();
  await expect(
    page.getByRole("status").filter({ hasText: "1 of 1 ready invoice" }),
  ).toContainText("1 was already saved from your earlier attempt");
  expect(
    (await account.client.from("invoices").select("id")).data,
  ).toHaveLength(1);
  expect((await account.client.from("clients").select("id")).data).toHaveLength(
    1,
  );
  expect(
    (
      await account.client
        .from("invoices")
        .select("paid_at")
        .eq("id", saved.data!.id)
        .single()
    ).data!.paid_at,
  ).toBe(saved.data!.paid_at);
  await accessible(page);
});
