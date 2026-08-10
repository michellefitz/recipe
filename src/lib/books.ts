import { sql } from "@/lib/db";
import type { Book } from "@/lib/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class BookError extends Error {}

function trimmed(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text.slice(0, max) : null;
}

function toBook(row: Record<string, unknown>): Book {
  return {
    id: String(row.id),
    title: String(row.title),
    author: (row.author as string | null) ?? null,
    cover_photo_id: (row.cover_photo_id as string | null) ?? null,
    created_at: String(row.created_at),
    recipe_count: row.recipe_count === undefined ? undefined : Number(row.recipe_count),
  };
}

/** The shelf, most-cooked-from first — the order you'd actually browse it in. */
export async function listBooks(): Promise<Book[]> {
  const db = sql();
  const rows = await db.query(
    `SELECT b.id, b.title, b.author, b.cover_photo_id, b.created_at,
            count(r.id) AS recipe_count
     FROM books b
     LEFT JOIN recipes r ON r.book_id = b.id
     GROUP BY b.id
     ORDER BY count(r.id) DESC, b.title ASC`,
  );
  return (rows as Record<string, unknown>[]).map(toBook);
}

export async function getBook(id: string): Promise<Book | null> {
  if (!UUID.test(id)) return null;
  const db = sql();
  const rows = await db.query(
    `SELECT b.id, b.title, b.author, b.cover_photo_id, b.created_at,
            (SELECT count(*) FROM recipes r WHERE r.book_id = b.id) AS recipe_count
     FROM books b WHERE b.id = $1`,
    [id],
  );
  const row = (rows as Record<string, unknown>[])[0];
  return row ? toBook(row) : null;
}

/**
 * Finds the book or creates it. Photographing the cover of a book you've
 * already logged should put the recipe on the existing shelf, not start a
 * second one — so title and author match case-insensitively, and a cover is
 * filled in if the existing row hasn't got one yet.
 */
export async function upsertBook(input: Record<string, unknown>): Promise<Book> {
  const title = trimmed(input.title, 200);
  if (!title) throw new BookError("A book needs a title");

  const author = trimmed(input.author, 200);
  const cover = trimmed(input.cover_photo_id, 40);
  const coverId = cover && UUID.test(cover) ? cover : null;

  const db = sql();
  const rows = await db.query(
    `INSERT INTO books (title, author, cover_photo_id)
     VALUES ($1, $2, $3)
     ON CONFLICT (lower(title), lower(coalesce(author, '')))
     DO UPDATE SET
       -- Only fill a gap; never drop a cover you've already photographed in
       -- favour of a save that didn't carry one.
       cover_photo_id = coalesce(EXCLUDED.cover_photo_id, books.cover_photo_id),
       updated_at = now()
     RETURNING id, title, author, cover_photo_id, created_at`,
    [title, author, coverId],
  );
  return toBook((rows as Record<string, unknown>[])[0]);
}

export async function updateBook(
  id: string,
  input: Record<string, unknown>,
): Promise<Book | null> {
  if (!UUID.test(id)) return null;
  const existing = await getBook(id);
  if (!existing) return null;

  const title = trimmed(input.title, 200) ?? existing.title;
  const author = input.author === undefined ? existing.author : trimmed(input.author, 200);
  const cover =
    input.cover_photo_id === undefined
      ? existing.cover_photo_id
      : (() => {
          const value = trimmed(input.cover_photo_id, 40);
          return value && UUID.test(value) ? value : null;
        })();

  const db = sql();
  const rows = await db.query(
    `UPDATE books SET title = $2, author = $3, cover_photo_id = $4, updated_at = now()
     WHERE id = $1
     RETURNING id, title, author, cover_photo_id, created_at`,
    [id, title, author, cover],
  );
  const row = (rows as Record<string, unknown>[])[0];
  return row ? toBook(row) : null;
}

/** Deleting a book leaves its recipes alone — they just lose the shelf. */
export async function deleteBook(id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const db = sql();
  const rows = await db.query(`DELETE FROM books WHERE id = $1 RETURNING id`, [id]);
  return (rows as unknown[]).length > 0;
}
