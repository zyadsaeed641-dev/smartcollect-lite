export type Invoice = {
  id: string;
  client: string;
  initials: string;
  project: string;
  amount: number;
  due: string;
  status: "Overdue" | "Due soon" | "Outstanding" | "Paid";
  tone: string;
};
export const invoices: Invoice[] = [
  {
    id: "INV-0248",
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
    client: "The Good Market",
    initials: "GM",
    project: "Autumn campaign",
    amount: 1650,
    due: "02 Nov 2026",
    status: "Paid",
    tone: "pink",
  },
];
export const money = (value: number) =>
  new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    maximumFractionDigits: 0,
  }).format(value);
export const total = (status: Invoice["status"]) =>
  invoices
    .filter((i) => i.status === status)
    .reduce((sum, i) => sum + i.amount, 0);
