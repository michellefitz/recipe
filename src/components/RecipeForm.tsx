"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import BookPicker from "@/components/BookPicker";
import { SOURCE_FIELD_LABELS, SOURCE_LABELS, SOURCE_TYPES, TAGS, TAG_GROUPS } from "@/lib/taxonomy";
import type {
  Book,
  IngredientGroup,
  MethodGroup,
  Recipe,
  RecipeReading,
  SourceType,
} from "@/lib/types";

/**
 * Groups are edited as a heading plus one line per item. It's the shape people
 * already use when they type out a recipe, it survives copy-and-paste from
 * anywhere, and it means the editor has no rows to add, delete or drag —
 * a line break does all of that.
 */
type DraftGroup = { heading: string; body: string };

function toDrafts(groups: { heading: string | null; lines: string[] }[]): DraftGroup[] {
  if (groups.length === 0) return [{ heading: "", body: "" }];
  return groups.map((group) => ({
    heading: group.heading ?? "",
    body: group.lines.join("\n"),
  }));
}

function ingredientDrafts(groups: IngredientGroup[]): DraftGroup[] {
  return toDrafts(groups.map((group) => ({ heading: group.heading, lines: group.items })));
}

function methodDrafts(groups: MethodGroup[]): DraftGroup[] {
  return toDrafts(groups.map((group) => ({ heading: group.heading, lines: group.steps })));
}

function fromDrafts(drafts: DraftGroup[]): { heading: string | null; lines: string[] }[] {
  return drafts
    .map((draft) => ({
      heading: draft.heading.trim() || null,
      lines: draft.body
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0),
    }))
    .filter((group) => group.lines.length > 0);
}

