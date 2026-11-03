import type { Metadata } from "next";
import {
  WorkspaceSection,
  sectionPageTitles,
} from "@/components/workspace-section";
export const metadata: Metadata = { title: sectionPageTitles["settings"] };
export default function Settings() {
  return WorkspaceSection({ section: "settings" });
}
