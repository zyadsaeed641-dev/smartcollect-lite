import type { Metadata } from "next";
import {
  WorkspaceSection,
  sectionPageTitles,
  sectionDescriptions,
} from "@/components/workspace-section";
export const metadata: Metadata = {
  title: sectionPageTitles["follow-ups"],
  description: sectionDescriptions["follow-ups"],
};
export default function FollowUps() {
  return WorkspaceSection({ section: "follow-ups" });
}
