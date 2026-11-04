import type { NextRequest } from "next/server";
import { captureLink } from "@/lib/auth/link-cookies";
export function GET(request: NextRequest) {
  return captureLink(request, "confirmation");
}
