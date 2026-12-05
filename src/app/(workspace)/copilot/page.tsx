import type { Metadata } from "next";
import Link from "next/link";
import { CollectionRecommendations } from "@/components/collection-recommendations";
import { CopilotQuestion } from "@/components/copilot-question";
import { collectionQuestions, collectionQuestion, collectionRecommendations, outstandingByCurrency } from "@/lib/collection";

import { moneyMinor, todayUTC } from "@/lib/ledger";
import { followUpData, recentPaymentsForCollection } from "@/lib/workspace/follow-up-queries";

export const metadata: Metadata = { title: "Collection Copilot" };
const featuredQuestions = ["today", "overdue", "draft"] as const;
const moreQuestions = Object.entries(collectionQuestions).filter(([key]) => !featuredQuestions.some(featured => featured === key));

export default async function Copilot({ searchParams }: { searchParams: Promise<{ question?: string }> }) {
  const { invoices, clients, activity, historyAvailable } = await followUpData();
  const recentPayments = await recentPaymentsForCollection();
  const requestedQuestion = (await searchParams).question;
  const question = collectionQuestion(requestedQuestion);
  const today = todayUTC();
  const weekday = new Date(today + "T00:00:00Z").getUTCDay();
  const daysToSunday = (7 - weekday) % 7;
  const rows = collectionRecommendations(invoices, activity, today, recentPayments);
  const overdue = rows.filter(row => row.days > 0);
  const due = rows.filter(row => row.days <= 0 && -row.days <= daysToSunday);
  const totals = outstandingByCurrency(invoices);
  const invoicesByClient = new Map<string, typeof invoices>();
  for (const invoice of invoices) {
    const group = invoicesByClient.get(invoice.client_id);
    if (group) group.push(invoice);
    else invoicesByClient.set(invoice.client_id, [invoice]);
  }
  const clientTotals = question === "clients" ? clients.flatMap(client =>
    outstandingByCurrency(invoicesByClient.get(client.id) ?? []).map(([currency, balance]) => ({ client, currency, balance }))) : [];
  return <>
    <div className="page-heading"><div><h1>Collection Copilot<span>.</span></h1><p>Review your invoices, decide who to contact, and prepare payment reminders.</p></div></div>
    <CopilotQuestion />
    <nav className="collection-questions" aria-label="Suggested questions">
      {featuredQuestions.map(key =>
        <Link key={key} className="logout-button" aria-current={key === question ? "page" : undefined} href={`/copilot?question=${key}`}>{collectionQuestions[key]}</Link>)}
      <details className="copilot-more-questions" open={moreQuestions.some(([key]) => key === requestedQuestion) || undefined}>
        <summary className="logout-button">More questions</summary>
        <div className="copilot-more-links">
          {moreQuestions.map(([key, label]) =>
            <Link key={key} className="logout-button" aria-current={key === question ? "page" : undefined} href={`/copilot?question=${key}`}>{label}</Link>)}
        </div>
      </details>
    </nav>
    <div className="collection-answer">
      {(question === "summary" || question === "balances") && <section className="panel collection-panel">
        <h2>Outstanding on sent invoices</h2>
        {totals.length ? <ul className="collection-totals">{totals.map(([currency, amount]) =>
          <li key={currency}><span>{currency}</span><strong>{moneyMinor(amount, currency)}</strong></li>)}</ul> : <p>There are no unpaid sent invoices. <Link href="/invoices/new">Create an invoice</Link></p>}
        {question === "summary" && <p>{overdue.length} overdue · {due.length} due this week · Reporting date {today} (UTC)</p>}
      </section>}
      {question === "clients" ? <section className="panel collection-panel">
        <h2>Largest client balances by currency</h2>
        {!clientTotals.length && <p>No clients have an outstanding sent invoice.</p>}
        {totals.map(([currency]) => <div key={currency}>
          <h3>{currency}</h3>
          <ol>{clientTotals.filter(row => row.currency === currency)
            .sort((a, b) => a.balance > b.balance ? -1 : a.balance < b.balance ? 1 : a.client.name.localeCompare(b.client.name))
            .slice(0, 5).map(({ client, balance }) => <li key={client.id}>
              <Link href={`/clients?client=${client.id}`}>{client.name}</Link> · {moneyMinor(balance, currency)}
            </li>)}</ol>
        </div>)}
      </section> : question === "balances" ? null :
        <CollectionRecommendations clients={clients} historyAvailable={historyAvailable}
          title={question === "week" ? "Due by Sunday (UTC)" : question === "draft" ? "Choose an overdue invoice to draft a reminder" : question === "overdue" ? "Overdue invoices" : "Who to contact"}
          rows={question === "week" ? due : question === "draft" || question === "overdue" ? overdue : question === "today" ? rows : rows.slice(0, 5)} />}
    </div>
  </>;
}
