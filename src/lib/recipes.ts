import { getBook } from "@/lib/books";
import { sql } from "@/lib/db";
import { SOURCE_TYPES, TAGS } from "@/lib/taxonomy";
import type {
  Book,
  IngredientGroup,
  MethodGroup,
  Recipe,
  RecipeInput,
  RecipeSummary,
  SourceType,
} from "@/lib/types";

const VALID_TAGS = new Set(TAGS.map((tag) => tag.id));
const VALID_SOURCE_TYPES = new Set<string>(SOURCE_TYPES);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class ValidationError extends Error {}

function trimmed(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  return text.slice(0, max);
}

/**
 * Ingredients and method arrive as groups. Anything that isn't a group of
 * non-empty strings is dropped rather than rejected, so a stale client or a
 * ragged model response can't wedge a save — you can always fix the text by
 * hand afterwards, but losing the whole recipe to a validation error is worse.
 */
function normalizeIngredients(value: unknown): IngredientGroup[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((group) => {
      if (typeof group !== "object" || group === null) return null;
      const record = group as Record<string, unknown>;
      const items = Array.isArray(record.items)
        ? record.items
            .map((item) => trimmed(item, 300))
            .filter((item): item is string => item !== null)
            .slice(0, 100)
        : [];
      if (items.length === 0) return null;
      return { heading: trimmed(record.heading, 120), items };
    })
    .filter((group): group is IngredientGroup => group !== null)
    .slice(0, 20);
}

function normalizeMethod(value: unknown): MethodGroup[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((group) => {
      if (typeof group !== "object" || group === null) return null;
      const record = group as Record<string, unknown>;
      const steps = Array.isArray(record.steps)
        ? record.steps
            .map((step) => trimmed(step, 3000))
            .filter((step): step is string => step !== null)
            .slice(0, 60)
        : [];
      if (steps.length === 0) return null;
      return { heading: trimmed(record.heading, 120), steps };
    })
    .filter((group): group is MethodGroup => group !== null)
    .slice(0, 20);
}

function normalizePhotoIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry === "string" && UUID.test(entry)) seen.add(entry);
    if (seen.size >= 12) break;
  }
  return Array.from(seen);
}

/** Normalises whatever the client sent into something safe to store. */
export function normalizeInput(body: unknown): Required<RecipeInput> {
  if (typeof body !== "object" || body === null) {
    throw new ValidationError("Expected a JSON object");
  }
  const input = body as Record<string, unknown>;

  const title = trimmed(input.title, 200);
  if (!title) throw new ValidationError("A recipe needs a name");

  const sourceType = trimmed(input.source_type, 20);

  let sourceUrl = trimmed(input.source_url, 2000);
  if (sourceUrl) {
    try {
      const parsed = new URL(sourceUrl);
      // Anything that isn't http(s) is either a mistake or a javascript: URL
      // waiting to be clicked from the detail page.
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") sourceUrl = null;
    } catch {
      throw new ValidationError("That link doesn't look like a web address");
    }
  }

  let cookedOn: string | null = null;
  const suppliedDate = trimmed(input.cooked_on, 10);
  if (suppliedDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(suppliedDate) || Number.isNaN(Date.parse(suppliedDate))) {
      throw new ValidationError("Date should look like YYYY-MM-DD");
    }
    cookedOn = suppliedDate;
  }

  const tags = Array.isArray(input.tags)
    ? Array.from(
        new Set(
          input.tags.filter(
            (tag): tag is string => typeof tag === "string" && VALID_TAGS.has(tag),
          ),
        ),
      )
    : [];

  return {
    title,
    subtitle: trimmed(input.subtitle, 500),
    servings: trimmed(input.servings, 80),
    prep_time: trimmed(input.prep_time, 80),
    cook_time: trimmed(input.cook_time, 80),
    ingredients: normalizeIngredients(input.ingredients),
    method: normalizeMethod(input.method),
    notes: trimmed(input.notes, 8000),
    source_type:
      sourceType && VALID_SOURCE_TYPES.has(sourceType) ? (sourceType as SourceType) : "manual",
    source_title: trimmed(input.source_title, 200),
    source_author: trimmed(input.source_author, 200),
    source_page: trimmed(input.source_page, 40),
    source_url: sourceUrl,
    tags,
    cooked_on: cookedOn,
    photo_ids: normalizePhotoIds(input.photo_ids),
    book_id: (() => {
      const value = trimmed(input.book_id, 40);
      return value && UUID.test(value) ? value : null;
    })(),
  };
}

