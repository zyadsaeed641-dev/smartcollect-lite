import type { Metadata } from "next";
import { Sidebar } from "@/components/sidebar";
import "./globals.css";
export const metadata: Metadata = {
  title: {
    default: "SmartCollect Lite — Your cash flow, in focus",
    template: "%s | SmartCollect Lite",
  },
  description:
    "A simple invoice dashboard for independent UK creative agencies.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-GB">
      <body>
        <a className="skip-link" href="#main-content">
          Skip to main content
        </a>
        <Sidebar />
        <div className="app-shell">
          <header className="topbar">
            <span>Your workspace, at a glance</span>
            <div>
              <span className="demo-pill">
                <span />
                Demo workspace
              </span>
              <span className="top-avatar">JD</span>
            </div>
          </header>
          <main id="main-content" tabIndex={-1}>
            {children}
          </main>
          <footer className="app-footer">
            <span>Made for the work you love.</span>
            <span>
              SmartCollect Lite <span>© 2026</span>
            </span>
          </footer>
        </div>
      </body>
    </html>
  );
}
