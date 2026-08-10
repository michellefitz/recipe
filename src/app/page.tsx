import Link from "next/link";
import RecipeList from "@/components/RecipeList";
import { listRecipes } from "@/lib/recipes";
import type { RecipeSummary } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let recipes: RecipeSummary[] = [];
  let loadError: string | null = null;

  try {
    recipes = await listRecipes();
  } catch (error) {
    console.error("home: could not load recipes:", error);
    loadError =
      "Couldn't reach the database. Check DATABASE_URL, and that you've run `npm run db:init`.";
  }

  const count = recipes.length;

  return (
    <main className="mx-auto min-h-dvh w-full max-w-3xl px-5 pb-32 pt-[max(2rem,env(safe-area-inset-top))]">
      <header className="mb-5">
        {/* Scales with the viewport so it stays on one line down to a 320px phone. */}
        <h1 className="masthead whitespace-nowrap text-[clamp(1.75rem,9vw,2.25rem)] leading-none text-ink">
          Recipe book
        </h1>
        <div className="mt-3 flex items-baseline justify-between gap-4">
          <span className="eyebrow" style={{ fontVariantNumeric: "tabular-nums" }}>
            {count > 0
              ? `${count} ${count === 1 ? "recipe" : "recipes"}`
              : "Things worth cooking twice"}
          </span>
          <Link href="/books" className="link-quiet">
            The shelf
          </Link>
        </div>
      </header>

      {loadError ? (
        <p className="border border-rule bg-card p-5 text-[0.9375rem] text-ember">{loadError}</p>
      ) : (
        <RecipeList recipes={recipes} />
      )}

      {/* A soft paper fade so the button never sits awkwardly on a photo. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 flex justify-center
        bg-gradient-to-t from-paper via-paper/90 to-transparent pt-12
        pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {/* The one rounded control in the app: it floats over the grid rather
            than sitting in it, and a square block here reads as another tile. */}
        <Link href="/add" className="btn-ink pointer-events-auto rounded-full px-8">
          Save a recipe
        </Link>
      </div>
    </main>
  );
}
