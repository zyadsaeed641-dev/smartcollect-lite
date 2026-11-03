"use client";
import { SessionError } from "@/components/session-error";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main id="main-content" tabIndex={-1}>
      <SessionError reset={reset} />
    </main>
  );
}
