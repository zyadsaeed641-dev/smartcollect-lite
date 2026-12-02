import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";
import {
  alterSession,
  confirmationLink,
  localSettings,
  newCredentials,
  registerAccount,
} from "./auth-helpers";

async function accessible(page: Page) {
  await expect(page.locator(".auth-panel h1")).toBeVisible();
  // Auth responses can stream metadata after form feedback appears. Require
  // the completed form and branded document title before the full axe scan.
  if (await page.locator(".auth-form").count())
    await expect(page.locator(".auth-form")).toHaveAttribute("aria-busy", "false");
  await expect(page).toHaveTitle(/SmartCollect Lite/);
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(result.violations).toEqual([]);
}
async function signIn(
  page: Page,
  account: { email: string; password: string },
  path = "/login",
) {
  await page.goto(path);
  await page.getByLabel("Email address", { exact: true }).fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}


test("password visibility is keyboard accessible on small screens and preserves the entered value", async ({
  page,
}) => {
  const secret = "long-secret-without-a-space-123";
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/signup");
    await expect(
      page.getByText("Create account → Confirm email → Set up company"),
    ).toBeVisible();
    const field = page.getByLabel("Password", { exact: true });
    await field.fill(secret);
    await expect(field).toHaveAttribute("type", "password");
    const show = page.getByRole("button", { name: "Show password" });
    await show.focus();
    await page.keyboard.press("Enter");
    await expect(field).toHaveAttribute("type", "text");
    await expect(field).toHaveValue(secret);
    const hide = page.getByRole("button", { name: "Hide password" });
    await expect(hide).toHaveAttribute("aria-pressed", "true");
    await hide.click();
    await expect(field).toHaveAttribute("type", "password");
    await expect(field).toHaveValue(secret);
    await accessible(page);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
  }
  await page.goto("/login");
  const existingPassword = page.getByLabel("Password", { exact: true });
  await existingPassword.fill(secret);
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(existingPassword).toHaveAttribute("type", "text");
  await expect(existingPassword).toHaveValue(secret);
  await accessible(page);
});

test("unauthenticated requests cannot render application or onboarding data", async ({
  page,
}) => {
  for (const path of [
    "/",
    "/invoices",
    "/follow-ups",
    "/clients",
    "/settings",
    "/onboarding",
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL("/login");
    await expect(
      page.getByRole("navigation", { name: "Main navigation" }),
    ).toHaveCount(0);
    await expect(page.getByText("£9,450", { exact: true })).toHaveCount(0);
  }
  await accessible(page);
});

test("signup confirms by explicit POST and creates only the current user's company", async ({
  page,
}, info) => {
  const account = newCredentials();
  await page.goto("/signup");
  await expect(page.getByLabel("Email address", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("signup.png"), fullPage: true });
  await accessible(page);
  await page.getByLabel("Email address", { exact: true }).fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Check your email" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Create account", exact: true }),
  ).toBeDisabled();
  await accessible(page);
  const emailLink = new URL(await confirmationLink(account.email));
  const token =
    emailLink.searchParams.get("token_hash") ??
    emailLink.searchParams.get("token");
  await page.goto(`/auth/confirm?token_hash=${token}&type=signup`);
  await expect(
    page.getByRole("button", { name: "Confirm email and continue" }),
  ).toBeVisible();
  expect(
    (await page.context().cookies()).filter((c) =>
      /-auth-token(?:\.\d+)?$/.test(c.name),
    ).length,
  ).toBe(0);
  await accessible(page);
  await page
    .getByRole("button", { name: "Confirm email and continue" })
    .click();
  await expect(page).toHaveURL("/onboarding?confirmed=1");
  await expect(page.getByLabel("Company name", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("onboarding.png"), fullPage: true });
  await accessible(page);
  await page.getByLabel("Company name", { exact: true }).fill("My new studio");
  await page.locator(".auth-form").evaluate((form) => {
    for (const name of ["company_id", "user_id", "owner_user_id"]) {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      input.value = "00000000-0000-4000-8000-000000000099";
      form.append(input);
    }
  });
  await page
    .getByRole("button", { name: "Create company", exact: true })
    .click();
  await expect(page).toHaveURL("/?welcome=1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Your cash flow",
  );
  const settings = localSettings();
  const check = createClient(settings.url, settings.key, {
    auth: { persistSession: false },
  });
  const { data: auth, error } = await check.auth.signInWithPassword(account);
  expect(error?.code).toBeUndefined();
  const membership = await check
    .from("company_memberships")
    .select("company_id")
    .eq("user_id", auth.user!.id)
    .single();
  expect(membership.error?.code).toBeUndefined();
  const company = await check
    .from("companies")
    .select("name,owner_user_id")
    .eq("id", membership.data!.company_id)
    .single();
  expect(company.data).toEqual({
    name: "My new studio",
    owner_user_id: auth.user!.id,
  });
});

