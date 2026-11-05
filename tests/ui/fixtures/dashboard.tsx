// Explicit synthetic invoice snapshots for the actual financial component.
// No Supabase/Auth connection or payment operation is simulated here.
import { createRoot } from "react-dom/client";
import { DashboardFinances } from "../../../src/components/dashboard-finances";
import { dashboardCurrencies } from "../../../src/lib/dashboard-currencies";
import type { Invoice } from "../../../src/lib/supabase/database";

const asOf = "2026-11-05";
const invoice = (overrides: Partial<Invoice> = {}): Invoice => ({
  id: crypto.randomUUID(), company_id: "fixture-company", client_id: "fixture-client",
  invoice_number: "FIXTURE", description: "Synthetic invoice", status: "sent", currency: "GBP",
  total_amount_minor: 10050, paid_amount_minor: 0, issued_on: "2026-10-01", due_on: "2026-11-01",
  paid_at: null, created_by: null, created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-01T00:00:00Z",
  creation_request_id: null, creation_request_fingerprint: null, ...overrides,
});
const paid = (overrides: Partial<Invoice> = {}) => invoice({ status: "paid", paid_amount_minor: 10050, paid_at: "2026-11-05T00:00:00Z", ...overrides });
const codes = ["GBP", "USD", "EUR", "JPY", "AUD", "BRL", "CAD", "CHF", "CNY", "DKK", "HKD", "INR", "KWD", "MXN", "NOK", "NZD", "SEK", "SGD", "AED", "ZAR"];
const scenarios: Record<string, Invoice[]> = {
  one: [invoice({ paid_amount_minor: 50 }), invoice({ total_amount_minor: 2000, due_on: "2026-11-10" }), paid()],
  many: codes.map((currency, index) => index < 3 ? invoice({ currency, total_amount_minor: 10050 + index * 100 }) : paid({ currency, paid_at: "2026-10-01T00:00:00Z" })),
  empty: [],
  historical: [paid({ currency: "EUR", paid_at: "2026-10-01T00:00:00Z" })],
  fallback: [invoice({ currency: "USD" }), paid({ currency: "EUR", paid_at: "2026-10-01T00:00:00Z" })],
  refresh: [invoice({ currency: "EUR" }), invoice({ currency: "USD" })],
  large: [invoice({ total_amount_minor: Number.MAX_SAFE_INTEGER }), invoice({ total_amount_minor: Number.MAX_SAFE_INTEGER }), paid({ currency: "JPY", total_amount_minor: 123, paid_amount_minor: 123 }), invoice({ currency: "KWD", total_amount_minor: 10005 })],
};
type Snapshot = { invoices: Invoice[]; defaultCurrency: string; companyId: string; userId: string };
const scenario = new URLSearchParams(location.search).get("scenario") ?? "one";
let snapshot: Snapshot = { invoices: scenarios[scenario] ?? scenarios.one, defaultCurrency: "GBP", companyId: "fixture-company", userId: "fixture-user" };
declare global {
  interface Window {
    dashboardUiFixture: { replace: (patch: Partial<Snapshot>) => void; invoices: () => Invoice[] };
  }
}
const root = createRoot(document.getElementById("root")!);
function render() {
  root.render(
    <main style={{ maxWidth: 1200, margin: "0 auto", padding: 20 }}>
      <div className="page-heading"><div><div className="eyebrow">A LITTLE CLARITY FOR YOUR DAY</div><h1>Your cash flow, in focus<span>.</span></h1><p>Your company’s balances, recent invoices, and next follow-ups.</p></div></div>
      <DashboardFinances key={`${snapshot.userId}:${snapshot.companyId}`} rows={dashboardCurrencies(snapshot.invoices, asOf, snapshot.defaultCurrency)} defaultCurrency={snapshot.defaultCurrency} companyId={snapshot.companyId} userId={snapshot.userId} asOf={asOf} />
      <a className="text-link" href="/dashboard-away">Leave dashboard fixture</a>
    </main>,
  );
}
window.dashboardUiFixture = {
  replace(patch) { snapshot = { ...snapshot, ...patch }; render(); },
  invoices: () => snapshot.invoices,
};
render();
