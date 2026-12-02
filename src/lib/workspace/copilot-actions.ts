"use server";
import { requireWorkspace } from "@/lib/auth/context";
import { interpretQuestion } from "@/lib/copilot-intent";
import { inferenceConfig, reserveInference } from "./inference";

export async function classifyCollectionQuestion(_: unknown, form: FormData) {
  const { company } = await requireWorkspace();
  const input = form.get("question");
  if (typeof input !== "string" || !input.trim() || input.length > 300)
    return { error: "Enter a question of 1–300 characters." } as const;
  const result = await interpretQuestion(input, inferenceConfig(), () => reserveInference(company.id));
  return result ?? { error: "Try asking about invoices, overdue balances, clients or payment reminders." };
}
