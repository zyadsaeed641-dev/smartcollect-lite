import { chatJson, type ProviderConfig } from "./chat.ts";
import { templatePlan, validPlan, type Brief, type Paragraph } from "./draft.ts";

const instructions = 'Compose a payment reminder as ordered paragraph IDs. Start with greeting, include balance and request, and include history only when previousReminder is true. Optional paragraphs: assistance, confirmation, thanks. No duplicates. Short allows at most one optional paragraph. Use tone, overdue age and length to choose the order. Return JSON only: {"paragraphs":["greeting","balance","request"]}.';

export async function generatePlan(
  brief: Brief,
  reserve: () => Promise<boolean>,
  config: ProviderConfig,
  transport: typeof fetch = fetch,
): Promise<{ plan: Paragraph[]; source: "AI-assisted" | "Template"; reason?: string }> {
  const response = await chatJson(config, instructions, JSON.stringify(brief), reserve, transport);
  if ("value" in response && response.value && typeof response.value === "object" &&
      Object.keys(response.value).length === 1 && "paragraphs" in response.value &&
      validPlan(response.value.paragraphs, brief))
    return { plan: response.value.paragraphs, source: "AI-assisted" };
  return {
    plan: templatePlan(brief),
    source: "Template",
    reason: "reason" in response ? response.reason : "AI did not return a usable response.",
  };
}
