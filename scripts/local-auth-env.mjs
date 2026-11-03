import { resolve } from "node:path";
// Export ONLY public local settings. Never print raw CLI status or error output.
import { writeFileSync, appendFileSync, chmodSync, existsSync } from "node:fs";
import {
  runSupabase,
  localEnvironment,
  printLocalDiagnostics,
  LocalSupabaseError,
  projectRoot,
} from "./lib/local-supabase.mjs";

try {
  if (existsSync(resolve(projectRoot, "supabase/.temp/project-ref")))
    throw new LocalSupabaseError(
      "LINKED_PROJECT",
      "Refusing a linked project.",
    );
  const values = localEnvironment(runSupabase(["status", "-o", "json"]));
  if (process.argv.includes("--github-env")) {
    if (!process.env.GITHUB_ENV)
      throw new LocalSupabaseError(
        "GITHUB_ENV_MISSING",
        "GITHUB_ENV is required.",
      );
    appendFileSync(process.env.GITHUB_ENV, values);
  } else {
    writeFileSync(resolve(projectRoot, ".env.test.local"), values, {
      mode: 0o600,
    });
    chmodSync(resolve(projectRoot, ".env.test.local"), 0o600);
  }
  console.log(
    "Wrote local public application/test settings; values were not printed.",
  );
} catch (error) {
  console.error(
    error instanceof LocalSupabaseError
      ? error.message
      : "Local settings export failed; raw error output is withheld.",
  );
  printLocalDiagnostics();
  process.exitCode = 1;
}
