import { resolve } from "node:path";
import { existsSync } from "node:fs";
import {
  runSupabase,
  dockerReadiness,
  printLocalDiagnostics,
  LocalSupabaseError,
  projectRoot,
} from "./lib/local-supabase.mjs";

if (process.argv.includes("--preflight")) {
  try {
    if (existsSync(resolve(projectRoot, "supabase/.temp/project-ref")))
      throw new LocalSupabaseError(
        "LINKED_PROJECT",
        "Refusing a linked project.",
      );
    const version = runSupabase(["--version"]).trim();
    if (!/^\d+\.\d+\.\d+$/.test(version))
      throw new LocalSupabaseError(
        "CLI_VERSION_INVALID",
        "The pinned CLI returned an unexpected version response.",
      );
    console.log(`Pinned Supabase CLI: ${version}`);
    console.log(`Local Docker: ${dockerReadiness()}`);
  } catch (error) {
    console.error(
      error instanceof LocalSupabaseError
        ? error.message
        : "Local preflight failed; raw output is withheld.",
    );
    process.exitCode = 1;
  }
} else {
  const logIndex = process.argv.indexOf("--startup-log");
  printLocalDiagnostics({
    startupLog: logIndex < 0 ? undefined : process.argv[logIndex + 1],
  });
}
