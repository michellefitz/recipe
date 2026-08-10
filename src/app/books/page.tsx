import Link from "next/link";
import { listBooks } from "@/lib/books";
import type { Book } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function BooksPage() {
  let books: Book[] = [];
  let loadError: string | null = null;

  try {
    books = await listBooks();
  } catch (error) {
    console.error("books: could not load shelf:", error);
    loadError = "Couldn't reach the database.";
  }

  return (
    <main className="mx-auto min-h-dvh w-full max-w-3xl px-5 pb-24 pt-[max(2rem,env(safe-area-inset-top))]">
      <Link href="/" className="link-quiet">
        The book
      </Link>

      <header className="mt-7 mb-8">
        <h1 className="masthead text-[clamp(1.75rem,9vw,2.25rem)] leading-none text-ink">
          The shelf
        </h1>
        <p className="eyebrow mt-3">Most cooked from, first</p>
      </header>

      {loadError ? (
        <p className="border border-rule bg-card p-5 text-[0.9375rem] text-ember">{loadError}</p>
      ) : books.length === 0 ? (
        <p className="border-t border-rule pt-10 text-[0.9375rem] leading-relaxed text-muted">
          No books yet. Photograph a recipe from one and you'll be asked which book it came out
          of — photograph the cover once and it stays on the shelf.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3">
          {books.map((book) => (
            <Link key={book.id} href={`/book/${book.id}`} className="group block">
              <div className="aspect-[2/3] w-full overflow-hidden bg-tint">
                {book.cover_photo_id ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={`/api/photos/${book.cover_photo_id}?w=560`}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                  />
                ) : (
                  <span className="essay flex h-full w-full items-center justify-center px-3
                    text-center text-[0.9375rem] leading-tight text-muted">
                    {book.title}
                  </span>
                )}
              </div>
              <h2 className="display mt-3 text-[1rem] leading-tight text-ink">{book.title}</h2>
              {book.author && <p className="mt-0.5 text-[0.8125rem] text-muted">{book.author}</p>}
              <p className="eyebrow mt-1" style={{ fontVariantNumeric: "tabular-nums" }}>
                {book.recipe_count ?? 0} {book.recipe_count === 1 ? "recipe" : "recipes"}
              </p>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
