import type { SourceType } from "@/lib/types";

/**
 * Where a recipe came from. Stored as an id rather than a label so the wording
 * can change later without rewriting your history.
 */
export const SOURCE_TYPES: readonly SourceType[] = ["book", "url", "social", "manual"] as const;

export const SOURCE_LABELS: Record<SourceType, string> = {
  book: "Book",
  url: "Website",
  social: "Social post",
  manual: "My own",
};

/** What the source fields are called depends on where the recipe came from. */
export const SOURCE_FIELD_LABELS: Record<SourceType, { title: string; author: string }> = {
  book: { title: "Book", author: "Author" },
  url: { title: "Site", author: "Writer" },
  social: { title: "Account", author: "Creator" },
  manual: { title: "Where it's from", author: "Whose it is" },
};

/**
 * Tags are stored as ids, not labels, so a tag can be reworded without
 * rewriting every recipe that carries it. Filtering by them comes later —
 * recording them now means there's something to filter when it does.
 */
export const TAGS: readonly { id: string; label: string; group: string }[] = [
  { id: "quick", label: "Quick", group: "When" },
  { id: "weeknight", label: "Weeknight", group: "When" },
  { id: "weekend", label: "Weekend project", group: "When" },
  { id: "make_ahead", label: "Make ahead", group: "When" },
  { id: "freezes", label: "Freezes well", group: "When" },

  { id: "breakfast", label: "Breakfast", group: "Course" },
  { id: "lunch", label: "Lunch", group: "Course" },
  { id: "dinner", label: "Dinner", group: "Course" },
  { id: "side", label: "Side", group: "Course" },
  { id: "pudding", label: "Pudding", group: "Course" },
  { id: "baking", label: "Baking", group: "Course" },

  { id: "veggie", label: "Vegetarian", group: "What's in it" },
  { id: "vegan", label: "Vegan", group: "What's in it" },
  { id: "fish", label: "Fish", group: "What's in it" },
  { id: "chicken", label: "Chicken", group: "What's in it" },
  { id: "beef", label: "Beef", group: "What's in it" },
  { id: "pork", label: "Pork", group: "What's in it" },

  { id: "crowd", label: "Feeds a crowd", group: "Notes" },
  { id: "one_pot", label: "One pot", group: "Notes" },
  { id: "favourite", label: "Favourite", group: "Notes" },
];

export const TAG_GROUPS = Array.from(new Set(TAGS.map((tag) => tag.group)));

const TAG_LABELS = new Map(TAGS.map((tag) => [tag.id, tag.label]));

export function tagLabel(id: string): string {
  return TAG_LABELS.get(id) ?? id;
}
