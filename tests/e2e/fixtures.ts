import { test as base } from "@playwright/test";
import { seedLedger } from "./ledger-helpers";
import { registerAccount } from "./auth-helpers";
type Account = Awaited<ReturnType<typeof registerAccount>>;
export const test = base.extend<Record<never, never>, { account: Account }>({
  account: [
    async ({}, provide) => {
      const account = await registerAccount({ company: true });
      await seedLedger(account);
      await provide(account);
    },
    { scope: "worker" },
  ],
  storageState: async ({ account }, provide) => {
    await provide({ cookies: account.cookies(), origins: [] });
  },
});
export { expect } from "@playwright/test";
