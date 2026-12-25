import { useRef, useState, type FormEvent } from "react";
import { ApiError, request, setKey } from "../lib/api.ts";

export function KeyGate({ onUnlock }: { onUnlock: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  function fail(message: string) {
    setError(message);
    field.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "").trim();
    if (!password) return fail("Type the password.");
    setBusy(true);
    setKey(password);
    try {
      await request("/profiles");
      onUnlock();
    } catch (reason) {
      setKey(null);
      fail(reason instanceof ApiError ? reason.message : "Something failed. Try again.");
      setBusy(false);
    }
  }

  return (
    <main className="gate">
      <form onSubmit={submit}>
        <img src="./icon.svg" alt="" width={56} height={56} />
        <h1>TV Time</h1>
        {/* Lets password managers save the entry under a name. */}
        <input type="text" name="username" autoComplete="username" value="rerun" readOnly hidden />
        <label htmlFor="password">Password</label>
        <input
          ref={field}
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          aria-invalid={error !== null}
          aria-describedby="password-error"
        />
        <p id="password-error" className="field-error" role="alert">
          {error}
        </p>
        <button type="submit" className="button primary" disabled={busy}>
          {busy ? "Opening…" : "Open"}
        </button>
      </form>
    </main>
  );
}
