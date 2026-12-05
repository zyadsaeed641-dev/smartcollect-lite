"use server";
import { requireWorkspace } from "@/lib/auth/context";
import { collectionQuestions, collectionRecommendations, outstandingByCurrency, type CollectionQuestion } from "@/lib/collection";
import { assistantGreeting, interpretQuestion } from "@/lib/copilot-intent";
import { moneyMinor, todayUTC } from "@/lib/ledger";
import { followUpData, recentPaymentsForCollection } from "./follow-up-queries";
import { inferenceConfig, reserveInference } from "./inference";

type CopilotReply = { error: string } | { reply: string; intent?: CollectionQuestion; source?: "AI-assisted" | "Local interpretation" };

export async function classifyCollectionQuestion(previous: CopilotReply | null, form: FormData): Promise<CopilotReply> {
  const { company } = await requireWorkspace();
  const input = form.get("question");
  if (typeof input !== "string" || !input.trim() || input.length > 300)
    return { error: "Enter a question of 1–300 characters." };
  const greeting = assistantGreeting(input);
  if (greeting) return { reply: greeting };
  const priorIntent = previous && "intent" in previous ? previous.intent : undefined;
  const continuing = /^(?:show me more|tell me more|what about those)[.!?\s]*$/i.test(input.trim());
  const route = continuing && priorIntent && Object.hasOwn(collectionQuestions, priorIntent)
    ? { intent: priorIntent, source: "Local interpretation" as const }
    : await interpretQuestion(input, inferenceConfig(), () => reserveInference(company.id));
  if (!route) return { reply: "I can help with collections: overdue invoices, upcoming payments, client balances and reminders. Try ‘What should we do today?’" };
  const reply = await answer(route.intent);
  return { ...route, reply: continuing ? reply + " Open the details below to see the underlying records." : reply };
}

async function answer(intent: CollectionQuestion): Promise<string> {
  const [{ invoices, activity }, payments] = await Promise.all([followUpData(), recentPaymentsForCollection()]);
  const today = todayUTC();
  const daysToSunday = (7 - new Date(today + "T00:00:00Z").getUTCDay()) % 7;
  const rows = collectionRecommendations(invoices, activity, today, payments);
  const overdue = rows.filter(row => row.days > 0);
  const due = rows.filter(row => row.days <= 0 && -row.days <= daysToSunday);
  const totals = outstandingByCurrency(invoices);
  const amount = totals.map(([currency, value]) => moneyMinor(value, currency)).join(" · ");
  const count = (n: number, label: string) => n + " " + label + (n === 1 ? "" : "s");
  switch (intent) {
    case "today": {
      const first = rows[0];
      if (!first) return "There aren’t any overdue invoices or unpaid invoices due in the next seven days.";
      return "Start with invoice " + first.invoice.invoice_number + ". " + first.action + ". " + count(overdue.length, "overdue invoice") + " in total.";
    }
    case "overdue":
      return overdue.length ? "You have " + count(overdue.length, "overdue invoice") + ". Open the list to see who to follow up with." : "You don’t have any overdue invoices.";
    case "week":
      return due.length ? count(due.length, "unpaid invoice") + (due.length === 1 ? " is" : " are") + " due by Sunday (UTC)." : "There are no upcoming unpaid invoices due by Sunday (UTC).";
    case "balances":
      return amount ? "Outstanding on sent invoices: " + amount + "." : "There are no outstanding balances on sent invoices.";
    case "clients":
      return totals.length ? "Open the list to see your largest client balances ranked separately by currency." : "No clients have a balance on an outstanding sent invoice.";
    case "draft":
      return overdue.length ? "You have " + count(overdue.length, "overdue invoice") + " to review. Pick one to prepare an editable reminder. I won’t send it automatically." : "There are no overdue invoices to draft a reminder for.";
    case "summary":
      return "Here’s your current snapshot: " + count(overdue.length, "overdue invoice") + " and " + count(due.length, "invoice") + " due by Sunday (UTC)." + (amount ? " Outstanding: " + amount + "." : "");
  }
}
