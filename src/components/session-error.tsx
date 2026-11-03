"use client";
import { LogoutButton } from "./logout-button";
export function SessionError({ reset }: { reset: () => void }) {
  return (
    <section className="panel session-error" role="alert">
      <h1>We couldn’t load your workspace</h1>
      <p>
        Please try again. Your company access must be verified before you can
        continue.
      </p>
      <button className="primary-button" onClick={reset}>
        Try again
      </button>
      <LogoutButton />
    </section>
  );
}
