import { collectionQuestions, type CollectionQuestion } from "./collection.ts";
import { chatJson, type ProviderConfig } from "./reminders/chat.ts";

const normalize = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[’‘]/g, "'").trim();
const vocabulary = {
  today: /\b(today|contact|prioriti\w*|next steps?|what (?:should|can) (?:i|we) do)\b/,
  overdue: /\b(overdue|late)\b/,
  balances: /\b(balance\w*|outstanding|owed|receive|unpaid)\b/,
  clients: /\b(client\w*|customer\w*|largest|biggest)\b/,
  week: /\b(week|upcoming|expected)\b/,
  summary: /\b(summary|summari\w*|overview|(?:what(?:'s| is) )new|situation|how (?:are|is) (?:we|collections) doing)\b/,
  draft: /\b(reminder\w*|draft)\b/,
} satisfies Record<CollectionQuestion, RegExp>;

export function assistantGreeting(text: string): string | null {
  return /^(?:(?:hi|hello|hey)(?: copilot)?|good (?:morning|afternoon|evening)|how are you(?: doing)?|how(?:'s| is) it going|thanks|thank you)[!.?,\s]*$/.test(normalize(text))
    ? "I’m here and ready to help with collections. Ask ‘What should we do today?’ to see where to start."
    : null;
}

export function questionSignals(text: string): CollectionQuestion[] {
  const normalized = normalize(text);
  if (/^(?:what(?:'s| is) (?:the |our )?(?:situation|status)(?: today)?|what(?:'s| is) new(?: today)?)[.!?\s]*$/.test(normalized)) return ["summary"];
  if (/^(?:what (?:should|can) (?:i|we) do(?: today)?|what(?:'s| is) (?:the )?(?:next step|priority)(?: today)?)[.!?\s]*$/.test(normalized)) return ["today"];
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
