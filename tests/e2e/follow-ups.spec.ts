import { test, expect, type Page, type Request } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { registerAccount } from "./auth-helpers";
import { dayOffset } from "./ledger-helpers";
import { blockInvoiceLookup } from "./local-invoice-lookup-fault";
type Account = Awaited<ReturnType<typeof registerAccount>>;
async function seed(account: Account, name = "Reminder customer", email: string | null = "billing@example.invalid") {
  const client = await account.client.from("clients").insert({ company_id: account.companyId, name, billing_email: email }).select("*").single();
  expect(client.error).toBeNull();
  return async (number = "REM-1", extra: Record<string, unknown> = {}) => {
    const result = await account.client.from("invoices").insert({ company_id: account.companyId, client_id: client.data!.id, invoice_number: number, currency: "GBP", status: "sent", total_amount_minor: 10050, paid_amount_minor: 2050, issued_on: dayOffset(-30), due_on: dayOffset(-3), ...extra }).select("*").single();
    expect(result.error).toBeNull();
    return result.data!;
  };
}
const dialog = (page: Page) => page.locator("dialog[open]");
const subject = (page: Page) => dialog(page).getByRole("textbox", { name: /^Subject/ });
const body = (page: Page) => dialog(page).getByRole("textbox", { name: /^Message/ });
async function prepare(page: Page, number = "REM-1") {
  await page.getByRole("button", { name: `Prepare reminder for ${number}`, exact: true }).click();
  await expect(subject(page)).toBeEnabled();
  await expect(body(page)).not.toHaveValue("");
}
async function openDraftOptions(page: Page) {
  const options = dialog(page).locator("details").filter({ has: page.getByText("Tone and length", { exact: true }) });
  if (await options.getAttribute("open") === null) await options.locator("summary").click();
}
async function confirm(page: Page) {
  await dialog(page).getByRole("checkbox", { name: "I confirm I sent this exact subject and message myself", exact: true }).check();
}
async function recorded(page: Page) {
  await expect(dialog(page).getByRole("status").filter({ hasText: "Reminder recorded as sent" })).toBeVisible();
  await expect(dialog(page).getByRole("status").filter({ hasText: "Reminder recorded as sent" })).toBeFocused();
  expect(await dialog(page).evaluate((el) => el.matches(":modal"))).toBe(true);
}
async function accessible(page: Page) {
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"]).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (await dialog(page).count()) expect(await dialog(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
}
function actionArgs(request: Request): unknown[] | null {
  if (request.method() !== "POST" || !request.headers()["next-action"]) return null;
  try { const args = JSON.parse(request.postData() ?? "null"); return Array.isArray(args) ? args : null; } catch { return null; }
}
function recordRequest(request: Request) {
  const args = actionArgs(request);
  return !!args && typeof args[0] === "object" && args[0] !== null && "requestId" in args[0];
}
function headers(request: Request) { return { "next-action": request.headers()["next-action"], "content-type": request.headers()["content-type"], origin: "http://127.0.0.1:3100" }; }

test("empty, mixed-status and currency queues prioritize remaining balances and separate upcoming reminders", async ({ page, context }, info) => {
  const account = await registerAccount({ company: true }); await context.addCookies(account.cookies());
  await page.goto("/follow-ups");
  await expect(page.getByRole("heading", { name: "Nothing overdue. A little breathing room." })).toBeVisible();
  await accessible(page);
  const invoice = await seed(account);
  await invoice("OLDEST", { due_on: dayOffset(-10) });
  await invoice("LATER", { currency: "USD", total_amount_minor: 30000, paid_amount_minor: 5000, due_on: dayOffset(-2) });
  await invoice("UPCOMING", { currency: "JPY", total_amount_minor: 10, paid_amount_minor: 0, due_on: dayOffset(3) });
  await invoice("PAID", { status: "paid", paid_amount_minor: 10050, paid_at: new Date().toISOString() });
  await invoice("DRAFT", { status: "draft", paid_amount_minor: 0 });
  await invoice("VOID", { status: "void", paid_amount_minor: 0 });
  await page.reload();
  const cards = page.locator(".follow-up-card");
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText("OLDEST");
  await expect(cards.nth(0)).toContainText("£80.00");
  await expect(cards.nth(0)).toContainText("10 days overdue");
  await expect(cards.nth(1)).toContainText("US$250.00");
  await accessible(page);
  await page.screenshot({ path: info.outputPath("follow-ups.png"), fullPage: true });
  await page.getByRole("button", { name: "Upcoming (1)", exact: true }).click();
  await expect(cards).toHaveCount(1); await expect(cards).toContainText("Due in 3 days");
  await prepare(page, "UPCOMING");
  await expect(body(page)).toHaveValue(/JP¥10 \(JPY\)/);
  await expect(body(page)).toHaveValue(/nothing you need to do before the due date/);
  await openDraftOptions(page);
  await dialog(page).getByRole("radio", { name: "Firm but polite", exact: true }).check();
  await expect(body(page)).toHaveValue(/Please note/);
  await accessible(page);
});

