import { expect } from "@playwright/test";
import { registerAccount } from "./auth-helpers";
export const dayOffset = (n: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export async function seedLedger(
  account: Awaited<ReturnType<typeof registerAccount>>,
) {
  const names = [
    "North & Co.",
    "Bloom Studio",
    "Fable Coffee",
    "Olive Health",
    "Form Architecture",
    "The Good Market",
  ];
  for (const [index, name] of names.entries()) {
    const client = await account.client
      .from("clients")
      .insert({ company_id: account.companyId, name })
      .select("id")
      .single();
    expect(client.error?.code).toBeUndefined();
    const result = await account.client
      .from("invoices")
      .insert({
        company_id: account.companyId,
        client_id: client.data!.id,
        invoice_number: `INV-0${248 - index}`,
        description: [
          "Website redesign",
          "Monthly SEO retainer",
          "Brand & website",
          "Social media management",
          "Portfolio development",
          "Autumn campaign",
        ][index],
        currency: "GBP",
        total_amount_minor: [240000, 85000, 180000, 120000, 320000, 165000][
          index
        ],
        paid_amount_minor: index === 5 ? 165000 : 0,
        paid_at: index === 5 ? new Date().toISOString() : null,
        status: index === 5 ? "paid" : "sent",
        issued_on: dayOffset(-30),
        due_on: dayOffset([-7, -1, 3, 6, 14, -2][index]),
      });
    expect(result.error?.code).toBeUndefined();
  }
}
