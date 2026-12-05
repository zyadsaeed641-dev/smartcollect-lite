import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCheck, FileText, ListChecks, MessageSquareText } from "lucide-react";
import { CollectionDemo } from "./collection-demo";

const title = "SmartCollect — Invoice follow-ups";
const description = "See what’s overdue, choose who to contact, and prepare payment reminders you can review before sending.";
export const metadata: Metadata = {
  title: { absolute: title }, description,
  openGraph: { title, description, type: "website" },
  twitter: { card: "summary", title, description },
};

export default function Welcome() {
  return (
    <main id="main-content" className="marketing">
      <header className="marketing-header">
        <a href="#main-content" className="brand"><CheckCheck aria-hidden="true" /> SmartCollect</a>
        <Link href="/login" className="auth-link">Sign in</Link>
      </header>
      <section className="marketing-hero">
        <div>
          <p className="marketing-kicker">Invoice collection assistant</p>
          <h1>Get paid faster.<br />Follow up smarter.</h1>
          <p>See what’s overdue, choose who to contact, and draft a payment reminder.</p>
          <div className="marketing-actions">
            <a className="primary-button" href="#demo">Try the demo <ArrowRight size={18} aria-hidden="true" /></a>
            <Link className="logout-button" href="/signup">Create a workspace</Link>
          </div>
          <p className="marketing-demo-note">No account needed for the demo.</p>
        </div>
        <CollectionDemo />
      </section>
      <section className="marketing-steps" aria-labelledby="how">
        <h2 id="how">How it works</h2>
        <div>
          <article><FileText aria-hidden="true" /><h3>Track invoices</h3><p>Create invoices or import a CSV. See what clients owe in each currency.</p></article>
          <article><ListChecks aria-hidden="true" /><h3>Choose who to contact</h3><p>Use Copilot and see why an invoice is recommended before following up.</p></article>
          <article><MessageSquareText aria-hidden="true" /><h3>Prepare a reminder</h3><p>Draft an English payment reminder, review it, and open it in email or WhatsApp when you’re ready.</p></article>
        </div>
      </section>
      <footer className="marketing-footer"><span>SmartCollect</span><Link href="/signup">Create a workspace</Link></footer>
    </main>
  );
}
