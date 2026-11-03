"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  CheckCheck,
  LayoutDashboard,
  FileText,
  Send,
  Users,
  Settings,
  ChevronDown,
  HelpCircle,
} from "lucide-react";
const navigation = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Invoices", href: "/invoices", icon: FileText },
  { label: "Follow-ups", href: "/follow-ups", icon: Send },
  { label: "Clients", href: "/clients", icon: Users },
  { label: "Settings", href: "/settings", icon: Settings },
];
export function Sidebar() {
  const path = usePathname();
  return (
    <aside className="sidebar">
      <Link href="/" className="brand">
        <span className="brand-symbol">
          <CheckCheck size={23} />
        </span>
        SmartCollect<span className="lite">LITE</span>
      </Link>
      <div className="workspace">
        <span className="workspace-icon">
          S<span>✳</span>
        </span>
        <div>
          <strong>Studio workspace</strong>
          <small>Agency account</small>
        </div>
        <ChevronDown size={15} />
      </div>
      <div className="nav-label">WORKSPACE</div>
      <nav aria-label="Main navigation">
        {navigation.map(({ label, href, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={path === href ? "page" : undefined}
            className={`nav-link ${path === href ? "active" : ""}`}
          >
            <Icon size={19} />
            {label}
            {label === "Invoices" && <span className="nav-count">6</span>}
          </Link>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <div className="tip">
          <span className="tip-icon">✦</span>
          <strong>Less chasing. More creating.</strong>
          <p>A little clarity goes a long way. Keep your cash flow moving.</p>
          <Link href="/follow-ups">
            View follow-ups <ArrowUpRight size={14} />
          </Link>
        </div>
        <Link className="help" href="/settings">
          <HelpCircle size={18} />
          Workspace help
        </Link>
        <div className="profile">
          <span className="avatar">JD</span>
          <div>
            <strong>Jamie Davis</strong>
            <small>Studio owner</small>
          </div>
          <span className="online" />
        </div>
      </div>
    </aside>
  );
}
