import type { Metadata } from "next";
import { workspaceData } from "@/lib/workspace/queries";
import { Sidebar } from "@/components/sidebar";
import { LogoutButton } from "@/components/logout-button";
export const metadata: Metadata = { robots: { index: false, follow: false } };
export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, company, invoices } = await workspaceData();
  return (
    <>
      <Sidebar
        companyName={company.name}
        invoiceTotal={invoices.length}
        email={user.email ?? "Your account"}
        owner={company.owner_user_id === user.id}
      />
      <div className="app-shell">
        <header className="topbar">
          <span>Your workspace, at a glance</span>
          <div>
            <span className="workspace-pill">
              <span aria-hidden="true" />
              Company data
            </span>
            <LogoutButton />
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
    </>
  );
}
