"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setError(payload.error ?? "That didn't work.");
        setBusy(false);
        return;
      }

      router.replace(next);
      router.refresh();
    } catch {
      setError("Couldn't reach the server.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="w-full max-w-xs">
      <label htmlFor="passcode" className="eyebrow block">
        Passcode
      </label>
      <input
        id="passcode"
        type="password"
        inputMode="numeric"
        autoComplete="current-password"
        autoFocus
        value={passcode}
        onChange={(event) => setPasscode(event.target.value)}
        className="field mt-2 text-center tracking-[0.4em]"
      />

      {error && <p className="mt-4 text-[0.875rem] text-ember">{error}</p>}

      <button type="submit" disabled={busy || !passcode} className="btn-ink mt-7 w-full">
        {busy ? "Opening…" : "Open"}
      </button>
    </form>
  );
}
