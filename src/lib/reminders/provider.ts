// Only a bounded, non-identifying brief leaves the server. Free-form model
// text never reaches a customer or becomes an instruction for another tool.
import type { Approach, Language, Length } from "./draft";
import type { ReminderTone } from "../follow-ups";
export type Brief = { tone: ReminderTone; language: Language; length: Length; daysOverdue: number; previousReminder: boolean };
export async function suggestApproach(brief: Brief, reserve: () => Promise<boolean>, config: {
  endpoint?: string; model?: string; key?: string;
}, transport: typeof fetch = fetch): Promise<{ approach: Approach; source: "AI-assisted" | "Template"; reason?: string }> {
  const fallback = (reason: string) => ({ approach: "timing" as const, source: "Template" as const, reason });
  if (!config.endpoint || !config.model || !config.key) return fallback("AI is not configured.");
  try {
    const url = new URL(config.endpoint);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return fallback("Check the provider configuration.");
    if (!await reserve()) return fallback("AI allowance unavailable.");
    const response = await transport(url, {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(6000),
      headers: { Authorization: "Bearer " + config.key, "Content-Type": "application/json" },
      body: JSON.stringify({ model: config.model, max_tokens: 32, messages: [
        { role: "system", content: 'Choose the most suitable payment reminder approach for this brief. timing asks for a date, assistance offers invoice details, confirmation asks about payment already in progress. Return only JSON {"approach":"timing"|"assistance"|"confirmation"}.' },
        { role: "user", content: JSON.stringify(brief) },
      ] }),
    });
    if (response.ok) {
      const payload = await response.json();
      const selection = JSON.parse(payload.choices[0].message.content);
      if (Object.keys(selection).length === 1 && ["timing", "assistance", "confirmation"].includes(selection.approach))
        return { approach: selection.approach, source: "AI-assisted" };
    }
  } catch { /* Timeout, quota service errors and malformed output use the local draft. */ }
  return fallback("AI did not return a usable response.");
}
