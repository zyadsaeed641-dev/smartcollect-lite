import type { Metadata } from "next";
import {
  WorkspaceSection,
  sectionPageTitles,
  sectionDescriptions,
} from "@/components/workspace-section";
export const metadata: Metadata = {
  title: sectionPageTitles["settings"],
  description: sectionDescriptions["settings"],
};
export default function Settings() {
  return WorkspaceSection({ section: "settings" });
}