const COMMON_COLUMNS = `
  r.id, r.title, r.subtitle, r.servings, r.prep_time, r.cook_time,
  coalesce(r.ingredients, '[]'::jsonb) as ingredients,
  r.notes, r.source_type, r.source_title, r.source_author, r.source_page, r.source_url,
  coalesce(r.tags, '[]'::jsonb) as tags,
  to_char(r.cooked_on, 'YYYY-MM-DD') as cooked_on,
  r.created_at, r.updated_at,
  coalesce((
    SELECT jsonb_agg(images.photo_id ORDER BY images.position)
    FROM recipe_images images
    WHERE images.recipe_id = r.id
  ), '[]'::jsonb) as photo_ids,
  r.book_id,
  (SELECT jsonb_build_object(
     'id', shelf.id, 'title', shelf.title, 'author', shelf.author,
     'cover_photo_id', shelf.cover_photo_id, 'created_at', shelf.created_at)
   FROM books shelf WHERE shelf.id = r.book_id) as book
`;

const SELECT_COLUMNS = `${COMMON_COLUMNS}, coalesce(r.method, '[]'::jsonb) as method`;

function toSummary(row: Record<string, unknown>): RecipeSummary {
  return {
    ...row,
    ingredients: (row.ingredients as IngredientGroup[]) ?? [],
    tags: (row.tags as string[]) ?? [],
    photo_ids: (row.photo_ids as string[]) ?? [],
    book_id: (row.book_id as string | null) ?? null,
    book: (row.book as Book | null) ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  } as RecipeSummary;
}

function toRecipe(row: Record<string, unknown>): Recipe {
  return {
    ...toSummary(row),
    method: (row.method as MethodGroup[]) ?? [],
  } as Recipe;
}

/**
 * The book, newest first. `query` runs a full-text search over titles, sources,
 * notes and ingredients; `tag` narrows to one tag. Both are optional, and an
 * unrecognised tag simply matches nothing rather than erroring.
 */
