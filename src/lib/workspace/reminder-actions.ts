"use server";
import { loadFollowUp } from "./follow-up-actions";
import {
  eligibleReminder,
  latestReminder,
  daysFromDue,
  tones,
  type ReminderTone,
} from "@/lib/follow-ups";
import { createClient } from "@/lib/supabase/server";
import { compose, type Language, type Length } from "@/lib/reminders/draft";
import { generatePlan } from "@/lib/reminders/provider";

export async function generateReminder(
  id: string,
  version: string,
  tone: ReminderTone,
  language: Language,
  length: Length,
) {
  if (
    !tones.includes(tone) ||
    !["English", "Arabic", "Malay"].includes(language) ||
    !["Short", "Detailed"].includes(length)
  )
    return { error: "Choose a supported reminder format." } as const;
  const { context } = await loadFollowUp(id);
  if (
    !context ||
    !eligibleReminder(context.invoice) ||
    context.invoice.updated_at !== version
  )
    return {
      error: "Review the latest invoice before generating a reminder.",
    } as const;
  const today = context.now.slice(0, 10);
  const daysOverdue = daysFromDue(context.invoice.due_on, today);
  if (daysOverdue <= 0) return { error: "Choose an overdue invoice." } as const;
  const previous = latestReminder(context.history, id)?.recorded_at;
  const generation = await generatePlan(
    { tone, language, length, daysOverdue, previousReminder: !!previous },
    async () => {
      const db = await createClient();
      const result = await db.rpc("reserve_reminder_attempt", {
        p_company: context.invoice.company_id,
      });
      return !result.error && result.data === true;
    },
    {
      endpoint: process.env.REMINDER_AI_ENDPOINT,
      model: process.env.REMINDER_AI_MODEL,
      key: process.env.REMINDER_AI_KEY,
    },
  );
  return {
    ...compose(
      context.invoice,
      context.client.name,
      today,
      previous,
      tone,
      language,
      length,
      generation.plan,
    ),
    source: generation.source,
    reason: generation.reason,
  };
}
