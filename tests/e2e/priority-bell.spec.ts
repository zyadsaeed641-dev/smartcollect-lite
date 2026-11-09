import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { registerAccount } from "./auth-helpers";
import { seedLedger, dayOffset } from "./ledger-helpers";

async function checkAccessibility(page: import("@playwright/test").Page) {
  const report = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(report.violations).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}

test("priority bell shows top five invoice alerts, supports keyboard focus, and opens invoice", async ({
  page,
  context,
}) => {
  const account = await registerAccount({ company: true });
  await seedLedger(account);
  await context.addCookies(account.cookies());
  await page.goto("/");

  const bell = page.getByRole("button", {
    name: "Notifications: 4 invoices need attention",
  });
  await expect(bell).toBeVisible();
  await expect(bell).toHaveAttribute("aria-expanded", "false");
  await bell.click();
  await expect(bell).toHaveAttribute("aria-expanded", "true");

  const panel = page.getByRole("region", { name: "Priority alerts" });
  await expect(panel).toBeVisible();
  await expect(panel.getByText("Showing 4 of 4 invoices needing attention")).toBeVisible();
  await expect(panel.locator(".priority-bell-alert")).toHaveCount(4);
  await expect(panel.getByText("Follow-up needed")).toHaveCount(1);
  await expect(panel.getByText("Overdue", { exact: true })).toHaveCount(1);
  await expect(panel.getByText("Due soon", { exact: true })).toHaveCount(2);
  await checkAccessibility(page);

  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(bell).toBeFocused();
  await bell.click();
  await panel.locator(".priority-bell-alert").first().click();
  await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}\/edit$/);
  await expect(page.getByRole("heading", { name: "Edit invoice." })).toBeVisible();
});

test("partial-payment remainder is shown and completed invoice disappears on reload", async ({
  page,
  context,
}) => {
  const account = await registerAccount({ company: true });
  const c = await account.client
    .from("clients")
    .insert({ company_id: account.companyId, name: "Partially Paid Client" })
    .select("id")
    .single();
  expect(c.error?.code).toBeUndefined();
  const invoice = await account.client
    .from("invoices")
    .insert({
      company_id: account.companyId,
      client_id: c.data!.id,
      invoice_number: "PART-100",
      description: "Partially paid work",
      status: "sent",
      currency: "GBP",
      total_amount_minor: 100000,
      paid_amount_minor: 25000,
      issued_on: dayOffset(-15),
      due_on: dayOffset(-9),
    })
    .select("id")
    .single();
  expect(invoice.error?.code).toBeUndefined();
  await context.addCookies(account.cookies());
  await page.goto("/");
  const bell = page.getByRole("button", {
    name: "Notifications: 1 invoice needs attention",
  });
  await bell.click();
  const panel = page.getByRole("region", { name: "Priority alerts" });
  await expect(panel).toContainText("£750.00 GBP remaining");
  await expect(panel).toContainText("Follow-up needed");

  const paid = await account.client
    .from("invoices")
    .update({
      status: "paid",
      paid_amount_minor: 100000,
      paid_at: new Date().toISOString(),
    })
    .eq("id", invoice.data!.id);
  expect(paid.error?.code).toBeUndefined();
  await page.reload();

  const clearBell = page.getByRole("button", {
    name: "Notifications: all caught up",
  });
  await clearBell.click();
  const empty = page.getByRole("region", { name: "Priority alerts" });
  await expect(empty).toContainText("No overdue or upcoming invoices");
  await expect(empty.locator(".priority-bell-alert")).toHaveCount(0);
  await expect(page.getByText("Partially Paid Client", { exact: true })).toHaveCount(1);
  await checkAccessibility(page);
});

test("topbar bell remains usable for empty companies and does not show other tenants' invoices", async ({
  page,
  context,
}) => {
  const mine = await registerAccount({ company: true });
  const other = await registerAccount({ company: true });
  const client = await other.client
    .from("clients")
    .insert({ company_id: other.companyId, name: "Other Tenant Secret" })
    .select("id")
    .single();
  expect(client.error?.code).toBeUndefined();
  const result = await other.client.from("invoices").insert({
    company_id: other.companyId,
    client_id: client.data!.id,
    invoice_number: "FOREIGN-100",
    description: "Private debt",
    currency: "GBP",
    status: "sent",
    total_amount_minor: 200000,
    issued_on: dayOffset(-20),
    due_on: dayOffset(-9),
  });
  expect(result.error?.code).toBeUndefined();

  await context.addCookies(mine.cookies());
  await page.goto("/");
  await page.getByRole("button", { name: "Notifications: all caught up" }).click();
  const panel = page.getByRole("region", { name: "Priority alerts" });
  await expect(panel).toContainText("All caught up");
  await expect(panel.locator(".priority-bell-alert")).toHaveCount(0);
  await expect(page.getByText("Other Tenant Secret")).toHaveCount(0);
  await expect(page.getByText("FOREIGN-100")).toHaveCount(0);
  await checkAccessibility(page);
});