test("editable tones, clipboard and email drafts make no records; only confirmed sent stores exact text once", async ({ page, context }, info) => {
  const account = await registerAccount({ company: true, name: "Creative & Co." }); await context.addCookies(account.cookies());
  const invoice = await seed(account, "O’Neil & <Partners>", "billing+accounts@example.invalid");
  const initial = await invoice();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/follow-ups"); await prepare(page);
  await expect(subject(page)).toBeFocused();
  await openDraftOptions(page);
  await expect(dialog(page).getByRole("radio", { name: "Friendly", exact: true })).toBeChecked();
  await expect(body(page)).toHaveValue(/£80\.00 \(GBP\)/);
  await body(page).fill("Keep my edits");
  await openDraftOptions(page);
  await dialog(page).getByRole("radio", { name: "Professional", exact: true }).check();
  await expect(body(page)).toHaveValue("Keep my edits");
  await dialog(page).getByRole("button", { name: "Use Professional template", exact: true }).click();
  await expect(body(page)).toHaveValue(/Please confirm when/);
  const editedSubject = "Reminder & questions? #100";
  const editedBody = "Hello O’Neil & <Partners>,\n\nThe remaining amount is £80.00. Please let us know.\n\nThanks,\nCreative & Co.";
  await subject(page).fill(editedSubject); await body(page).fill(editedBody);
  await expect(dialog(page).getByRole("button", { name: "Mark as sent", exact: true })).toBeDisabled();
  await dialog(page).getByRole("button", { name: "Copy message", exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(editedBody);
  await dialog(page).getByRole("button", { name: "Copy subject", exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(editedSubject);
  const email = dialog(page).getByRole("link", { name: "Open email draft", exact: true });
  const url = new URL((await email.getAttribute("href"))!);
  expect(decodeURIComponent(url.pathname)).toBe("billing+accounts@example.invalid");
  expect(url.searchParams.get("subject")).toBe(editedSubject); expect(url.searchParams.get("body")).toBe(editedBody);
  await email.evaluate((el) => el.addEventListener("click", (event) => event.preventDefault(), { once: true }));
  await email.click(); // Do not launch an external app or send any real email.
  expect((await account.client.from("follow_up_history").select("id")).data).toEqual([]);
  await accessible(page);
  await page.screenshot({ path: info.outputPath("reminder-draft.png"), fullPage: false });
  await confirm(page); await body(page).fill(editedBody + "\nEdited once more.");
  await expect(dialog(page).getByRole("checkbox")).not.toBeChecked();
  await confirm(page);
  const writes: Request[] = [];
  await page.route("**/follow-ups", async (route) => { if (recordRequest(route.request())) { writes.push(route.request()); await new Promise((resolve) => setTimeout(resolve, 500)); } await route.continue(); });
  await dialog(page).getByRole("button", { name: "Mark as sent", exact: true }).dblclick();
  await recorded(page);
  expect(writes).toHaveLength(1);
  const rows = await account.client.from("follow_up_history").select("*");
  expect(rows.error).toBeNull(); expect(rows.data).toHaveLength(1);
  expect(rows.data![0]).toMatchObject({ company_id: account.companyId, invoice_id: initial.id, subject: editedSubject, note: editedBody + "\nEdited once more.", channel: "email", outcome: "sent", recorded_by: account.userId });
  expect(rows.data![0].recorded_at).toBe(rows.data![0].occurred_at);
  expect((await account.client.from("invoices").select("*").eq("id", initial.id).single()).data).toEqual(initial);
  await accessible(page);
  await page.screenshot({ path: info.outputPath("reminder-composer.png"), fullPage: false });
  await dialog(page).getByRole("button", { name: "Prepare another reminder", exact: true }).click();
  await expect(body(page)).toBeEditable(); await expect(body(page)).toHaveValue(/our reminder of/);
  await expect(dialog(page).locator(".reminder-recent")).toContainText("this soon may feel repetitive");
  await confirm(page); await dialog(page).getByRole("button", { name: "Mark as sent", exact: true }).click(); await recorded(page);
  expect((await account.client.from("follow_up_history").select("id")).data).toHaveLength(2);
});

test("missing email and clipboard failure have a selectable fallback; closing and switching preserve drafts and keyboard focus", async ({ page, context }) => {
  const account = await registerAccount({ company: true }); await context.addCookies(account.cookies());
  const invoice = await seed(account, "Client without email", null); await invoice(); await invoice("REM-2");
  await page.goto("/follow-ups"); await prepare(page);
  await expect(dialog(page).getByRole("link", { name: "Open email draft" })).toHaveCount(0);
  await expect(dialog(page)).toContainText("No valid billing email");
  await body(page).fill("My kept message");
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw new DOMException("Blocked", "NotAllowedError"); } } }));
  await dialog(page).getByRole("button", { name: "Copy message", exact: true }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("Copy unavailable");
  await expect(body(page)).toBeFocused();
  expect(await body(page).evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, "My kept message".length]);
  const close = dialog(page).getByRole("button", { name: "Close reminder", exact: true });
  await close.focus(); await page.keyboard.press("Shift+Tab"); await expect(dialog(page).getByRole("button", { name: "Done", exact: true })).toBeFocused();
  await page.keyboard.press("Tab"); await expect(close).toBeFocused();
  await page.keyboard.press("Escape"); await expect(page.getByRole("button", { name: "Prepare reminder for REM-1", exact: true })).toBeFocused();
  await prepare(page, "REM-2"); await body(page).fill("A different draft"); await page.keyboard.press("Escape");
  await prepare(page); await expect(body(page)).toHaveValue("My kept message");
  expect((await account.client.from("follow_up_history").select("id")).data).toEqual([]);
  await accessible(page);
});

