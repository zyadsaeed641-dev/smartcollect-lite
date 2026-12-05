import test from "node:test";
import assert from "node:assert/strict";
import { assistantGreeting, interpretQuestion, questionSignals } from "../../src/lib/copilot-intent.ts";
import { freeProvider, groqEndpoint, groqModel } from "../../src/lib/reminders/chat.ts";
import { generatePlan } from "../../src/lib/reminders/provider.ts";

const env = {
  REMINDER_AI_FREE_TIER: "groq", REMINDER_AI_ENDPOINT: groqEndpoint,
  REMINDER_AI_MODEL: groqModel, REMINDER_AI_KEY: "synthetic",
};
const reserve = async () => true;
const completion = (value, finish_reason = "stop") =>
  Response.json({ choices: [{ finish_reason, message: { content: JSON.stringify(value) } }] });

test("Groq requires affirmative free-plan configuration, pins endpoint and pins model", () => {
  const config = freeProvider(env);
  assert.equal(config.profile, "groq");
  for (const override of [
    { REMINDER_AI_FREE_TIER: "" }, { REMINDER_AI_ENDPOINT: groqEndpoint + "/" },
    { REMINDER_AI_MODEL: "unapproved" }, { REMINDER_AI_KEY: "" },
  ]) assert.deepEqual(freeProvider({ ...env, ...override }), {});
});

test("English routing sends allowlisted intent signals only", async () => {
  for (const input of [
    "Which clients have the largest outstanding balances? joe@example.invalid INV-500 Alice",
  ]) {
    const result = await interpretQuestion(input, freeProvider(env), reserve, async (url, request) => {
      const body = JSON.parse(request.body);
      assert.equal(url.href, groqEndpoint);
      assert.equal(body.max_completion_tokens, 384);
      assert.equal(body.reasoning_format, "hidden");
      assert.equal(body.response_format.type, "json_object");
      assert.deepEqual(JSON.parse(body.messages[1].content), { signals: ["balances", "clients"] });
      assert.doesNotMatch(request.body, /Alice|example\.invalid|INV-500/);
      return completion({ intent: "clients" });
    });
    assert.deepEqual(result, { intent: "clients", source: "AI-assisted" });
  }
});

test("invalid, truncated, unavailable and rate-limited responses use only the inferred local route", async () => {
  for (const transport of [
    async () => completion({ intent: "clients", sql: "select 1" }),
    async () => completion({ intent: "overdue" }),
    async () => completion({ intent: "week" }, "length"),
    async () => new Response("", { status: 429 }),
    async () => new Response("", { status: 503 }),
  ]) {
    let called = false;
    const result = await interpretQuestion("What outstanding payments are due this week?", freeProvider(env), reserve, (...args) => {
      called = true;
      return transport(...args);
    });
    assert.equal(called, true);
    assert.deepEqual(result, { intent: "week", source: "Local interpretation" });
  }
  assert.equal(await interpretQuestion("Call Alice on 012345678", freeProvider(env), reserve), null);
  assert.equal(await interpretQuestion("x".repeat(301), freeProvider(env), reserve), null);
});

test("reminders validate all language, tone and length combinations using Groq parameters", async () => {
  for (const language of ["English", "Arabic", "Malay"])
    for (const tone of ["Friendly", "Professional", "Firm but polite"])
      for (const length of ["Short", "Detailed"]) {
        const brief = { language, tone, length, daysOverdue: 12, previousReminder: false };
        const result = await generatePlan(brief, reserve, freeProvider(env), async (_url, request) => {
          assert.deepEqual(JSON.parse(JSON.parse(request.body).messages[1].content), brief);
          return completion({ paragraphs: ["greeting", "balance", "request"] });
        });
        assert.equal(result.source, "AI-assisted");
      }
});

test("unambiguous questions route locally without consuming shared inference quota", async () => {
  for (const [question, intent] of [
    ["Which invoices are overdue?", "overdue"],
    ["What payments are expected this week?", "week"],
    ["Write a reminder", "draft"],
  ]) {
    let reservations = 0;
    let calls = 0;
    const result = await interpretQuestion(question, freeProvider(env), async () => {
      reservations++;
      return true;
    }, async () => {
      calls++;
      return completion({ intent });
    });
    assert.deepEqual(result, { intent, source: "Local interpretation" });
    assert.equal(reservations, 0);
    assert.equal(calls, 0);
  }
});

test("natural English prompts route locally", () => {
  assert.match(assistantGreeting("How are you?"), /ready to help/);
  assert.equal(assistantGreeting("Hey, what invoices are overdue?"), null);
  assert.deepEqual(questionSignals("What’s new today?"), ["summary"]);
  assert.deepEqual(questionSignals("What’s the situation today?"), ["summary"]);
  assert.deepEqual(questionSignals("What should we do today?"), ["today"]);
  assert.deepEqual(questionSignals("What’s the priority today?"), ["today"]);
  assert.deepEqual(questionSignals("Write a professional reminder"), ["draft"]);
  assert.deepEqual(questionSignals("ما هي الدفعات المتوقعة هذا الأسبوع؟"), []);
  assert.deepEqual(questionSignals("Pelanggan dengan baki terbesar?"), []);
});
