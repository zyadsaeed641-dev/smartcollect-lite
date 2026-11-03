import type { Metadata } from "next";
import { requireWorkspace } from "@/lib/auth/context";
import { Sidebar } from "@/components/sidebar";
import { LogoutButton } from "@/components/logout-button";
export const metadata: Metadata = { robots: { index: false, follow: false } };
export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, company } = await requireWorkspace();
  return (
    <>
      <Sidebar
        companyName={company.name}
        email={user.email ?? "Your account"}
        owner={company.owner_user_id === user.id}
      />
      <div className="app-shell">
        <header className="topbar">
          <span>Your workspace, at a glance</span>
          <div>
            <span className="demo-pill">
              <span aria-hidden="true" />
              Demo invoices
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
