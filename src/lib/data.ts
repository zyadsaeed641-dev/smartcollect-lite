export type Invoice = {
  id: string;
  clientId: string;
  client: string;
  initials: string;
  project: string;
  amount: number;
  due: string;
  paidOn?: string;
  status: "Overdue" | "Due soon" | "Outstanding" | "Paid";
  tone: string;
};
export const invoices: Invoice[] = [
  {
    id: "INV-0248",
    clientId: "client-north-co",
    client: "North & Co.",
    initials: "NC",
    project: "Website redesign",
    amount: 2400,
    due: "28 Oct 2026",
    status: "Overdue",
    tone: "peach",
  },
  {
    id: "INV-0247",
    clientId: "client-bloom-studio",
    client: "Bloom Studio",
    initials: "BS",
    project: "Monthly SEO retainer",
    amount: 850,
    due: "01 Nov 2026",
    status: "Overdue",
    tone: "purple",
  },
  {
    id: "INV-0246",
    clientId: "client-fable-coffee",
    client: "Fable Coffee",
    initials: "FC",
    project: "Brand & website",
    amount: 1800,
    due: "06 Nov 2026",
    status: "Due soon",
    tone: "yellow",
  },
  {
    id: "INV-0245",
    clientId: "client-olive-health",
    client: "Olive Health",
    initials: "OH",
    project: "Social media management",
    amount: 1200,
    due: "09 Nov 2026",
    status: "Due soon",
    tone: "green",
  },
  {
    id: "INV-0244",
    clientId: "client-form-architecture",
    client: "Form Architecture",
    initials: "FA",
    project: "Portfolio development",
    amount: 3200,
    due: "18 Nov 2026",
    status: "Outstanding",
    tone: "blue",
  },
  {
    id: "INV-0243",
    clientId: "client-good-market",
    client: "The Good Market",
    initials: "GM",
    project: "Autumn campaign",
    amount: 1650,
    due: "02 Nov 2026",
    status: "Paid",
    paidOn: "2026-11-02",
    tone: "pink",
  },
];
export const money = (value: number) =>
  new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    maximumFractionDigits: 0,
  }).format(value);
// Keep reports deterministic: this is a fictional workspace, not a live ledger.
export const reportingDate = "2026-11-03";
export const reportingMonth = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  timeZone: "UTC",
}).format(new Date(reportingDate));

export function invoiceSummary(
  items: readonly Invoice[],
  asOf = reportingDate,
) {
  const sum = (group: readonly Invoice[]) => ({
    count: group.length,
    amount: group.reduce((amount, invoice) => amount + invoice.amount, 0),
  });
  return {
    outstanding: sum(items.filter((i) => i.status !== "Paid")),
    overdue: sum(items.filter((i) => i.status === "Overdue")),
    dueSoon: sum(items.filter((i) => i.status === "Due soon")),
    paidThisMonth: sum(
      items.filter(
        (i) =>
          i.status === "Paid" &&
          i.paidOn?.slice(0, 7) === asOf.slice(0, 7) &&
          i.paidOn <= asOf,
      ),
    ),
  };
}

export const invoiceCount = (count: number) =>
  `${count} ${count === 1 ? "invoice" : "invoices"}`;

export type ClientSummary = {
  id: string;
  name: string;
  initials: string;
  tone: string;
  invoiceCount: number;
  outstandingBalance: number;
};

export function groupClients(items: readonly Invoice[]): ClientSummary[] {
  const clients = new Map<string, ClientSummary>();
  for (const invoice of items) {
    let client = clients.get(invoice.clientId);
    if (!client) {
      client = {
        id: invoice.clientId,
        name: invoice.client,
        initials: invoice.initials,
        tone: invoice.tone,
        invoiceCount: 0,
        outstandingBalance: 0,
      };
      clients.set(invoice.clientId, client);
    }
    client.invoiceCount += 1;
    if (invoice.status !== "Paid") client.outstandingBalance += invoice.amount;
  }
  return [...clients.values()];
}
