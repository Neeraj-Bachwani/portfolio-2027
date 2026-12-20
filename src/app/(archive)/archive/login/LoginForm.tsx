"use client";

import { useActionState } from "react";
import { signIn, type LoginState } from "./actions";

const field =
  "w-full border-0 border-b border-ash bg-transparent px-0 py-3 font-sans text-base text-bone outline-none transition-colors placeholder:text-ash focus:border-signal";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, { error: null });

  return (
    <form action={action} className="grid gap-7" aria-describedby="login-status">
      <label className="grid gap-1">
        <span className="annotation text-smoke">[01] Identifier</span>
        <input
          key={state.email ?? ""}
          name="email"
          defaultValue={state.email}
          type="email"
          required
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          placeholder="you@domain"
          className={field}
        />
      </label>
      <label className="grid gap-1">
        <span className="annotation text-smoke">[02] Passphrase</span>
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
          maxLength={256}
          placeholder="••••••••••••"
          className={field}
        />
      </label>

      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <p id="login-status" aria-live="polite" className="annotation min-h-[1.5em]">
          {pending ? (
            <span className="text-bone">Verifying clearance…</span>
          ) : state.error ? (
            <span className="text-signal">{state.error}</span>
          ) : (
            <span className="text-smoke">Awaiting credentials.</span>
          )}
        </p>
        <button
          type="submit"
          disabled={pending}
          className="annotation inline-flex h-12 items-center gap-3 bg-signal px-6 text-void! transition-colors hover:bg-bone disabled:cursor-wait disabled:bg-ash"
        >
          {pending ? "Authenticating" : "Authenticate"} <span aria-hidden>→</span>
        </button>
      </div>
    </form>
  );
}
