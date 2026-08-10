"use client";

import { useDeferredValue, useMemo, useState } from "react";
import RecipeCard from "@/components/RecipeCard";
import { TAGS, tagLabel } from "@/lib/taxonomy";
import type { RecipeSummary } from "@/lib/types";

/**
 * Everything a search should match, flattened once per recipe. Ingredients are
 * in here on purpose: half of remembering a recipe is remembering that it was
 * the one with the anchovies.
 */
function haystack(recipe: RecipeSummary): string {
  return [
    recipe.title,
    recipe.subtitle,
    recipe.source_title,
    recipe.source_author,
    recipe.notes,
    ...recipe.tags.map(tagLabel),
    ...recipe.ingredients.flatMap((group) => [group.heading ?? "", ...group.items]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

export default function RecipeList({ recipes }: { recipes: RecipeSummary[] }) {
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);

  // Typing stays responsive on a big book: the field updates immediately and
  // the grid catches up a frame later.
  const deferredQuery = useDeferredValue(query);

  const indexed = useMemo(
    () => recipes.map((recipe) => ({ recipe, text: haystack(recipe) })),
    [recipes],
  );

  // Only tags actually in use — an empty filter row is just noise.
  const usedTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const recipe of recipes) {
      for (const id of recipe.tags) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return TAGS.filter((entry) => counts.has(entry.id));
  }, [recipes]);

  const visible = useMemo(() => {
    const words = deferredQuery.toLowerCase().split(/\s+/).filter(Boolean);
    return indexed
      .filter(({ recipe, text }) => {
        if (tag && !recipe.tags.includes(tag)) return false;
        return words.every((word) => text.includes(word));
      })
      .map(({ recipe }) => recipe);
  }, [indexed, deferredQuery, tag]);

  if (recipes.length === 0) {
    return (
      <div className="border-t border-rule pt-16 text-center">
        <p className="essay mx-auto max-w-xs text-[1.375rem] leading-snug text-ink">
          Nothing in the book yet.
        </p>
        <p className="mx-auto mt-3 max-w-xs text-[0.9375rem] leading-relaxed text-muted">
          Photograph a page, or paste a link. The ingredients and method get pulled out for you.
        </p>
      </div>
    );
  }

  return (
    <div>
      <input
        type="search"
        inputMode="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search recipes, books, ingredients…"
        aria-label="Search your recipes"
        className="field-boxed mb-4"
      />

      {usedTags.length > 0 && (
        <div className="mb-6 flex flex-wrap gap-2">
          {usedTags.map((entry) => {
            const on = tag === entry.id;
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => setTag(on ? null : entry.id)}
                aria-pressed={on}
                className={`chip ${on ? "chip-on" : ""}`}
              >
                {entry.label}
              </button>
            );
          })}
        </div>
      )}

      {visible.length === 0 ? (
        <p className="border-t border-rule py-14 text-center text-[0.9375rem] text-muted">
          Nothing matches that.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3">
          {visible.map((recipe) => (
            <RecipeCard key={recipe.id} recipe={recipe} />
          ))}
        </div>
      )}
    </div>
  );
}
