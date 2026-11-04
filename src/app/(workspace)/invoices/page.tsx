import type { Metadata } from "next";
import {
  WorkspaceSection,
  sectionPageTitles,
  sectionDescriptions,
} from "@/components/workspace-section";
export const metadata: Metadata = {
  title: sectionPageTitles["invoices"],
  description: sectionDescriptions["invoices"],
};
export default function Invoices() {
  return WorkspaceSection({ section: "invoices" });
}