test("long email drafts degrade to copy; validation prevents blank, oversized and invalid records", async ({ page, context }) => {
  const account = await registerAccount({ company: true }); await context.addCookies(account.cookies());
  const invoice = await seed(account); await invoice(); await page.goto("/follow-ups"); await prepare(page);
  await body(page).fill("Long edited message ".repeat(200));
  await expect(dialog(page).getByRole("link", { name: "Open email draft" })).toHaveCount(0);
  await expect(dialog(page)).toContainText("too long for a reliable email link");
  await subject(page).fill("a".repeat(201)); await confirm(page);
  await expect(dialog(page).getByRole("button", { name: "Mark as sent", exact: true })).toBeDisabled();
  await expect(dialog(page)).toContainText("Enter a subject of 1–200");
  await subject(page).fill("Valid subject"); await body(page).fill(" \n\t");
  await expect(dialog(page)).toContainText("Enter a message of 1–10,000");
  await body(page).fill("a".repeat(10001)); await confirm(page);
  await expect(dialog(page).getByRole("button", { name: "Mark as sent", exact: true })).toBeDisabled();
  expect((await account.client.from("follow_up_history").select("id")).data).toEqual([]);
  await accessible(page);
});

test("lost response, closed composer and retry after payment recover one unchanged follow-up", async ({ page, context }) => {
  const account = await registerAccount({ company: true }); await context.addCookies(account.cookies());
  const invoice = await seed(account); const original = await invoice(); await invoice("REM-2");
  await page.goto("/follow-ups"); await prepare(page);
  let interrupted = false;
  await page.route("**/follow-ups", async (route) => { if (!interrupted && recordRequest(route.request())) { interrupted = true; await route.fetch(); await route.abort("failed"); } else await route.continue(); });
  await confirm(page); await dialog(page).getByRole("button", { name: "Mark as sent", exact: true }).click();
  await expect(dialog(page).getByRole("button", { name: "Retry record safely", exact: true })).toBeVisible();
  const saved = await account.client.from("follow_up_history").select("*").single(); expect(saved.error).toBeNull();
  const edited = await body(page).inputValue();
  await page.keyboard.press("Escape"); await prepare(page, "REM-2"); await page.keyboard.press("Escape"); await prepare(page);
  await expect(body(page)).toHaveValue(edited); await expect(body(page)).toHaveAttribute("readonly", "");
  const paid = await account.client.from("invoices").update({ status: "paid", paid_amount_minor: original.total_amount_minor, paid_at: new Date().toISOString() }).eq("id", original.id).select("*").single(); expect(paid.error).toBeNull();
  await dialog(page).getByRole("button", { name: "Retry record safely", exact: true }).click(); await recorded(page);
  const after = await account.client.from("follow_up_history").select("*"); expect(after.data).toEqual([saved.data]);
  expect((await account.client.from("invoices").select("*").eq("id", original.id).single()).data).toEqual(paid.data);
  await page.keyboard.press("Escape"); await expect(page.locator(".follow-up-queue")).not.toContainText("REM-1");
  await accessible(page);
});

