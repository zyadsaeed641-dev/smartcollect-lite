import type { Metadata } from "next";
import { requireWorkspace } from "@/lib/auth/context";
import { ManagementForm } from "@/components/management-form";
export const metadata: Metadata = {
  title: "Create client",
  description: "Add a client to your company workspace.",
};
export default async function NewClient() {
  await requireWorkspace();
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">YOUR CLIENT RELATIONSHIPS</div>
          <h1>
            A new client<span>.</span>
          </h1>
          <p>Add billing details for your company’s next invoice.</p>
        </div>
      </div>
      <section className="panel editor-panel">
        <h2>Client details</h2>
        <ManagementForm kind="client" />
      </section>
    </>
  );
}
