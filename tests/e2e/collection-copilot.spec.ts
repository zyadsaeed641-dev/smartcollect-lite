import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { registerAccount } from "./auth-helpers";
import { dayOffset } from "./ledger-helpers";

async function seed(account: Awaited<ReturnType<typeof registerAccount>>, name: string, currency: string) {
  const { data: client, error } = await account.client.from("clients")
    .insert({ company_id: account.companyId, name }).select("id").single();
  expect(error).toBeNull();
  const result = await account.client.from("invoices").insert({
    company_id: account.companyId, client_id: client!.id, invoice_number: name,
    status: "sent", currency, total_amount_minor: 10050, paid_amount_minor: 2050,
    issued_on: dayOffset(-40), due_on: dayOffset(-20),
  });
  expect(result.error).toBeNull();
}

test("Copilot answers from the active workspace and links to the matching client and reminder", async ({ page, context }, info) => {
  await page.goto("/copilot");
  await expect(page).toHaveURL(/\/login/);
  const first = await registerAccount({ company: true });
  const second = await registerAccount({ company: true });
  await seed(second, "Tenant B private invoice", "JPY");
  await context.addCookies(first.cookies());
  await page.goto("/copilot");
  await expect(page.getByText("There are no unpaid sent invoices.")).toBeVisible();
  await seed(first, "Studio Alder", "GBP");
  await seed(first, "Studio Birch", "USD");
  await page.reload();
  await expect(page.getByText("£80.00", { exact: true })).toBeVisible();
  await expect(page.getByText("US$80.00", { exact: true })).toBeVisible();
  await expect(page.getByText("Tenant B private invoice")).toHaveCount(0);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a","wcag2aa","wcag21aa"]).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("copilot.png"), fullPage: true });
  await page.getByRole("link", { name: "Which clients have the largest outstanding balances?" }).click();
  await page.getByRole("link", { name: "Studio Birch" }).click();
  await expect(page.getByRole("heading", { name: "Studio Birch" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Studio Alder" })).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Recommended Actions Today" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("priorities.png"), fullPage: true });
  await page.getByRole("link", { name: "Generate reminder" }).first().click();
  await expect(page).toHaveURL(/\/follow-ups#reminder-/);
});

test("the public demo uses synthetic figures and prepares an editable local draft", async ({ page }, info) => {
  await page.goto("/welcome");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Get paid faster.*Follow up smarter/);
  await expect(page.getByText("Synthetic examples", { exact: false })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("welcome.png"), fullPage: true });
  await page.getByRole("button", { name: "Priorities" }).click();
  await page.getByRole("button", { name: "Draft reminder" }).click();
  await page.getByLabel("Language").selectOption("Arabic");
  await page.getByRole("button", { name: "Generate sample draft" }).click();
  await expect(page.getByRole("textbox", { name: "Editable sample draft" })).toHaveValue(/الرصيد المستحق/);
  await page.getByRole("button", { name: "Copilot" }).click();
  await page.getByLabel("Suggested question").selectOption("week");
  await expect(page.getByText(/Juniper Works owes/)).toBeVisible();
  await expect(page.getByText(/North Studio owes/)).toHaveCount(0);
});

test("multilingual question interpretation falls back safely without a provider", async ({ page, context }, info) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  await seed(account, "Studio Cedar", "GBP");
  await page.goto("/copilot");
  const input = page.getByLabel("Ask in English, Arabic or Malay");
  for (const [question, intent] of [
    ["Which invoices are overdue?", "overdue"],
    ["ما هي الدفعات المتوقعة هذا الأسبوع؟", "week"],
    ["Pelanggan dengan baki terbesar?", "clients"],
  ]) {
    await input.fill(question);
    await page.getByRole("button", { name: "Ask Copilot" }).click();
    const answer = page.getByRole("status").filter({ hasText: "Local interpretation" }).getByRole("link");
    await expect(answer).toHaveAttribute("href", `/copilot?question=${intent}`);
    await expect(input).toHaveValue(question);
  }
  await page.screenshot({ path: info.outputPath("copilot-question.png"), fullPage: true });
  await page.getByRole("status").filter({ hasText: "Local interpretation" }).getByRole("link").click();
  await expect(page.getByRole("heading", { name: "Largest client balances by currency" })).toBeVisible();
  await expect(page.getByText(/Studio Cedar/).first()).toBeVisible();
});