test("Mark as Paid removes active collection work but retains reviewable exact history", async ({ page, context }) => {
  const account = await registerAccount({ company: true }); await context.addCookies(account.cookies());
  const invoice = await seed(account); await invoice(); await page.goto("/follow-ups"); await prepare(page);
  const exactBody = await body(page).inputValue(); await confirm(page); await dialog(page).getByRole("button", { name: "Mark as sent", exact: true }).click(); await recorded(page);
  await page.keyboard.press("Escape"); await page.goto("/invoices");
  await page.getByRole("button", { name: "View REM-1", exact: true }).click();
  const invoiceDialog = page.getByRole("dialog", { name: "Invoice details" });
  await invoiceDialog.getByRole("checkbox", { name: "I confirm this invoice is fully paid" }).check();
  await invoiceDialog.getByRole("button", { name: "Mark as Paid", exact: true }).click();
  await expect(invoiceDialog.getByRole("status")).toContainText("balances");
  await page.goto("/follow-ups"); await expect(page.locator(".follow-up-card")).toHaveCount(0);
  await page.locator(".follow-up-activity > summary").click();
  await page.getByRole("button", { name: "View history for REM-1", exact: true }).click();
  await expect(dialog(page).getByRole("heading", { name: "Follow-up history", exact: true })).toBeVisible();
  await expect(dialog(page).locator(".reminder-history-entry")).toHaveCount(1);
  await dialog(page).locator(".reminder-history-entry > summary").click();
  await expect(dialog(page).locator(".reminder-history-entry > p")).toHaveText(exactBody);
  await expect(dialog(page).getByRole("button", { name: "Mark as sent", exact: true })).toHaveCount(0);
  await accessible(page);
});

