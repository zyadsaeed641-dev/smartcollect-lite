"use client";
import { useActionState } from "react";
import { logout } from "@/lib/auth/actions";
import { initialFormState } from "@/lib/auth/validation";
export function LogoutButton() {
  const [state, action, pending] = useActionState(logout, initialFormState);
  return (
    <form action={action} className="logout-form" aria-busy={pending}>
      <button className="logout-button" disabled={pending}>
        {pending ? "Signing out…" : "Sign out"}
      </button>
      {state.error && <p role="alert">{state.error}</p>}
    </form>
  );
}
