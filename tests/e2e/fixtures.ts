import { test as base } from "@playwright/test";
import { registerAccount } from "./auth-helpers";
type Account = Awaited<ReturnType<typeof registerAccount>>;
export const test = base.extend<Record<never, never>, { account: Account }>({
  account: [
    async ({}, provide) => {
      await provide(await registerAccount({ company: true }));
    },
    { scope: "worker" },
  ],
  storageState: async ({ account }, provide) => {
    await provide({ cookies: account.cookies(), origins: [] });
  },
});
export { expect } from "@playwright/test";