test("stale invoice refusal preserves edits and requires a fresh review before recording", async ({ page, context }) => {
  const account = await registerAccount({ company: true }); await context.addCookies(account.cookies());
  const invoice = await seed(account); const original = await invoice(); await page.goto("/follow-ups"); await prepare(page);
  await body(page).fill("My edits must not disappear.");
  const submissions: Record<string, unknown>[] = [];
  page.on("request", (request) => { if (recordRequest(request)) submissions.push(actionArgs(request)![0] as Record<string, unknown>); });
  const updated = await account.client.from("invoices").update({ total_amount_minor: 20000 }).eq("id", original.id); expect(updated.error).toBeNull();
  await confirm(page); await dialog(page).getByRole("button", { name: "Mark as sent", exact: true }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("changed"); await expect(body(page)).toHaveValue("My edits must not disappear.");
  expect((await account.client.from("follow_up_history").select("id")).data).toEqual([]);
  await page.reload();
  await page.getByRole("button", { name: "Check pending reminder for REM-1", exact: true }).click();
  await expect(dialog(page).getByRole("button", { name: "Retry record safely", exact: true })).toBeEnabled();
  await dialog(page).getByRole("button", { name: "Retry record safely", exact: true }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("changed");
  await expect(body(page)).toHaveValue("My edits must not disappear.");
  await dialog(page).getByRole("button", { name: "Review latest invoice and history", exact: true }).click();
  await expect(dialog(page).locator(".reminder-invoice-context")).toContainText("£179.50");
  await expect(body(page)).toHaveValue("My edits must not disappear.");
  await openDraftOptions(page);
  await dialog(page).getByRole("radio", { name: "Professional", exact: true }).check();
  await expect(body(page)).toHaveValue("My edits must not disappear.");
  await dialog(page).getByRole("button", { name: "Use Professional template", exact: true }).click();
  await expect(body(page)).toHaveValue(/£179\.50/); await confirm(page);
  await dialog(page).getByRole("button", { name: "Mark as sent", exact: true }).click(); await recorded(page);
  expect(submissions).toHaveLength(3);
  expect(submissions[1]).toEqual(submissions[0]);
  expect(submissions[2].requestId).toBe(submissions[0].requestId);
  expect(submissions[2].version).not.toBe(submissions[0].version);
  await accessible(page);
});

test("legacy logs stay readable with keyset pagination without inventing previous contact", async ({ page, context }) => {
  const account = await registerAccount({ company: true }); await context.addCookies(account.cookies());
  const invoice = await seed(account); const original = await invoice();
  const legacy = await account.client.from("follow_up_history").insert(Array.from({ length: 22 }, (_, index) => ({ company_id: account.companyId, invoice_id: original.id, channel: "manual", outcome: "logged", note: `Legacy note ${index}` }))); expect(legacy.error).toBeNull();
  await page.goto("/follow-ups");
  await expect(page.locator(".follow-up-card")).toContainText("Last recorded activity");
  await prepare(page); await expect(body(page)).not.toHaveValue(/our reminder of/);
  await dialog(page).locator(".reminder-history > summary").click();
  await expect(dialog(page).locator(".reminder-history-entry")).toHaveCount(20);
  await dialog(page).getByRole("button", { name: "Load older activity", exact: true }).click();
  await expect(dialog(page).locator(".reminder-history-entry")).toHaveCount(22);
  await expect(dialog(page).getByRole("button", { name: "Load older activity", exact: true })).toHaveCount(0);
  await accessible(page);
});

test("authenticated writes and reads deny foreign or forged selectors; simultaneous API retries append once", async ({ page, context, playwright }) => {
  const account = await registerAccount({ company: true }); const foreign = await registerAccount({ company: true }); await context.addCookies(account.cookies());
  const make = await seed(account); const own = await make(); const other = await seed(foreign, "Private foreign client"); const foreignInvoice = await other("FOREIGN");
  let read: Request | undefined; let write: Request | undefined;
  page.on("request", (request) => { const args = actionArgs(request); if (args && typeof args[0] === "string") read = request; if (recordRequest(request)) write = request; });
  await page.goto("/follow-ups"); await prepare(page); await confirm(page); await dialog(page).getByRole("button", { name: "Mark as sent", exact: true }).click(); await recorded(page);
  expect(read).toBeDefined(); expect(write).toBeDefined();
  const original = actionArgs(write!)![0] as Record<string, unknown>;
  const before = (await account.client.from("follow_up_history").select("*")).data;
  for (const patch of [{ invoiceId: foreignInvoice.id }, { company_id: foreign.companyId }, { actor: foreign.userId }, { recorded_at: "2000-01-01" }, { channel: "phone" }, { subject: "\nBcc: forged" }, { body: "\u0001" }, { confirmed: false }]) {
    await page.request.post("/follow-ups", { headers: headers(write!), data: JSON.stringify([{ ...original, requestId: randomUUID(), ...patch }]) });
  }
  const denied = await page.request.post("/follow-ups", { headers: headers(read!), data: JSON.stringify([foreignInvoice.id, null]) });
  expect(await denied.text()).not.toContain("Private foreign client");
  expect((await account.client.from("follow_up_history").select("*")).data).toEqual(before);
  expect((await foreign.client.from("follow_up_history").select("id")).data).toEqual([]);
  const membership = await foreign.client.rpc("add_company_member", { p_company_id: foreign.companyId, p_user_id: account.userId }); expect(membership.error).toBeNull();
  const dual = await page.request.post("/follow-ups", { headers: headers(write!), data: JSON.stringify([{ ...original, requestId: randomUUID(), invoiceId: foreignInvoice.id }]) });
  expect(await dual.text()).toContain("unavailable in your active company");
  expect((await foreign.client.from("follow_up_history").select("id")).data).toEqual([]);
  const rpc = { p_request_id: randomUUID(), p_invoice_id: own.id, p_invoice_version: own.updated_at, p_subject: "Concurrent", p_body: "Exact manual body", p_channel: "manual", p_confirmed: true };
  const concurrent = await Promise.all([account.client.rpc("record_manual_follow_up", rpc), account.client.rpc("record_manual_follow_up", rpc)]);
  expect(concurrent.every((result) => !result.error)).toBe(true);
  expect(concurrent[0].data[0].id).toBe(concurrent[1].data[0].id);
  expect((await account.client.from("follow_up_history").select("id").eq("request_id", rpc.p_request_id)).data).toHaveLength(1);
  const anonymous = await playwright.request.newContext({ baseURL: "http://127.0.0.1:3100" });
  const response = await anonymous.post("/follow-ups", { headers: headers(write!), data: JSON.stringify([{ ...original, requestId: randomUUID() }]) });
  expect(response.headers()["x-action-redirect"] ?? await response.text()).toContain("/login");
  await anonymous.dispose();
  expect((await account.client.from("follow_up_history").select("id")).data).toHaveLength(2);
});

for (const missing of [false, true]) test(`lost committed response then ${missing ? "temporarily missing" : "transiently failing"} invoice lookup retains the exact request and records once`, async ({ page, context }) => {
  const account = await registerAccount({ company: true }); await context.addCookies(account.cookies());
  const make = await seed(account); const invoice = await make();
  await page.goto("/follow-ups"); await prepare(page);
  await subject(page).fill("Exact uncertain subject"); await body(page).fill("Exact uncertain body\nwith preserved spacing. ");
  const submissions: unknown[] = [];
  let lost = false;
  await page.route("**/follow-ups", async (route) => {
    if (recordRequest(route.request())) {
      submissions.push(actionArgs(route.request())![0]);
      if (!lost) { lost = true; await route.fetch(); await route.abort("failed"); return; }
    }
    await route.continue();
  });
  await confirm(page); await dialog(page).getByRole("button", { name: "Mark as sent", exact: true }).click();
  const retry = dialog(page).getByRole("button", { name: "Retry record safely", exact: true });
  await expect(retry).toBeVisible();
  const saved = await account.client.from("follow_up_history").select("*").single(); expect(saved.error).toBeNull();
  expect(saved.data).toMatchObject({ subject: "Exact uncertain subject", note: "Exact uncertain body\nwith preserved spacing. " });
  const paid = await account.client.from("invoices").update({ status: "paid", paid_amount_minor: invoice.total_amount_minor, paid_at: new Date().toISOString() }).eq("id", invoice.id).select("*").single(); expect(paid.error).toBeNull();
  const fault = blockInvoiceLookup(invoice.id, account.userId, missing);
  try {
    // Prove the actual authenticated PostgREST lookup is faulty. GETs run in
    // read-only transactions, so keep the fault until cleanup rather than
    // attempting a stateful sequence-based one-shot inside the SELECT policy.
    const probe = await account.client.from("invoices").select("id").eq("id", invoice.id).maybeSingle();
    if (missing) { expect(probe.error).toBeNull(); expect(probe.data).toBeNull(); }
    else expect(probe.error?.code).toBe("57014");
    const failedResponse = page.waitForResponse((response) => recordRequest(response.request()));
    await retry.click(); await failedResponse;
    await expect(dialog(page).getByRole("alert")).toHaveText(missing
      ? /^This invoice is unavailable in your active company\. Your original request is kept/
      : /^We couldn’t confirm the record\. It may already be saved\. Retry safely with the same details\.$/);
    // Assert completion from the action's distinct terminal UI, rather than
    // waiting for EOF on Next's Flight stream (which Chromium can keep open).
    expect(submissions).toHaveLength(2);
    await expect(retry).toBeEnabled(); await expect(subject(page)).toHaveAttribute("readonly", ""); await expect(body(page)).toHaveAttribute("readonly", "");
    await expect(body(page)).toHaveValue("Exact uncertain body\nwith preserved spacing. ");
    await expect(dialog(page).getByRole("button", { name: "Review latest invoice and history", exact: true })).toHaveCount(0);
    await accessible(page);
    fault.cleanup(); // The temporary backend failure is now resolved.
    await page.reload();
    await page.getByRole("button", { name: "Check pending reminder for REM-1", exact: true }).click();
    await expect(retry).toBeEnabled();
    await expect(body(page)).toHaveValue("Exact uncertain body\nwith preserved spacing. ");
    await expect(body(page)).toHaveAttribute("readonly", "");
    await retry.click(); await recorded(page);
    expect(submissions).toHaveLength(3);
    expect(submissions[1]).toEqual(submissions[0]); expect(submissions[2]).toEqual(submissions[0]);
  } finally { fault.cleanup(); }
  expect((await account.client.from("follow_up_history").select("*")).data).toEqual([saved.data]);
  expect((await account.client.from("invoices").select("*").eq("id", invoice.id).single()).data).toEqual(paid.data);
  await accessible(page);
});

test("PostgREST direct insert cannot manufacture a confirmed or legacy sent reminder", async () => {
  const account = await registerAccount({ company: true }); const foreign = await registerAccount({ company: true });
  const make = await seed(account); const invoice = await make();
  const otherMake = await seed(foreign); const other = await otherMake();
  const base = { company_id: account.companyId, invoice_id: invoice.id, channel: "email", outcome: "sent", note: "Forged sent confirmation" };
  for (const patch of [
    { subject: "Fake", request_id: randomUUID() },
    {}, // null defaults must not turn the legacy log API into a sent bypass
    { subject: null, request_id: null },
    { subject: "Missing request" },
    { request_id: randomUUID() },
    { company_id: foreign.companyId, invoice_id: other.id },
  ]) {
    const result = await account.client.from("follow_up_history").insert({ ...base, ...patch });
    expect(result.error?.code).toBe("42501");
  }
  expect((await account.client.from("follow_up_history").select("id")).data).toEqual([]);
  expect((await foreign.client.from("follow_up_history").select("id")).data).toEqual([]);
  const legacy = await account.client.from("follow_up_history").insert([
    { ...base, outcome: "logged", note: "Legitimate legacy note" },
    { ...base, channel: "phone", outcome: "failed", note: "Legitimate failed attempt" },
  ]).select("*");
  expect(legacy.error).toBeNull(); expect(legacy.data).toHaveLength(2);
  expect(legacy.data!.every((row) => row.request_id === null && row.subject === null && row.recorded_by === account.userId)).toBe(true);
});

test("unavailable pending-request storage prevents any attempted write", async ({ page, context }) => {
  const account = await registerAccount({ company: true }); await context.addCookies(account.cookies());
  const make = await seed(account); await make();
  await page.goto("/follow-ups"); await prepare(page);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("smartcollect:pending-reminder:")) throw new DOMException("Test-only unavailable tab storage", "QuotaExceededError");
      original.call(this, key, value);
    };
  });
  const writes: Request[] = [];
  page.on("request", (request) => { if (recordRequest(request)) writes.push(request); });
  await confirm(page); await dialog(page).getByRole("button", { name: "Mark as sent", exact: true }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("No new request was submitted");
  expect(writes).toHaveLength(0);
  expect((await account.client.from("follow_up_history").select("id")).data).toEqual([]);
  await accessible(page);
});

