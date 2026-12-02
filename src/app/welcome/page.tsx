import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCheck, FileText, ListChecks, MessageSquareText } from "lucide-react";
import { demoOnly } from "@/lib/supabase/config";
import { CollectionDemo } from "./collection-demo";

const title = "SmartCollect AI — Your Intelligent Invoice Collection Assistant";
const description = "See what’s overdue, choose who to contact, and prepare payment reminders you can review before sending.";
export const metadata: Metadata = {
  title: { absolute: title }, description,
  openGraph: { title, description, type: "website" },
  twitter: { card: "summary", title, description },
};

export default function Welcome() {
  const preview = demoOnly();
  return (
    <main id="main-content" className="marketing">
      <header className="marketing-header">
        <a href="#main-content" className="brand"><CheckCheck aria-hidden="true" /> SmartCollect AI</a>
        {preview ? <span>Demo only</span> : <Link href="/login" className="auth-link">Sign in</Link>}
      </header>
      <section className="marketing-hero">
        <div>
          <p className="marketing-kicker">Invoice collection assistant</p>
          <h1>Get paid faster.<br />Follow up smarter.</h1>
          <p>Know what’s outstanding and who needs a reminder. SmartCollect gives freelancers and small teams a clear view of collections, from invoice to follow-up.</p>
          <div className="marketing-actions">
            {!preview && <Link className="primary-button" href="/signup">Create a workspace <ArrowRight size={18} aria-hidden="true" /></Link>}
            <a className="logout-button" href="#demo">Explore the demo</a>
          </div>
        </div>
        <CollectionDemo />
      </section>
      <section className="marketing-steps" aria-labelledby="how">
        <h2 id="how">From outstanding to followed up</h2>
        <div>
          <article><FileText aria-hidden="true" /><h3>Track invoices</h3><p>Create invoices or import a CSV. See what clients owe in each currency.</p></article>
          <article><ListChecks aria-hidden="true" /><h3>Choose who to contact</h3><p>Use Copilot and see why an invoice is recommended before following up.</p></article>
          <article><MessageSquareText aria-hidden="true" /><h3>Prepare a reminder</h3><p>Choose a language and tone, review the draft, and open it in email or WhatsApp when you’re ready.</p></article>
        </div>
      </section>
      <footer className="marketing-footer"><span>SmartCollect AI</span>{preview ? <span>No accounts or live data</span> : <Link href="/signup">Create a workspace</Link>}</footer>
    </main>
  );
}
