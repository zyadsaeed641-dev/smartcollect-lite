import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

export const projectRoot = fileURLToPath(new URL("../../", import.meta.url));
export const projectId = "smartcollect-lite-auth-test";
const require = createRequire(import.meta.url);

export class LocalSupabaseError extends Error {
  constructor(code, message) {
    super(`[${code}] ${message}`);
    this.name = "LocalSupabaseError";
    this.code = code;
  }
}

// Direct `node scripts/...` does not receive npm/npx's node_modules/.bin PATH.
// Resolve the installed, lockfile-pinned package and invoke its JS entry with Node.
export function supabaseCommand(env = process.env) {
  if (env.SUPABASE_CLI_PATH) return { file: env.SUPABASE_CLI_PATH, prefix: [] };
  try {
    const manifest = require.resolve("supabase/package.json");
    const { bin } = JSON.parse(readFileSync(manifest, "utf8"));
    return {
      file: process.execPath,
      prefix: [resolve(dirname(manifest), bin.supabase)],
    };
  } catch {
    throw new LocalSupabaseError(
      "CLI_MISSING",
      "The pinned Supabase dependency is missing. Run npm ci.",
    );
  }
}

// Only emit controlled categories, never arbitrary CLI stdout/stderr or JSON.
export function failureCategory(output) {
  if (/no space left|ENOSPC/i.test(output)) return "DISK_FULL";
  if (/address already in use|port is already allocated/i.test(output))
    return "PORT_IN_USE";
  if (
    /cannot connect to the docker daemon|error during connect|permission denied.*docker|docker.*permission denied/i.test(
      output,
    )
  )
    return "DOCKER_UNAVAILABLE";
  if (
    /pull access denied|toomanyrequests|rate limit|failed to pull|manifest unknown|image.*not found/i.test(
      output,
    )
  )
    return "IMAGE_PULL_FAILED";
  if (/healthchecktimeouterror|unhealthy|container is not ready/i.test(output))
    return "STACK_UNHEALTHY";
  if (/no such container|container.*not found|not running/i.test(output))
    return "STACK_NOT_RUNNING";
  if (/SQLSTATE|migration.*failed|failed.*migration/i.test(output))
    return "MIGRATION_FAILED";
  return "CLI_EXIT_FAILED";
}

const guidance = {
  DISK_FULL: "Docker ran out of disk space.",
  PORT_IN_USE: "A required local port is already occupied.",
  DOCKER_UNAVAILABLE: "The local Docker daemon is unavailable or inaccessible.",
  IMAGE_PULL_FAILED:
    "A required container image could not be pulled. Check registry access and rate limits.",
  STACK_UNHEALTHY:
    "A local Supabase container is unhealthy. Check the service states below.",
  STACK_NOT_RUNNING:
    "The disposable local Supabase stack is not running or a container is missing.",
  MIGRATION_FAILED: "Local database migration application failed.",
  CLI_EXIT_FAILED:
    "The CLI command failed; raw output is withheld because it can contain credentials.",
};

export function runSupabase(
  args,
  { env = process.env, execute = spawnSync } = {},
) {
  const command = supabaseCommand(env);
  const result = execute(command.file, [...command.prefix, ...args], {
    cwd: projectRoot,
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 30_000,
    maxBuffer: 4 * 1024 * 1024,
  });
  if (result.error) {
    const code = result.error.code;
    if (code === "ENOENT")
      throw new LocalSupabaseError(
        "CLI_NOT_FOUND",
        "Could not launch the CLI (ENOENT). Run npm ci or correct SUPABASE_CLI_PATH.",
      );
    if (["EACCES", "EPERM"].includes(code))
      throw new LocalSupabaseError(
        "CLI_NOT_EXECUTABLE",
        "The CLI cannot be executed. Check installation permissions.",
      );
    if (code === "ETIMEDOUT")
      throw new LocalSupabaseError(
        "CLI_TIMEOUT",
        "The CLI command timed out after 30 seconds.",
      );
    throw new LocalSupabaseError(
      "CLI_LAUNCH_FAILED",
      "Could not launch the pinned CLI.",
    );
  }
  if (result.status !== 0) {
    const category = failureCategory(
      `${result.stderr ?? ""}\n${result.stdout ?? ""}`,
    );
    const exit = Number.isInteger(result.status)
      ? result.status
      : "interrupted";
    throw new LocalSupabaseError(
      category,
      `Supabase ${args[0]} exited ${exit}. ${guidance[category]}`,
    );
  }
  return result.stdout;
}

