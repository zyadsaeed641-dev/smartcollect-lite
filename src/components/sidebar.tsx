"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  CheckCheck,
  LayoutDashboard,
  FileText,
  Send,
  Sparkles,
  Users,
  Settings,
  ChevronDown,
  HelpCircle,
} from "lucide-react";
const navigation = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Invoices", href: "/invoices", icon: FileText },
  { label: "Follow-ups", href: "/follow-ups", icon: Send },
  { label: "Copilot", href: "/copilot", icon: Sparkles },
  { label: "Clients", href: "/clients", icon: Users },
  { label: "Settings", href: "/settings", icon: Settings },
];
export function Sidebar({
  companyName,
  email,
  owner,
  invoiceTotal,
}: {
  companyName: string;
  email: string;
  owner: boolean;
  invoiceTotal: number;
}) {
  const path = usePathname();
  return (
    <aside className="sidebar">
      <Link href="/" className="brand">
        <span className="brand-symbol">
          <CheckCheck size={23} aria-hidden="true" />
        </span>
        SmartCollect<span className="lite">LITE</span>
      </Link>
      <div className="workspace">
        <span className="workspace-icon" aria-hidden="true">
          S<span>✳</span>
        </span>
        <div>
          <strong>{companyName}</strong>
          <small>Company workspace</small>
        </div>
        <ChevronDown size={15} aria-hidden="true" />
      </div>
      <div className="nav-label">WORKSPACE</div>
      <nav aria-label="Main navigation">
        {navigation.map(({ label, href, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={
              (href === "/" ? path === href : path.startsWith(href))
                ? "page"
                : undefined
            }
            className={`nav-link ${(href === "/" ? path === href : path.startsWith(href)) ? "active" : ""}`}
          >
            <Icon size={19} aria-hidden="true" />
            {label}
            {label === "Invoices" && (
              <span className="nav-count">{invoiceTotal}</span>
            )}
          </Link>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <div className="tip">
          <span className="tip-icon" aria-hidden="true">
            ✦
          </span>
          <strong>Less chasing. More creating.</strong>
          <p>A little clarity goes a long way. Keep your cash flow moving.</p>
          <Link href="/follow-ups">
            View follow-ups <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        </div>
        <Link className="help" href="/settings">
          <HelpCircle size={18} aria-hidden="true" />
          Workspace help
        </Link>
        <div className="profile">
          <span className="avatar" aria-hidden="true">
            {email.slice(0, 2).toUpperCase()}
          </span>
          <div>
            <strong>{email}</strong>
            <small>{owner ? "Company owner" : "Company member"}</small>
          </div>
          <span className="online" aria-hidden="true" />
        </div>
      </div>
    </aside>
  );
}
