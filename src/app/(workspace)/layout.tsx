import { companyAccess } from "@/lib/workspace/access";
import { WorkspaceAccess } from "@/components/workspace-access";
import { TrialStatus } from "@/components/trial-status";
import type { Metadata } from "next";
import { workspaceData } from "@/lib/workspace/queries";
import { Sidebar } from "@/components/sidebar";
import { LogoutButton } from "@/components/logout-button";
import { PriorityBell } from "@/components/priority-bell";
import { priorityAlerts } from "@/lib/priority-alerts";
import { todayUTC } from "@/lib/ledger";
export const metadata: Metadata = { robots: { index: false, follow: false } };
export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, company, invoices, clients } = await workspaceData();
  const access = await companyAccess(company.id);
  const notifications = priorityAlerts(invoices, clients, company.id, todayUTC());
  return (
    <WorkspaceAccess canWrite={access.can_write}>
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
            <PriorityBell {...notifications} />
            <span className="workspace-pill">
              <span aria-hidden="true" />
              Company data
            </span>
            <LogoutButton />
          </div>
        </header>
        <main id="main-content" tabIndex={-1}>
          <TrialStatus companyId={company.id} />
          {children}
        </main>
        <footer className="app-footer">
          <span>Made for the work you love.</span>
          <span>
            SmartCollect Lite <span>© 2026</span>
          </span>
        </footer>
      </div>
    </WorkspaceAccess>
  );
}
