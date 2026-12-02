export type ProviderConfig = { endpoint?: string; model?: string; key?: string; profile?: "groq" | "compatible" };

export const groqEndpoint = "https://api.groq.com/openai/v1/chat/completions";
export const groqModel = "openai/gpt-oss-20b";

export function freeProvider(env: Record<string, string | undefined>): ProviderConfig {
  const { REMINDER_AI_ENDPOINT: endpoint, REMINDER_AI_MODEL: model, REMINDER_AI_KEY: key } = env;
  if (!endpoint || !model || !key) return {};
  if (env.REMINDER_AI_FREE_TIER === "groq" && endpoint === groqEndpoint && model === groqModel)
    return { endpoint, model, key, profile: "groq" };
  if (env.REMINDER_AI_FREE_TIER === "ilmu-funded" &&
      endpoint === "https://api.ilmu.ai/v1/chat/completions" &&
      ["nemo-super", "ilmu-nemo-nano"].includes(model))
    return { endpoint, model, key, profile: "compatible" };
  return {};
}

export async function chatJson(
  config: ProviderConfig,
  system: string,
  content: string,
  reserve: () => Promise<boolean>,
  transport: typeof fetch = fetch,
): Promise<{ value: unknown } | { reason: string }> {
  if (!config.endpoint || !config.model || !config.key)
    return { reason: "Free AI is not configured." };
  try {
    const url = new URL(config.endpoint);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
      return { reason: "Check the provider configuration." };
    // Fixed instructions and allowlisted input keep every request small.
    if (Buffer.byteLength(system + content) > 1024 || !(await reserve()))
      return { reason: "Free AI allowance unavailable." };
    const response = await transport(url, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
      headers: { Authorization: "Bearer " + config.key, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.model,
        ...(config.profile === "groq" ? {
          max_completion_tokens: 384,
          reasoning_effort: "low",
          reasoning_format: "hidden",
          response_format: { type: "json_object" },
        } : { max_tokens: 96 }),
        messages: [{ role: "system", content: system }, { role: "user", content }],
      }),
    });
    if (response.status === 429) return { reason: "The free provider is rate limited." };
    if (response.ok) {
      const payload = await response.json();
      const choice = payload.choices?.[0];
      const result = choice?.message?.content;
      if (typeof result === "string" && result.length <= 1024 &&
          choice.finish_reason !== "length" && choice.finish_reason !== "content_filter")
        return { value: JSON.parse(result) };
    }
  } catch {
    // Fall back on transport, quota-service and validation errors.
  }
  return { reason: "AI did not return a usable response." };
}
