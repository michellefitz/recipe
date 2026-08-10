"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function DeleteRecipeButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/recipes/${id}`, { method: "DELETE" });
      if (!response.ok) {
        setError("Couldn't delete that. Try again.");
        setBusy(false);
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setError("Couldn't reach the server.");
      setBusy(false);
    }
  }

  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className="link-quiet">
        Delete
      </button>
    );
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-[0.875rem] leading-relaxed text-ink-soft">
        Delete “{title}” and its pictures? This can't be undone.
      </p>
      <div className="flex gap-4">
        <button type="button" onClick={remove} disabled={busy} className="link-quiet text-ember">
          {busy ? "Deleting…" : "Yes, delete"}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          disabled={busy}
          className="link-quiet"
        >
          Keep it
        </button>
      </div>
      {error && <p className="text-[0.875rem] text-ember">{error}</p>}
    </div>
  );
}
