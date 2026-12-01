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
export default async function Clients({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  return WorkspaceSection({ section: "clients", selectedClient: (await searchParams).client });
}
