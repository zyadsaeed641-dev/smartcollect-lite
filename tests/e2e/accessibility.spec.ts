import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  expect(violations).toEqual([]);
}

test("Dashboard is accessible and shows derived invoice totals", async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Your cash flow, in focus",
  );
  const summary = page.getByRole("region", { name: "Invoice summary GBP" });
  await expect(summary).toContainText("£9,450");
  await expect(summary).toContainText("Across 5 unpaid invoices");
  await expect(summary).toContainText("£3,250");
  await expect(summary).toContainText(
    `1 invoice paid in ${new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(new Date())}`,
  );
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to main content" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await expectAccessible(page);
  const star = await page.locator(".decorative-star").boundingBox();
  for (const text of await page
    .locator(".balance-card h2, .balance-card p, .balance-card a")
    .all()) {
    const box = await text.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const rect = range.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    });
    // Decorative artwork must never obscure copy at any tested width.
    expect(
      star!.x >= box!.x + box!.width ||
        star!.x + star!.width <= box!.x ||
        star!.y >= box!.y + box!.height ||
        star!.y + star!.height <= box!.y,
    ).toBe(true);
  }
  await page.getByRole("heading", { level: 1 }).click();
  await page.screenshot({
    path: testInfo.outputPath("dashboard.png"),
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test("empty invoice search results are accessible and announced", async ({
  page,
}) => {
  await page.goto("/invoices");
  await page
    .getByRole("textbox", { name: "Search invoices" })
    .fill("no-such-client");
  await expect(
    page.getByRole("heading", { name: "No invoices found" }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Showing 0 of 6 invoices");
  await expect(page.getByRole("table")).toHaveCount(0);
  await expectAccessible(page);
  await page.getByRole("textbox", { name: "Search invoices" }).clear();
  await page
    .getByRole("combobox", { name: "Filter invoice status" })
    .selectOption("Paid");
  await expect(page.getByRole("rowheader")).toHaveCount(1);
  await expect(page.getByRole("rowheader")).toContainText("The Good Market");
});

test("invoice dialog is accessible, traps both Tab directions and restores focus", async ({
  page,
}) => {
  await page.goto("/invoices");
  for (const id of ["INV-0248", "INV-0243"]) {
    const opener = page.getByRole("button", { name: `View ${id}` });
    await opener.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Invoice details" });
    const close = dialog.getByRole("button", { name: "Close", exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(id);
    await expect(close).toBeFocused();
    const targets = dialog.locator(
      "input:not(:disabled), button:not(:disabled), a[href]",
    );
    for (const direction of ["Tab", "Shift+Tab"]) {
      await close.focus();
      for (let step = 0; step < (await targets.count()); step++) {
        await page.keyboard.press(direction);
        const index =
          direction === "Tab"
            ? step
            : ((await targets.count()) - 2 - step + (await targets.count())) %
              (await targets.count());
        await expect(targets.nth(index)).toBeFocused();
      }
      await expect(close).toBeFocused();
    }
    await expectAccessible(page);
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(opener).toBeFocused();
    await page.keyboard.press("Enter");
    await close.click();
    await expect(dialog).not.toBeVisible();
    await expect(opener).toBeFocused();
  }
});

test("invoice table keeps amount and status visible on phones with row headers", async ({
  page,
}, testInfo) => {
  await page.goto("/invoices");
  await expect(page.getByRole("rowheader")).toHaveCount(6);
  for (const header of await page.getByRole("rowheader").all()) {
    await expect(header).toHaveAttribute("scope", "row");
  }
  const width = page.viewportSize()!.width;
  if (width <= 650) {
    await expect(
      page.getByRole("columnheader", { name: "Description", exact: true }),
    ).toHaveCount(0);
    for (const cell of await page
      .locator("td.amount, td.status-cell, thead .amount, thead .status-cell")
      .all()) {
      await expect(cell).toBeVisible();
      const bounds = await cell.boundingBox();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
      expect(
        await cell.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
    }
  } else {
    await expect(
      page.getByRole("columnheader", { name: "Description", exact: true }),
    ).toBeVisible();
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("invoices.png"),
    fullPage: true,
  });
});

for (const [path, title] of [
  ["/", "Dashboard — Invoice and cash flow overview"],
  ["/invoices", "Invoices — Search and payment status"],
  ["/follow-ups", "Follow-ups — Overdue invoice reminders"],
  ["/clients", "Clients — Invoice counts and balances"],
  ["/settings", "Settings — Studio workspace preferences"],
]) {
  test(`${path} has descriptive metadata and fits the viewport`, async ({
    page,
  }) => {
    await page.goto(path);
    await expect(page).toHaveTitle(`${title} | SmartCollect Lite`);
    await expect(
      page
        .getByRole("navigation", { name: "Main navigation" })
        .locator('[aria-current="page"]'),
    ).toHaveCount(1);
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute(
      "href",
      /\/icon.svg/,
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const tinyText = await page
      .locator("body *")
      .evaluateAll((elements) =>
        elements
          .filter(
            (el) =>
              el.getClientRects().length &&
              [...el.childNodes].some(
                (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
              ) &&
              getComputedStyle(el).visibility !== "hidden" &&
              parseFloat(getComputedStyle(el).fontSize) < 12,
          )
          .map((el) => el.outerHTML),
      );
    expect(tinyText).toEqual([]);
    await expectAccessible(page);
  });
}

test("Clients show invoice counts and outstanding balances including paid-only clients", async ({
  page,
}) => {
  await page.goto("/clients");
  const cards = page.locator(".client-card");
  await expect(cards).toHaveCount(6);
  const north = cards.filter({
    has: page.getByRole("heading", { name: "North & Co.", exact: true }),
  });
  await expect(north).toContainText("1 invoice");
  await expect(north).toContainText("£2,400");
  const paid = cards.filter({
    has: page.getByRole("heading", { name: "The Good Market", exact: true }),
  });
  await expect(paid).toContainText("£0");
  await expect(paid).toContainText("Outstanding balance");
});

test("branded not-found page provides a route back to the dashboard", async ({
  page,
}) => {
  for (const path of ["/missing-section", "/not/a/real/page"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle("Page not found | SmartCollect Lite");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "A little off the page",
    );
    await expectAccessible(page);
  }
  await page.getByRole("link", { name: "Back to dashboard" }).click();
  await expect(page).toHaveURL("/");
});
