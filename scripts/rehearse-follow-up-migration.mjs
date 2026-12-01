// Test infrastructure only. No remote URL, linked project, db push or reset API.
import { spawnSync, execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { failureCategory } from "./lib/local-supabase.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = resolve(root, "test-results/migration-rehearsal");
// Each invocation gets an empty workspace, database, role catalog and volume.
const workdir = mkdtempSync(join(tmpdir(), "smartcollect-migration-rehearsal-"));
const project = `smartcollect-rehearsal-${randomBytes(6).toString("hex")}`;
const container = `supabase_db_${project}`;
const operator = "smartcollect_rehearsal_operator";
const password = randomBytes(32).toString("hex"); // Memory/stdin only, never an artifact or argument.
const tapImage = "supabase/pg_prove:3.36";
const env = { ...process.env };
for (const key of ["DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_TLS", "DOCKER_TLS_VERIFY", "DOCKER_CERT_PATH", "PGPASSWORD", "PGSERVICE", "PGSERVICEFILE", "PGPASSFILE", "DATABASE_URL", "SUPABASE_DB_URL"])
  delete env[key];
env.DOCKER_HOST = "unix:///var/run/docker.sock";
env.SUPABASE_INTERNAL_IMAGE_REGISTRY = "docker.io";
const cliArgs = [join(root, "node_modules/supabase/dist/supabase.js")];
const summary = { status: "running", productionEquivalence: "not established; hosted project not inspected", project,
  tests: [], harnessCanaries: 0, migrations: [], role: operator, cleanup: "pending" };
let phase = "preflight";
let logIndex = 0;
let started = false;

rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true, mode: 0o700 });
// Raw CLI startup output may contain generated local credentials. It remains in
// this private temp directory and is never uploaded or printed.
function save(name, value) {
  writeFileSync(join(output, name), typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
}
function checked(result) {
  if (result.error || result.status !== 0) {
    const codes = [...new Set((result.stderr ?? "").match(/(?:ERROR|FATAL):\s+([A-Z0-9]{5})\b/g) ?? [])];
    const launch = ["ENOENT", "EACCES", "EPERM", "ETIMEDOUT"].includes(result.error?.code) ? `; ${result.error.code}` : "";
    throw new Error(`${phase}: command failed (exit ${result.status ?? "unavailable"}${launch}; ${failureCategory((result.stdout ?? "") + (result.stderr ?? ""))})${codes.length ? `; ${codes.join(", ")}` : ""}. Raw output withheld; inspect safe privilege artifacts.`);
  }
  return result.stdout;
}
function run(file, args, input = "", allowFailure = false) {
  const result = spawnSync(file, args, { cwd: root, env, input, encoding: "utf8", timeout: 180000, maxBuffer: 16 * 1024 * 1024 });
  writeFileSync(join(workdir, `private-${++logIndex}.log`), (result.stdout ?? "") + (result.stderr ?? ""), { mode: 0o600 });
  return allowFailure ? result : checked(result);
}
function docker(args, input = "", allowFailure = false) {
  return run("docker", ["--host=unix:///var/run/docker.sock", ...args], input, allowFailure);
}
function cli(args, allowFailure = false) {
  return run(process.execPath, [...cliArgs, ...args, "--workdir", workdir], "", allowFailure);
}
function psqlArgs(asOperator) {
  const args = ["exec", "-i", container];
  if (asOperator === true) return [...args, "sh", "-c", `IFS= read -r PGPASSWORD; export PGPASSWORD; exec psql -h 127.0.0.1 -U ${operator} -d postgres -X -qtA -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate`];
  return [...args, "psql", "-U", asOperator === "harness" ? "postgres" : "supabase_admin", "-d", "postgres", "-X", "-qtA", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=sqlstate"];
}
function sql(text, asOperator = false, allowFailure = false) {
  return docker(psqlArgs(asOperator), (asOperator === true ? password + "\n" : "") + text, allowFailure);
}
function jsonSql(text, asOperator = false) { return JSON.parse(sql(text, asOperator).trim()); }
function sqlFile(path, asOperator = false) { return sql(readFileSync(join(root, path), "utf8"), asOperator); }
const profileQuery = (identity = "current_user") => `select jsonb_build_object('session_user',session_user,'current_user',current_user,'inspected_role',${identity},
 'attributes',(select to_jsonb(r) from (select rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls from pg_roles where rolname=${identity}) r),
 'superuser_membership',exists(select 1 from pg_roles r where r.rolsuper and pg_has_role(${identity},r.oid,'MEMBER')),
 'memberships',coalesce((select jsonb_agg(jsonb_build_object('role',pg_get_userbyid(roleid),'grantor',pg_get_userbyid(grantor),'admin',admin_option,'inherit',inherit_option,'set',set_option)) from pg_auth_members where member=(${identity}::regrole)::oid),'[]'::jsonb),
 'database_owner',(select pg_get_userbyid(datdba) from pg_database where datname=current_database()),
 'schema_owners',(select jsonb_object_agg(nspname,pg_get_userbyid(nspowner)) from pg_namespace where nspname in ('public','auth','extensions')),
 'auth_usage',has_schema_privilege(${identity},'auth','USAGE'),
 'auth_usage_grant_option',has_schema_privilege(${identity},'auth','USAGE WITH GRANT OPTION'),
 'public_default_acls',coalesce((select jsonb_agg(jsonb_build_object('kind',defaclobjtype,'acl',defaclacl::text)) from pg_default_acl where defaclrole=(${identity}::regrole)::oid and defaclnamespace='public'::regnamespace),'[]'::jsonb));`;
function assertOperator(profile) {
  if (profile.session_user !== operator || profile.current_user !== operator || profile.attributes.rolsuper || profile.superuser_membership)
    throw new Error("Migration execution must use a real NOSUPERUSER login with no superuser membership.");
}
function tap(name, text, expected) {
  if (/^#?\s*(?:ok|not ok).*#\s*(?:SKIP|TODO)\b/im.test(text)) throw new Error(`${name}: skipped/TODO assertions are forbidden.`);
  const perl = 'my $h=TAP::Harness->new({exec=>["cat"],verbosity=>1});my $a=$h->runtests("/dev/stdin");print "ASSERTIONS=".$a->total."\n";exit($a->has_errors || $a->skipped || $a->todo ? 1 : 0);';
  const result = docker(["run", "--rm", "--network", "none", "-i", "--entrypoint", "perl", tapImage, "-MTAP::Harness", "-e", perl], text, true);
  const count = Number(result.stdout?.match(/^ASSERTIONS=(\d+)/m)?.[1]);
  if (expected !== null) { save(`${name}.tap`, text); save(`${name}.harness.log`, (result.stdout ?? "") + (result.stderr ?? "")); }
  if (result.status !== 0 || !Number.isSafeInteger(count) || (expected !== null && count !== expected)) throw new Error(`${name}: TAP validation failed${expected !== null ? ` (expected ${expected} assertions)` : ""}.`);
  return count;
}
function suite(path, count, asOperator = false) {
  phase = path;
  const name = path.split("/").at(-1).replace(/\.test\.sql$/, "");
  const assertions = tap(name, sqlFile(path, asOperator), count);
  summary.tests.push({ name, assertions, status: "passed", login: asOperator === true ? operator : asOperator === "harness" ? "postgres (NOSUPERUSER); tenant requests SET ROLE authenticated/anon" : "local fixture administrator" });
  console.log(`${name}: ${assertions} assertions passed`);
}
function asyncSql(text) {
  return new Promise((resolvePromise, reject) => {
    const child = execFile("docker", ["--host=unix:///var/run/docker.sock", ...psqlArgs("harness")], { cwd: root, env, encoding: "utf8", timeout: 60000, maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) { reject(new Error(`${phase}: concurrent synthetic RPC session failed; raw output withheld.`)); return; }
      resolvePromise({ stdout, stderr });
    });
    child.stdin.on("error", () => {});
    child.stdin.end(text);
  });
}

try {
  if (process.argv.length !== 2) throw new Error("This rehearsal accepts no target, URL, profile or project arguments.");
  docker(["info", "--format", "{{.ServerVersion}}"]);
  const cliVersion = run(process.execPath, [...cliArgs, "--version"]).trim();
  if (cliVersion !== "2.122.1") throw new Error("Review the rehearsal before changing the pinned Supabase CLI version.");
  summary.cliVersion = cliVersion;
  cli(["init"]);
  const configPath = join(workdir, "supabase/config.toml");
  let config = readFileSync(configPath, "utf8").replace(/^project_id\s*=.*$/m, `project_id = "${project}"`).replace(/major_version\s*=\s*\d+/, "major_version = 17");
  // Dedicated ports, distinct from the application's local Auth/E2E stack.
  config = config.replace(/\b543(\d\d)\b/g, (_, suffix) => `573${suffix}`);
  config = config.replace(/(\[db.seed\][\s\S]*?enabled\s*=\s*)true/, "$1false");
  writeFileSync(configPath, config, { mode: 0o600 });
  if (existsSync(join(workdir, "supabase/.temp/project-ref")) || (existsSync(join(workdir, "supabase/migrations")) && readdirSync(join(workdir, "supabase/migrations")).some((file) => file.endsWith(".sql"))))
    throw new Error("Bootstrap workspace must be unlinked and contain no application migrations.");
  if (docker(["container", "inspect", container, "--format", "{{.Id}}"], "", true).status === 0 ||
      docker(["volume", "inspect", container, "--format", "{{.Name}}"], "", true).status === 0)
    throw new Error("Refusing to reuse an existing container or database volume, even on a generated-name collision.");
  phase = "start brand-new local PostgreSQL";
  started = true;
  cli(["db", "start"]);
  const image = JSON.parse(docker(["inspect", container, "--format", '{{json .Config.Image}}']));
  if (!/^(?:docker\.io\/)?supabase\/postgres:17\.11\.0\.006$/.test(image)) throw new Error("Unexpected PostgreSQL image; review the execution profile.");
  save("image.json", { image, id: docker(["inspect", container, "--format", "{{.Image}}"] ).trim(), server: jsonSql("select to_jsonb(version());") });
  // Capture the local reference before assigning ownership to the test operator.
  const reference = jsonSql(profileQuery("'postgres'::name"));
  save("local-postgres-reference.json", reference);
  phase = "trusted local role/bootstrap setup";
  sqlFile("tests/migration-rehearsal/bootstrap.sql");
  sql(`alter role ${operator} password '${password}';`);
  const before = jsonSql(profileQuery(), true); assertOperator(before); save("operator-before.json", before);
  docker(["pull", tapImage]);
  phase = "TAP harness canaries";
  for (const [name, input, pass] of [
    ["valid", "1..1\nok 1 - valid\n", true], ["failure", "1..1\nnot ok 1 - failure\n", false],
    ["missing-plan", "ok 1 - no plan\n", false], ["truncated", "1..2\nok 1 - truncated\n", false],
    ["skip", "1..1\nok 1 - omitted # SKIP forbidden\n", false], ["todo", "1..1\nnot ok 1 - deferred # TODO forbidden\n", false],
  ]) {
    let accepted = true; try { tap(`canary-${name}`, input, null); } catch { accepted = false; }
    if (accepted !== pass) throw new Error(`TAP canary ${name} was handled incorrectly.`);
    summary.harnessCanaries++;
  }
  suite("tests/migration-rehearsal/operator-before.test.sql", 20, true);
  const migrations = ["20261103000100_company_invoice_schema.sql", "20261103000200_tenant_access_policies.sql", "20261104000100_atomic_invoice_creation.sql", "20261105000100_manual_follow_up_messages.sql"];
  for (const file of migrations) {
    if (file === migrations.at(-1)) { phase = "seed synthetic legacy data before PR #14"; sqlFile("tests/migration-rehearsal/seed-before-proposal.sql"); }
    phase = `non-superuser execution: ${file}`;
    const contents = readFileSync(join(root, "supabase/migrations", file), "utf8");
    const guard = `select jsonb_build_object('session_user',session_user,'current_user',current_user,'attributes',(select jsonb_build_object('rolsuper',rolsuper) from pg_roles where rolname=current_user),'superuser_membership',exists(select 1 from pg_roles where rolsuper and pg_has_role(current_user,oid,'MEMBER')));`;
    const result = sql(`${guard}\n${contents}\n${guard}`, true, true);
    checked(result);
    if (/WARNING:/.test(result.stderr)) throw new Error(`${file}: privilege warning; migration rehearsal must fail closed.`);
    const logins = result.stdout.trim().split("\n").map((line) => JSON.parse(line));
    if (logins.length !== 2) throw new Error("Expected before/after login proof for each unchanged migration.");
    logins.forEach(assertOperator);
    summary.migrations.push({ file, sha256: createHash("sha256").update(contents).digest("hex"), execution: logins });
    console.log(`${file}: executed as ${operator} (NOSUPERUSER)`);
  }
  const after = jsonSql(profileQuery(), true); assertOperator(after); save("operator-after.json", after);
  suite("tests/migration-rehearsal/operator-after.test.sql", 24, true);
  save("writer-after.json", jsonSql(`select jsonb_build_object(
    'attributes',(select to_jsonb(r) from (select rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls from pg_roles where rolname='smartcollect_follow_up_writer') r),
    'rpc',(select jsonb_build_object('owner',pg_get_userbyid(proowner),'security_definer',prosecdef,'settings',proconfig,'acl',proacl::text) from pg_proc where oid='public.record_manual_follow_up(uuid,uuid,timestamptz,text,text,public.follow_up_channel,boolean)'::regprocedure),
    'members',(select jsonb_agg(jsonb_build_object('member',pg_get_userbyid(member),'grantor',pg_get_userbyid(grantor),'admin',admin_option,'inherit',inherit_option,'set',set_option)) from pg_auth_members where roleid='smartcollect_follow_up_writer'::regrole),
    'policies',(select jsonb_agg(jsonb_build_object('table',tablename,'command',cmd,'using',qual,'check',with_check)) from pg_policies where 'smartcollect_follow_up_writer'=any(roles)),
    'authenticated_subject_insert',has_column_privilege('authenticated','public.follow_up_history','subject','INSERT'),
    'authenticated_request_insert',has_column_privilege('authenticated','public.follow_up_history','request_id','INSERT'),
    'writer_public_create',has_schema_privilege('smartcollect_follow_up_writer','public','CREATE'),
    'writer_payment_update',has_column_privilege('smartcollect_follow_up_writer','public.invoices','paid_amount_minor','UPDATE'));`));
  suite("tests/migration-rehearsal/preservation.test.sql", 5);
  const harness = jsonSql(profileQuery(), "harness");
  if (harness.attributes.rolsuper || harness.superuser_membership || jsonSql("select to_jsonb(pg_has_role(current_user,'smartcollect_follow_up_writer','SET'));", "harness"))
    throw new Error("The pgTAP harness must be NOSUPERUSER and unable to SET ROLE to writer.");
  save("regression-harness.json", harness);
  for (const [file, count] of [["atomic_invoice_creation", 24], ["manual_follow_up_messages", 71], ["tenant_isolation", 117]])
    suite(`supabase/tests/database/${file}.test.sql`, count, "harness");

  phase = "independent committed RPC sessions and uncertain lookup";
  const auth = `set role authenticated; set request.jwt.claims='{"sub":"f0000000-0000-4000-8000-000000000001","role":"authenticated"}';`;
  const rpc = "select row_to_json(r) from public.record_manual_follow_up('a1000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000001','2026-01-01T12:00:00Z','Rehearsal reminder','Exact synthetic body','email',true) r;";
  const concurrent = await Promise.all([asyncSql(auth + rpc), asyncSql(auth + rpc)]);
  // First response is deliberately ignored after successful commit. This is a
  // SQL retry rehearsal, not a claim to inject an HTTP failure into the browser.
  const retained = JSON.parse(concurrent[1].stdout.trim());
  sql("create table rehearsal.committed_snapshot as select to_jsonb(h) history from public.follow_up_history h where request_id='a1000000-0000-4000-8000-000000000001';");
  sql(`create function private.rehearsal_lookup_fault() returns boolean language plpgsql security invoker set search_path='' as $$begin raise exception 'Synthetic transient lookup failure' using errcode='57014'; end;$$;
    revoke all on function private.rehearsal_lookup_fault() from public;
    grant execute on function private.rehearsal_lookup_fault() to authenticated;
    create policy rehearsal_lookup_fault on public.invoices as restrictive for select to authenticated
      using(case when id='d1000000-0000-4000-8000-000000000001' and auth.uid()='f0000000-0000-4000-8000-000000000001' then private.rehearsal_lookup_fault() else true end);`);
  try {
    const failed = sql(auth + "select id from public.invoices where id='d1000000-0000-4000-8000-000000000001';", "harness", true);
    if (failed.status === 0 || !/ERROR:\s+57014\b/.test(failed.stderr)) throw new Error("Expected a real transient 57014 invoice lookup failure.");
    summary.transientLookupSQLSTATE = "57014";
  } finally { sql("drop policy rehearsal_lookup_fault on public.invoices; drop function private.rehearsal_lookup_fault();"); }
  sql(auth + "update public.invoices set status='paid',paid_amount_minor=total_amount_minor,paid_at=now() where id='d1000000-0000-4000-8000-000000000001';", "harness");
  sql("create table rehearsal.paid_snapshot as select to_jsonb(i) invoice from public.invoices i where id='d1000000-0000-4000-8000-000000000001';");
  const replay = JSON.parse(sql(auth + rpc, "harness").trim());
  if (JSON.stringify(replay) !== JSON.stringify(retained)) throw new Error("Committed retry did not return the exact original record.");
  summary.concurrentRPCSessions = 2; summary.exactPaidReplay = true;
  sql("grant usage on schema rehearsal to postgres; grant select on all tables in schema rehearsal to postgres; grant execute on function rehearsal.snapshot() to postgres;");
  suite("tests/migration-rehearsal/committed-retry.test.sql", 12, "harness");
  summary.status = "passed";
  summary.assertions = summary.tests.reduce((total, test) => total + test.assertions, 0);
} catch (error) {
  summary.status = "failed"; summary.failedPhase = phase;
  console.error(error instanceof Error ? error.message : "Rehearsal failed; raw output withheld.");
  process.exitCode = 1;
} finally {
  phase = "cleanup only this generated local project";
  if (started) {
    const stopped = cli(["stop", "--project-id", project, "--no-backup"], true);
    summary.cleanup = stopped.status === 0 ? "passed: generated containers/volumes removed" : "failed: generated local stack may remain";
    if (stopped.status !== 0) { summary.status = "failed"; process.exitCode = 1; }
  } else summary.cleanup = "no database was started";
  summary.assertions = summary.tests.reduce((total, test) => total + test.assertions, 0);
  save("summary.json", summary);
  // Credential-bearing raw logs/config are intentionally not artifacts.
  rmSync(workdir, { recursive: true, force: true });
  console.log(`Migration rehearsal ${summary.status}; ${summary.assertions ?? 0} assertions; ${summary.harnessCanaries} harness canaries. ${summary.cleanup}.`);
}
