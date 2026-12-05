import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";

// These tests exercise the real component in an explicit, database-free fixture.
// The Supabase E2E suite remains the authority for persistence/security/retries.
const header = "Client,Invoice Number,Amount,Currency,Issue Date,Due Date,Status,Email";
const invoice = (number: string, currency = "GBP", email = "studio@example.invalid") =>
  `Studio,${number},10,${currency},2026-11-01,2026-11-30,Draft,${email}`;
const csv = (...rows: string[]) => [header, ...rows].join("\n");
async function upload(page: Page, content: string, name = "invoices.csv") {
  await page.locator("input[type=file]").setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(content) });
  await expect(page.getByRole("heading", { name: "Check your columns", exact: true })).toBeFocused();
}
async function review(page: Page) {
  await page.getByRole("button", { name: "Review import", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Review your invoices", exact: true })).toBeFocused();
}
async function accessible(page: Page) {
  const report = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  expect(report.violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}
function step(page: Page) {
  return page.getByRole("navigation", { name: "Import progress" }).locator('[aria-current="step"]');
}
test.beforeEach(async ({ page }) => {
  // Enable native chooser interception before navigation. Keyboard activation
  // can beat the asynchronous interception setup if it starts at waitForEvent.
  page.on("filechooser", () => {});
  // No network destination other than this local fixture is permitted.
  await page.route("**/*", async (route) => {
    if (new URL(route.request().url()).origin === "http://127.0.0.1:3200") await route.continue();
    else await route.abort();
  });
  await page.goto("/invoices/import");
  await expect(page.getByRole("heading", { name: "Drop your CSV file here" })).toBeVisible();
});

test("first-time upload screen explains safety, format, sample and optional export help", async ({ page }, info) => {
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Import your invoices");
  await expect(step(page)).toContainText("Upload");
  await expect(page.getByText(/Up to 200 invoices · 256 KB maximum/)).toBeVisible();
  await expect(page.getByText(/Uploading only prepares a preview/)).toBeVisible();
  const help = page.locator("details").filter({ has: page.getByText("How to export from Excel or Google Sheets", { exact: true }) });
  expect(await help.getAttribute("open")).toBeNull();
  await help.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(help).toHaveAttribute("open", "");
  await expect(help).toContainText("CSV UTF-8 (comma-delimited)");
  await expect(help).toContainText("File → Download → Comma-separated values (.csv)");
  await page.keyboard.press("Enter");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download sample CSV" }).click();
  expect(await readFile((await (await download).path())!, "utf8")).toContain("Invoice Number");
  expect(await page.evaluate(() => window.csvUiFixture.writes.length)).toBe(0);
  await accessible(page);
  await page.screenshot({ path: info.outputPath("upload.png"), fullPage: true });
});

test("keyboard workflow highlights three stages, separates totals and requires confirmation", async ({ page }, info) => {
  const file = page.getByRole("button", { name: "Choose CSV file", exact: true });
  await file.focus();
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  await (await chooser).setFiles({ name: "invoices.csv", mimeType: "text/csv", buffer: Buffer.from(csv(invoice("UX-1"), invoice("UX-2", "EUR"))) });
  await expect(page.getByRole("heading", { name: "Check your columns", exact: true })).toBeFocused();
  await expect(step(page)).toContainText("Review");
  await expect(page.locator(".csv-mapping-details")).not.toHaveAttribute("open", "");
  await expect(page.getByLabel("Client name *", { exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Review import" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Review your invoices", exact: true })).toBeFocused();
  await expect(page.locator(".csv-counts")).toContainText("2Ready to import");
  await expect(page.locator(".csv-counts")).toContainText("0Need attention");
  const totals = page.getByLabel("Ready invoice totals by currency");
  await expect(totals.getByRole("listitem")).toHaveCount(2);
  await expect(totals).toContainText("GBP");
  await expect(totals).toContainText("EUR");
  await expect(page.getByText("Nothing will be saved until you confirm.", { exact: true })).toBeVisible();
  const button = page.getByRole("button", { name: "Import 2 invoices", exact: true });
  await expect(button).toBeDisabled();
  expect(await page.evaluate(() => window.csvUiFixture.writes.length)).toBe(0);
  await accessible(page);
  await page.screenshot({ path: info.outputPath("preview.png"), fullPage: true });
  await page.evaluate(() => { window.csvUiFixture.delay = 500; });
  await page.getByRole("checkbox").focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(step(page)).toContainText("Import");
  await expect(button).toBeDisabled();
  await expect(page.getByRole("link", { name: "View invoices", exact: true })).toBeHidden();
  await page.keyboard.press("Enter"); // A second activation must not submit again.
  await expect(page.getByRole("heading", { name: "Import results", exact: true })).toBeFocused();
  await expect(page.getByText("Your invoices are ready to view.", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.csvUiFixture.writes.length)).toBe(1);
  const view = page.getByRole("link", { name: "View invoices", exact: true });
  await expect(view).toHaveAttribute("href", "/invoices");
  expect((await view.boundingBox())!.y).toBeLessThan((await page.getByRole("list", { name: "Import row results" }).boundingBox())!.y);
  await accessible(page);
  await page.screenshot({ path: info.outputPath("results.png"), fullPage: true });
});

test("ambiguous columns expose only the needed choices and explain reused columns", async ({ page }) => {
  const content = "Client,Client,Invoice Number,Amount,Total,Currency,Issue Date,Due Date,Status,Email\nStudio,Other,UX-3,10,99,GBP,2026-11-01,2026-11-30,Draft,studio@example.invalid";
  await upload(page, content);
  const client = page.getByLabel("Client name *", { exact: true });
  const amount = page.getByLabel("Amount *", { exact: true });
  await expect(client).toBeVisible();
  await expect(amount).toBeVisible();
  await expect(client).toHaveAccessibleDescription(/Choose the column that contains/);
  await expect(page.getByLabel("Currency *", { exact: true })).toBeHidden();
  await client.focus();
  await client.selectOption("0");
  await expect(client).toBeFocused();
  await amount.selectOption("0");
  await expect(amount).toHaveAttribute("aria-invalid", "true");
  await expect(amount).toHaveAccessibleDescription(/also used for client name/);
  await expect(page.getByRole("button", { name: "Review import" })).toBeDisabled();
  await amount.selectOption("3");
  await review(page);
  await expect(page.locator(".csv-counts")).toContainText("1Ready to import");
  await expect(page.getByRole("row", { name: /UX-3/ })).toContainText("10 GBP");
  await accessible(page);
  // Reopening the matched group preserves the deliberate correction.
  await page.locator(".csv-mapping-details summary").click();
  await expect(client).toHaveValue("0");
  await expect(amount).toHaveValue("3");
});

test("client questions are plain English and changed choices require a fresh preview", async ({ page }) => {
  await page.evaluate(() => { window.csvUiFixture.clients = [{ id: "00000000-0000-4000-8000-000000000001", name: "Studio", billing_email: "old@example.invalid", external_reference: null, archived_at: null }]; });
  await upload(page, csv(invoice("UX-4")));
  await review(page);
  await expect(page.getByText(/We found a similar client in your account/)).toBeVisible();
  await expect(page.locator(".csv-counts")).toContainText("0Ready to import");
  await expect(page.locator(".csv-counts")).toContainText("1Need attention");
  await page.getByLabel(/Studio · studio@example.invalid/).selectOption("existing:00000000-0000-4000-8000-000000000001");
  await expect(page.getByRole("checkbox")).toBeDisabled();
  const update = page.getByRole("button", { name: "Update preview", exact: true });
  await update.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Review your invoices", exact: true })).toBeFocused();
  await expect(page.locator(".csv-counts")).toContainText("1Ready to import");
  expect(await page.evaluate(() => window.csvUiFixture.writes.length)).toBe(0);
  expect(await page.evaluate(() => window.csvUiFixture.clients[0].billing_email)).toBe("old@example.invalid");
  await accessible(page);
});

test("invalid files focus the error and skipped rows have a clear next step", async ({ page }) => {
  await page.locator("input[type=file]").setInputFiles({ name: "invoices.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("invalid") });
  await expect(page.getByRole("alert")).toBeFocused();
  await expect(page.getByRole("alert")).toContainText("Choose a .csv file");
  await page.evaluate(() => { window.csvUiFixture.numbers = ["DUPLICATE"]; });
  await upload(page, csv(invoice("DUPLICATE"), invoice("INVALID").replace(",10,", ",0,"), invoice("READY")));
  await review(page);
  await expect(page.locator(".csv-plan-summary")).toContainText("2 rows will be skipped: 1 needing attention and 1 duplicate");
  await expect(page.getByRole("button", { name: "Import 1 invoice", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Download errors CSV" })).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveAccessibleName(/import 1 invoice, skipping 2 rows/);
  await accessible(page);
});

test("interruption keeps the safe-retry payload and a new preview restores focus", async ({ page }) => {
  await upload(page, csv(invoice("UX-5")));
  await review(page);
  await page.evaluate(() => { window.csvUiFixture.interruptOnce = true; });
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Import 1 invoice", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Import results", exact: true })).toBeFocused();
  await expect(page.getByText(/No invoices have been confirmed saved yet/)).toBeVisible();
  await page.getByRole("button", { name: "Retry safely", exact: true }).click();
  await expect(page.getByText("Your invoices are ready to view.", { exact: true })).toBeVisible();
  const writes = await page.evaluate(() => window.csvUiFixture.writes);
  expect(writes).toHaveLength(2);
  expect(writes[1]).toEqual(writes[0]);
  await page.getByRole("button", { name: "Start a new preview", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Check your columns", exact: true })).toBeFocused();
  await expect(step(page)).toContainText("Review");
  await expect(page.getByRole("heading", { name: "Import results", exact: true })).toBeHidden();
  await accessible(page);
});

test("drag and drop and replacing a file are available without losing keyboard focus", async ({ page }) => {
  const transfer = await page.evaluateHandle((text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], "dropped.csv", { type: "text/csv" }));
    return data;
  }, csv(invoice("DROP-1")));
  await page.locator(".csv-dropzone").dispatchEvent("drop", { dataTransfer: transfer });
  await expect(page.getByRole("heading", { name: "Check your columns", exact: true })).toBeFocused();
  await expect(page.getByText("dropped.csv", { exact: true })).toBeVisible();
  const replace = page.getByRole("button", { name: "Choose a different file", exact: true });
  await replace.focus();
  const cancelled = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  await (await cancelled).setFiles([]);
  await expect(page.getByText("dropped.csv", { exact: true })).toBeVisible();
  await replace.focus();
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  await (await chooser).setFiles({ name: "replacement.csv", mimeType: "text/csv", buffer: Buffer.from(csv(invoice("NEW-1"))) });
  await expect(page.getByRole("heading", { name: "Check your columns", exact: true })).toBeFocused();
  await expect(page.getByText("replacement.csv", { exact: true })).toBeVisible();
  await review(page);
  await expect(page.getByRole("row", { name: /NEW-1/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /DROP-1/ })).toBeHidden();
  expect(await page.evaluate(() => window.csvUiFixture.writes.length)).toBe(0);
  await accessible(page);
});

test("ignored extra columns stay transparent and optional billing email can be removed", async ({ page }) => {
  await upload(page, [header + ",Department", invoice("UX-EXTRA", "GBP", "not-a-billing-address") + ",Studio Operations"].join("\n"));
  await expect(page.getByRole("status").filter({ hasText: /required columns matched/ })).toHaveText(/7 of 7 required columns matched · 1 extra column ignored/);
  const ignored = page.locator("details").filter({ has: page.getByText("See ignored columns", { exact: true }) });
  await ignored.locator("summary").click();
  await expect(ignored.getByRole("listitem")).toHaveText("Department (column 9)");
  await review(page);
  await expect(page.locator(".csv-counts")).toContainText("1Need attention");
  await page.getByRole("button", { name: "Ignore billing email", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Check your columns", exact: true })).toBeFocused();
  await expect(ignored.getByRole("listitem")).toHaveText(["Email (column 8)", "Department (column 9)"]);
  await review(page);
  await expect(page.locator(".csv-counts")).toContainText("1Ready to import");
  await expect(page.getByRole("button", { name: "Import 1 invoice", exact: true })).toBeDisabled();
  expect(await page.evaluate(() => window.csvUiFixture.writes.length)).toBe(0);
  await accessible(page);
});
