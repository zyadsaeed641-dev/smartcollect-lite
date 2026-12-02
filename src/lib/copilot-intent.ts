import { collectionQuestions, type CollectionQuestion } from "./collection.ts";
import { chatJson, type ProviderConfig } from "./reminders/chat.ts";

const vocabulary = {
  today: /\b(today|contact|prioriti\w*|hari ini|hubungi|keutamaan)\b|اليوم|أتواصل|اتصل|أولوي/,
  overdue: /\b(overdue|late|tertunggak|lewat)\b|متأخر|المتأخرة/,
  balances: /\b(balance\w*|outstanding|owed|receive|unpaid|baki|belum bayar|berapa)\b|الرصيد|مستحق|كم|مدفوع/,
  clients: /\b(client\w*|customer\w*|largest|biggest|pelanggan|terbesar)\b|عملاء|العملاء|أكبر/,
  week: /\b(week|upcoming|expected|minggu|dijangka)\b|الأسبوع|اسبوع|القادم|متوقع/,
  summary: /\b(summary|summari\w*|overview|ringkasan|ringkaskan)\b|لخص|ملخص|نظرة/,
  draft: /\b(reminder\w*|draft|write|peringatan|draf|tulis)\b|تذكير|مسودة|اكتب/,
} satisfies Record<CollectionQuestion, RegExp>;

export function questionSignals(text: string): CollectionQuestion[] {
  const normalized = text.normalize("NFKC").toLowerCase().replace(/[\u064b-\u065f]/g, "");
  return (Object.keys(vocabulary) as CollectionQuestion[]).filter(key => vocabulary[key].test(normalized));
}

export async function interpretQuestion(question: string, config: ProviderConfig, reserve: () => Promise<boolean>, transport: typeof fetch = fetch) {
  if (question.length > 300) return null;
  const signals = questionSignals(question);
  // Send only application-defined labels. User text and workspace data stay local.
  if (!signals.length) return null;
  // A provider can only return one of these labels; a single candidate needs no inference.
  if (signals.length === 1) return { intent: signals[0], source: "Local interpretation" as const };
  const response = await chatJson(config, 'Select one collection screen from the supplied signals. draft means write a reminder, week means payments expected this week, clients ranks client balances, balances totals by currency, overdue lists late invoices, today prioritizes contact, summary gives an overview. Return JSON with only the key intent and a value from the signals.',
    JSON.stringify({ signals }), reserve, transport);
  if ("value" in response && response.value && typeof response.value === "object" &&
      Object.keys(response.value).length === 1 && "intent" in response.value &&
      typeof response.value.intent === "string" && Object.hasOwn(collectionQuestions, response.value.intent) &&
      signals.includes(response.value.intent as CollectionQuestion))
    return { intent: response.value.intent as CollectionQuestion, source: "AI-assisted" as const };

  const order: CollectionQuestion[] = ["draft", "week", "clients", "overdue", "today", "balances", "summary"];
  return { intent: order.find(intent => signals.includes(intent))!, source: "Local interpretation" as const };
}
