export type FormState = {
  error?: string;
  message?: string;
  retryAt?: number;
  terminal?: boolean;
  savedInvoiceNumber?: string;
};
export const initialFormState: FormState = {};

export function validNewPassword(value: string) {
  return [...value].length >= 12 && new TextEncoder().encode(value).length <= 72;
}

export function credentials(form: FormData, signup = false) {
  const rawEmail = form.get("email");
  const password = form.get("password");
  if (typeof rawEmail !== "string" || typeof password !== "string") return null;
  const email = rawEmail.trim();
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return null;
  if (!password || password.length > 128 || (signup && !validNewPassword(password)))
    return null;
  return { email, password };
}

export function companyName(form: FormData) {
  const value = form.get("name");
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name.length > 0 && [...name].length <= 200 ? name : null;
}

export function confirmationPayload(
  form: FormData,
): { code: string } | { token_hash: string; type: "email" | "signup" } | null {
  const code = form.get("code");
  const token = form.get("token_hash");
  const type = form.get("type");
  if (code && typeof code === "string" && code.length <= 2048 && !token)
    return { code };
  if (
    !code &&
    typeof token === "string" &&
    /^[A-Za-z0-9_-]{20,512}$/.test(token) &&
    (type === "email" || type === "signup")
  )
    return { token_hash: token, type };
  return null;
}
