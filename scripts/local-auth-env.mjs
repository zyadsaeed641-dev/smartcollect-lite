// Capture CLI status privately; export ONLY public values, never secrets/admin keys.
import { execFileSync } from "node:child_process";
import { writeFileSync, appendFileSync, chmodSync, existsSync } from "node:fs";
if (existsSync("supabase/.temp/project-ref"))
  throw new Error("Refusing a linked project.");
let status;
try {
  status = JSON.parse(
    execFileSync(
      process.env.SUPABASE_CLI_PATH ?? "supabase",
      ["status", "-o", "json"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    ),
  );
} catch {
  // Do not print captured status or parser snippets: they can contain admin keys.
  throw new Error("Could not read the local Supabase status.");
}
const url = status.API_URL;
const key = status.PUBLISHABLE_KEY;
const mailpit = status.MAILPIT_URL;
for (const value of [url, mailpit]) {
  if (!value || !["127.0.0.1", "localhost"].includes(new URL(value).hostname))
    throw new Error("Local URLs are required.");
}
if (!key?.startsWith("sb_publishable_") || /\s/.test(key))
  throw new Error("Local publishable key unavailable.");
const values = `NEXT_PUBLIC_SUPABASE_URL=${url}\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${key}\nSITE_URL=http://127.0.0.1:3100\nTEST_MAILPIT_URL=${mailpit}\n`;
if (process.argv.includes("--github-env")) {
  if (!process.env.GITHUB_ENV) throw new Error("GITHUB_ENV is required.");
  appendFileSync(process.env.GITHUB_ENV, values);
} else {
  writeFileSync(".env.test.local", values, { mode: 0o600 });
  chmodSync(".env.test.local", 0o600);
}
console.log(
  "Wrote local public application/test settings; values were not printed.",
);