export function localEnvironment(json) {
  let status;
  try {
    status = JSON.parse(json);
  } catch {
    throw new LocalSupabaseError(
      "STATUS_JSON_INVALID",
      "CLI status exited successfully but did not return valid JSON. Raw output is withheld.",
    );
  }
  if (!status || typeof status !== "object" || Array.isArray(status))
    throw new LocalSupabaseError(
      "STATUS_FIELDS_MISSING",
      "CLI status must return an object with local API/mail URLs and a publishable key.",
    );
  const fields = ["API_URL", "PUBLISHABLE_KEY", "MAILPIT_URL"];
  const missing = fields.filter(
    (name) => typeof status[name] !== "string" || !status[name],
  );
  if (missing.length)
    throw new LocalSupabaseError(
      "STATUS_FIELDS_MISSING",
      `CLI status is missing required fields: ${missing.join(", ")}.`,
    );
  const urls = {};
  for (const name of ["API_URL", "MAILPIT_URL"]) {
    try {
      const url = new URL(status[name]);
      if (
        !["127.0.0.1", "localhost"].includes(url.hostname) ||
        url.username ||
        url.password ||
        url.protocol !== "http:" ||
        url.pathname !== "/" ||
        url.search ||
        url.hash
      )
        throw new Error();
      urls[name] = url.origin;
    } catch {
      throw new LocalSupabaseError(
        "STATUS_URL_INVALID",
        `CLI status field ${name} must be an HTTP loopback origin without credentials.`,
      );
    }
  }
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(status.PUBLISHABLE_KEY))
    throw new LocalSupabaseError(
      "STATUS_KEY_INVALID",
      "CLI status did not provide a publishable key; private and legacy keys are never exported.",
    );
  return `NEXT_PUBLIC_SUPABASE_URL=${urls.API_URL}\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${status.PUBLISHABLE_KEY}\nSITE_URL=http://127.0.0.1:3100\nTEST_MAILPIT_URL=${urls.MAILPIT_URL}\n`;
}

function docker(args, execute = spawnSync) {
  // Inspect only the local daemon; inherited context/TLS selectors cannot redirect it.
  const env = { ...process.env };
  for (const name of [
    "DOCKER_HOST",
    "DOCKER_CONTEXT",
    "DOCKER_TLS",
    "DOCKER_TLS_VERIFY",
    "DOCKER_CERT_PATH",
  ])
    delete env[name];
  return execute("docker", ["--host=unix:///var/run/docker.sock", ...args], {
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 5000,
  });
}

export function dockerReadiness(execute = spawnSync) {
  const result = docker(["info", "--format", "{{.ServerVersion}}"], execute);
  if (result.error || result.status !== 0)
    throw new LocalSupabaseError(
      "DOCKER_UNAVAILABLE",
      "The local Docker daemon is unavailable or inaccessible. Verify docker info and runner socket permissions.",
    );
  const version = result.stdout.trim();
  return /^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/.test(version)
    ? version
    : "available";
}

export function containerStates(execute = spawnSync) {
  const format =
    '{"status":{{json .State.Status}},"health":{{if .State.Health}}{{json .State.Health.Status}}{{else}}"none"{{end}},"exitCode":{{.State.ExitCode}}}';
  return ["db", "auth", "rest", "kong", "inbucket"].map((service) => {
    const result = docker(
      [
        "inspect",
        "--type=container",
        "--format",
        format,
        `supabase_${service}_${projectId}`,
      ],
      execute,
    );
    if (result.error || result.status !== 0)
      return `${service}: missing or inaccessible`;
    try {
      const data = JSON.parse(result.stdout);
      const status = [
        "created",
        "running",
        "restarting",
        "removing",
        "paused",
        "exited",
        "dead",
      ].includes(data.status)
        ? data.status
        : "unknown";
      const health = ["none", "starting", "healthy", "unhealthy"].includes(
        data.health,
      )
        ? data.health
        : "unknown";
      const exit = Number.isInteger(data.exitCode) ? data.exitCode : "unknown";
      return `${service}: status=${status}, health=${health}, exit=${exit}`;
    } catch {
      return `${service}: diagnostic state unavailable`;
    }
  });
}

export function printLocalDiagnostics({
  startupLog,
  write = console.error,
} = {}) {
  try {
    write(`Local Docker: ${dockerReadiness()}`);
  } catch (error) {
    write(error.message);
    return;
  }
  containerStates().forEach((line) => write(`Local Supabase ${line}`));
  if (startupLog) {
    try {
      const category = failureCategory(readFileSync(startupLog, "utf8"));
      write(`Startup log classification: ${category}. ${guidance[category]}`);
    } catch {
      write("Private startup log unavailable.");
    }
  }
}
