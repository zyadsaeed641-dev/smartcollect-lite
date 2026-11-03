import type { Metadata } from "next";
import {
  WorkspaceSection,
  sectionPageTitles,
} from "@/components/workspace-section";
export const metadata: Metadata = { title: sectionPageTitles["invoices"] };
export default function Invoices() {
  return WorkspaceSection({ section: "invoices" });
}