test("English reminder fallback uses current balance and prepares WhatsApp without recording", async ({ page, context }) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  const invoice = await seed(account);
  const row = await invoice();
  await page.goto("/follow-ups");
  await prepare(page);
  await expect(dialog(page).getByText("Tone and length", { exact: true })).toBeVisible();
  await expect(dialog(page).getByRole("combobox", { name: "Length" })).toHaveCount(0);
  await expect(dialog(page).getByLabel("Language")).toHaveCount(0);
  await openDraftOptions(page);
  await dialog(page).getByRole("button", { name: "Generate reminder draft" }).click();
  await expect(body(page)).toHaveValue(/The remaining balance on invoice REM-1 is £80\.00 GBP/);
  await expect(dialog(page).getByRole("status")).toContainText("Template draft ready");
  const href = await dialog(page).getByRole("link", { name: "Open WhatsApp draft" }).getAttribute("href");
  expect(new URL(href!).searchParams.get("text")).toEqual(await body(page).inputValue());
  await expect(dialog(page).getByRole("button", { name: "Mark as sent" })).toBeDisabled();
  const history = await account.client.from("follow_up_history").select("id").eq("invoice_id", row.id);
  expect(history.data).toEqual([]);
});

test("tablet invoice details lead to the same overdue reminder without page overflow", async ({ page, context }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  const invoice = await seed(account);
  const row = await invoice("TABLET-42");
  await page.goto("/invoices");
  await page.getByRole("button", { name: /TABLET-42/ }).first().click();
  await page.getByRole("link", { name: "Prepare payment reminder" }).click();
  await expect(page).toHaveURL(new RegExp("/follow-ups#reminder-" + row.id + "$"));
  await prepare(page, "TABLET-42");
  await accessible(page);
});
