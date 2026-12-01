// Test-only fault injection into the disposable local database. No application
// backdoor, production environment switch, API secret or weaker RLS policy.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { localSettings } from "./auth-helpers";

export function blockInvoiceLookup(invoiceId: string, userId: string, missing = false) {
  localSettings(); // Refuses hosted Auth/database endpoints.
  if (existsSync("supabase/.temp/project-ref") ||
      !/^project_id\s*=\s*"smartcollect-lite-auth-test"$/m.test(readFileSync("supabase/config.toml", "utf8")) ||
      ![invoiceId, userId].every((id) => /^[0-9a-f-]{36}$/i.test(id)))
    throw new Error("Fault injection requires the unlinked disposable local test project.");
  const name = `lookup_fault_${randomUUID().replaceAll("-", "")}`;
  function sql(input: string) {
    try {
      return execFileSync("docker", ["--host=unix:///var/run/docker.sock", "exec", "-i",
        "supabase_db_smartcollect-lite-auth-test", "psql", "-U", "postgres", "-d", "postgres", "-X", "-qtA", "-v", "ON_ERROR_STOP=1"],
      { input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], timeout: 15000 });
    } catch { throw new Error("Disposable local invoice-lookup fault setup/check failed."); }
  }
  sql(`begin;
    create function private.${name}() returns boolean language plpgsql security invoker set search_path='' as $$
    begin
      ${missing ? "return false;" : "raise exception 'Test-only transient invoice lookup timeout' using errcode='57014';"}
    end; $$;
    revoke all on function private.${name}() from public;
    grant execute on function private.${name}() to authenticated;
    create policy ${name} on public.invoices as restrictive for select to authenticated
      using(case when id='${invoiceId}'::uuid and auth.uid()='${userId}'::uuid
        then private.${name}() else true end);
    commit;`);
  let active = true;
  return { cleanup: () => {
    if (!active) return;
    sql(`begin; drop policy ${name} on public.invoices; drop function private.${name}(); commit;`);
    active = false;
  } };
}
