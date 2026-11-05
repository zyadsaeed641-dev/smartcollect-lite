import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { registerAccount } from "./auth-helpers";
import { dayOffset } from "./ledger-helpers";

const picker = (page: Page) => page.getByRole("combobox", { name: "Dashboard currency", exact: true });
async function accessible(page: Page) {
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"]).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test("real twenty-currency dashboard has four cards, remembers selection and preserves every invoice/payment", async ({ page, context }) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  const client = await account.client.from("clients").insert({ company_id: account.companyId, name: "Multi-currency customer" }).select("id").single();
  expect(client.error).toBeNull();
  const codes = ["GBP", "USD", "EUR", "JPY", "AUD", "BRL", "CAD", "CHF", "CNY", "DKK", "HKD", "INR", "KWD", "MXN", "NOK", "NZD", "SEK", "SGD", "AED", "ZAR"];
  const seeded = await account.client.from("invoices").insert(codes.map((currency, index) => ({
    company_id: account.companyId, client_id: client.data!.id, invoice_number: `CURRENCY-${currency}`, currency,
    total_amount_minor: 10050 + index, paid_amount_minor: index < 3 ? 0 : 10050 + index,
    status: index < 3 ? "sent" : "paid", paid_at: index < 3 ? null : "2025-01-01T00:00:00Z",
    issued_on: "2024-12-01", due_on: "2024-12-31",
  }))).select("*").order("id");
  expect(seeded.error).toBeNull();
  await page.goto("/");
  await expect(picker(page)).toHaveValue("GBP");
  await expect(page.locator(".stat-card")).toHaveCount(4);
  await picker(page).selectOption("USD");
  await expect(page.getByRole("region", { name: "Invoice summary USD", exact: true }).locator(".stat-value").first()).toHaveText("US$100.51");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: /Invoices/ }).click();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(picker(page)).toHaveValue("USD");
  await page.reload();
  await expect(picker(page)).toHaveValue("USD");
  await page.locator(".dashboard-all-currencies > summary").click();
  const region = page.getByRole("region", { name: "All currency balances", exact: true });
  await expect(region.getByRole("rowheader")).toHaveCount(20);
  await region.getByRole("button", { name: "Show JPY summary", exact: true }).click();
  await expect(picker(page)).toHaveValue("JPY");
  await expect(page.getByRole("region", { name: "Invoice summary JPY", exact: true }).locator(".stat-value").first()).toHaveText("JP¥0");
  await expect(region.getByRole("row").filter({ has: page.getByRole("button", { name: "Show JPY summary", exact: true }) }).getByRole("cell").last()).toHaveText("JP¥10,053");
  await accessible(page);
  const after = await account.client.from("invoices").select("*").order("id");
  expect(after.error).toBeNull();
  expect(after.data).toEqual(seeded.data);
});

test("real Mark as Paid refresh keeps the selected currency, zeroes its balance and retains the payment timestamp", async ({ page, context }) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  const client = await account.client.from("clients").insert({ company_id: account.companyId, name: "Last unpaid customer" }).select("id").single();
  expect(client.error).toBeNull();
  const inserted = await account.client.from("invoices").insert(["EUR", "USD"].map((currency) => ({
    company_id: account.companyId, client_id: client.data!.id, invoice_number: `LAST-${currency}`, currency,
    total_amount_minor: 10050, status: "sent", issued_on: dayOffset(-10), due_on: dayOffset(-1),
  })));
  expect(inserted.error).toBeNull();
  await page.goto("/");
  await expect(picker(page)).toHaveValue("EUR");
  await picker(page).selectOption("EUR");
  await page.getByRole("button", { name: "View LAST-EUR", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Invoice details" });
  await dialog.getByRole("checkbox", { name: "I confirm this invoice is fully paid" }).check();
  await dialog.getByRole("button", { name: "Mark as Paid", exact: true }).click();
  await expect(dialog.getByRole("status")).toContainText("balances");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  const summary = page.getByRole("region", { name: "Invoice summary EUR", exact: true });
  await expect(picker(page)).toHaveValue("EUR");
  await expect(summary.locator(".stat-value").first()).toHaveText("€0.00");
  await expect(summary.locator(".stat-value").last()).toHaveText("€100.50");
  await expect(page.locator(".dashboard-balance-note")).toContainText("No outstanding balance in EUR");
  const paid = await account.client.from("invoices").select("*").eq("invoice_number", "LAST-EUR").single();
  expect(paid.data!.paid_amount_minor).toBe(10050);
  expect(paid.data!.paid_at).not.toBeNull();
  await picker(page).selectOption("USD");
  await picker(page).selectOption("EUR");
  await page.reload();
  await expect(picker(page)).toHaveValue("EUR");
  const after = await account.client.from("invoices").select("*").eq("invoice_number", "LAST-EUR").single();
  expect(after.data).toEqual(paid.data);
  await accessible(page);
});

test("real empty company uses its configured currency and inactive default falls back to historical data", async ({ page, context }) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  const configured = await account.client.from("companies").update({ default_currency: "KWD" }).eq("id", account.companyId!);
  expect(configured.error).toBeNull();
  await page.goto("/");
  await expect(picker(page)).toHaveValue("KWD");
  await expect(page.locator(".stat-card")).toHaveCount(4);
  await expect(page.locator(".stat-value")).toHaveText(["KWD 0.000", "KWD 0.000", "KWD 0.000", "KWD 0.000"]);
  await expect(page.locator(".dashboard-balance-note")).toContainText("No invoices yet");
  const client = await account.client.from("clients").insert({ company_id: account.companyId, name: "Historical customer" }).select("id").single();
  expect(client.error).toBeNull();
  const inserted = await account.client.from("invoices").insert({
    company_id: account.companyId, client_id: client.data!.id, invoice_number: "HISTORICAL-EUR", currency: "EUR",
    total_amount_minor: 10050, paid_amount_minor: 10050, status: "paid", paid_at: "2025-01-01T00:00:00Z", issued_on: "2024-12-01", due_on: "2024-12-31",
  });
  expect(inserted.error).toBeNull();
  await page.reload();
  await expect(picker(page)).toHaveValue("EUR");
  await expect(page.locator(".dashboard-default-note")).toContainText("Your company default is KWD");
  await page.locator(".dashboard-all-currencies > summary").click();
  await expect(page.getByRole("region", { name: "All currency balances", exact: true }).getByRole("cell").last()).toHaveText("€100.50");
  await accessible(page);
});
