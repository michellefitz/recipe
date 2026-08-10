"use client";

import { useEffect, useRef, useState } from "react";
import { fileToCompressedDataUrl } from "@/lib/image";
import type { Book } from "@/lib/types";

/**
 * Picks the book a recipe came out of, or adds it to the shelf. The cover
 * photograph is the point: a shelf of covers is recognisable in a way a list
 * of titles isn't, and it's how you'll find the book again.
 */
export default function BookPicker({
  value,
  suggestedTitle,
  suggestedAuthor,
  onChange,
}: {
  value: Book | null;
  suggestedTitle?: string | null;
  suggestedAuthor?: string | null;
  onChange: (book: Book | null) => void;
}) {
  const coverInput = useRef<HTMLInputElement>(null);

  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState(suggestedTitle ?? "");
  const [author, setAuthor] = useState(suggestedAuthor ?? "");
  const [cover, setCover] = useState<{ dataUrl: string; photoId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/books")
      .then((response) => (response.ok ? response.json() : { books: [] }))
      .then((payload: { books?: Book[] }) => {
        if (cancelled) return;
        const shelf = payload.books ?? [];
        setBooks(shelf);
        // A brand new shelf has nothing to choose from, so go straight to
        // adding rather than showing an empty list and a button.
        if (shelf.length === 0) setAdding(true);
      })
      .catch(() => {
        if (!cancelled) setAdding(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function onCoverChosen(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setBusy(true);
    setError(null);
    try {
      const prepared = await fileToCompressedDataUrl(file);
      const response = await fetch("/api/photos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataUrl: prepared.dataUrl }),
      });
      if (!response.ok) throw new Error("upload failed");
      const payload = (await response.json()) as { id: string };
      setCover({ dataUrl: prepared.dataUrl, photoId: payload.id });
    } catch {
      setError("Couldn't save that cover. The book can still be added without one.");
    }
    setBusy(false);
  }

  async function save() {
    if (!title.trim()) {
      setError("The book needs a title.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          author,
          cover_photo_id: cover?.photoId ?? null,
        }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setError(payload.error ?? "Couldn't save that book.");
        setBusy(false);
        return;
      }
      const payload = (await response.json()) as { book: Book };
      setBooks((current) => [payload.book, ...current.filter((b) => b.id !== payload.book.id)]);
      onChange(payload.book);
      setAdding(false);
    } catch {
      setError("Couldn't reach the server.");
    }
    setBusy(false);
  }

  return (
    <div>
      <input
        ref={coverInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={onCoverChosen}
      />

      {!adding && (
        <>
          {loading ? (
            <p className="eyebrow py-4">Fetching the shelf…</p>
          ) : (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {books.map((book) => {
                const chosen = value?.id === book.id;
                return (
                  <button
                    key={book.id}
                    type="button"
                    onClick={() => onChange(chosen ? null : book)}
                    aria-pressed={chosen}
                    className="text-left"
                  >
                    <div
                      className={`aspect-[2/3] w-full overflow-hidden bg-tint transition ${
                        chosen ? "ring-2 ring-ink" : "opacity-70"
                      }`}
                    >
                      {book.cover_photo_id ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={`/api/photos/${book.cover_photo_id}?w=320`}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="essay flex h-full w-full items-center justify-center
                          px-2 text-center text-[0.8125rem] leading-tight text-muted">
                          {book.title}
                        </span>
                      )}
                    </div>
                    <span
                      className={`mt-1.5 block truncate text-[0.75rem] ${
                        chosen ? "text-ink" : "text-muted"
                      }`}
                    >
                      {book.title}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <button type="button" onClick={() => setAdding(true)} className="link-quiet mt-4">
            Add a book
          </button>
        </>
      )}

      {adding && (
        <div className="space-y-4">
          <div className="flex gap-4">
            <button
              type="button"
              onClick={() => coverInput.current?.click()}
              disabled={busy}
              className="aspect-[2/3] w-24 shrink-0 overflow-hidden border border-rule bg-tint"
            >
              {cover ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={cover.dataUrl} alt="The cover" className="h-full w-full object-cover" />
              ) : (
                <span className="eyebrow block px-2 text-center leading-tight">
                  Photograph the cover
                </span>
              )}
            </button>

            <div className="flex-1 space-y-3">
              <div>
                <label htmlFor="book-title" className="eyebrow block">
                  Title
                </label>
                <input
                  id="book-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  className="field mt-1"
                />
              </div>
              <div>
                <label htmlFor="book-author" className="eyebrow block">
                  Author
                </label>
                <input
                  id="book-author"
                  value={author}
                  onChange={(event) => setAuthor(event.target.value)}
                  className="field mt-1"
                />
              </div>
            </div>
          </div>

          {error && <p className="text-[0.875rem] text-ember">{error}</p>}

          <div className="flex gap-4">
            <button type="button" onClick={save} disabled={busy} className="link-quiet">
              {busy ? "Saving…" : "Save this book"}
            </button>
            {books.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setAdding(false);
                  setError(null);
                }}
                disabled={busy}
                className="link-quiet"
              >
                Pick from the shelf instead
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
