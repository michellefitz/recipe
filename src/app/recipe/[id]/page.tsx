import Link from "next/link";
import { notFound } from "next/navigation";
import DeleteRecipeButton from "@/components/DeleteRecipeButton";
import ImageCarousel from "@/components/ImageCarousel";
import RecipeBody from "@/components/RecipeBody";
import { getRecipe } from "@/lib/recipes";
import { SOURCE_LABELS, tagLabel } from "@/lib/taxonomy";
import type { Recipe } from "@/lib/types";

export const dynamic = "force-dynamic";

/** "Nigel Slater, Tender, p.212" — however much of that the recipe knows. */
function sourceSentence(recipe: Recipe): string | null {
  const parts = [recipe.source_author, recipe.source_title].filter(Boolean) as string[];
  if (recipe.source_page) parts.push(`p.${recipe.source_page.replace(/^p\.?\s*/i, "")}`);
  return parts.length ? parts.join(", ") : null;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "the original";
  }
}

export default async function RecipePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const recipe = await getRecipe(id);
  if (!recipe) notFound();

  const source = sourceSentence(recipe);
  const facts = [
    recipe.servings && { label: "Serves", value: recipe.servings },
    recipe.prep_time && { label: "Prep", value: recipe.prep_time },
    recipe.cook_time && { label: "Cook", value: recipe.cook_time },
  ].filter(Boolean) as { label: string; value: string }[];

  return (
    <main className="mx-auto min-h-dvh w-full max-w-2xl pb-24">
      <div className="px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-6">
        <Link href="/" className="link-quiet">
          The book
        </Link>
      </div>

      {recipe.photo_ids.length > 0 && (
        <ImageCarousel photoIds={recipe.photo_ids} title={recipe.title} />
      )}

      <div className="px-5">
        <header className={recipe.photo_ids.length > 0 ? "mt-8" : ""}>
          <p className="eyebrow">{SOURCE_LABELS[recipe.source_type]}</p>
          <h1 className="display mt-2 text-[clamp(1.75rem,7vw,2.25rem)] leading-[1.1] text-ink">
            {recipe.title}
          </h1>
          {recipe.subtitle && (
            <p className="essay mt-3 text-[1.0625rem] leading-relaxed text-ink-soft">
              {recipe.subtitle}
            </p>
          )}
        </header>

        {facts.length > 0 && (
          <dl className="mt-7 flex flex-wrap gap-x-8 gap-y-3 border-t border-rule pt-5">
            {facts.map((fact) => (
              <div key={fact.label}>
                <dt className="eyebrow">{fact.label}</dt>
                <dd className="mt-1 text-[0.9375rem] text-ink">{fact.value}</dd>
              </div>
            ))}
          </dl>
        )}

        {recipe.notes && (
          <section className="mt-8 bg-tint px-5 py-4">
            <h2 className="eyebrow">My notes</h2>
            <p className="essay mt-2 text-[1.0625rem] leading-relaxed whitespace-pre-wrap text-ink">
              {recipe.notes}
            </p>
          </section>
        )}

        <RecipeBody ingredients={recipe.ingredients} method={recipe.method} />

        {recipe.tags.length > 0 && (
          <div className="mt-12 flex flex-wrap gap-2">
            {recipe.tags.map((tag) => (
              <span key={tag} className="chip cursor-default">
                {tagLabel(tag)}
              </span>
            ))}
          </div>
        )}

        {/* Where it came from, at the bottom where you go looking for it —
            the point of the log is that you can still get back to the source. */}
        <section className="mt-12 border-t border-rule pt-6">
          <h2 className="eyebrow">Where it's from</h2>

          {/* A shelved book gets its cover, because that's what you recognise
              when you're trying to remember which one a recipe came out of. */}
          {recipe.book ? (
            <Link href={`/book/${recipe.book.id}`} className="mt-3 flex items-center gap-4">
              <span className="aspect-[2/3] w-16 shrink-0 overflow-hidden bg-tint">
                {recipe.book.cover_photo_id ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={`/api/photos/${recipe.book.cover_photo_id}?w=320`}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : null}
              </span>
              <span className="min-w-0">
                <span className="display block text-[1.0625rem] leading-tight text-ink">
                  {recipe.book.title}
                </span>
                {recipe.book.author && (
                  <span className="mt-0.5 block text-[0.875rem] text-muted">
                    {recipe.book.author}
                  </span>
                )}
                {recipe.source_page && (
                  <span className="eyebrow mt-1 block">
                    Page {recipe.source_page.replace(/^p\.?\s*/i, "")}
                  </span>
                )}
                <span className="link-quiet mt-2 inline-block">Everything from this book</span>
              </span>
            </Link>
          ) : (
            source && (
              <p className="essay mt-2 text-[1.0625rem] leading-relaxed text-ink">{source}</p>
            )
          )}
          {recipe.source_url && (
            <a
              href={recipe.source_url}
              target="_blank"
              rel="noreferrer noopener"
              className="mt-3 inline-block text-[0.9375rem] break-all text-herb underline
                decoration-herb/40 underline-offset-4"
            >
              Open on {hostOf(recipe.source_url)}
            </a>
          )}
          {!source && !recipe.book && !recipe.source_url && (
            <p className="mt-2 text-[0.9375rem] text-muted">Not recorded.</p>
          )}
        </section>

        <div className="mt-10 flex items-start justify-between gap-6 border-t border-rule pt-6">
          <Link href={`/recipe/${recipe.id}/edit`} className="link-quiet">
            Edit
          </Link>
          <DeleteRecipeButton id={recipe.id} title={recipe.title} />
        </div>
      </div>
    </main>
  );
}
