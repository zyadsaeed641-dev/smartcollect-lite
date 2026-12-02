import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RecordPaymentForm } from "@/components/record-payment-form";
import { requireWorkspace } from "@/lib/auth/context";
import { moneyMinor, outstandingMinor, todayUTC, uuid } from "@/lib/ledger";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Invoice payments" };

export default async function Payments({ params }: { params: Promise<{ id: string }> }) {
  const { company, user } = await requireWorkspace();
  const { id } = await params;
  if (!uuid(id)) notFound();
  const db = await createClient();
  const { data: invoice, error } = await db.from("invoices").select("*")
    .eq("company_id", company.id).eq("id", id).maybeSingle();
  if (error) throw new Error("Could not load invoice.");
  if (!invoice || !["sent", "paid"].includes(invoice.status)) notFound();
  const payments = await db.from("invoice_payments").select("id,amount_minor,paid_after_minor,payment_date")
    .eq("company_id", company.id).eq("invoice_id", id)
    .order("paid_after_minor", { ascending: false }).limit(100);
  const opening = payments.data?.length ? payments.data.at(-1)!.paid_after_minor - payments.data.at(-1)!.amount_minor : invoice.paid_amount_minor;
  return <>
    <div className="page-heading"><div><Link className="text-link" href="/invoices">Back to invoices</Link>
      <h1>Payments for {invoice.invoice_number}</h1><p>{moneyMinor(outstandingMinor(invoice), invoice.currency)} {invoice.currency} remaining</p>
    </div></div>
    {payments.error ? <p className="form-error" role="alert">Payment history is unavailable. Refresh before recording a payment.</p> : <>
      {invoice.status === "sent" && <RecordPaymentForm scope={user.id + ":" + company.id} id={id} version={invoice.updated_at} currency={invoice.currency} issued={invoice.issued_on} today={todayUTC()} />}
      <section className="panel collection-panel">
        <h2>Payment history</h2>
        {!payments.data?.length && !opening && <p>No payments recorded for this invoice.</p>}
        {payments.data?.length === 100 && <p>Showing up to 100 most recent entries.</p>}
        <ul className="collection-list">{payments.data?.map(payment => <li key={payment.id}>
          <time dateTime={payment.payment_date}>{payment.payment_date}</time>
          <strong>{moneyMinor(payment.amount_minor, invoice.currency)}</strong>
        </li>)}</ul>
        {opening > 0 && (payments.data?.length ?? 0) < 100 &&
          <p>{moneyMinor(opening, invoice.currency)} was already recorded on the invoice before its first history entry.</p>}
      </section>
    </>}
  </>;
}
