import type { Invoice } from "../supabase/database";
import { daysFromDue, type ReminderTone } from "../follow-ups.ts";
import { outstandingMinor, moneyMinor } from "../ledger.ts";

export type Language = "English" | "Arabic" | "Malay";
export type Length = "Short" | "Detailed";
export const paragraphs = [
  "greeting",
  "balance",
  "history",
  "request",
  "assistance",
  "confirmation",
  "thanks",
] as const;
export type Paragraph = (typeof paragraphs)[number];
export type Brief = {
  tone: ReminderTone;
  language: Language;
  length: Length;
  daysOverdue: number;
  previousReminder: boolean;
};
export function templatePlan(brief: Brief): Paragraph[] {
  return [
    "greeting",
    "balance",
    ...(brief.previousReminder ? ["history" as const] : []),
    "request",
    ...(brief.length === "Detailed" ? (["assistance", "thanks"] as const) : []),
  ];
}
export function validPlan(value: unknown, brief: Brief): value is Paragraph[] {
  if (
    !Array.isArray(value) ||
    value.length > paragraphs.length ||
    new Set(value).size !== value.length
  )
    return false;
  return (
    value.every((part) => paragraphs.includes(part)) &&
    value[0] === "greeting" &&
    value.includes("balance") &&
    value.includes("request") &&
    value.includes("history") === brief.previousReminder &&
    (brief.length === "Detailed" ||
      value.length <= (brief.previousReminder ? 5 : 4))
  );
}
const copy = {
  English: {
    subject: "Payment reminder",
    hello: "Hello",
    facts: ["Invoice", "Balance due", "Due date", "Days overdue"],
    prior: "Previous reminder",
    requests: [
      "Could you let us know when you expect to make payment?",
      "Please reply with the date we can expect payment, or let us know if anything is holding it up.",
      "Please arrange payment of the outstanding balance and let us know when we can expect it.",
    ],
    assistance: "If you’ve already paid or need a copy of the invoice, please let us know.",
    confirmation: "If payment is already on its way, please let us know so we can update our records.",
    sign: "Thank you.",
  },
  Arabic: {
    subject: "تذكير بالدفع",
    hello: "مرحبًا",
    facts: ["الفاتورة", "الرصيد المستحق", "تاريخ الاستحقاق", "أيام التأخير"],
    prior: "التذكير السابق",
    requests: [
      "هل يمكنكم إخبارنا بالموعد المتوقع للدفع؟",
      "يرجى تأكيد الموعد المتوقع للدفع.",
      "يرجى ترتيب سداد المبلغ وتأكيد موعد الدفع.",
    ],
    assistance: "يسعدنا تزويدكم بأي تفاصيل تحتاجون إليها عن الفاتورة.",
    confirmation: "إذا بدأتم إجراءات الدفع، فيرجى إبلاغنا.",
    sign: "شكرًا لكم",
  },
  Malay: {
    subject: "Peringatan bayaran",
    hello: "Salam",
    facts: [
      "Invois",
      "Baki tertunggak",
      "Tarikh akhir bayaran",
      "Hari tertunggak",
    ],
    prior: "Peringatan terdahulu",
    requests: [
      "Bolehkah anda maklumkan bila bayaran dijangka dibuat?",
      "Sila sahkan tarikh bayaran yang dijangkakan.",
      "Sila aturkan bayaran dan sahkan tarikhnya.",
    ],
    assistance: "Sila maklumkan jika anda memerlukan butiran invois.",
    confirmation: "Jika bayaran sudah dibuat, sila maklumkan kepada kami.",
    sign: "Terima kasih",
  },
};
export function compose(
  invoice: Invoice,
  client: string,
  today: string,
  previous: string | undefined,
  tone: ReminderTone,
  language: Language,
  length: Length,
  plan: Paragraph[],
) {
  const words = copy[language];
  const days = daysFromDue(invoice.due_on, today);
  const amounts = [
    invoice.invoice_number,
    moneyMinor(outstandingMinor(invoice), invoice.currency) +
      " " +
      invoice.currency,
    invoice.due_on,
    String(days),
  ];
  const facts = language === "English"
    ? `The remaining balance on invoice ${amounts[0]} is ${amounts[1]}. Payment was due on ${amounts[2]}${length === "Detailed" && days > 0 ? ` (${days} ${days === 1 ? "day" : "days"} overdue)` : ""}.`
    : words.facts.map((label, i) => label + ": " + amounts[i]).join(length === "Short" ? " · " : "\n");
  const request =
    words.requests[tone === "Friendly" ? 0 : tone === "Professional" ? 1 : 2];
  const text: Record<Paragraph, string> = {
    greeting: words.hello + " " + client + ",",
    balance: facts,
    history: language === "English" && previous ? "This follows our reminder on " + previous.slice(0, 10) + "." : words.prior + ": " + (previous?.slice(0, 10) ?? ""),
    request,
    assistance: words.assistance,
    confirmation: words.confirmation,
    thanks: words.sign,
  };
  return {
    subject: words.subject + " — " + invoice.invoice_number,
    body: plan.map((part) => text[part]).join("\n\n"),
  };
}