test("invalid login has accessible feedback and a pending state", async ({
  page,
}) => {
  await page.goto("/login");
  await page.route("**/login", async (route) => {
    if (route.request().method() === "POST")
      await new Promise((r) => setTimeout(r, 600));
    await route.continue();
  });
  await page
    .getByLabel("Email address", { exact: true })
    .fill(newCredentials().email);
  await page
    .getByLabel("Password", { exact: true })
    .fill(newCredentials().password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Please wait…" }),
  ).toBeDisabled();
  await expect(page.locator(".auth-panel [role=alert]")).toContainText(
    "We couldn’t sign you in",
  );
  await expect(page.locator(".auth-panel [role=alert]")).toBeFocused();
  await accessible(page);
});

test("confirmed user with no membership is directed to onboarding", async ({
  page,
}) => {
  const account = await registerAccount();
  await signIn(page, account);
  await expect(page).toHaveURL("/onboarding");
  await expect(
    page.getByText("You don’t belong to a company yet.", { exact: false }),
  ).toBeVisible();
  await page.goto("/invoices");
  await expect(page).toHaveURL("/onboarding");
});

test("member login ignores external redirects and logout clears access", async ({
  page,
}) => {
  const account = await registerAccount({ company: true });
  await signIn(page, account, "/login?next=https://evil.example.invalid");
  await expect(page).toHaveURL("/");
  await page.goto("/onboarding");
  await expect(page).toHaveURL("/");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL("/login?signed_out=1");
  await expect(
    page.getByRole("status").filter({ hasText: "You’re signed out." }),
  ).toBeVisible();
  await page.goto("/invoices");
  await expect(page).toHaveURL("/login");
});

test("forged session user data grants no access", async ({ page, context }) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(
    alterSession(account.cookies(), {
      access_token: "invalid-token",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: "forged-owner" },
    }),
  );
  await page.goto("/");
  await expect(page).toHaveURL("/login");
  await expect(page.getByText("£9,450", { exact: true })).toHaveCount(0);
});

test("expired sessions refresh cookies and remain private", async ({
  page,
  context,
}) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(alterSession(account.cookies(), { expires_at: 1 }));
  const response = await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Your cash flow",
  );
  expect(Boolean(await response?.headerValue("set-cookie"))).toBe(true);
  expect(await response?.headerValue("cache-control")).toContain("no-store");
  await page.reload();
  await expect(page).toHaveURL("/");
});

test("invalid refresh tokens return to login without rendering workspace data", async ({
  page,
  context,
}) => {
  const account = await registerAccount({ company: true });
  await context.addCookies(
    alterSession(account.cookies(), {
      expires_at: 1,
      refresh_token: "invalid-refresh-token",
    }),
  );
  await page.goto("/");
  await expect(page).toHaveURL("/login");
  await expect(page.getByText("£9,450", { exact: true })).toHaveCount(0);
});

test("revoked members lose workspace access with an otherwise valid session", async ({
  page,
  context,
}) => {
  const owner = await registerAccount({ company: true, name: "Owner studio" });
  const member = await registerAccount();
  const admit = await owner.client.rpc("add_company_member", {
    p_company_id: owner.companyId,
    p_user_id: member.userId,
  });
  expect(admit.error?.code).toBeUndefined();
  await context.addCookies(member.cookies());
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Your cash flow",
  );
  const remove = await owner.client.rpc("remove_company_member", {
    p_company_id: owner.companyId,
    p_user_id: member.userId,
  });
  expect(remove.error?.code).toBeUndefined();
  await page.reload();
  await expect(page).toHaveURL("/onboarding");
});

test("replayed or invalid confirmation links show accessible errors", async ({
  page,
}) => {
  await page.goto("/auth/confirm");
  await expect(page.locator(".auth-panel [role=alert]")).toContainText(
    "invalid",
  );
  await accessible(page);
  await page.goto(
    `/auth/confirm?token_hash=${"a".repeat(64)}&type=email&next=https://evil.example.invalid`,
  );
  await page
    .getByRole("button", { name: "Confirm email and continue" })
    .click();
  await expect(page.locator(".auth-panel [role=alert]")).toContainText(
    "expired, or already used",
  );
  await accessible(page);
});

test("default confirmation emails support the PKCE code exchange", async ({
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
  await page.goto(await confirmationLink(account.email));
  await page
    .getByRole("button", { name: "Confirm email and continue" })
    .click();
  await expect(page).toHaveURL("/onboarding?confirmed=1");
});

test("company selector parameters cannot expose another tenant", async ({
  page,
  context,
}) => {
  const first = await registerAccount({
    company: true,
    name: "First tenant studio",
  });
  const second = await registerAccount({
    company: true,
    name: "Second tenant studio",
  });
  await context.addCookies(first.cookies());
  await page.goto(`/?company_id=${second.companyId}&user_id=${second.userId}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Your cash flow",
  );
  await expect(page.locator(".workspace strong")).toHaveText(
    "First tenant studio",
  );
  await expect(
    page.getByText("Second tenant studio", { exact: true }),
  ).toHaveCount(0);
  const forbidden = await first.client
    .from("companies")
    .select("id")
    .eq("id", second.companyId);
  expect(forbidden.error?.code).toBeUndefined();
  expect(forbidden.data).toEqual([]);
});
