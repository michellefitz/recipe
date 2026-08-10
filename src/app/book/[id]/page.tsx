import Link from "next/link";
import { notFound } from "next/navigation";
import RecipeCard from "@/components/RecipeCard";
import { getBook } from "@/lib/books";
import { listRecipes } from "@/lib/recipes";

export const dynamic = "force-dynamic";

export default async function BookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const book = await getBook(id);
  if (!book) notFound();

  const recipes = await listRecipes({ bookId: book.id });

  return (
    <main className="mx-auto min-h-dvh w-full max-w-3xl px-5 pb-24 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <Link href="/books" className="link-quiet">
        The shelf
      </Link>

      <header className="mt-7 flex gap-5">
        <div className="aspect-[2/3] w-28 shrink-0 overflow-hidden bg-tint sm:w-36">
          {book.cover_photo_id ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={`/api/photos/${book.cover_photo_id}?w=560`}
              alt={`The cover of ${book.title}`}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="essay flex h-full w-full items-center justify-center px-3
              text-center text-[0.9375rem] leading-tight text-muted">
              No cover yet
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1 self-end pb-1">
          <h1 className="display text-[clamp(1.5rem,6vw,2rem)] leading-tight text-ink">
            {book.title}
          </h1>
          {book.author && <p className="essay mt-2 text-[1.0625rem] text-ink-soft">{book.author}</p>}
          <p className="eyebrow mt-3" style={{ fontVariantNumeric: "tabular-nums" }}>
            {recipes.length} {recipes.length === 1 ? "recipe" : "recipes"} logged
          </p>
        </div>
      </header>

      <div className="mt-10 border-t border-rule pt-8">
        {recipes.length === 0 ? (
          <p className="text-[0.9375rem] leading-relaxed text-muted">
            Nothing from this one yet. Photograph a page and pick it from the shelf.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3">
            {recipes.map((recipe) => (
              <RecipeCard key={recipe.id} recipe={recipe} />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
