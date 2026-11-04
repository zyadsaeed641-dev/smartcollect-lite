// Disposable local test configuration only. Never links a hosted project.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
const file = "supabase/config.toml";
if (existsSync("supabase/.temp/project-ref"))
  throw new Error("Use an unlinked local test checkout.");
let config = readFileSync(file, "utf8");
const project = config.match(/^project_id\s*=\s*"([^"]+)"/m)?.[1];
if (
  ![
    "smartcollect-lite",
    "smartcollect-lite-db-test",
    "smartcollect-lite-auth-test",
  ].includes(project)
)
  throw new Error(
    "This configuration is not the disposable SmartCollect test project.",
  );
config = config.replace(
  /^project_id\s*=.*$/m,
  'project_id = "smartcollect-lite-auth-test"',
);
function set(section, key, value) {
  const heading = `[${section}]`;
  let start = config.indexOf(heading);
  if (start < 0) {
    config += `\n${heading}\n`;
    start = config.indexOf(heading);
  }
  let end = config.indexOf("\n[", start + heading.length);
  if (end < 0) end = config.length;
  let part = config.slice(start, end);
  const line = new RegExp(`^${key}\\s*=.*$`, "m");
  part = line.test(part)
    ? part.replace(line, `${key} = ${value}`)
    : `${part}\n${key} = ${value}\n`;
  config = config.slice(0, start) + part + config.slice(end);
}
set("api", "schemas", '["public"]');
set("db", "major_version", "17");
set("db.seed", "enabled", "false");
set("auth", "site_url", '"http://127.0.0.1:3100"');
set(
  "auth",
  "additional_redirect_urls",
  '["http://127.0.0.1:3100/auth/confirm", "http://127.0.0.1:3100/auth/recovery"]',
);
set("auth", "minimum_password_length", "12");
set("auth.email", "enable_confirmations", "true");
set("auth.email", "max_frequency", '"60s"');
for (const key of [
  "email_sent",
  "sign_in_sign_ups",
  "token_refresh",
  "token_verifications",
])
  set("auth.rate_limit", key, "10000");
for (const section of [
  "realtime",
  "storage",
  "analytics",
  "edge_runtime",
  "studio",
])
  set(section, "enabled", "false");
// Use the default local email body: custom local bodies require an internal
// HTTP template fetch, which is routed through the managed container proxy.
config = config.replace(
  /\n\[auth\.email\.template\.confirmation\][\s\S]*?(?=\n\[|$)/,
  "",
);
writeFileSync(file, config);
console.log(
  "Configured unlinked local Auth test project with email confirmation and Mailpit.",
);