export async function listRecipes(
  options: { query?: string; tag?: string; bookId?: string } = {},
): Promise<RecipeSummary[]> {
  const db = sql();
  const conditions: string[] = [];
  const params: unknown[] = [];

  const search = options.query?.trim();
  if (search) {
    params.push(search);
    conditions.push(`r.search @@ websearch_to_tsquery('english', $${params.length})`);
  }

  if (options.tag && VALID_TAGS.has(options.tag)) {
    params.push(JSON.stringify([options.tag]));
    conditions.push(`r.tags @> $${params.length}::jsonb`);
  }

  if (options.bookId && UUID.test(options.bookId)) {
    params.push(options.bookId);
    conditions.push(`r.book_id = $${params.length}`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = await db.query(
    `SELECT ${COMMON_COLUMNS} FROM recipes r ${where} ORDER BY r.created_at DESC`,
    params,
  );
  return (rows as Record<string, unknown>[]).map(toSummary);
}

export async function getRecipe(id: string): Promise<Recipe | null> {
  if (!UUID.test(id)) return null;
  const db = sql();
  const rows = await db.query(`SELECT ${SELECT_COLUMNS} FROM recipes r WHERE r.id = $1`, [id]);
  const row = (rows as Record<string, unknown>[])[0];
  return row ? toRecipe(row) : null;
}

/**
 * Rewrites a recipe's image list. Position 0 is the main image; the rest are
 * the ones you swipe through, in the order given. Ids that don't point at a
 * stored photo are skipped rather than failing the save.
 */
async function replaceImages(recipeId: string, photoIds: string[]): Promise<void> {
  const db = sql();
  await db.query(`DELETE FROM recipe_images WHERE recipe_id = $1`, [recipeId]);
  if (photoIds.length === 0) return;

  // Filtering against `photos` keeps a stale id from taking down the whole
  // save on the foreign key. Numbering after the filter rather than before it
  // means a dropped id can't leave the recipe without a position 0 — there is
  // always a main image as long as one photo survived.
  await db.query(
    `INSERT INTO recipe_images (recipe_id, photo_id, position)
     SELECT $1, kept.photo_id, (row_number() OVER (ORDER BY kept.ord) - 1)::int
     FROM (
       SELECT candidate.photo_id::uuid AS photo_id, candidate.ord
       FROM unnest($2::text[]) WITH ORDINALITY AS candidate(photo_id, ord)
       WHERE EXISTS (SELECT 1 FROM photos WHERE photos.id = candidate.photo_id::uuid)
     ) AS kept`,
    [recipeId, photoIds],
  );
}

const INSERT_COLUMNS = `
  title, subtitle, servings, prep_time, cook_time, ingredients, method, notes,
  source_type, source_title, source_author, source_page, source_url, tags,
  cooked_on, book_id
`;

function writeValues(input: Required<RecipeInput>): unknown[] {
  return [
    input.title,
    input.subtitle,
    input.servings,
    input.prep_time,
    input.cook_time,
    JSON.stringify(input.ingredients),
    JSON.stringify(input.method),
    input.notes,
    input.source_type,
    input.source_title,
    input.source_author,
    input.source_page,
    input.source_url,
    JSON.stringify(input.tags),
    input.cooked_on,
    input.book_id,
  ];
}

/**
 * When a recipe is shelved under a book, the book's title and author are the
 * truth — copy them onto the recipe's own source columns so the generated
 * search vector still finds "the Ottolenghi one" without having to join.
 */
async function withBookDetails(
  input: Required<RecipeInput>,
): Promise<Required<RecipeInput>> {
  if (!input.book_id) return input;
  const book = await getBook(input.book_id);
  if (!book) return { ...input, book_id: null };
  return {
    ...input,
    source_type: "book",
    source_title: book.title,
    source_author: book.author,
  };
}

export async function createRecipe(rawInput: Required<RecipeInput>): Promise<Recipe> {
  const input = await withBookDetails(rawInput);
  const db = sql();
  const rows = await db.query(
    `INSERT INTO recipes (${INSERT_COLUMNS})
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11, $12, $13,
             $14::jsonb, $15, $16)
     RETURNING id`,
    writeValues(input),
  );
  const id = (rows as { id: string }[])[0].id;

  try {
    await replaceImages(id, input.photo_ids);
  } catch (error) {
    // A recipe whose pictures didn't land is worse than no recipe at all —
    // you'd never know which of the two writes failed. Undo and surface it.
    await db.query(`DELETE FROM recipes WHERE id = $1`, [id]).catch(() => {});
    throw error;
  }

  const recipe = await getRecipe(id);
  if (!recipe) throw new Error("Recipe vanished immediately after being written");
  return recipe;
}

export async function updateRecipe(
  id: string,
  rawInput: Required<RecipeInput>,
): Promise<Recipe | null> {
  if (!UUID.test(id)) return null;
  const input = await withBookDetails(rawInput);
  const db = sql();
  const rows = await db.query(
    `UPDATE recipes SET
       title = $2, subtitle = $3, servings = $4, prep_time = $5, cook_time = $6,
       ingredients = $7::jsonb, method = $8::jsonb, notes = $9,
       source_type = $10, source_title = $11, source_author = $12,
       source_page = $13, source_url = $14, tags = $15::jsonb, cooked_on = $16,
       book_id = $17, updated_at = now()
     WHERE id = $1
     RETURNING id`,
    [id, ...writeValues(input)],
  );
  if ((rows as unknown[]).length === 0) return null;

  await replaceImages(id, input.photo_ids);
  return getRecipe(id);
}

export async function deleteRecipe(id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const db = sql();
  const rows = await db.query(`DELETE FROM recipes WHERE id = $1 RETURNING id`, [id]);
  return (rows as unknown[]).length > 0;
}
