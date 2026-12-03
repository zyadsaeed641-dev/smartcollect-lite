import { validNewPassword } from "./validation.ts";

// Link syntax only. Supabase must verify every proof before it authorizes a session.
export type LinkProof =
  | { code: string }
  | { token_hash: string; type: "signup" | "email" | "recovery" };
export type LinkPurpose = "confirmation" | "recovery";
export function parseLink(
  params: URLSearchParams,
  purpose: LinkPurpose,
): LinkProof | null {
  if (params.has("error") || params.has("error_code")) return null;
  for (const key of ["code", "token_hash", "type"])
    if (params.getAll(key).length > 1) return null;
  const code = params.get("code");
  const token = params.get("token_hash");
  const type = params.get("type");
  if (code && /^[A-Za-z0-9_-]{1,2048}$/.test(code) && !token && !type)
    return { code };
  if (
    !code &&
    token &&
    /^[A-Za-z0-9_-]{20,512}$/.test(token) &&
    (purpose === "recovery"
      ? type === "recovery"
      : type === "signup" || type === "email")
  )
    return { token_hash: token, type: type as "signup" | "email" | "recovery" };
  return null;
}
export function decodeProof(
  value: string | undefined,
  purpose: LinkPurpose,
): LinkProof | null {
  if (!value || value.length > 4000) return null;
  try {
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return null;
    const params = new URLSearchParams();
    for (const key of ["code", "token_hash", "type"])
      if (key in parsed) {
        if (typeof parsed[key] !== "string") return null;
        params.set(key, parsed[key]);
      }
    return parseLink(params, purpose);
  } catch {
    return null;
  }
}
export function emailAddress(form: FormData) {
  const raw = form.get("email");
  if (typeof raw !== "string") return null;
  const email = raw.trim();
  return email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? email
    : null;
}
export function newPassword(form: FormData) {
  const password = form.get("password");
  const confirm = form.get("confirm_password");
  return typeof password === "string" &&
    validNewPassword(password) &&
    password === confirm
    ? password
    : null;
}
export function cooldownRemaining(value: string | undefined, now = Date.now()) {
  const until = Number(value);
  return Number.isFinite(until) && until > now && until <= now + 60_000
    ? until
    : 0;
}
// Claims here must come from auth.getClaims(), never a decoded browser cookie.
export function hasRecoveryMethod(claims: Record<string, unknown> | undefined) {
  return (
    Array.isArray(claims?.amr) &&
    claims.amr.some(
      (entry: unknown) =>
        !!entry &&
        typeof entry === "object" &&
        "method" in entry &&
        entry.method === "recovery",
    )
  );
}

// Both sent and rejected requests use the same feedback to avoid account enumeration.
export function emailRequestFeedback(kind: LinkPurpose) {
  return kind === "confirmation"
    ? "If this address needs confirmation and email delivery is available, a link may arrive shortly. Check spam too. If nothing arrives, email sending may be limited; wait before retrying, or sign in if you are already confirmed."
    : "If this account can receive recovery emails and email delivery is available, a reset link may arrive shortly. Check spam too. If nothing arrives, email sending may be limited; wait before retrying.";
}

export function emailSendingLimited(error: { status?: number; code?: string } | null) {
  return error?.status === 429 || error?.code === "over_email_send_rate_limit";
}
