import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { registerAccount, localSettings } from "./auth-helpers";
import { dayOffset } from "./ledger-helpers";
async function accessible(page: Page) {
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
async function fill(page: Page) {
  await page.getByLabel("Amount", { exact: true }).fill("123.45");
  await page.getByLabel("Issue date").fill(dayOffset(-10));
  await page.getByLabel("Due date").fill(dayOffset(-1));
  await page.getByLabel("Lifecycle status").selectOption("sent");
}
const payload = (number = "INV-0001", clientId: string | null = null) => ({
  invoice_number: number,
  client_id: clientId,
  description: "Atomic invoice",
  status: "sent",
  currency: "GBP",
  total_amount_minor: 12345,
  issued_on: dayOffset(-10),
  due_on: dayOffset(-1),
});

test("invoice and client pages show twenty rows at a time with independent search filters", async ({
  page,
  context,
}) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  const clients = Array.from({ length: 25 }, (_, index) => ({
    company_id: account.companyId,
    name: `Client ${String(index + 1).padStart(2, "0")}`,
    billing_email: `client-${index + 1}@example.invalid`,
    external_reference: `REF-${index + 1}`,
  }));
  const seeded = await account.client.from("clients").insert(clients).select("id,name");
  expect(seeded.error?.code).toBeUndefined();
  expect(seeded.data).toHaveLength(25);
  const invoices = seeded.data!.map((client, index) => ({
    ...payload(`PAGE-${String(index + 1).padStart(3, "0")}`, client.id),
    company_id: account.companyId,
  }));
  const inserted = await account.client.from("invoices").insert(invoices);
  expect(inserted.error?.code).toBeUndefined();

  await page.goto("/");
  await expect(page.locator(".invoices-panel .table-scroll tbody tr")).toHaveCount(8);
  await page.goto("/invoices");
  await expect(page.locator(".table-scroll tbody tr")).toHaveCount(20);
  await page.getByRole("combobox", { name: "Sort invoices" }).selectOption("Oldest first");
  await expect(page.locator(".table-scroll tbody tr")).toHaveCount(20);
  const invoicePages = page.getByRole("navigation", { name: "Invoice pages" });
  await expect(invoicePages).toContainText("Page 1 of 2");
  await invoicePages.getByRole("button", { name: "Next" }).click();
  await expect(page.locator(".table-scroll tbody tr")).toHaveCount(5);
  await expect(invoicePages).toContainText("Page 2 of 2");
  await page.getByRole("textbox", { name: "Search invoices" }).fill("PAGE-025");
  await expect(page.locator(".table-scroll tbody tr")).toHaveCount(1);
  await expect(page.getByRole("status").filter({ hasText: "1 matching invoices" })).toBeVisible();
  await page.getByRole("textbox", { name: "Search invoices" }).fill("");
  await page.getByRole("combobox", { name: "Filter invoice status" }).selectOption("Paid");
  await expect(page.getByRole("heading", { name: "No invoices found" })).toBeVisible();
  await page.getByRole("combobox", { name: "Filter invoice status" }).selectOption("All statuses");
  await expect(page.locator(".table-scroll tbody tr")).toHaveCount(20);

  await page.goto("/clients");
  await expect(page.locator(".client-card")).toHaveCount(20);
  await page.getByRole("combobox", { name: "Sort clients" }).selectOption("Name Z–A");
  await expect(page.locator(".client-card").first()).toContainText("Client 25");
  await page.getByRole("combobox", { name: "Sort clients" }).selectOption("Name A–Z");
  const clientPages = page.getByRole("navigation", { name: "Client pages" });
  await clientPages.getByRole("button", { name: "Next" }).click();
  await expect(page.locator(".client-card")).toHaveCount(5);
  await page.getByRole("searchbox", { name: "Search clients" }).fill("Client 25");
  await expect(page.locator(".client-card")).toHaveCount(1);
  await expect(page.locator(".client-card")).toContainText("Client 25");
  await page.getByRole("searchbox", { name: "Search clients" }).fill("");
  await page.getByRole("combobox", { name: "Filter clients" }).selectOption("Archived");
  await expect(page.getByText("No clients match your search or filter.")).toBeVisible();
  await page.getByRole("combobox", { name: "Filter clients" }).selectOption("All clients");
  await expect(page.locator(".client-card")).toHaveCount(20);
  await accessible(page);
});

