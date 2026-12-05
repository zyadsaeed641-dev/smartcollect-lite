import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { registerAccount } from "./auth-helpers";
import { dayOffset } from "./ledger-helpers";
type Account = Awaited<ReturnType<typeof registerAccount>>;
async function accessible(page: Page) {
  await expect(page.locator(".page-heading h1")).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}
async function client(account: Account, name = "Real studio client") {
  const r = await account.client
    .from("clients")
    .insert({ company_id: account.companyId, name })
    .select("*")
    .single();
  expect(r.error?.code).toBeUndefined();
  return r.data!;
}
async function invoice(
  account: Account,
  clientId: string,
  extra: Record<string, unknown> = {},
) {
  const r = await account.client
    .from("invoices")
    .insert({
      company_id: account.companyId,
      client_id: clientId,
      invoice_number: "LOCAL-1",
      status: "sent",
      currency: "GBP",
      total_amount_minor: 12345,
      issued_on: dayOffset(-10),
      due_on: dayOffset(-1),
      ...extra,
    })
    .select("*")
    .single();
  expect(r.error?.code).toBeUndefined();
  return r.data!;
}
async function fillInvoice(page: Page, clientId: string) {
  await page.getByLabel("Invoice number", { exact: true }).fill("REAL-100");
  await page.getByLabel("Client", { exact: true }).selectOption(clientId);
  await page.getByLabel("Amount", { exact: true }).fill("123.45");
  await page.getByLabel("Currency", { exact: true }).selectOption("GBP");
  await page.getByLabel("Issue date").fill(dayOffset(-10));
  await page.getByLabel("Due date").fill(dayOffset(-1));
  await page.getByLabel("Invoice status").selectOption("sent");
  await page.getByText("More details", { exact: true }).click();
  await page.getByLabel("Description (optional)").fill("Brand strategy");
}
test("create clients and invoices, edit and reload persisted records, and reconcile currency totals", async ({
  page,
  context,
}, info) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  await page.goto("/invoices");
  await expect(
    page.getByRole("heading", { name: "No invoices yet" }),
  ).toBeVisible();
  await expect(page.getByText("North & Co.", { exact: true })).toHaveCount(0);
  await accessible(page);
  await page.getByRole("link", { name: "Create invoice", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "New client details" }),
  ).toBeVisible();
  await page.goto("/clients/new");
  await expect(page.getByLabel("Client name")).toBeVisible();
  await page.screenshot({ path: info.outputPath("new-client.png"), fullPage: true });
  await accessible(page);
  await page.getByLabel("Client name").fill("Acme Studio");
  await page
    .getByLabel("Billing email (optional)")
    .fill("billing@example.invalid");
  await page.getByLabel("Client reference (optional)").fill("ACME-1");
  await page
    .getByRole("button", { name: "Create client", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Client created." }),
  ).toBeVisible();
  await accessible(page);
  const c = await account.client.from("clients").select("*").single();
  expect(c.error?.code).toBeUndefined();
  expect(c.data!.company_id).toBe(account.companyId);
  await page.getByRole("link", { name: "Back to list" }).click();
  await expect(page).toHaveURL("/clients");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Acme Studio" }),
  ).toBeVisible();
  await page.goto("/invoices/new");
  await fillInvoice(page, c.data!.id);
  await page.screenshot({ path: info.outputPath("new-invoice.png"), fullPage: true });
  await accessible(page);
  await page
    .getByRole("button", { name: "Create invoice", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Invoice created." }),
  ).toBeVisible();
  const saved = await account.client.from("invoices").select("*").single();
  expect(saved.error?.code).toBeUndefined();
  expect(saved.data!.total_amount_minor).toBe(12345);
  await page.getByRole("link", { name: "Back to list" }).click();
  await expect(page).toHaveURL("/invoices");
  await page.reload();
  await page
    .getByRole("textbox", { name: "Search invoices" })
    .fill("Brand strategy");
  await expect(page.getByRole("rowheader")).toHaveCount(1);
  await page
    .getByRole("combobox", { name: "Filter invoice status" })
    .selectOption("Overdue");
  await expect(page.getByRole("rowheader")).toHaveCount(1);
  await page.getByRole("button", { name: "View REAL-100" }).click();
  await page.getByRole("link", { name: "Edit invoice", exact: true }).click();
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue(
    "123.45",
  );
  await accessible(page);
  await page.getByLabel("Amount", { exact: true }).fill("200.50");
  await page.getByLabel("Currency", { exact: true }).selectOption("USD");
  await page.getByLabel("Invoice status").selectOption("paid");
  await page.getByRole("button", { name: "Save invoice" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Invoice updated." }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue(
    "200.50",
  );
  await expect(page.getByLabel("Invoice status")).toHaveValue("paid");
  const paid = await account.client
    .from("invoices")
    .select("*")
    .eq("id", saved.data!.id)
    .single();
  expect(paid.data!.paid_amount_minor).toBe(20050);
  expect(paid.data!.paid_at).not.toBeNull();
  await invoice(account, c.data!.id, {
    invoice_number: "USD-PARTIAL",
    currency: "USD",
    total_amount_minor: 2500,
    paid_amount_minor: 500,
  });
  await invoice(account, c.data!.id, {
    invoice_number: "GBP-ONE",
    total_amount_minor: 100,
  });
  await invoice(account, c.data!.id, {
    invoice_number: "DRAFT",
    status: "draft",
    total_amount_minor: 999999,
  });
  await invoice(account, c.data!.id, {
    invoice_number: "VOID",
    status: "void",
    total_amount_minor: 999999,
  });
  await page.goto("/");
  const gbp = page.getByRole("region", { name: "Invoice summary GBP" });
  const usd = page.getByRole("region", { name: "Invoice summary USD" });
  await expect(gbp.locator(".stat-value").first()).toHaveText("£1.00");
  await expect(page.locator(".stat-card")).toHaveCount(4);
  await page.getByRole("combobox", { name: "Dashboard currency" }).selectOption("USD");
  await expect(usd.locator(".stat-value").first()).toHaveText("US$20.00");
  await expect(usd.locator(".stat-value").last()).toHaveText("US$200.50");
  await accessible(page);
  await page.goto("/clients");
  const card = page.locator(".client-card");
  await expect(card).toContainText("5 invoices");
  await expect(card).toContainText("£1.00");
  await expect(card).toContainText("US$20.00");
  await accessible(page);
  // A new browser context proves persisted rows do not depend on in-memory UI state.
  const fresh = await context
    .browser()!
    .newContext({ storageState: { cookies: account.cookies(), origins: [] } });
  const freshPage = await fresh.newPage();
  await freshPage.goto("http://127.0.0.1:3100/invoices");
  await expect(freshPage.getByRole("rowheader")).toHaveCount(5);
  await fresh.close();
});
test("server validation, duplicate numbers and duplicate references have accessible feedback", async ({
  page,
  context,
}) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  const c = await client(account);
  await invoice(account, c.id, { invoice_number: "REAL-100" });
  await page.goto("/invoices/new");
  await fillInvoice(page, c.id);
  await page.route("**/invoices/new", async (route) => {
    if (route.request().method() === "POST")
      await new Promise((r) => setTimeout(r, 600));
    await route.continue();
  });
  await page
    .getByRole("button", { name: "Create invoice", exact: true })
    .click();
  await expect(page.getByRole("button", { name: "Saving…" })).toBeDisabled();
  await expect(page.locator(".management-form [role=alert]")).toContainText(
    "already in use",
  );
  await expect(page.locator(".management-form [role=alert]")).toBeFocused();
  await accessible(page);
  await page.getByLabel("Invoice number", { exact: true }).fill("DIFFERENT");
  await page.getByLabel("Due date").fill(dayOffset(-20));
  await page.locator(".management-form").evaluate((f: HTMLFormElement) => {
    f.noValidate = true;
  });
  await page
    .getByRole("button", { name: "Create invoice", exact: true })
    .click();
  await expect(page.locator(".management-form [role=alert]")).toContainText(
    "due date",
  );
  await page.getByLabel("Due date").fill(dayOffset(1));
  await page.getByLabel("Amount", { exact: true }).fill("0.001");
  await page
    .getByRole("button", { name: "Create invoice", exact: true })
    .click();
  await expect(page.locator(".management-form [role=alert]")).toContainText(
    "decimal precision",
  );
  const rows = await account.client.from("invoices").select("id");
  expect(rows.data).toHaveLength(1);
  await page.goto("/clients/new");
  await page.getByLabel("Client name").fill("Same");
  await page.getByLabel("Client reference (optional)").fill("UNIQUE");
  await page
    .getByRole("button", { name: "Create client", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Client created." }),
  ).toBeVisible();
  await page.reload();
  await page.getByLabel("Client name").fill("Same");
  await page.getByLabel("Client reference (optional)").fill("UNIQUE");
  await page
    .getByRole("button", { name: "Create client", exact: true })
    .click();
  await expect(page.locator(".management-form [role=alert]")).toContainText(
    "already in use",
  );
  await accessible(page);
  await page.getByLabel("Client reference (optional)").fill("OTHER");
  await page
    .getByRole("button", { name: "Create client", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Client created." }),
  ).toBeVisible();
  await page.goto("/clients");
  await expect(
    page.getByRole("heading", { name: "Same", exact: true }),
  ).toHaveCount(2);
});
test("cross-company reads, inserts and updates are denied; forms ignore company selectors even for multi-company members", async ({
  page,
  context,
}) => {
  const first = await registerAccount({
    company: true,
    name: "First active company",
  });
  const second = await registerAccount({
    company: true,
    name: "Other private company",
  });
  const a = await client(first, "First client");
  const b = await client(second, "Private other client");
  const otherInvoice = await invoice(second, b.id, {
    invoice_number: "PRIVATE-OTHER",
  });
  for (const table of ["clients", "invoices"]) {
    const denied = await first.client
      .from(table)
      .select("id")
      .eq("company_id", second.companyId);
    expect(denied.error?.code).toBeUndefined();
    expect(denied.data).toEqual([]);
  }
  const changed = await first.client
    .from("invoices")
    .update({ description: "malicious" })
    .eq("id", otherInvoice.id)
    .select("id");
  expect(changed.error?.code).toBeUndefined();
  expect(changed.data).toEqual([]);
  const badClient = await first.client
    .from("clients")
    .insert({ company_id: second.companyId, name: "intruder" });
  expect(badClient.error?.code).toBe("42501");
  const badInvoice = await first.client.from("invoices").insert({
    company_id: second.companyId,
    client_id: b.id,
    invoice_number: "intruder",
    currency: "GBP",
    total_amount_minor: 1,
    issued_on: dayOffset(0),
    due_on: dayOffset(1),
  });
  expect(badInvoice.error?.code).toBe("42501");
  const crossClient = await first.client.from("invoices").insert({
    company_id: first.companyId,
    client_id: b.id,
    invoice_number: "cross-client",
    currency: "GBP",
    total_amount_minor: 1,
    issued_on: dayOffset(0),
    due_on: dayOffset(1),
  });
  expect(crossClient.error?.code).toBe("23503");
  const unchanged = await second.client
    .from("invoices")
    .select("description")
    .eq("id", otherInvoice.id)
    .single();
  expect(unchanged.data!.description).toBe("");
  // Membership in another company must not override the server-resolved active company.
  const admit = await second.client.rpc("add_company_member", {
    p_company_id: second.companyId,
    p_user_id: first.userId,
  });
  expect(admit.error?.code).toBeUndefined();
  await context.addCookies(first.cookies());
  await page.goto("/invoices");
  await expect(page.getByText("PRIVATE-OTHER")).toHaveCount(0);
  await page.goto("/clients");
  await expect(
    page.getByRole("heading", { name: "Private other client" }),
  ).toHaveCount(0);
  await page.goto(`/invoices/${otherInvoice.id}/edit`);
  await expect(
    page.getByRole("heading", { name: "Invoice unavailable" }),
  ).toBeVisible();
  await expect(page.locator(".management-form")).toHaveCount(0);
  await expect(page.getByText("PRIVATE-OTHER")).toHaveCount(0);
  await page.goto(`/invoices/new?company_id=${second.companyId}`);
  await fillInvoice(page, a.id);
  await page
    .getByLabel("Client", { exact: true })
    .evaluate((select: HTMLSelectElement, id) => {
      select.add(new Option("forged", id));
      select.value = id;
    }, b.id);
  await page
    .getByRole("button", { name: "Create invoice", exact: true })
    .click();
  await expect(page.locator(".management-form [role=alert]")).toContainText(
    "active company",
  );
  await page.getByLabel("Client", { exact: true }).selectOption(a.id);
  await page.locator(".management-form").evaluate((form, id) => {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = "company_id";
    input.value = id;
    form.append(input);
  }, second.companyId!);
  await page
    .getByRole("button", { name: "Create invoice", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Invoice created." }),
  ).toBeVisible();
  const created = await first.client
    .from("invoices")
    .select("company_id")
    .eq("invoice_number", "REAL-100")
    .single();
  expect(created.data!.company_id).toBe(first.companyId);
  await page.goto("/clients/new");
  await page.getByLabel("Client name").fill("Safe active client");
  await page.locator(".management-form").evaluate((form, id) => {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = "company_id";
    input.value = id;
    form.append(input);
  }, second.companyId!);
  await page
    .getByRole("button", { name: "Create client", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Client created." }),
  ).toBeVisible();
  const createdClient = await first.client
    .from("clients")
    .select("company_id")
    .eq("name", "Safe active client")
    .single();
  expect(createdClient.data!.company_id).toBe(first.companyId);
});
test("edits preserve existing partial payments and reject unsafe currency or total changes", async ({
  page,
  context,
}) => {
  const account = await registerAccount({ company: true });
  const c = await client(account);
  const i = await invoice(account, c.id, {
    total_amount_minor: 10000,
    paid_amount_minor: 3000,
  });
  await context.addCookies(account.cookies());
  await page.goto(`/invoices/${i.id}/edit`);
  await page.getByLabel("Currency", { exact: true }).selectOption("USD");
  await page.getByRole("button", { name: "Save invoice" }).click();
  await expect(page.locator(".management-form [role=alert]")).toContainText(
    "partial payment",
  );
  await page.getByLabel("Currency", { exact: true }).selectOption("GBP");
  await page.getByLabel("Amount", { exact: true }).fill("20");
  await page.getByRole("button", { name: "Save invoice" }).click();
  await expect(page.locator(".management-form [role=alert]")).toContainText(
    "must exceed",
  );
  await page.getByLabel("Amount", { exact: true }).fill("150");
  await page.getByRole("button", { name: "Save invoice" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Invoice updated." }),
  ).toBeVisible();
  const saved = await account.client
    .from("invoices")
    .select("total_amount_minor,paid_amount_minor")
    .eq("id", i.id)
    .single();
  expect(saved.data).toEqual({
    total_amount_minor: 15000,
    paid_amount_minor: 3000,
  });
  await page.goto("/");
  await expect(
    page
      .getByRole("region", { name: "Invoice summary GBP" })
      .locator(".stat-value")
      .first(),
  ).toHaveText("£120.00");
});

test("lifecycle transitions and currency precision persist without processing payments", async ({
  page,
  context,
}) => {
  const account = await registerAccount({ company: true });
  const c = await client(account);
  await context.addCookies(account.cookies());
  await page.goto("/invoices/new");
  await fillInvoice(page, c.id);
  await page.getByLabel("Currency", { exact: true }).selectOption("JPY");
  await page.getByLabel("Amount", { exact: true }).fill("123");
  await page.getByLabel("Invoice status").selectOption("draft");
  await page
    .getByRole("button", { name: "Create invoice", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Invoice created." }),
  ).toBeVisible();
  const row = await account.client.from("invoices").select("*").single();
  expect(row.data!.total_amount_minor).toBe(123);
  for (const status of ["sent", "paid", "void", "draft"]) {
    await page.goto(`/invoices/${row.data!.id}/edit`);
    await page.getByLabel("Invoice status").selectOption(status);
    await page.getByRole("button", { name: "Save invoice" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Invoice updated." }),
    ).toBeVisible();
    const saved = await account.client
      .from("invoices")
      .select("*")
      .eq("id", row.data!.id)
      .single();
    expect(saved.error?.code).toBeUndefined();
    expect(saved.data!.status).toBe(status);
    expect(saved.data!.paid_amount_minor).toBe(status === "paid" ? 123 : 0);
    expect(saved.data!.paid_at === null).toBe(status !== "paid");
  }
  await page.goto(`/invoices/${row.data!.id}/edit`);
  const changed = await account.client
    .from("invoices")
    .update({ description: "Changed in another session" })
    .eq("id", row.data!.id);
  expect(changed.error?.code).toBeUndefined();
  await page.getByLabel("Amount", { exact: true }).fill("999");
  await page.getByRole("button", { name: "Save invoice" }).click();
  await expect(page.locator(".management-form [role=alert]")).toContainText(
    "changed since",
  );
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("999");
  const unchanged = await account.client
    .from("invoices")
    .select("total_amount_minor,description")
    .eq("id", row.data!.id)
    .single();
  expect(unchanged.data).toEqual({
    total_amount_minor: 123,
    description: "Changed in another session",
  });
});
