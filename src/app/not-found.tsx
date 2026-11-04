import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Page not found",
  description: "Find your way back to your SmartCollect invoice workspace.",
};

export default function NotFound() {
  return (
    <main id="main-content" tabIndex={-1} className="panel not-found-panel">
      <div className="eyebrow">SMARTCOLLECT LITE · 404</div>
      <h1>
        A little off the page<span aria-hidden="true">.</span>
      </h1>
      <p>We couldn’t find this page. Your invoice workspace is a click away.</p>
      <Link href="/" className="primary-button">
        Back to dashboard
      </Link>
    </main>
  );
}
