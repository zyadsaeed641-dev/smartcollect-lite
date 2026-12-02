import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { registerAccount } from "./auth-helpers";
import { dayOffset } from "./ledger-helpers";

test("record exact payments, reject a concurrent stale write and preserve history", async ({ page, context }, info) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  const client = await account.client.from("clients").insert({ company_id: account.companyId, name: "Payment fixture" }).select("id").single();
  expect(client.error).toBeNull();
  const result = await account.client.from("invoices").insert({
    company_id: account.companyId, client_id: client.data!.id, invoice_number: "PAY-7",
    status: "sent", currency: "GBP", total_amount_minor: 10500, paid_amount_minor: 500,
    issued_on: dayOffset(-10), due_on: dayOffset(-2),
  }).select("*").single();
  expect(result.error).toBeNull();
  const row = result.data!;
  const base = { p_company: account.companyId, p_invoice: row.id, p_version: row.updated_at, p_amount: 1000, p_date: dayOffset(-1) };
  const requests = [randomUUID(), randomUUID()];
  const attempts = await Promise.all(requests.map(p_request => account.client.rpc("record_invoice_payment", { ...base, p_request })));
  expect(attempts.filter(attempt => !attempt.error)).toHaveLength(1);
  expect(attempts.find(attempt => attempt.error)?.error?.code).toBe("SC003");
  const winner = attempts.findIndex(attempt => !attempt.error);
  expect((await account.client.rpc("record_invoice_payment", { ...base, p_request: requests[winner] })).error).toBeNull();
  await page.goto(`/invoices/${row.id}/payments`);
  await expect(page.getByText("£90.00 GBP remaining")).toBeVisible();
  await expect(page.getByText("£5.00 was already recorded", { exact: false })).toBeVisible();
  await page.getByLabel("Amount (GBP)").fill("32.17");
  await page.route("**/payments", async route => {
    if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
      await route.fetch();
      await route.abort();
    } else await route.continue();
  });
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.locator(".payment-form").getByRole("alert")).toContainText("Retry with the same amount and date");
  await page.unroute("**/payments");
  await page.reload();
  await expect(page.getByLabel("Amount (GBP)")).toHaveValue("32.17");
  await expect(page.getByText("£57.83 GBP remaining")).toBeVisible();
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText("£57.83 GBP remaining")).toBeVisible();
  await expect(page.getByText("£32.17", { exact: true })).toHaveCount(1);
  await page.getByLabel("Amount (GBP)").fill("57.83");
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText("£0.00 GBP remaining")).toBeVisible();
  await expect(page.getByRole("button", { name: "Record payment" })).toHaveCount(0);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a","wcag2aa","wcag21aa"]).analyze()).violations).toEqual([]);
  await page.screenshot({ path: info.outputPath("payments.png"), fullPage: true });
});
