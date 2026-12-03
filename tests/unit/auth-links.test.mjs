import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import {
  parseLink,
  decodeProof,
  newPassword,
  emailAddress,
  cooldownRemaining,
  hasRecoveryMethod,
  emailRequestFeedback,
  emailSendingLimited,
} from "../../src/lib/auth/links.ts";
const token = "a".repeat(64);
const form = (values) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};
test("link parsing separates confirmation and recovery and rejects ambiguity and provider errors", () => {
  for (const type of ["signup", "email"])
    assert.deepEqual(
      parseLink(
        new URLSearchParams({ token_hash: token, type }),
        "confirmation",
      ),
      { token_hash: token, type },
    );
  assert.deepEqual(
    parseLink(
      new URLSearchParams({ token_hash: token, type: "recovery" }),
      "recovery",
    ),
    { token_hash: token, type: "recovery" },
  );
  for (const purpose of ["confirmation", "recovery"]) {
    assert.deepEqual(
      parseLink(new URLSearchParams({ code: "a-code" }), purpose),
      { code: "a-code" },
    );
    for (const input of [
      "code=one&code=two",
      `code=one&token_hash=${token}`,
      "code=%3Cscript%3E",
      "code=" + "a".repeat(2049),
      `token_hash=${token}&type=recovery&type=email`,
      "error=access_denied&code=valid",
      "error_code=otp_expired",
      `token_hash=short&type=email`,
    ])
      assert.equal(parseLink(new URLSearchParams(input), purpose), null);
  }
  assert.equal(
    parseLink(
      new URLSearchParams({ token_hash: token, type: "signup" }),
      "recovery",
    ),
    null,
  );
  assert.equal(
    parseLink(
      new URLSearchParams({ token_hash: token, type: "recovery" }),
      "confirmation",
    ),
    null,
  );
});
test("untrusted proof cookies are bounded, structured and never authorization by themselves", () => {
  assert.deepEqual(
    decodeProof(
      JSON.stringify({ token_hash: token, type: "recovery" }),
      "recovery",
    ),
    { token_hash: token, type: "recovery" },
  );
  for (const input of [
    undefined,
    "bad",
    "null",
    "[]",
    '"string"',
    "x".repeat(4001),
    JSON.stringify({ code: { bad: "object" } }),
    JSON.stringify({ token_hash: token, type: "signup" }),
  ])
    assert.equal(decodeProof(input, "recovery"), null);
});
test("password reset requires matching passwords within the signup limits without trimming", () => {
  for (const value of ["x".repeat(12), "x".repeat(72), "é".repeat(36), "  a password  "])
    assert.equal(
      newPassword(form({ password: value, confirm_password: value })),
      value,
    );
  for (const value of ["", "short", "x".repeat(73), "é".repeat(37)])
    assert.equal(
      newPassword(form({ password: value, confirm_password: value })),
      null,
    );
  assert.equal(
    newPassword(
      form({ password: "Long-enough-123", confirm_password: "Different-123" }),
    ),
    null,
  );
  assert.equal(
    newPassword(
      form({
        password: new Blob(["file"]),
        confirm_password: "Long-enough-123",
      }),
    ),
    null,
  );
});
test("email requests validate syntax and cooldowns reject malformed or unreasonable values", () => {
  assert.equal(
    emailAddress(form({ email: " a@example.invalid " })),
    "a@example.invalid",
  );
  for (const email of [
    "bad",
    "a b@example.invalid",
    "a@b",
    "x".repeat(321) + "@example.invalid",
    new Blob(["file"]),
  ])
    assert.equal(emailAddress(form({ email })), null);
  assert.equal(cooldownRemaining("60000", 1000), 60000);
  for (const value of [
    undefined,
    "NaN",
    "Infinity",
    "1",
    "-1",
    "9999999999999",
  ])
    assert.equal(cooldownRemaining(value, 1000), 0);
});
test("PKCE password reset requires verified recovery AMR rather than a caller-controlled redirect type", () => {
  assert.equal(
    hasRecoveryMethod({ amr: [{ method: "recovery", timestamp: 1 }] }),
    true,
  );
  for (const claims of [
    undefined,
    {},
    { redirectType: "recovery" },
    { amr: [{ method: "password" }] },
    { amr: [{ method: "otp" }] },
    { amr: "recovery" },
    { amr: [null, "recovery"] },
  ])
    assert.equal(hasRecoveryMethod(claims), false);
});
test("checked-in hosted templates produce canonical token-hash callback links for each purpose", () => {
  for (const [purpose, file, type, path] of [
    ["confirmation", "confirmation.html", "email", "/auth/confirm"],
    ["recovery", "recovery.html", "recovery", "/auth/recovery"],
  ]) {
    const source = readFileSync(
      new URL("../../supabase/templates/" + file, import.meta.url),
      "utf8",
    );
    const html = source
      .replaceAll("{{ .RedirectTo }}", "http://localhost:3001" + path)
      .replaceAll("{{ .TokenHash }}", token);
    const href = html.match(/href="([^"]+)"/)[1].replaceAll("&amp;", "&");
    const url = new URL(href);
    assert.equal(url.origin, "http://localhost:3001");
    assert.equal(url.pathname, path);
    assert.deepEqual(parseLink(url.searchParams, purpose), {
      token_hash: token,
      type,
    });
    assert.ok(!source.includes("{{ .ConfirmationURL }}"));
  }
});

test("email request feedback is truthful and account-neutral when providers reject delivery", () => {
  for (const purpose of ["confirmation", "recovery"]) {
    const feedback = emailRequestFeedback(purpose);
    assert.ok(feedback.includes("may arrive shortly"));
    assert.ok(feedback.includes("email sending may be limited"));
    assert.ok(!feedback.includes("was sent"));
    assert.ok(!feedback.includes("does not exist"));
  }
  assert.equal(emailSendingLimited({ status: 429 }), true);
  assert.equal(emailSendingLimited({ code: "over_email_send_rate_limit" }), true);
  assert.equal(emailSendingLimited({ status: 400, code: "invalid_credentials" }), false);
  assert.equal(emailSendingLimited(null), false);
});
