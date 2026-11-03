import type { Metadata } from "next";
import {
  WorkspaceSection,
  sectionPageTitles,
} from "@/components/workspace-section";
export const metadata: Metadata = { title: sectionPageTitles["clients"] };
export default function Clients() {
  return WorkspaceSection({ section: "clients" });
}
