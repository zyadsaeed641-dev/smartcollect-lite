import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { localSettings, registerAccount } from "./auth-helpers";
import { seedLedger } from "./ledger-helpers";
test.use({ trace: "off", screenshot: "off" });

function changeAccess(companyId: string, ownerId: string, paid = false) {
  localSettings(); // Refuse any hosted Auth/database target.
  for (const id of [companyId, ownerId]) if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Invalid fixture identity");
  const sql = paid
    ? `update public.company_access set paid_until=now()+interval '30 days' where company_id='${companyId}'`
    : `begin; update private.owner_trial_claims set started_at=now()-interval '8 days',ends_at=now()-interval '1 day' where user_id='${ownerId}'; update public.company_access set trial_started_at=now()-interval '8 days',trial_ends_at=now()-interval '1 day' where company_id='${companyId}'; commit;`;
  execFileSync("docker", ["--host=unix:///var/run/docker.sock", "exec", "supabase_db_smartcollect-lite-auth-test", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", sql], { stdio: "pipe" });
}

test("trial expiry keeps records/export available, blocks editing and allows admin activation", async ({ page, context }) => {
  const account = await registerAccount({ company: true });
  await seedLedger(account);
  await context.addCookies(account.cookies());
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Workspace access" })).toContainText("7 days left");
  await expect(page.getByRole("link", { name: "Create invoice", exact: true })).toBeVisible();
  changeAccess(account.companyId!, account.userId);
  await page.reload();
  await expect(page.getByRole("region", { name: "Workspace access" })).toContainText("read-only");
  await expect(page.getByRole("link", { name: "Create invoice", exact: true })).toHaveCount(0);
  await page.goto("/invoices/new");
  await expect(page.getByRole("status")).toContainText("Your trial has ended");
  await expect(page.locator("form.management-form")).toHaveCount(0);
  const forbidden = await account.client.from("clients").insert({ company_id: account.companyId, name: "Bypass attempt" });
  expect(forbidden.error?.code).toBe("42501");
  await page.goto("/settings");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export invoices CSV", exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("smartcollect-invoices.csv");
  const csv = await readFile((await file.path())!, "utf8");
  expect(csv).toContain("INV-0248");
  expect(csv).toContain("Website redesign");
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  changeAccess(account.companyId!, account.userId, true);
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Workspace access" })).toContainText("Subscription active");
  await expect(page.getByRole("link", { name: "Create invoice", exact: true })).toBeVisible();
});

test("CSV exports scope company on server, reject arbitrary types, and protect formula cells", async ({ page, context }) => {
  const account = await registerAccount({ company: true });
  const outsider = await registerAccount({ company: true });
  const mine = await account.client.from("clients").insert({ company_id: account.companyId, name: "=1+1" });
  const theirs = await outsider.client.from("clients").insert({ company_id: outsider.companyId, name: "PRIVATE-OTHER-COMPANY" });
  expect(mine.error).toBeNull(); expect(theirs.error).toBeNull();
  await context.addCookies(account.cookies());
  const response = await page.request.get(`/export?type=clients&company_id=${outsider.companyId}`);
  expect(response.status()).toBe(200);
  const csv = await response.text();
  expect(csv).toContain("'=1+1");
  expect(csv).not.toContain("PRIVATE-OTHER-COMPANY");
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect((await page.request.get("/export?type=toString")).status()).toBe(400);
  await context.clearCookies();
  const anonymous = await page.request.get("/export?type=clients", { maxRedirects: 0 });
  expect([303, 307]).toContain(anonymous.status());
  expect(anonymous.headers().location).toContain("/login");
});
