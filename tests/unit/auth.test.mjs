import assert from "node:assert/strict";
import { test } from "node:test";
import {
  companyName,
  credentials,
  confirmationPayload,
} from "../../src/lib/auth/validation.ts";
import { siteOrigin, supabaseConfig } from "../../src/lib/supabase/config.ts";
const form = (values) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};

test("credentials enforce email and sign-up password rules without trimming passwords", () => {
  assert.deepEqual(
    credentials(
      form({ email: "  member@example.invalid  ", password: "  a password  " }),
      true,
    ),
    { email: "member@example.invalid", password: "  a password  " },
  );
  for (const email of [
    "bad",
    "a@b",
    "a b@example.invalid",
    "x".repeat(321) + "@example.invalid",
  ])
    assert.equal(
      credentials(form({ email, password: "Long-enough-password" }), true),
      null,
    );
  assert.equal(
    credentials(form({ email: "a@example.invalid", password: "short" }), true),
    null,
  );
  assert.equal(
    credentials(
      form({ email: "a@example.invalid", password: "x".repeat(129) }),
      true,
    ),
    null,
  );
  assert.ok(
    credentials(form({ email: "a@example.invalid", password: "short" })),
    "existing shorter passwords can sign in",
  );
  assert.equal(
    credentials(
      form({ email: new Blob(["file"]), password: "Long-enough-password" }),
    ),
    null,
  );
});

test("company names are bounded Unicode text and ignore submitted identity fields", () => {
  assert.equal(
    companyName(
      form({ name: "  A studio  ", user_id: "attacker", company_id: "other" }),
    ),
    "A studio",
  );
  assert.equal(companyName(form({ name: " " })), null);
  assert.equal(companyName(form({ name: "x".repeat(201) })), null);
  assert.equal(companyName(form({ name: "界".repeat(200) })), "界".repeat(200));
  assert.equal(companyName(form({ name: new Blob(["file"]) })), null);
});

test("confirmation accepts only bounded PKCE codes or email/signup token hashes", () => {
  const token = "a".repeat(64);
  assert.deepEqual(confirmationPayload(form({ code: "valid-code" })), {
    code: "valid-code",
  });
  assert.deepEqual(
    confirmationPayload(form({ token_hash: token, type: "email" })),
    { token_hash: token, type: "email" },
  );
  for (const values of [
    {},
    { code: "x".repeat(2049) },
    { token_hash: token, type: "recovery" },
    { token_hash: "bad", type: "email" },
    { code: "code", token_hash: token, type: "email" },
  ])
    assert.equal(confirmationPayload(form(values)), null);
});

test("public config rejects secret/legacy keys and non-HTTPS remote URLs", () => {
  const previous = {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    site: process.env.SITE_URL,
  };
  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    for (const key of [
      "sb_secret_do-not-use",
      "eyJlegacy-jwt",
      "",
      "service-role",
    ]) {
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = key;
      assert.equal(supabaseConfig(), null);
    }
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY =
      "sb_publishable_test-placeholder";
    assert.ok(supabaseConfig());
    for (const url of [
      "http://example.supabase.co",
      "https://user:password@example.supabase.co",
      "https://example.supabase.co/auth",
      "not-a-url",
    ]) {
      process.env.NEXT_PUBLIC_SUPABASE_URL = url;
      assert.equal(supabaseConfig(), null);
    }
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
    assert.ok(supabaseConfig());
    for (const url of [
      "https://app.example.invalid",
      "http://localhost:3000",
      "http://localhost:3001",
    ]) {
      process.env.SITE_URL = url;
      assert.equal(siteOrigin(), url);
    }
    for (const url of [
      "//evil.invalid",
      "http://app.example.invalid",
      "https://app.example.invalid/path",
      "https://user:password@app.example.invalid",
    ]) {
      process.env.SITE_URL = url;
      assert.equal(siteOrigin(), null);
    }
  } finally {
    for (const [key, value] of Object.entries({
      NEXT_PUBLIC_SUPABASE_URL: previous.url,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: previous.key,
      SITE_URL: previous.site,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("signup checks the UTF-8 password limit without restricting existing short logins", () => {
  for (const [password, accepted] of [["x".repeat(72), true], ["x".repeat(73), false], ["é".repeat(36), true], ["é".repeat(37), false]]) {
    assert.equal(!!credentials(form({ email: "stage@example.invalid", password }), true), accepted);
  }
});
