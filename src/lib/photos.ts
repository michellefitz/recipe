import sharp from "sharp";
import { sql } from "@/lib/db";

export const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
/** ~1.5 MB decoded, safely under Vercel's request cap. */
export const MAX_BASE64_LENGTH = 2_800_000;

export type ParsedDataUrl = { mime: string; base64: string; bytes: Buffer };

export class PhotoError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function parseDataUrl(value: unknown): ParsedDataUrl {
  if (typeof value !== "string") {
    throw new PhotoError("Expected a base64 data URL");
  }
  const match = value.match(/^data:([\w/+.-]+);base64,(.+)$/);
  if (!match) {
    throw new PhotoError("Expected a base64 data URL");
  }

  const [, mime, base64] = match;
  if (!ALLOWED_MIME.has(mime)) {
    throw new PhotoError(`Unsupported image type: ${mime}`, 415);
  }
  if (base64.length > MAX_BASE64_LENGTH) {
    throw new PhotoError("That image is too large", 413);
  }

  return { mime, base64, bytes: Buffer.from(base64, "base64") };
}

export async function storePhoto(mime: string, base64: string): Promise<string> {
  const db = sql();
  const rows = await db.query(`INSERT INTO photos (mime, data) VALUES ($1, $2) RETURNING id`, [
    mime,
    base64,
  ]);
  return (rows as { id: string }[])[0].id;
}

/**
 * Reads a stored photo back as base64 — how the extraction routes get at
 * pictures the phone uploaded a moment earlier, rather than having them posted
 * a second time inside a much larger request.
 */
export async function loadPhotos(
  ids: string[],
): Promise<{ id: string; mime: string; base64: string }[]> {
  if (ids.length === 0) return [];
  const db = sql();
  const rows = (await db.query(
    `SELECT id, mime, data FROM photos WHERE id = ANY($1::uuid[])`,
    [ids],
  )) as { id: string; mime: string; data: string }[];

  // ANY() doesn't preserve the order you asked in, and the order is meaningful:
  // it's the order the pages were photographed in.
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids
    .map((id) => byId.get(id))
    .filter((row): row is { id: string; mime: string; data: string } => row !== undefined)
    .map((row) => ({ id: row.id, mime: row.mime, base64: row.data }));
}

/**
 * Applies any EXIF orientation and re-encodes, so what gets stored is what you
 * saw in the viewfinder. Phones record a landscape shot as a portrait frame
 * plus "turn this on the way out", and not everything downstream of us honours
 * that tag — baking the rotation in is what stops a landscape page arriving
 * on its side.
 */
export async function normalizeOrientation(
  mime: string,
  base64: string,
): Promise<{ mime: string; base64: string }> {
  try {
    const bytes = Buffer.from(base64, "base64");
    const image = sharp(bytes);
    const { orientation } = await image.metadata();

    // Nothing to correct, and no reason to spend a re-encode on it.
    if (!orientation || orientation === 1) return { mime, base64 };

    const upright = await image.rotate().jpeg({ quality: 86, mozjpeg: true }).toBuffer();
    return { mime: "image/jpeg", base64: upright.toString("base64") };
  } catch {
    // An image sharp can't parse is still an image the browser rendered.
    return { mime, base64 };
  }
}

const REMOTE_TIMEOUT_MS = 12_000;
const MAX_REMOTE_BYTES = 12_000_000;
/** Wide enough for a detail page on a 3x phone, small enough to store many. */
const STORED_MAX_EDGE = 1600;

/**
 * Fetches a picture from a recipe page and stores it as our own copy. Sites
 * reorganise and hotlinks rot, so a saved recipe shouldn't depend on someone
 * else's CDN still serving the same URL in two years.
 *
 * Returns null rather than throwing: a picture that won't download is a normal
 * outcome, not a reason to lose the recipe attached to it.
 */
export async function storeRemoteImage(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(REMOTE_TIMEOUT_MS),
      headers: {
        Accept: "image/avif,image/webp,image/jpeg,image/png,*/*;q=0.8",
        "User-Agent": "Mozilla/5.0 (compatible; RecipeBook/1.0)",
      },
    });
    if (!response.ok) return null;

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType && !contentType.toLowerCase().startsWith("image/")) return null;

    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_REMOTE_BYTES) return null;

    // Re-encode rather than trusting what came back: it normalises AVIF and
    // stray formats to something every browser renders, strips metadata, and
    // caps what a single picture can cost us in the database.
    const jpeg = await sharp(buffer)
      .rotate()
      .resize({ width: STORED_MAX_EDGE, height: STORED_MAX_EDGE, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();

    // A thumbnail-sized result means we downloaded a spacer or an icon.
    if (jpeg.byteLength < 6_000) return null;

    return await storePhoto("image/jpeg", jpeg.toString("base64"));
  } catch {
    return null;
  }
}
