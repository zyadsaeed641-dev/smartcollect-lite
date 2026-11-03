import type { Metadata } from "next";
import {
  WorkspaceSection,
  sectionPageTitles,
} from "@/components/workspace-section";
export const metadata: Metadata = { title: sectionPageTitles["follow-ups"] };
export default function FollowUps() {
  return WorkspaceSection({ section: "follow-ups" });
}
