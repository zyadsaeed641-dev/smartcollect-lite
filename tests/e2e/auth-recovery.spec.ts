import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  confirmationLink,
  localSettings,
  newCredentials,
  registerAccount,
} from "./auth-helpers";
import { dayOffset } from "./ledger-helpers";
// Never save Auth URL/token/cookie traces or screenshots to CI artifacts.
test.use({ trace: "off", screenshot: "off" });
const password = () => `New-${randomUUID()}!`;
const authClient = () => {
  const { url, key } = localSettings();
  return createClient(url, key, {
    auth: {
      persistSession: false,
      detectSessionInUrl: false,
      flowType: "pkce",
    },
  });
};
async function accessible(page: Page) {
  await expect(page.locator(".auth-panel h1")).toBeVisible();
  await expect(page).toHaveTitle(/\S.*\| SmartCollect Lite$/);
  await expect(page.locator(".auth-form")).toHaveAttribute(
    "aria-busy",
    "false",
  );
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
function setSentAt(
  id: string,
  kind: "confirmation" | "recovery",
  direction: "expired" | "resend-ready",
) {
  localSettings();
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Invalid local fixture ID.");
  try {
    execFileSync(
      "docker",
      [
        "--host=unix:///var/run/docker.sock",
        "exec",
        "supabase_db_smartcollect-lite-auth-test",
        "psql",
        "-U",
        "postgres",
        "-d",
        "postgres",
        "-v",
        "ON_ERROR_STOP=1",
        "-c",
        `update auth.users set ${kind}_sent_at = now() - interval '${direction === "expired" ? "2 hours" : "70 seconds"}' where id='${id}'`,
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
  } catch {
    throw new Error(
      "Could not adjust disposable local email fixture timestamp.",
    );
  }
}
async function pendingAccount() {
  const client = authClient();
  const account = newCredentials();
  const result = await client.auth.signUp({
    ...account,
    options: { emailRedirectTo: "http://127.0.0.1:3100/auth/confirm" },
  });
  expect(result.error?.code).toBeUndefined();
  return { ...account, userId: result.data.user!.id, client };
}
function tokenLink(href: string, purpose: "confirmation" | "recovery") {
  const source = new URL(href);
  const token =
    source.searchParams.get("token_hash") ?? source.searchParams.get("token");
  if (!token) throw new Error("Missing local email proof.");
  const target = new URL(
    purpose === "confirmation" ? "/auth/confirm" : "/auth/recovery",
    "http://127.0.0.1:3100",
  );
  target.searchParams.set("token_hash", token);
  target.searchParams.set(
    "type",
    purpose === "confirmation" ? "email" : "recovery",
  );
  return { href: target.toString(), token };
}
async function enterPassword(page: Page, value: string, confirm = value) {
  await page.getByLabel("New password", { exact: true }).fill(value);
  await page.getByLabel("Confirm new password", { exact: true }).fill(confirm);
}
async function requestRecovery(page: Page, email: string) {
  await page.goto("/forgot-password");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page
    .getByRole("button", { name: "Send recovery email", exact: true })
    .click();
  await expect(
    page
      .locator(".auth-form [role=status]")
      .filter({ hasText: "If this account" }),
  ).toBeVisible();
}

test("cross-device token-hash confirmation establishes a session and rejects replay", async ({
  page,
}) => {
  const account = await pendingAccount();
  const link = tokenLink(await confirmationLink(account.email), "confirmation");
  await page.goto(link.href);
  await expect(page).toHaveURL("/confirm-email");
  expect((await page.content()).includes(link.token)).toBe(false);
  await accessible(page);
  const proof = (await page.context().cookies()).find(
    (c) => c.name === "sc-confirmation-link",
  );
  expect(proof?.httpOnly).toBe(true);
  await page
    .getByRole("button", { name: "Confirm email and continue" })
    .click();
  await expect(page).toHaveURL("/onboarding?confirmed=1");
  await expect(
    page.getByRole("status").filter({ hasText: "Your email is confirmed" }),
  ).toBeVisible();
  await page.goto(link.href);
  await page
    .getByRole("button", { name: "Confirm email and continue" })
    .click();
  await expect(page.locator(".auth-form [role=alert]")).toContainText(
    "already used",
  );
  await expect(
    page.getByRole("link", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await accessible(page);
  const login = await authClient().auth.signInWithPassword({
    email: account.email,
    password: account.password,
  });
  expect(login.error?.code).toBeUndefined();
});

test("default confirmation in another browser explains the PKCE failure while the account can sign in", async ({
  page,
  context,
  browser,
}) => {
  const account = newCredentials();
  await page.goto("/signup");
  await page.getByLabel("Email address", { exact: true }).fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Check your email" }),
  ).toBeVisible();
  const fresh = await browser.newContext();
  const other = await fresh.newPage();
  await other.goto(await confirmationLink(account.email));
  await expect(other).toHaveURL("http://127.0.0.1:3100/confirm-email");
  await other
    .getByRole("button", { name: "Confirm email and continue" })
    .click();
  await expect(other.locator(".auth-form [role=alert]")).toContainText(
    "may already be confirmed",
  );
  await fresh.close();
  expect(
    (await context.cookies()).some((c) => /-code-verifier/.test(c.name)),
  ).toBe(true);
  const login = await authClient().auth.signInWithPassword(account);
  expect(login.error?.code).toBeUndefined();
});

test("expired confirmation and provider-error links have clear fallback options", async ({
  page,
}) => {
  const account = await pendingAccount();
  const link = tokenLink(await confirmationLink(account.email), "confirmation");
  setSentAt(account.userId, "confirmation", "expired");
  await page.goto(link.href);
  await page
    .getByRole("button", { name: "Confirm email and continue" })
    .click();
  await expect(page.locator(".auth-form [role=alert]")).toContainText(
    "expired",
  );
  await accessible(page);
  await page.goto(
    "/auth/confirm?error=access_denied&error_description=untrusted-secret&error_code=otp_expired",
  );
  await expect(page).toHaveURL("/confirm-email?link=invalid");
  await expect(page.locator(".auth-panel [role=alert]")).toContainText(
    "request a new confirmation",
  );
  expect((await page.content()).includes("untrusted-secret")).toBe(false);
  await accessible(page);
});

test("resend sends a real local email and handles cooldown and Supabase 429 without enumeration", async ({
  page,
  context,
  browser,
}) => {
  const account = await pendingAccount();
  setSentAt(account.userId, "confirmation", "resend-ready");
  await page.goto("/resend-confirmation");
  await accessible(page);
  await page.getByLabel("Email address", { exact: true }).fill(account.email);
  await page
    .getByRole("button", { name: "Resend confirmation email", exact: true })
    .click();
  const message = page
    .locator(".auth-form [role=status]")
    .filter({ hasText: "If this address needs confirmation" });
  await expect(message).toBeVisible();
  const text = await message.textContent();
  await expect(
    page.getByRole("button", { name: /Try again in/ }),
  ).toBeDisabled();
  await accessible(page);
  const blocked = await account.client.auth.resend({
    type: "signup",
    email: account.email,
  });
  expect(blocked.error?.status).toBe(429);
  // Removing a UX cookie must not bypass Supabase's authoritative delivery limit.
  await context.clearCookies({ name: "sc-confirmation-request" });
  await page.reload();
  await page.getByLabel("Email address", { exact: true }).fill(account.email);
  await page
    .getByRole("button", { name: "Resend confirmation email", exact: true })
    .click();
  await expect(message).toHaveText(text!);
  const fresh = await browser.newContext();
  const other = await fresh.newPage();
  await other.goto("http://127.0.0.1:3100/resend-confirmation");
  await other
    .getByLabel("Email address", { exact: true })
    .fill(`unknown-${randomUUID()}@example.invalid`);
  await other
    .getByRole("button", { name: "Resend confirmation email", exact: true })
    .click();
  await expect(
    other
      .locator(".auth-form [role=status]")
      .filter({ hasText: "If this address" }),
  ).toHaveText(text!);
  await fresh.close();
  // The newest real confirmation email can complete the signup after resending.
  await page.goto(
    tokenLink(await confirmationLink(account.email), "confirmation").href,
  );
  await page
    .getByRole("button", { name: "Confirm email and continue" })
    .click();
  await expect(page).toHaveURL("/onboarding?confirmed=1");
});

test("default PKCE password recovery updates the password and preserves company, invoices and follow-up history", async ({
  page,
}) => {
  const account = await registerAccount({ company: true });
  const c = await account.client
    .from("clients")
    .insert({ company_id: account.companyId, name: "Retained client" })
    .select("id")
    .single();
  expect(c.error?.code).toBeUndefined();
  const invoice = await account.client
    .from("invoices")
    .insert({
      company_id: account.companyId,
      client_id: c.data!.id,
      invoice_number: "RETAIN-1",
      status: "sent",
      currency: "GBP",
      total_amount_minor: 12345,
      issued_on: dayOffset(-7),
      due_on: dayOffset(-1),
    })
    .select("id")
    .single();
  expect(invoice.error?.code).toBeUndefined();
  const followup = await account.client
    .from("follow_up_history")
    .insert({
      company_id: account.companyId,
      invoice_id: invoice.data!.id,
      channel: "manual",
      outcome: "logged",
      note: "Retained follow-up",
    })
    .select("id")
    .single();
  expect(followup.error?.code).toBeUndefined();
  await page.goto("/login");
  await page
    .getByRole("link", { name: "Forgot password?", exact: true })
    .click();
  await accessible(page);
  await requestRecovery(page, account.email);
  await accessible(page);
  await expect(
    page.getByRole("button", { name: /Try again in/ }),
  ).toBeDisabled();
  await page.goto(await confirmationLink(account.email, "recovery"));
  await expect(page).toHaveURL("/reset-password");
  await accessible(page);
  const value = password();
  await enterPassword(page, value);
  await page
    .getByRole("button", { name: "Update password", exact: true })
    .click();
  await expect(page).toHaveURL("/?password_reset=1");
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Your password has been updated" }),
  ).toBeVisible();
  const old = await authClient().auth.signInWithPassword({
    email: account.email,
    password: account.password,
  });
  expect(old.error?.code).toBe("invalid_credentials");
  const check = authClient();
  const signedIn = await check.auth.signInWithPassword({
    email: account.email,
    password: value,
  });
  expect(signedIn.error?.code).toBeUndefined();
  expect(signedIn.data.user!.id).toBe(account.userId);
  for (const [table, id] of [
    ["companies", account.companyId],
    ["clients", c.data!.id],
    ["invoices", invoice.data!.id],
    ["follow_up_history", followup.data!.id],
  ]) {
    const row = await check.from(table).select("id").eq("id", id).single();
    expect(row.error?.code).toBeUndefined();
    expect(row.data!.id).toBe(id);
  }
  await page.goto("/invoices");
  await expect(
    page.getByRole("button", { name: "View RETAIN-1" }),
  ).toBeVisible();
  for (const path of ["/login", "/signup", "/onboarding"]) {
    await page.goto(path);
    await expect(page).toHaveURL("/");
  }
});

test("cross-device recovery validates passwords before using the link and blocks reuse", async ({
  page,
}) => {
  const account = await registerAccount({ company: true });
  const requested = await account.client.auth.resetPasswordForEmail(
    account.email,
    { redirectTo: "http://127.0.0.1:3100/auth/recovery" },
  );
  expect(requested.error?.code).toBeUndefined();
  const link = tokenLink(
    await confirmationLink(account.email, "recovery"),
    "recovery",
  );
  await page.goto(link.href);
  await expect(page).toHaveURL("/reset-password");
  expect((await page.content()).includes(link.token)).toBe(false);
  await accessible(page);
  await page.locator(".auth-form").evaluate((f: HTMLFormElement) => {
    f.noValidate = true;
  });
  await enterPassword(page, "short", "different");
  await page
    .getByRole("button", { name: "Update password", exact: true })
    .click();
  await expect(page.locator(".auth-form [role=alert]")).toContainText("at most 72 bytes");
  await expect(page.locator(".auth-form [role=alert]")).toBeFocused();
  await accessible(page);
  const value = password();
  await enterPassword(page, value);
  await page
    .getByRole("button", { name: "Update password", exact: true })
    .click();
  await expect(page).toHaveURL("/?password_reset=1");
  await page.goto(link.href);
  await enterPassword(page, password());
  await page
    .getByRole("button", { name: "Update password", exact: true })
    .click();
  await expect(page.locator(".auth-form [role=alert]")).toContainText(
    "already used",
  );
  await accessible(page);
});

test("expired and forged recovery links never authorize a change, even with a normal signed-in session", async ({
  page,
  context,
}) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(account.cookies());
  await page.goto("/reset-password");
  await expect(
    page.getByRole("button", { name: "Update password" }),
  ).toHaveCount(0);
  await accessible(page);
  const request = await account.client.auth.resetPasswordForEmail(
    account.email,
    { redirectTo: "http://127.0.0.1:3100/auth/recovery" },
  );
  expect(request.error?.code).toBeUndefined();
  const link = tokenLink(
    await confirmationLink(account.email, "recovery"),
    "recovery",
  );
  setSentAt(account.userId, "recovery", "expired");
  await page.goto(link.href);
  await enterPassword(page, password());
  await page
    .getByRole("button", { name: "Update password", exact: true })
    .click();
  await expect(page.locator(".auth-form [role=alert]")).toContainText(
    "expired",
  );
  await page.goto(
    "/auth/recovery?token_hash=" + "a".repeat(64) + "&type=recovery",
  );
  await enterPassword(page, password());
  await page
    .getByRole("button", { name: "Update password", exact: true })
    .click();
  await expect(page.locator(".auth-form [role=alert]")).toContainText(
    "invalid",
  );
  const login = await authClient().auth.signInWithPassword({
    email: account.email,
    password: account.password,
  });
  expect(login.error?.code).toBeUndefined();
  await page.goto(
    "/auth/recovery?token_hash=" + "b".repeat(64) + "&type=signup",
  );
  await expect(page).toHaveURL("/reset-password?link=invalid");
  await expect(
    page.getByRole("button", { name: "Update password" }),
  ).toHaveCount(0);
  await accessible(page);
});

test("a valid signup PKCE code cannot be relabelled as password recovery", async ({
  page,
}) => {
  const account = newCredentials();
  await page.goto("/signup");
  await page.getByLabel("Email address", { exact: true }).fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Check your email" }),
  ).toBeVisible();
  const signupLink = await confirmationLink(account.email);
  await page.goto(tokenLink(signupLink, "recovery").href);
  await enterPassword(page, password());
  await page
    .getByRole("button", { name: "Update password", exact: true })
    .click();
  await expect(page.locator(".auth-form [role=alert]")).toContainText(
    "invalid",
  );
  const verified = await page.request.get(signupLink, { maxRedirects: 0 });
  const location = verified.headers()["location"];
  if (!location) throw new Error("Local verification did not redirect.");
  const code = new URL(location).searchParams.get("code");
  if (!code) throw new Error("Local verification did not supply a code.");
  await page.goto("/auth/recovery?code=" + encodeURIComponent(code));
  await enterPassword(page, password());
  await page
    .getByRole("button", { name: "Update password", exact: true })
    .click();
  await expect(page.locator(".auth-form [role=alert]")).toContainText(
    "invalid",
  );
  const login = await authClient().auth.signInWithPassword(account);
  expect(login.error?.code).toBeUndefined();
});
