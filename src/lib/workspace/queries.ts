import "server-only";
import { cache } from "react";
import { requireWorkspace } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import type { Client, Invoice } from "@/lib/supabase/database";

// Explicit paging avoids silently truncating totals at PostgREST's row limit.
export const workspaceData = cache(async () => {
  const { user, company } = await requireWorkspace();
  const db = await createClient();
  async function read(table: "clients" | "invoices") {
    const rows: (Client | Invoice)[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await db
        .from(table)
        .select("*")
        .eq("company_id", company.id)
        .order("id")
        .range(offset, offset + 499);
      if (error)
        throw new Error(
          "We couldn’t load your company data. Please try again.",
        );
      rows.push(...data);
      if (data.length < 500) return rows;
    }
  }
  const [clients, invoices] = await Promise.all([
    read("clients"),
    read("invoices"),
  ]);
  return {
    user,
    company,
    clients: (clients as Client[]).sort(
      (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
    ),
    invoices: (invoices as Invoice[]).sort(
      (a, b) =>
        b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id),
    ),
  };
});
