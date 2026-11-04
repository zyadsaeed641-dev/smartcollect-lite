import "server-only";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { siteOrigin } from "@/lib/supabase/config";
import { decodeProof, parseLink, type LinkPurpose } from "./links";
export const linkSettings = {
  confirmation: { name: "sc-confirmation-link", path: "/confirm-email" },
  recovery: { name: "sc-recovery-link", path: "/reset-password" },
} as const;
export function linkCookieOptions(purpose: LinkPurpose) {
  return {
    path: linkSettings[purpose].path,
    httpOnly: true,
    secure: siteOrigin()?.startsWith("https:") ?? false,
    sameSite: "lax" as const,
    maxAge: 900,
  };
}
export async function readLink(purpose: LinkPurpose) {
  return decodeProof(
    (await cookies()).get(linkSettings[purpose].name)?.value,
    purpose,
  );
}
export async function consumeLink(purpose: LinkPurpose) {
  const store = await cookies();
  const proof = decodeProof(
    store.get(linkSettings[purpose].name)?.value,
    purpose,
  );
  store.set(linkSettings[purpose].name, "", {
    ...linkCookieOptions(purpose),
    maxAge: 0,
  });
  return proof;
}
export function captureLink(request: NextRequest, purpose: LinkPurpose) {
  const origin = siteOrigin();
  if (!origin)
    return new NextResponse("Authentication is temporarily unavailable.", {
      status: 503,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  const proof = parseLink(request.nextUrl.searchParams, purpose);
  const target = linkSettings[purpose];
  const response = NextResponse.redirect(
    new URL(target.path + (proof ? "" : "?link=invalid"), origin),
    303,
  );
  response.cookies.set(target.name, proof ? JSON.stringify(proof) : "", {
    ...linkCookieOptions(purpose),
    maxAge: proof ? 900 : 0,
  });
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