test("inline creation saves both records once and immediately updates paid status and balances", async ({
  page,
  context,
}) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  await page.goto("/invoices/new");
  await expect(page.getByLabel("Invoice number", { exact: true })).toHaveValue(
    "INV-0001",
  );
  await expect(
    page.getByRole("button", { name: "Create a new client", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Client name", { exact: true }).fill("Inline customer");
  await page
    .getByLabel("Billing email (optional)")
    .fill("billing@example.invalid");
  await page.getByLabel("Client reference (optional)").fill("INLINE-1");
  await fill(page);
  await accessible(page);
  await page.route("**/invoices/new", async (route) => {
    if (route.request().method() === "POST")
      await new Promise((r) => setTimeout(r, 500));
    await route.continue();
  });
  await page
    .getByRole("button", { name: "Create invoice", exact: true })
    .click();
  await expect(page.getByRole("button", { name: "Saving…" })).toBeDisabled();
  await expect(
    page.getByRole("status").filter({ hasText: "Invoice created." }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Create invoice", exact: true }),
  ).toBeDisabled();
  const clients = await account.client.from("clients").select("*");
  const invoices = await account.client.from("invoices").select("*");
  expect(clients.data).toHaveLength(1);
  expect(invoices.data).toHaveLength(1);
  expect(invoices.data![0].client_id).toBe(clients.data![0].id);
  expect(invoices.data![0].company_id).toBe(account.companyId);
  await page.goto("/");
  await expect(
    page
      .getByRole("region", { name: "Invoice summary GBP" })
      .locator(".stat-value")
      .first(),
  ).toHaveText("£123.45");
  await page.getByRole("button", { name: "View INV-0001" }).click();
  const dialog = page.getByRole("dialog", { name: "Invoice details" });
  await dialog
    .getByRole("checkbox", { name: "I confirm this invoice is fully paid" })
    .check();
  await accessible(page);
  await dialog
    .getByRole("button", { name: "Mark as Paid", exact: true })
    .click();
  await expect(dialog.getByRole("status")).toContainText("balances");
  await expect(dialog).toContainText("Lifecycle: paid");
  await accessible(page);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(
    page
      .getByRole("region", { name: "Invoice summary GBP" })
      .locator(".stat-value")
      .first(),
  ).toHaveText("£0.00");
  await expect(
    page
      .getByRole("region", { name: "Invoice summary GBP" })
      .locator(".stat-value")
      .last(),
  ).toHaveText("£123.45");
  const paid = await account.client.from("invoices").select("*").single();
  expect(paid.data!.status).toBe("paid");
  expect(paid.data!.paid_amount_minor).toBe(12345);
  expect(paid.data!.paid_at).not.toBeNull();
  await page.reload();
  await page.goto("/clients");
  await expect(page.locator(".client-card")).toContainText("£0.00");
  await page.goto("/invoices/new");
  await expect(page.getByLabel("Invoice number", { exact: true })).toHaveValue(
    "INV-0002",
  );
});

test("search and selection support duplicate client names and validation failures roll back inline clients", async ({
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
        name: "Same studio",
        billing_email: "one@example.invalid",
        external_reference: "ONE",
      },
      {
        company_id: account.companyId,
        name: "Same studio",
        billing_email: "two@example.invalid",
        external_reference: "TWO",
      },
    ])
    .select("*");
  expect(seeded.error?.code).toBeUndefined();
  const two = seeded.data!.find((c) => c.external_reference === "TWO")!;
  const inserted = await account.client
    .from("invoices")
    .insert({ ...payload("TAKEN", two.id), company_id: account.companyId });
  expect(inserted.error?.code).toBeUndefined();
  await page.goto("/invoices/new");
  await page
    .getByLabel("Search clients", { exact: true })
    .fill("two@example.invalid");
  await expect(
    page.getByRole("option", { name: /Same studio.*TWO/ }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("option", { name: /Same studio.*ONE/ }),
  ).toHaveCount(0);
  await page.getByLabel("Client", { exact: true }).selectOption(two.id);
  await page.getByLabel("Search clients", { exact: true }).fill("no match");
  await expect(page.getByLabel("Client", { exact: true })).toHaveValue(two.id);
  await expect(
    page.getByRole("status").filter({ hasText: "selected client is retained" }),
  ).toBeVisible();
  await accessible(page);
  await page
    .getByRole("button", { name: "Create a new client", exact: true })
    .click();
  await page.getByLabel("Client name", { exact: true }).fill("Must roll back");
  await page.getByLabel("Invoice number", { exact: true }).fill("TAKEN");
  await fill(page);
  await page
    .getByRole("button", { name: "Create invoice", exact: true })
    .click();
  await expect(page.locator(".management-form [role=alert]")).toContainText(
    "already in use",
  );
  await expect(page.getByLabel("Client name", { exact: true })).toHaveValue(
    "Must roll back",
  );
  const rolled = await account.client
    .from("clients")
    .select("id")
    .eq("name", "Must roll back");
  expect(rolled.data).toEqual([]);
  await accessible(page);
  await page
    .getByRole("button", { name: "Use existing client", exact: true })
    .click();
  await expect(page.getByLabel("Client", { exact: true })).toHaveValue(two.id);
  await page.getByLabel("Invoice number", { exact: true }).fill("MY-CUSTOM-7");
  await page
    .getByRole("button", { name: "Create invoice", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Invoice created." }),
  ).toContainText("MY-CUSTOM-7");
  const saved = await account.client
    .from("invoices")
    .select("client_id")
    .eq("invoice_number", "MY-CUSTOM-7")
    .single();
  expect(saved.data!.client_id).toBe(two.id);
});

test("RPC retries and concurrent number collisions stay atomic, tenant-scoped and idempotent", async () => {
  const a = await registerAccount({ company: true });
  const b = await registerAccount({ company: true });
  const request = randomUUID();
  const input = {
    p_request_id: request,
    p_invoice: payload(),
    p_new_client: {
      name: "One client",
      billing_email: null,
      external_reference: null,
    },
    p_auto_number: true,
  };
  const repeated = await Promise.all([
    a.client.rpc("create_invoice_with_client", input),
    a.client.rpc("create_invoice_with_client", input),
  ]);
  for (const r of repeated) expect(r.error?.code).toBeUndefined();
  expect(repeated[0].data![0].id).toBe(repeated[1].data![0].id);
  expect((await a.client.from("clients").select("id")).data).toHaveLength(1);
  const changed = await a.client.rpc("create_invoice_with_client", {
    ...input,
    p_invoice: payload("DIFFERENT"),
  });
  expect(changed.error?.code).toBe("22023");
  const concurrent = await Promise.all([
    a.client.rpc("create_invoice_with_client", {
      ...input,
      p_request_id: randomUUID(),
    }),
    a.client.rpc("create_invoice_with_client", {
      ...input,
      p_request_id: randomUUID(),
    }),
  ]);
  for (const r of concurrent) expect(r.error?.code).toBeUndefined();
  expect(new Set(concurrent.map((r) => r.data![0].invoice_number)).size).toBe(
    2,
  );
  expect((await a.client.from("invoices").select("id")).data).toHaveLength(3);
  const bclient = await b.client
    .from("clients")
    .insert({ company_id: b.companyId, name: "Private B" })
    .select("id")
    .single();
  expect(bclient.error?.code).toBeUndefined();
  const cross = await a.client.rpc("create_invoice_with_client", {
    p_request_id: randomUUID(),
    p_invoice: payload("FOREIGN", bclient.data!.id),
    p_auto_number: false,
  });
  expect(cross.error?.code).toBe("42501");
  const admit = await b.client.rpc("add_company_member", {
    p_company_id: b.companyId,
    p_user_id: a.userId,
  });
  expect(admit.error?.code).toBeUndefined();
  const multi = await a.client.rpc("create_invoice_with_client", {
    p_request_id: randomUUID(),
    p_invoice: payload("MULTI", bclient.data!.id),
    p_auto_number: false,
  });
  expect(multi.error?.code).toBe("42501");
  expect((await b.client.from("invoices").select("id")).data).toEqual([]);
  const { url, key } = localSettings();
  const anon = createClient(url, key, { auth: { persistSession: false } });
  const forbidden = await anon.rpc("create_invoice_with_client", input);
  expect(forbidden.error?.code).toBe("42501");
  const before = (
    await a.client.from("clients").select("id").eq("company_id", a.companyId)
  ).data!.length;
  const invalid = await a.client.rpc("create_invoice_with_client", {
    ...input,
    p_request_id: randomUUID(),
    p_invoice: { ...payload("INVALID"), total_amount_minor: -1 },
  });
  expect(invalid.error?.code).toBe("22023");
  expect(
    (await a.client.from("clients").select("id").eq("company_id", a.companyId))
      .data,
  ).toHaveLength(before);
});

test("mark-paid validates confirmation, rejects stale records, ignores forged selectors and restores focus after filtering", async ({
  page,
  context,
}) => {
  const a = await registerAccount({ company: true });
  const b = await registerAccount({ company: true });
  await context.addCookies(a.cookies());
  async function seed(account: typeof a, number: string) {
    const c = await account.client
      .from("clients")
      .insert({ company_id: account.companyId, name: number })
      .select("id")
      .single();
    expect(c.error?.code).toBeUndefined();
    const i = await account.client
      .from("invoices")
      .insert({ ...payload(number, c.data!.id), company_id: account.companyId })
      .select("*")
      .single();
    expect(i.error?.code).toBeUndefined();
    return i.data!;
  }
  const own = await seed(a, "PAY-A");
  const other = await seed(b, "PAY-B");
  await page.goto("/invoices");
  await page
    .getByRole("combobox", { name: "Filter invoice status" })
    .selectOption("Overdue");
  await page.getByRole("button", { name: "View PAY-A" }).click();
  const dialog = page.getByRole("dialog", { name: "Invoice details" });
  await dialog.locator(".mark-paid-form").evaluate((f: HTMLFormElement) => {
    f.noValidate = true;
  });
  await dialog
    .getByRole("button", { name: "Mark as Paid", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText("Confirm");
  const changed = await a.client
    .from("invoices")
    .update({ description: "Concurrent change" })
    .eq("id", own.id);
  expect(changed.error?.code).toBeUndefined();
  await dialog.getByRole("checkbox").check();
  await dialog
    .getByRole("button", { name: "Mark as Paid", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText("changed");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "View PAY-A" }).click();
  await dialog.getByRole("checkbox").check();
  await dialog.locator(".mark-paid-form").evaluate((f, id) => {
    for (const name of ["company_id", "invoice_id", "paid_amount_minor"]) {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      input.value = id;
      f.append(input);
    }
  }, other.id);
  await dialog
    .getByRole("button", { name: "Mark as Paid", exact: true })
    .click();
  await expect(dialog.getByRole("status")).toContainText("balances");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Search invoices" }),
  ).toBeFocused();
  await expect(
    page.getByRole("heading", { name: "No invoices found" }),
  ).toBeVisible();
  const stillPrivate = await b.client
    .from("invoices")
    .select("status,paid_amount_minor,paid_at")
    .eq("id", other.id)
    .single();
  expect(stillPrivate.data).toEqual({
    status: "sent",
    paid_amount_minor: 0,
    paid_at: null,
  });
  const ownPaid = await a.client
    .from("invoices")
    .select("status,paid_amount_minor,paid_at")
    .eq("id", own.id)
    .single();
  expect(ownPaid.data!.paid_amount_minor).toBe(12345);
  expect(ownPaid.data!.status).toBe("paid");
  const denied = await a.client
    .from("invoices")
    .update({
      status: "paid",
      paid_amount_minor: 12345,
      paid_at: new Date().toISOString(),
    })
    .eq("id", other.id)
    .select("id");
  expect(denied.error?.code).toBeUndefined();
  expect(denied.data).toEqual([]);
  await page
    .getByRole("combobox", { name: "Filter invoice status" })
    .selectOption("Paid");
  await page.getByRole("button", { name: "View PAY-A" }).click();
  await expect(
    dialog.getByRole("button", { name: "Mark as Paid", exact: true }),
  ).toHaveCount(0);
  await accessible(page);
});

test("two open invoice forms allocate different automatic numbers and show the number actually saved", async ({
  page,
  context,
}) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  const other = await context.newPage();
  await page.goto("/invoices/new");
  await other.goto("/invoices/new");
  for (const [view, name] of [
    [page, "First tab client"],
    [other, "Second tab client"],
  ] as const) {
    await expect(
      view.getByLabel("Invoice number", { exact: true }),
    ).toHaveValue("INV-0001");
    await view.getByLabel("Client name", { exact: true }).fill(name);
    await fill(view);
  }
  await page
    .getByRole("button", { name: "Create invoice", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Invoice created." }),
  ).toContainText("INV-0001");
  await other
    .getByRole("button", { name: "Create invoice", exact: true })
    .click();
  await expect(
    other.getByRole("status").filter({ hasText: "Invoice created." }),
  ).toContainText("INV-0002");
  await expect(other.getByLabel("Invoice number", { exact: true })).toHaveValue(
    "INV-0002",
  );
  const rows = await account.client.from("invoices").select("invoice_number");
  expect(rows.data!.map((i) => i.invoice_number).sort()).toEqual([
    "INV-0001",
    "INV-0002",
  ]);
  expect((await account.client.from("clients").select("id")).data).toHaveLength(
    2,
  );
  await other.close();
});
