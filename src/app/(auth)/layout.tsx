import type { Metadata } from "next";
import Link from "next/link";
import { CheckCheck } from "lucide-react";
export const metadata: Metadata = { robots: { index: false, follow: false } };
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main id="main-content" tabIndex={-1} className="auth-shell">
      <Link href="/welcome" className="brand">
        <span className="brand-symbol">
          <CheckCheck size={23} aria-hidden="true" />
        </span>
        SmartCollect<span className="lite">LITE</span>
      </Link>
      <div className="panel auth-panel">{children}</div>
      <p className="auth-footer">A little clarity for the work you love.</p>
    </main>
  );
}
