// Spawn a fresh Node process: Next build workers cannot inherit --env-file flags.
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { spawnSync } from "node:child_process";
const settings = parseEnv(readFileSync(".env.test.local", "utf8"));
for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "TEST_MAILPIT_URL"]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(settings[name]).hostname))
    throw new Error("Only local test services are allowed.");
}
const [command, ...args] = process.argv.slice(2);
if (!command) throw new Error("Pass the local test/build command to run.");
const result = spawnSync(command, args, {
  env: { ...process.env, ...settings },
  stdio: "inherit",
});
if (result.error) throw new Error("Could not start local test command.");
process.exit(result.status ?? 1);
