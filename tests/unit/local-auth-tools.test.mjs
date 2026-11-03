import assert from "node:assert/strict";
import { test } from "node:test";
import { dirname } from "node:path";
import {
  supabaseCommand,
  runSupabase,
  localEnvironment,
  failureCategory,
  dockerReadiness,
  containerStates,
} from "../../scripts/lib/local-supabase.mjs";

const sensitive = "never-print-this-credential";
const validStatus = {
  API_URL: "http://127.0.0.1:54321",
  MAILPIT_URL: "http://127.0.0.1:54324",
  PUBLISHABLE_KEY: "sb_publishable_fixture",
  SECRET_KEY: sensitive,
  SERVICE_ROLE_KEY: sensitive,
  JWT_SECRET: sensitive,
  DB_URL: `postgresql://postgres:${sensitive}@localhost/postgres`,
};
const success = (stdout) => () => ({ status: 0, stdout, stderr: "" });
function failsSafely(action, code) {
  assert.throws(action, (error) => {
    assert.equal(error.code, code);
    assert.ok(!error.message.includes(sensitive));
    return true;
  });
}

test("pinned CLI works when PATH has Node but no global Supabase executable", () => {
  const env = { ...process.env, PATH: dirname(process.execPath) };
  delete env.SUPABASE_CLI_PATH;
  const command = supabaseCommand(env);
  assert.equal(command.file, process.execPath);
  assert.match(
    command.prefix[0],
    /node_modules[/\\]supabase[/\\]dist[/\\]supabase\.js$/,
  );
  assert.equal(runSupabase(["--version"], { env }).trim(), "2.122.1");
});

test("explicit CLI override remains supported", () => {
  assert.deepEqual(
    supabaseCommand({ SUPABASE_CLI_PATH: "/local/pinned-cli" }),
    { file: "/local/pinned-cli", prefix: [] },
  );
});

test("missing executable, permissions and timeouts have distinct safe diagnostics", () => {
  for (const [errno, code] of [
    ["ENOENT", "CLI_NOT_FOUND"],
    ["EACCES", "CLI_NOT_EXECUTABLE"],
    ["ETIMEDOUT", "CLI_TIMEOUT"],
  ]) {
    failsSafely(
      () =>
        runSupabase(["status"], {
          execute: () => ({
            error: { code: errno, message: sensitive },
            stderr: sensitive,
          }),
        }),
      code,
    );
  }
});

test("nonzero CLI status reports Docker/readiness cause and exit code without raw output", () => {
  failsSafely(
    () =>
      runSupabase(["status"], {
        execute: () => ({
          status: 1,
          stdout: sensitive,
          stderr: `Cannot connect to the Docker daemon. ${sensitive}`,
        }),
      }),
    "DOCKER_UNAVAILABLE",
  );
  failsSafely(
    () =>
      runSupabase(["status"], {
        execute: () => ({
          status: 1,
          stdout: sensitive,
          stderr: `container is not ready: unhealthy ${sensitive}`,
        }),
      }),
    "STACK_UNHEALTHY",
  );
  assert.throws(
    () =>
      runSupabase(["status"], {
        execute: () => ({ status: 7, stdout: sensitive, stderr: sensitive }),
      }),
    /exited 7/,
  );
});

test("malformed JSON and missing fields are different from CLI launch/startup errors", () => {
  failsSafely(
    () => localEnvironment(`not JSON ${sensitive}`),
    "STATUS_JSON_INVALID",
  );
  for (const value of [null, [], {}, { API_URL: validStatus.API_URL }]) {
    failsSafely(
      () => localEnvironment(JSON.stringify(value)),
      "STATUS_FIELDS_MISSING",
    );
  }
});

test("status exports only the four public app/test variables", () => {
  const output = localEnvironment(JSON.stringify(validStatus));
  assert.equal(output.split("\n").filter(Boolean).length, 4);
  assert.match(output, /^NEXT_PUBLIC_SUPABASE_URL=/);
  assert.ok(!output.includes(sensitive));
  assert.ok(!output.includes("SERVICE_ROLE_KEY"));
  assert.ok(!output.includes("DB_URL"));
});

test("status rejects remote/credential-bearing origins and private or legacy keys", () => {
  for (const url of [
    "https://cloud.supabase.co",
    `http://user:${sensitive}@localhost:54321`,
    "http://127.0.0.1:54321/path",
    "bad",
  ]) {
    failsSafely(
      () => localEnvironment(JSON.stringify({ ...validStatus, API_URL: url })),
      "STATUS_URL_INVALID",
    );
  }
  for (const key of [
    "sb_secret_fixture",
    "eyJlegacy",
    `${validStatus.PUBLISHABLE_KEY}\nSECRET_KEY=${sensitive}`,
  ]) {
    failsSafely(
      () =>
        localEnvironment(
          JSON.stringify({ ...validStatus, PUBLISHABLE_KEY: key }),
        ),
      "STATUS_KEY_INVALID",
    );
  }
});

test("Docker probe uses the local daemon and hides raw failures", () => {
  let called;
  assert.equal(
    dockerReadiness((file, args, options) => {
      called = { file, args, options };
      return { status: 0, stdout: "28.4.0\n" };
    }),
    "28.4.0",
  );
  assert.equal(called.args[0], "--host=unix:///var/run/docker.sock");
  assert.equal(called.options.env.DOCKER_CONTEXT, undefined);
  failsSafely(
    () => dockerReadiness(() => ({ status: 1, stderr: sensitive })),
    "DOCKER_UNAVAILABLE",
  );
});

test("container diagnostics whitelist only state, health and numeric exit status", () => {
  const lines = containerStates(
    success(
      JSON.stringify({
        status: "running",
        health: "healthy",
        exitCode: 0,
        Env: [sensitive],
        Log: [sensitive],
      }),
    ),
  );
  assert.equal(lines.length, 5);
  assert.ok(
    lines.every((line) =>
      line.includes("status=running, health=healthy, exit=0"),
    ),
  );
  assert.ok(!lines.join().includes(sensitive));
  const untrusted = containerStates(
    success(
      JSON.stringify({
        status: sensitive,
        health: sensitive,
        exitCode: sensitive,
      }),
    ),
  );
  assert.ok(untrusted.every((line) => line.includes("unknown")));
  assert.ok(!untrusted.join().includes(sensitive));
  assert.ok(
    containerStates(() => ({ status: 1, stderr: sensitive })).every((line) =>
      line.includes("missing or inaccessible"),
    ),
  );
});

test("private startup logs produce controlled root-cause categories only", () => {
  for (const [message, code] of [
    ["no space left on device", "DISK_FULL"],
    ["port is already allocated", "PORT_IN_USE"],
    ["failed to pull docker image", "IMAGE_PULL_FAILED"],
    ["HealthCheckTimeoutError", "STACK_UNHEALTHY"],
    ["No such container", "STACK_NOT_RUNNING"],
    ["ERROR SQLSTATE 42501", "MIGRATION_FAILED"],
    [sensitive, "CLI_EXIT_FAILED"],
  ])
    assert.equal(failureCategory(`${message}\n${sensitive}`), code);
});
