import { randomUUID } from "node:crypto";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { Cookie } from "@playwright/test";

export function localSettings() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const mailpit = process.env.TEST_MAILPIT_URL;
  for (const value of [url, mailpit]) {
    if (!value || !["127.0.0.1", "localhost"].includes(new URL(value).hostname))
      throw new Error(
        "Browser tests require the disposable local Supabase stack.",
      );
  }
  if (!key?.startsWith("sb_publishable_"))
    throw new Error("Local publishable key required.");
  return { url: url!, key, mailpit: mailpit! };
}

export async function confirmationLink(
  email: string,
  purpose: "confirmation" | "recovery" = "confirmation",
) {
  const { mailpit } = localSettings();
  for (let tries = 0; tries < 60; tries++) {
    const result = await fetch(
      `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
    ).then((r) => r.json());
    const id = result.messages?.find(
      (message: { Subject: string; ID: string }) =>
        purpose === "recovery"
          ? /reset|recover/i.test(message.Subject)
          : /confirm/i.test(message.Subject),
    )?.ID;
    if (id) {
      const message = await fetch(`${mailpit}/api/v1/message/${id}`).then((r) =>
        r.json(),
      );
      const href = String(message.HTML)
        .match(/href="([^"]+)"/)?.[1]
        ?.replaceAll("&amp;", "&");
      if (
        !href ||
        ![
          "http://127.0.0.1:3100",
          new URL(localSettings().url).origin,
        ].includes(new URL(href).origin)
      )
        throw new Error("Unexpected local confirmation link.");
      return href;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Local confirmation email was not delivered.");
}

export function newCredentials() {
  return {
    email: `phase5-${randomUUID()}@example.invalid`,
    password: `E2e-${randomUUID()}!`,
  };
}

export async function registerAccount({
  company = false,
  name = "Test studio",
} = {}) {
  const { url, key } = localSettings();
  const jar = new Map<string, { value: string; options: CookieOptions }>();
  const client = createServerClient(url, key, {
    cookies: {
      getAll: () => [...jar].map(([name, { value }]) => ({ name, value })),
      setAll(values) {
        values.forEach(({ name, value, options }) => {
          if (!value || options.maxAge === 0) jar.delete(name);
          else jar.set(name, { value, options });
        });
      },
    },
  });
  const account = newCredentials();
  const { error } = await client.auth.signUp({
    ...account,
    options: { emailRedirectTo: "http://127.0.0.1:3100/auth/confirm" },
  });
  if (error)
    throw new Error(`Local signup failed (${error.code ?? "auth error"}).`);
  const link = new URL(await confirmationLink(account.email));
  const { data, error: verifyError } = await client.auth.verifyOtp({
    token_hash: (link.searchParams.get("token_hash") ??
      link.searchParams.get("token"))!,
    type: "signup",
  });
  if (verifyError || !data.user)
    throw new Error("Local email confirmation failed.");
  let companyId: string | null = null;
  if (company) {
    const response = await client.rpc("create_company", { p_name: name });
    if (response.error)
      throw new Error("Local fixture company creation failed.");
    companyId = response.data;
  }
  return {
    ...account,
    client,
    userId: data.user.id,
    companyId,
    cookies(): Cookie[] {
      return [...jar].map(([name, { value, options }]) => ({
        name,
        value,
        domain: "127.0.0.1",
        path: options.path ?? "/",
        httpOnly: options.httpOnly ?? false,
        secure: false,
        sameSite: options.sameSite === "strict" ? "Strict" : "Lax",
        expires: options.maxAge
          ? Math.floor(Date.now() / 1000) + options.maxAge
          : -1,
      }));
    },
  };
}

export function alterSession(
  cookies: Cookie[],
  patch: Record<string, unknown>,
): Cookie[] {
  const auth = cookies
    .filter((c) => /-auth-token(?:\.\d+)?$/.test(c.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!auth.length) throw new Error("No fixture session cookie.");
  const encoded = auth.map((c) => c.value).join("");
  const session = JSON.parse(
    Buffer.from(encoded.slice("base64-".length), "base64url").toString(),
  );
  const value =
    "base64-" +
    Buffer.from(JSON.stringify({ ...session, ...patch })).toString("base64url");
  return [
    ...cookies.filter((c) => !auth.includes(c)),
    { ...auth[0], name: auth[0].name.replace(/\.\d+$/, ""), value },
  ];
}
