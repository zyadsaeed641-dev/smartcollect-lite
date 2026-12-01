// Only a bounded, non-identifying brief leaves the server. Free-form model
// text never reaches a customer or becomes an instruction for another tool.
import {
  templatePlan,
  validPlan,
  type Brief,
  type Paragraph,
} from "./draft.ts";
export async function generatePlan(
  brief: Brief,
  reserve: () => Promise<boolean>,
  config: {
    endpoint?: string;
    model?: string;
    key?: string;
  },
  transport: typeof fetch = fetch,
): Promise<{
  plan: Paragraph[];
  source: "AI-assisted" | "Template";
  reason?: string;
}> {
  const fallback = (reason: string) => ({
    plan: templatePlan(brief),
    source: "Template" as const,
    reason,
  });
  if (!config.endpoint || !config.model || !config.key)
    return fallback("AI is not configured.");
  try {
    const url = new URL(config.endpoint);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return fallback("Check the provider configuration.");
    if (!(await reserve())) return fallback("AI allowance unavailable.");
    const response = await transport(url, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
      headers: {
        Authorization: "Bearer " + config.key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: config.model,
        max_tokens: 96,
        messages: [
          {
            role: "system",
            content:
              'Compose a payment reminder as ordered paragraph IDs. Local software renders each paragraph in the chosen language with exact invoice details. Start with greeting. Include balance and request once. Include history exactly when previousReminder is true. You may add assistance (offer invoice details), confirmation (ask whether payment is underway), or thanks. Choose paragraphs and order for tone, overdue age and length. No duplicates. Short allows at most one optional paragraph. Return only JSON {"paragraphs":["greeting","balance","request"]}.',
          },
          { role: "user", content: JSON.stringify(brief) },
        ],
      }),
    });
    if (response.ok) {
      const payload = await response.json();
      const selection = JSON.parse(payload.choices[0].message.content);
      if (
        Object.keys(selection).length === 1 &&
        validPlan(selection.paragraphs, brief)
      )
        return { plan: selection.paragraphs, source: "AI-assisted" };
    }
  } catch {
    /* Timeout, quota service errors and malformed output use the local draft. */
  }
  return fallback("AI did not return a usable response.");
}