export default function RecipeForm({
  mode,
  recipe,
  reading,
  initialPhotoIds = [],
  initialSourceType = "manual",
  initialSourceUrl = "",
  initialBook = null,
}: {
  mode: "create" | "edit";
  recipe?: Recipe;
  reading?: RecipeReading | null;
  initialPhotoIds?: string[];
  initialSourceType?: SourceType;
  initialSourceUrl?: string;
  initialBook?: Book | null;
}) {
  const router = useRouter();
  const seed = recipe ?? reading ?? null;

  const [title, setTitle] = useState(seed?.title ?? "");
  const [subtitle, setSubtitle] = useState(seed?.subtitle ?? "");
  const [servings, setServings] = useState(seed?.servings ?? "");
  const [prepTime, setPrepTime] = useState(seed?.prep_time ?? "");
  const [cookTime, setCookTime] = useState(seed?.cook_time ?? "");

  const [ingredients, setIngredients] = useState<DraftGroup[]>(
    ingredientDrafts(seed?.ingredients ?? []),
  );
  const [method, setMethod] = useState<DraftGroup[]>(
    methodDrafts(recipe?.method ?? reading?.method ?? []),
  );

  const [notes, setNotes] = useState(recipe?.notes ?? "");
  const [sourceType, setSourceType] = useState<SourceType>(
    recipe?.source_type ?? initialSourceType,
  );
  const [sourceTitle, setSourceTitle] = useState(seed?.source_title ?? "");
  const [sourceAuthor, setSourceAuthor] = useState(seed?.source_author ?? "");
  const [sourcePage, setSourcePage] = useState(seed?.source_page ?? "");
  const [sourceUrl, setSourceUrl] = useState(recipe?.source_url ?? initialSourceUrl);
  const [tags, setTags] = useState<string[]>(recipe?.tags ?? []);
  const [photoIds, setPhotoIds] = useState<string[]>(recipe?.photo_ids ?? initialPhotoIds);
  const [book, setBook] = useState<Book | null>(recipe?.book ?? initialBook);

  const [saving, setSaving] = useState(false);
  const [turning, setTurning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const labels = SOURCE_FIELD_LABELS[sourceType];

  function toggleTag(id: string) {
    setTags((current) =>
      current.includes(id) ? current.filter((tag) => tag !== id) : [...current, id],
    );
  }

  function updateGroup(
    setter: React.Dispatch<React.SetStateAction<DraftGroup[]>>,
    index: number,
    patch: Partial<DraftGroup>,
  ) {
    setter((current) =>
      current.map((group, position) => (position === index ? { ...group, ...patch } : group)),
    );
  }

  /** Promoting a picture to main is how you choose the one the card shows. */
  function makeMain(photoId: string) {
    setPhotoIds((current) => [photoId, ...current.filter((id) => id !== photoId)]);
  }

  function removePhoto(photoId: string) {
    setPhotoIds((current) => current.filter((id) => id !== photoId));
  }

  /**
   * Turning writes a new picture rather than editing the stored one, so the
   * id changes and every cache that already holds the old orientation is
   * simply bypassed. Turn four times and you're back where you started.
   */
  async function turnPhoto(photoId: string) {
    setTurning(photoId);
    setError(null);
    try {
      const response = await fetch(`/api/photos/${photoId}/rotate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quarterTurns: 1 }),
      });
      if (!response.ok) {
        setError("Couldn't turn that picture.");
      } else {
        const payload = (await response.json()) as { id: string };
        setPhotoIds((current) => current.map((id) => (id === photoId ? payload.id : id)));
      }
    } catch {
      setError("Couldn't reach the server.");
    }
    setTurning(null);
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) {
      setError("Give the recipe a name.");
      return;
    }

    setSaving(true);
    setError(null);

    const body = {
      title,
      subtitle,
      servings,
      prep_time: prepTime,
      cook_time: cookTime,
      ingredients: fromDrafts(ingredients).map((group) => ({
        heading: group.heading,
        items: group.lines,
      })),
      method: fromDrafts(method).map((group) => ({
        heading: group.heading,
        steps: group.lines,
      })),
      notes,
      source_type: sourceType,
      source_title: sourceTitle,
      source_author: sourceAuthor,
      source_page: sourcePage,
      source_url: sourceUrl,
      tags,
      photo_ids: photoIds,
      book_id: sourceType === "book" ? (book?.id ?? null) : null,
    };

    try {
      const response = await fetch(
        mode === "edit" ? `/api/recipes/${recipe!.id}` : "/api/recipes",
        {
          method: mode === "edit" ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );

      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setError(payload.error ?? "Couldn't save that.");
        setSaving(false);
        return;
      }

      const payload = (await response.json()) as { recipe: Recipe };
      router.replace(`/recipe/${payload.recipe.id}`);
      router.refresh();
    } catch {
      setError("Couldn't reach the server.");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-10">
      {photoIds.length > 0 && (
        <section>
          <p className="eyebrow mb-3">Pictures</p>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            {photoIds.map((photoId, index) => (
              <div key={photoId} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/photos/${photoId}?w=320`}
                  alt=""
                  className={`aspect-square w-full bg-tint object-contain ${
                    index === 0 ? "ring-1 ring-ink" : ""
                  }`}
                />
                <button
                  type="button"
                  onClick={() => removePhoto(photoId)}
                  aria-label="Remove this picture"
                  className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center
                    bg-paper/90 text-[0.875rem] leading-none text-ink-soft"
                >
                  ×
                </button>
                <div className="mt-1.5 flex flex-col items-start gap-1">
                  {index === 0 ? (
                    <span className="eyebrow text-ink">Main</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => makeMain(photoId)}
                      className="link-quiet"
                    >
                      Make main
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => turnPhoto(photoId)}
                    disabled={turning === photoId}
                    className="link-quiet"
                    aria-label="Turn this picture a quarter turn"
                  >
                    {turning === photoId ? "Turning…" : "Turn ↻"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-5">
        <div>
          <label htmlFor="title" className="eyebrow block">
            Name
          </label>
          <input
            id="title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Roast chicken with lemon"
            className="field display mt-1 text-[1.25rem]"
          />
        </div>

        <div>
          <label htmlFor="subtitle" className="eyebrow block">
            One line about it
          </label>
          <input
            id="subtitle"
            value={subtitle}
            onChange={(event) => setSubtitle(event.target.value)}
            placeholder="Optional"
            className="field mt-1"
          />
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <label htmlFor="servings" className="eyebrow block">
              Serves
            </label>
            <input
              id="servings"
              value={servings}
              onChange={(event) => setServings(event.target.value)}
              className="field mt-1"
            />
          </div>
          <div>
            <label htmlFor="prep" className="eyebrow block">
              Prep
            </label>
            <input
              id="prep"
              value={prepTime}
              onChange={(event) => setPrepTime(event.target.value)}
              className="field mt-1"
            />
          </div>
          <div>
            <label htmlFor="cook" className="eyebrow block">
              Cook
            </label>
            <input
              id="cook"
              value={cookTime}
              onChange={(event) => setCookTime(event.target.value)}
              className="field mt-1"
            />
          </div>
        </div>
      </section>

      <section>
        <div className="flex items-baseline justify-between">
          <h2 className="eyebrow">Ingredients</h2>
          <span className="text-[0.75rem] text-muted">One per line</span>
        </div>
        {ingredients.map((group, index) => (
          <div key={index} className="mt-4">
            {(ingredients.length > 1 || group.heading) && (
              <input
                value={group.heading}
                onChange={(event) =>
                  updateGroup(setIngredients, index, { heading: event.target.value })
                }
                placeholder="Section heading — for the sauce"
                className="field mb-2 text-[0.875rem]"
              />
            )}
            <textarea
              value={group.body}
              onChange={(event) => updateGroup(setIngredients, index, { body: event.target.value })}
              rows={Math.max(4, group.body.split("\n").length + 1)}
              placeholder={"1 chicken, about 1.6kg\n2 lemons\n4 tbsp olive oil"}
              className="field-boxed leading-relaxed"
            />
            {ingredients.length > 1 && (
              <button
                type="button"
                onClick={() => setIngredients((current) => current.filter((_, i) => i !== index))}
                className="link-quiet mt-2"
              >
                Remove section
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => setIngredients((current) => [...current, { heading: "", body: "" }])}
          className="link-quiet mt-4"
        >
          Add a section
        </button>
      </section>

      <section>
        <div className="flex items-baseline justify-between">
          <h2 className="eyebrow">Method</h2>
          <span className="text-[0.75rem] text-muted">One step per line</span>
        </div>
        {method.map((group, index) => (
          <div key={index} className="mt-4">
            {(method.length > 1 || group.heading) && (
              <input
                value={group.heading}
                onChange={(event) => updateGroup(setMethod, index, { heading: event.target.value })}
                placeholder="Section heading"
                className="field mb-2 text-[0.875rem]"
              />
            )}
            <textarea
              value={group.body}
              onChange={(event) => updateGroup(setMethod, index, { body: event.target.value })}
              rows={Math.max(5, group.body.split("\n").length + 1)}
              placeholder="Heat the oven to 200C."
              className="field-boxed leading-relaxed"
            />
            {method.length > 1 && (
              <button
                type="button"
                onClick={() => setMethod((current) => current.filter((_, i) => i !== index))}
                className="link-quiet mt-2"
              >
                Remove section
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => setMethod((current) => [...current, { heading: "", body: "" }])}
          className="link-quiet mt-4"
        >
          Add a section
        </button>
      </section>

      <section>
        <label htmlFor="notes" className="eyebrow block">
          My notes
        </label>
        <p className="mt-1 mb-2 text-[0.8125rem] leading-relaxed text-muted">
          What you'd do differently. This is the part you'll be glad of in a year.
        </p>
        <textarea
          id="notes"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={4}
          placeholder="Halve the sugar. Needs a hotter oven than it says."
          className="field-boxed essay text-[1.0625rem] leading-relaxed"
        />
      </section>

      <section>
        <h2 className="eyebrow">Where it's from</h2>

        <div className="mt-3 flex flex-wrap gap-2">
          {SOURCE_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setSourceType(type)}
              aria-pressed={sourceType === type}
              className={`chip ${sourceType === type ? "chip-on" : ""}`}
            >
              {SOURCE_LABELS[type]}
            </button>
          ))}
        </div>

        {sourceType === "book" ? (
          <div className="mt-5 space-y-5">
            <div>
              <p className="eyebrow mb-3">Which book</p>
              <BookPicker
                value={book}
                suggestedTitle={sourceTitle}
                suggestedAuthor={sourceAuthor}
                onChange={setBook}
              />
            </div>
            <div className="w-32">
              <label htmlFor="source-page" className="eyebrow block">
                Page
              </label>
              <input
                id="source-page"
                value={sourcePage}
                onChange={(event) => setSourcePage(event.target.value)}
                inputMode="numeric"
                className="field mt-1"
              />
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            <div>
              <label htmlFor="source-title" className="eyebrow block">
                {labels.title}
              </label>
              <input
                id="source-title"
                value={sourceTitle}
                onChange={(event) => setSourceTitle(event.target.value)}
                className="field mt-1"
              />
            </div>

            <div>
              <label htmlFor="source-author" className="eyebrow block">
                {labels.author}
              </label>
              <input
                id="source-author"
                value={sourceAuthor}
                onChange={(event) => setSourceAuthor(event.target.value)}
                className="field mt-1"
              />
            </div>
          </div>
        )}

        <div className="mt-5">
          <label htmlFor="source-url" className="eyebrow block">
            Link
          </label>
          <input
            id="source-url"
            type="url"
            inputMode="url"
            value={sourceUrl}
            onChange={(event) => setSourceUrl(event.target.value)}
            placeholder="https://"
            className="field mt-1"
          />
        </div>
      </section>

      <section>
        <h2 className="eyebrow">Tags</h2>
        <div className="mt-3 space-y-4">
          {TAG_GROUPS.map((groupName) => (
            <div key={groupName}>
              <p className="mb-2 text-[0.75rem] text-muted">{groupName}</p>
              <div className="flex flex-wrap gap-2">
                {TAGS.filter((tag) => tag.group === groupName).map((tag) => (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => toggleTag(tag.id)}
                    aria-pressed={tags.includes(tag.id)}
                    className={`chip ${tags.includes(tag.id) ? "chip-on" : ""}`}
                  >
                    {tag.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {error && <p className="bg-tint px-4 py-3 text-[0.9375rem] text-ember">{error}</p>}

      <div className="sticky bottom-0 -mx-5 bg-gradient-to-t from-paper via-paper to-transparent
        px-5 pt-8 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <button type="submit" disabled={saving} className="btn-ink w-full">
          {saving ? "Saving…" : mode === "edit" ? "Save changes" : "Save to the book"}
        </button>
      </div>
    </form>
  );
}
