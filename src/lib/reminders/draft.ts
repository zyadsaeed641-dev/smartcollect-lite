import type { Invoice } from "../supabase/database";
import { daysFromDue, type ReminderTone } from "../follow-ups.ts";
import { outstandingMinor, moneyMinor } from "../ledger.ts";

export type Language = "English" | "Arabic" | "Malay";
export type Length = "Short" | "Detailed";
export type Approach = "timing" | "assistance" | "confirmation";
const copy = {
  English: {
    subject: "Payment reminder", hello: "Hello", facts: ["Invoice", "Balance due", "Due date", "Days overdue"],
    prior: "Previous reminder", requests: ["Could you share an expected payment date?", "Please confirm when payment is expected.", "Please arrange payment and confirm the date."],
    assistance: "Please let us know if you need any invoice details.", confirmation: "If payment is already on its way, please let us know.", sign: "Thank you",
  },
  Arabic: {
    subject: "تذكير بالدفع", hello: "مرحبًا", facts: ["الفاتورة", "الرصيد المستحق", "تاريخ الاستحقاق", "أيام التأخير"],
    prior: "التذكير السابق", requests: ["هل يمكنكم إخبارنا بالموعد المتوقع للدفع؟", "يرجى تأكيد الموعد المتوقع للدفع.", "يرجى ترتيب سداد المبلغ وتأكيد موعد الدفع."],
    assistance: "يسعدنا تزويدكم بأي تفاصيل تحتاجون إليها عن الفاتورة.", confirmation: "إذا بدأتم إجراءات الدفع، فيرجى إبلاغنا.", sign: "شكرًا لكم",
  },
  Malay: {
    subject: "Peringatan bayaran", hello: "Salam", facts: ["Invois", "Baki tertunggak", "Tarikh akhir bayaran", "Hari tertunggak"],
    prior: "Peringatan terdahulu", requests: ["Bolehkah anda maklumkan bila bayaran dijangka dibuat?", "Sila sahkan tarikh bayaran yang dijangkakan.", "Sila aturkan bayaran dan sahkan tarikhnya."],
    assistance: "Sila maklumkan jika anda memerlukan butiran invois.", confirmation: "Jika bayaran sudah dibuat, sila maklumkan kepada kami.", sign: "Terima kasih",
  },
};
export function compose(invoice: Invoice, client: string, today: string, previous: string | undefined,
  tone: ReminderTone, language: Language, length: Length, approach: Approach) {
  const words = copy[language];
  const days = daysFromDue(invoice.due_on, today);
  const amounts = [invoice.invoice_number, moneyMinor(outstandingMinor(invoice), invoice.currency) + " " + invoice.currency, invoice.due_on, String(days)];
  const facts = words.facts.map((label, i) => label + ": " + amounts[i]).join(length === "Short" ? " · " : "\n");
  const request = words.requests[tone === "Friendly" ? 0 : tone === "Professional" ? 1 : 2];
  const extra = approach === "assistance" ? words.assistance : approach === "confirmation" ? words.confirmation : "";
  return { subject: words.subject + " — " + invoice.invoice_number,
    body: [words.hello + " " + client + ",", facts, previous && words.prior + ": " + previous.slice(0, 10),
      request, extra, length === "Detailed" && words.sign].filter(Boolean).join("\n\n") };
}
