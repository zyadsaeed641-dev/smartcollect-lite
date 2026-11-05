import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Real financial component and calculations, explicit synthetic invoice snapshots.
// Auth, persistence, Mark as Paid and tenant isolation remain real E2E concerns.
async function open(page: Page, scenario = "one") {
  await page.goto(`/dashboard?scenario=${scenario}`);
  await expect(page.getByRole("combobox", { name: "Dashboard currency" })).toBeVisible();
  await expect(page.locator(".stat-card")).toHaveCount(4);
}
async function accessible(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  expect(result.violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}
const picker = (page: Page) => page.getByRole("combobox", { name: "Dashboard currency" });
const summary = (page: Page, currency: string) => page.getByRole("region", { name: `Invoice summary ${currency}`, exact: true });
async function expand(page: Page) {
  await page.locator(".dashboard-all-currencies > summary").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "All currency balances", exact: true })).toBeVisible();
}
test.beforeEach(async ({ page }) => {
  await page.route("**/*", async (route) => {
    if (new URL(route.request().url()).origin === "http://127.0.0.1:3200") await route.continue();
    else await route.abort();
  });
});

test("one currency shows four accurate cards and a collapsed accessible overview", async ({ page }, info) => {
  await open(page);
  await expect(picker(page)).toHaveValue("GBP");
  await expect(summary(page, "GBP").locator(".stat-value")).toHaveText(["£120.00", "£100.00", "£20.00", "£100.50"]);
  await expect(page.locator(".dashboard-all-currencies")).not.toHaveAttribute("open", "");
  await expect(page.getByRole("table")).toBeHidden();
  await expect(page.getByRole("status")).toContainText("Showing GBP");
  await accessible(page);
  await page.screenshot({ path: info.outputPath("dashboard-currency.png"), fullPage: true });
});

