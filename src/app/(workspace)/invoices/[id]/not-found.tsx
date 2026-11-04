import Link from "next/link";
export default function InvoiceNotFound() {
  return (
    <section className="panel not-found-panel">
      <div className="eyebrow">YOUR COMPANY WORKSPACE</div>
      <h1>
        Invoice unavailable<span>.</span>
      </h1>
      <p>This invoice could not be found in your active company.</p>
      <Link className="primary-button" href="/invoices">
        Back to invoices
      </Link>
    </section>
  );
}
