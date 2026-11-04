import type { Metadata } from "next";
import {
  WorkspaceSection,
  sectionPageTitles,
  sectionDescriptions,
} from "@/components/workspace-section";
export const metadata: Metadata = {
  title: sectionPageTitles["clients"],
  description: sectionDescriptions["clients"],
};
export default function Clients() {
  return WorkspaceSection({ section: "clients" });
}
