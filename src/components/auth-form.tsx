"use client";
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { FormState } from "@/lib/auth/validation";
type Action = (previous: FormState, form: FormData) => Promise<FormState>;
const subscribe = () => () => {};
export function AuthForm({
  action,
  kind,
  disabled = false,
  initialRetryAt = 0,
  initialError,
}: {
  action: Action;
  kind:
    | "login"
    | "signup"
    | "company"
    | "confirm"
    | "resend"
    | "forgot"
    | "reset";
  disabled?: boolean;
  initialRetryAt?: number;
  initialError?: string;
}) {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [state, formAction, pending] = useActionState(action, {
    retryAt: initialRetryAt,
  } as FormState);
  const [now, setNow] = useState(() => Date.now());
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const error = state.error ?? initialError;
  const feedback = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error || state.message) feedback.current?.focus();
  }, [state, error]);
  useEffect(() => {
    if (!state.retryAt) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [state.retryAt]);
  const emailRequest = kind === "resend" || kind === "forgot";
  const seconds = state.retryAt
    ? Math.min(60, Math.max(0, Math.ceil((state.retryAt - now) / 1000)))
    : 0;
  const done = !!state.terminal || (!!state.message && !emailRequest);
  const blocked = !ready || pending || disabled || done || !!initialError;
  const label = {
    login: "Sign in",
    signup: "Create account",
    company: "Create company",
    confirm: "Confirm email and continue",
    resend: "Resend confirmation email",
    forgot: "Send recovery email",
    reset: "Update password",
  }[kind];
  return (
    <form
      action={formAction}
      className="auth-form"
      aria-busy={pending || !ready}
      onReset={(event) => event.preventDefault()}
    >
      {!initialError &&
        (kind === "login" || kind === "signup" || emailRequest) && (
          <>
            <label htmlFor="email">Email address</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={320}
              disabled={blocked}
            />
          </>
        )}
      {!initialError &&
        (kind === "login" || kind === "signup" || kind === "reset") && (
          <>
            <label htmlFor="password">
              {kind === "reset" ? "New password" : "Password"}
            </label>
            <div className="auth-password-control">
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete={
                  kind === "login" ? "current-password" : "new-password"
                }
                required
                minLength={kind === "login" ? 1 : 12}
                maxLength={kind === "login" ? 128 : undefined}
                aria-describedby={kind === "login" ? undefined : "password-help"}
                disabled={blocked}
              />
              <button
                type="button"
                className="auth-password-toggle"
                aria-controls="password"
                aria-pressed={showPassword}
                disabled={blocked}
                onClick={() => setShowPassword((value) => !value)}
              >
                {showPassword ? "Hide password" : "Show password"}
              </button>
            </div>
            {kind !== "login" && (
              <p id="password-help">
                Use at least 12 characters, up to 72 bytes. Some characters
                use more than one byte. Choose a password you don’t use elsewhere.
              </p>
            )}
          </>
        )}
      {!initialError && kind === "reset" && (
        <>
          <label htmlFor="confirm-password">Confirm new password</label>
          <div className="auth-password-control">
            <input
              id="confirm-password"
              name="confirm_password"
              type={showConfirmation ? "text" : "password"}
              autoComplete="new-password"
              required
              minLength={12}
              disabled={blocked}
            />
            <button
              type="button"
              className="auth-password-toggle"
              aria-controls="confirm-password"
              aria-pressed={showConfirmation}
              disabled={blocked}
              onClick={() => setShowConfirmation((value) => !value)}
            >
              {showConfirmation ? "Hide confirmation" : "Show confirmation"}
            </button>
          </div>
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
            disabled={blocked}
          />
          <p>Your company starts with GBP as its default currency.</p>
        </>
      )}
      {error && (
        <div ref={feedback} tabIndex={-1} className="form-error" role="alert">
          {error}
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
      {!initialError && (
        <button
          className="primary-button"
          type="submit"
          disabled={blocked || (emailRequest && seconds > 0)}
        >
          {!ready
            ? "Loading…"
            : pending
              ? "Please wait…"
              : emailRequest && seconds > 0
                ? `Try again in ${seconds}s`
                : label}
        </button>
      )}
      <span className="sr-only" role="status">
        {pending ? "Your request is being processed." : ""}
      </span>
    </form>
  );
}
