"use client";

import { useState } from "react";
import { collectionQuestions, collectionRecommendations, outstandingByCurrency, type CollectionQuestion } from "@/lib/collection";
import { compose, templatePlan, type Brief, type Language } from "@/lib/reminders/draft";
import { moneyMinor, outstandingMinor } from "@/lib/ledger";
import type { Invoice } from "@/lib/supabase/database";

const today = "2026-12-02";
const invoice = {
  id: "demo-one", company_id: "demo", client_id: "north", invoice_number: "INV-1042",
  description: "Design work", status: "sent", currency: "GBP", total_amount_minor: 125000,
  paid_amount_minor: 25000, issued_on: "2026-10-01", due_on: "2026-11-12", paid_at: null,
  created_by: null, created_at: "2026-10-01T09:00:00Z", updated_at: "2026-10-01T09:00:00Z",
  creation_request_id: null, creation_request_fingerprint: null,
} satisfies Invoice;
const invoices: Invoice[] = [invoice, { ...invoice, id: "demo-two", client_id: "juniper", invoice_number: "INV-1046", currency: "USD", total_amount_minor: 82000, paid_amount_minor: 0, due_on: "2026-12-04" }];
const names: Record<string, string> = { north: "North Studio", juniper: "Juniper Works" };
const rows = collectionRecommendations(invoices, [], today);
const views = ["Dashboard", "Priorities", "Copilot", "Reminder"] as const;
export function CollectionDemo() {
  const [view, setView] = useState<typeof views[number]>("Dashboard");
  const [question, setQuestion] = useState<CollectionQuestion>("today");
  const [language, setLanguage] = useState<Language>("English");
  const [draft, setDraft] = useState("");
  function generate() {
    const brief: Brief = { tone: "Friendly", language, daysOverdue: 20, length: "Detailed", previousReminder: false };
    setDraft(compose(invoice, names.north, today, undefined, brief.tone, language, brief.length, templatePlan(brief)).body);
  }
  return <section className="marketing-demo" id="demo" aria-labelledby="demo-title">
    <header><h2 id="demo-title">Explore the workspace</h2><p>Synthetic examples · Simulated AI · 2 Dec 2026</p></header>
    <div className="marketing-tabs" role="group" aria-label="Demo views">
      {views.map(label => <button key={label} type="button" aria-pressed={view === label} onClick={() => setView(label)}>{label}</button>)}
    </div>
    {view === "Dashboard" && <>
      <div className="marketing-metrics">{outstandingByCurrency(invoices).map(([currency, amount]) =>
        <div key={currency}><small>Outstanding · {currency}</small><strong>{moneyMinor(amount, currency)}</strong></div>)}
      </div>
      <ul className="marketing-sample">{rows.map(({ invoice, days }) => <li key={invoice.id}>
        <span><strong>{names[invoice.client_id]}</strong><small>{invoice.invoice_number}</small></span>
        <span>{days > 0 ? "Overdue" : "Due this week"}</span>
      </li>)}</ul>
    </>}
    {view === "Priorities" && <ul className="marketing-sample">{rows.map(({ invoice, days, priority, reason }) =>
      <li key={invoice.id}><span><strong>{names[invoice.client_id]} · {priority}</strong><small>{reason}</small></span>
        {days > 0 && <button type="button" className="auth-link" onClick={() => setView("Reminder")}>Draft reminder</button>}</li>)}</ul>}
    {view === "Copilot" && <div className="marketing-answer">
      <label>Suggested question <select value={question} onChange={event => setQuestion(event.target.value as CollectionQuestion)}>
        {Object.entries(collectionQuestions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      {["today", "draft", "overdue"].includes(question) ? <>
        <p>Contact North Studio about INV-1042. It is 20 days overdue and {moneyMinor(outstandingMinor(invoice), "GBP")} remains outstanding.</p>
        <button type="button" className="auth-link" onClick={() => setView("Reminder")}>Prepare the reminder</button>
      </> : <ul>
        {question !== "week" && <li>North Studio owes £1,000.00 (GBP).</li>}
        <li>Juniper Works owes US$820.00 (USD), due Friday 4 December.</li>
      </ul>}
    </div>}
    {view === "Reminder" && <div className="marketing-answer">
      <p>North Studio · INV-1042</p>
      <label>Language <select value={language} onChange={event => setLanguage(event.target.value as Language)}>
        {["English", "Arabic", "Malay"].map(option => <option key={option}>{option}</option>)}
      </select></label>
      <button type="button" className="primary-button" onClick={generate}>Generate sample draft</button>
      {draft && <label>Editable sample draft<textarea dir="auto" rows={8} value={draft} onChange={event => setDraft(event.target.value)} /></label>}
    </div>}
  </section>;
}
