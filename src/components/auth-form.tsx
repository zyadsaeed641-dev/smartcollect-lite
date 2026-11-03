"use client";
import { useActionState, useEffect, useRef } from "react";
import { initialFormState, type FormState } from "@/lib/auth/validation";

type Action = (previous: FormState, form: FormData) => Promise<FormState>;
export function AuthForm({
  action,
  kind,
  disabled = false,
  token,
  code,
  type,
}: {
  action: Action;
  kind: "login" | "signup" | "company" | "confirm";
  disabled?: boolean;
  token?: string;
  code?: string;
  type?: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialFormState);
  const feedback = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.error || state.message) feedback.current?.focus();
  }, [state]);
  const label = {
    login: "Sign in",
    signup: "Create account",
    company: "Create company",
    confirm: "Confirm email and continue",
  }[kind];
  return (
    <form action={formAction} className="auth-form" aria-busy={pending}>
      {(kind === "login" || kind === "signup") && (
        <>
          <label htmlFor="email">Email address</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={320}
            disabled={pending || disabled}
          />
          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete={
              kind === "signup" ? "new-password" : "current-password"
            }
            required
            minLength={kind === "signup" ? 12 : 1}
            maxLength={128}
            aria-describedby={kind === "signup" ? "password-help" : undefined}
            disabled={pending || disabled}
          />
          {kind === "signup" && (
            <p id="password-help">
              Use 12–128 characters. Choose a password you don’t use elsewhere.
            </p>
          )}
        </>
      )}
      {kind === "company" && (
        <>
          <label htmlFor="name">Company name</label>
          <input
            id="name"
            name="name"
            autoComplete="organization"
            required
            maxLength={200}
            disabled={pending || disabled}
          />
          <p>Your company starts with GBP as its default currency.</p>
        </>
      )}
      {kind === "confirm" && (
        <>
          <input type="hidden" name="token_hash" value={token ?? ""} />
          <input type="hidden" name="code" value={code ?? ""} />
          <input type="hidden" name="type" value={type ?? ""} />
        </>
      )}
      {state.error && (
        <div ref={feedback} tabIndex={-1} className="form-error" role="alert">
          {state.error}
        </div>
      )}
      {state.message && (
        <div
          ref={feedback}
          tabIndex={-1}
          className="form-message"
          role="status"
        >
          {state.message}
        </div>
      )}
      <button
        className="primary-button"
        type="submit"
        disabled={pending || disabled || !!state.message}
      >
        {pending ? "Please wait…" : label}
      </button>
      <span className="sr-only" role="status">
        {pending ? "Your request is being processed." : ""}
      </span>
    </form>
  );
}