test("twenty currencies stay compact; historical payment totals remain accessible in the table", async ({ page }, info) => {
  await open(page, "many");
  await expect(picker(page)).toHaveValue("GBP");
  const active = picker(page).locator('optgroup[label="Unpaid balances"] option');
  await expect(active).toHaveText(["EUR", "GBP — company default", "USD"]);
  const initialHeight = await page.locator(".dashboard-finances").evaluate((el) => el.getBoundingClientRect().height);
  // The dashboard size is bounded by four cards, not the number of currencies.
  expect(initialHeight).toBeLessThan(page.viewportSize()!.width < 650 ? 850 : 500);
  await accessible(page);
  await page.screenshot({ path: info.outputPath("dashboard-twenty-currencies.png"), fullPage: true });
  await expand(page);
  const region = page.getByRole("region", { name: "All currency balances", exact: true });
  await expect(region.getByRole("rowheader")).toHaveCount(20);
  await expect(region.getByRole("columnheader")).toHaveText(["Currency", "Outstanding", "Paid this month", "Paid invoices to date"]);
  for (const header of await region.getByRole("rowheader").all()) await expect(header).toHaveAttribute("scope", "row");
  expect((await region.boundingBox())!.height).toBeLessThanOrEqual(340);
  const kwd = region.getByRole("row").filter({ has: page.getByRole("button", { name: "Show KWD summary", exact: true }) });
  await expect(kwd.getByRole("cell")).toHaveText(["KWD 0.000", "KWD 0.000", "KWD 10.050"]);
  await kwd.getByRole("button").focus();
  await page.keyboard.press("Enter");
  await expect(picker(page)).toHaveValue("KWD");
  await expect(kwd.getByRole("button")).toHaveAttribute("aria-pressed", "true");
  await expect(summary(page, "KWD").locator(".stat-value")).toHaveText(["KWD 0.000", "KWD 0.000", "KWD 0.000", "KWD 0.000"]);
  await expect(page.locator(".dashboard-balance-note")).toContainText("No outstanding balance in KWD");
  await region.focus();
  await page.keyboard.press("ArrowRight");
  if (page.viewportSize()!.width <= 650) await expect.poll(() => region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await accessible(page);
  await page.screenshot({ path: info.outputPath("dashboard-currency-table.png"), fullPage: true });
});

test("keyboard currency changes are announced and remembered across navigation and reload", async ({ page }) => {
  await open(page, "many");
  await picker(page).focus();
  // Native select supports type-ahead and keyboard activation.
  await page.keyboard.press("u");
  await page.keyboard.press("Enter");
  await expect(picker(page)).toHaveValue("USD");
  await expect(picker(page)).toBeFocused();
  await expect(page.getByRole("status")).toContainText("Showing USD");
  await expect(summary(page, "USD").locator(".stat-value").first()).toHaveText("US$101.50");
  await page.reload();
  await expect(picker(page)).toHaveValue("USD");
  await page.getByRole("link", { name: "Leave dashboard fixture" }).click();
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  // The returned one-currency fixture lacks USD, so a stale preference cannot
  // add a currency or fictional amounts. Returning to real USD data restores it.
  await expect(picker(page)).toHaveValue("GBP");
  await open(page, "many");
  await expect(picker(page)).toHaveValue("USD");
  await accessible(page);
});

test("no invoices uses the configured currency with honest zeroes and a first-invoice action", async ({ page }) => {
  await open(page, "empty");
  await page.evaluate(() => window.dashboardUiFixture.replace({ defaultCurrency: "KWD", companyId: "empty-company" }));
  await expect(picker(page)).toHaveValue("KWD");
  await expect(summary(page, "KWD").locator(".stat-value")).toHaveText(["KWD 0.000", "KWD 0.000", "KWD 0.000", "KWD 0.000"]);
  await expect(page.locator(".dashboard-balance-note")).toContainText("No invoices yet");
  await expect(page.getByRole("link", { name: "Create your first invoice" })).toHaveAttribute("href", "/invoices/new");
  await expand(page);
  await expect(page.getByRole("rowheader")).toContainText("0 invoices");
  await accessible(page);
});

test("a paid-only historical currency remains selectable even outside the reporting month", async ({ page }) => {
  await open(page, "historical");
  await expect(picker(page)).toHaveValue("EUR");
  await expect(picker(page).locator('optgroup[label="Unpaid balances"]')).toHaveCount(0);
  await expect(summary(page, "EUR").locator(".stat-value")).toHaveText(["€0.00", "€0.00", "€0.00", "€0.00"]);
  await expect(page.locator(".dashboard-balance-note")).toContainText("invoice and payment records are kept");
  await expand(page);
  await expect(page.getByRole("row").last().getByRole("cell")).toHaveText(["€0.00", "€0.00", "€100.50"]);
  await accessible(page);
});

test("company default without activity falls back to unpaid currency without fictional default rows", async ({ page }) => {
  await open(page, "fallback");
  await expect(picker(page)).toHaveValue("USD");
  await expect(picker(page).locator('option[value="GBP"]')).toHaveCount(0);
  await expect(page.locator(".dashboard-default-note")).toContainText("Your company default is GBP");
  await expect(summary(page, "USD").locator(".stat-value").first()).toHaveText("US$100.50");
  await accessible(page);
});

test("paying the last selected invoice refreshes to zero without jumping currencies or losing history", async ({ page }) => {
  await open(page, "refresh");
  await expect(picker(page)).toHaveValue("EUR");
  // A new server snapshot after payment, not a mocked payment operation.
  await page.evaluate(() => window.dashboardUiFixture.replace({ invoices: window.dashboardUiFixture.invoices().map((row) => row.currency === "EUR" ? { ...row, status: "paid", paid_amount_minor: row.total_amount_minor, paid_at: "2026-11-05T00:00:00Z" } : row) }));
  await expect(picker(page)).toHaveValue("EUR");
  await expect(summary(page, "EUR").locator(".stat-value")).toHaveText(["€0.00", "€0.00", "€0.00", "€100.50"]);
  await expect(page.locator(".stat-card")).toHaveCount(4);
  await expect(page.locator(".dashboard-balance-note")).toContainText("Choose a currency with an unpaid balance");
  await expand(page);
  await expect(page.getByRole("button", { name: "Show EUR summary", exact: true })).toHaveAttribute("aria-pressed", "true");
  await accessible(page);
});

test("preferences are scoped to user and company, and unknown saved codes are ignored", async ({ page }) => {
  await open(page, "many");
  await picker(page).selectOption("USD");
  await page.evaluate(() => window.dashboardUiFixture.replace({ companyId: "company-two", defaultCurrency: "EUR" }));
  await expect(picker(page)).toHaveValue("EUR");
  await picker(page).selectOption("JPY");
  await page.evaluate(() => window.dashboardUiFixture.replace({ userId: "user-two", defaultCurrency: "GBP" }));
  await expect(picker(page)).toHaveValue("GBP");
  await page.evaluate(() => window.dashboardUiFixture.replace({ companyId: "fixture-company", userId: "fixture-user" }));
  await expect(picker(page)).toHaveValue("USD");
  await page.evaluate(() => sessionStorage.setItem("smartcollect:dashboard-currency:fixture-user:fixture-company", "<invalid>"));
  await page.reload();
  await expect(picker(page)).toHaveValue("GBP");
  await page.evaluate(() => sessionStorage.setItem("smartcollect:dashboard-currency:fixture-user:fixture-company", "ABC"));
  await page.reload();
  await expect(picker(page)).toHaveValue("GBP");
  await accessible(page);
});

test("selection still works when browser storage is blocked", async ({ page }) => {
  await page.addInitScript(() => {
    for (const method of ["getItem", "setItem"]) Object.defineProperty(Storage.prototype, method, { value() { throw new DOMException("Storage blocked", "SecurityError"); } });
  });
  await open(page, "many");
  await picker(page).selectOption("USD");
  await expect(summary(page, "USD")).toBeVisible();
  await accessible(page);
});

test("large amounts and zero/three-decimal currencies keep exact readable values on mobile", async ({ page }) => {
  await open(page, "large");
  await expect(summary(page, "GBP").locator(".stat-value").first()).toHaveText("£180,143,985,094,819.82");
  for (const card of await page.locator(".stat-card").all()) expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await accessible(page);
  await picker(page).selectOption("JPY");
  await expect(summary(page, "JPY").locator(".stat-value").last()).toHaveText("JP¥123");
  await picker(page).selectOption("KWD");
  await expect(summary(page, "KWD").locator(".stat-value").first()).toHaveText("KWD 10.005");
  expect(await summary(page, "KWD").locator(".stat-value").first().evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el.lastChild!);
    return range.getClientRects().length;
  })).toBe(1); // A normal three-decimal amount must stay on one line.
  await accessible(page);
});
