import { expect, test } from "@playwright/test";
import { registerAccount } from "./auth-helpers";
import { dayOffset } from "./ledger-helpers";

test("Copilot greets users and gives English answers grounded in the active workspace", async ({ page, context }) => {
  const account = await registerAccount({ company: true });
  const { data: client, error } = await account.client.from("clients")
    .insert({ company_id: account.companyId, name: "Assistant Studio" }).select("id").single();
  expect(error).toBeNull();
  const inserted = await account.client.from("invoices").insert({
    company_id: account.companyId, client_id: client!.id, invoice_number: "ASSISTANT-101",
    status: "sent", currency: "GBP", total_amount_minor: 12100, paid_amount_minor: 0,
    issued_on: dayOffset(-40), due_on: dayOffset(-20),
  });
  expect(inserted.error).toBeNull();
  await context.addCookies(account.cookies());
  await page.goto("/copilot");
  const input = page.getByRole("textbox", { name: "Ask Copilot" });
  const button = page.getByRole("button", { name: "Ask Copilot" });
  const answer = page.getByRole("status").filter({ hasText: /ready to help|current snapshot|Start with invoice|editable reminder/i });
  for (const [question, expected] of [
    ["How are you?", /ready to help/],
    ["What’s new?", /1 overdue invoice.*£121\.00/],
    ["What’s the situation today?", /1 overdue invoice.*£121\.00/],
    ["What should we do today?", /Start with invoice ASSISTANT-101/],
    ["Show me more", /Open the details below/],
    ["Write a payment reminder", /editable reminder/],
  ] as const) {
    await input.fill(question);
    await button.click();
    await expect(answer).toContainText(expected);
    await expect(button).toBeEnabled();
  }
  await expect(answer.getByRole("link")).toHaveAttribute("href", "/copilot?question=draft");
});
