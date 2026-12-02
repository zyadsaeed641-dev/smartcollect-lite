import { freeProvider } from "../src/lib/reminders/chat.ts";
import { generatePlan } from "../src/lib/reminders/provider.ts";

const config = freeProvider(process.env);
if (!process.argv.includes("--confirm-free") || !config.key) {
  console.error("No call made. Verify a free entitlement and configure an approved provider before running with --confirm-free.");
  process.exit(2);
}
const draft = await generatePlan(
  { language: "Arabic", tone: "Professional", length: "Detailed", daysOverdue: 12, previousReminder: false },
  async () => true,
  config,
);
if (draft.source !== "AI-assisted") {
  console.error(draft.reason);
  process.exit(1);
}
console.log("Live provider returned a validated synthetic reminder plan. Verify this one request in your provider usage dashboard.");
