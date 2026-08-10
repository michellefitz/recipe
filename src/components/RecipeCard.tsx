import Link from "next/link";
import { SOURCE_LABELS } from "@/lib/taxonomy";
import type { RecipeSummary } from "@/lib/types";

/**
 * The source line is the thing you scan for when you half-remember where a
 * recipe came from — "it was the Ottolenghi one" — so it gets the eyebrow
 * rather than being buried on the detail page.
 */
function sourceLine(recipe: RecipeSummary): string {
  if (recipe.source_title) return recipe.source_title;
  if (recipe.source_author) return recipe.source_author;
  return SOURCE_LABELS[recipe.source_type];
}

export default function RecipeCard({ recipe }: { recipe: RecipeSummary }) {
  const cover = recipe.photo_ids[0];
  const extras = recipe.photo_ids.length - 1;

  return (
    <Link href={`/recipe/${recipe.id}`} className="group block">
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-tint">
        {cover ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={`/api/photos/${cover}?w=560`}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <span className="essay text-[2.5rem] leading-none text-rule">
              {recipe.title.slice(0, 1).toUpperCase()}
            </span>
          </div>
        )}

        {extras > 0 && (
          <span className="absolute right-2 bottom-2 bg-paper/90 px-1.5 py-0.5 text-[0.625rem]
            font-medium tracking-[0.08em] text-ink-soft"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            +{extras}
          </span>
        )}
      </div>

      <p className="eyebrow mt-3 truncate">{sourceLine(recipe)}</p>
      <h2 className="display mt-1 text-[1.0625rem] leading-tight text-ink">{recipe.title}</h2>
    </Link>
  );
}
