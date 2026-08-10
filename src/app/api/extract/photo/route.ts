import { NextResponse } from "next/server";
import sharp from "sharp";
import {
  ExtractionError,
  PHOTO_SCHEMA,
  SHARED_RULES,
  type ContentBlocks,
  readWithClaude,
  tidyReading,
} from "@/lib/extract";
import { ALLOWED_MIME, loadPhotos } from "@/lib/photos";
import type { CropBox, PhotoReading } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Six is a whole recipe that runs over a spread and onto the next page, which
 * is as much as a single recipe realistically spans. The pictures are already
 * in the database by the time we get here, so this is a limit on how much the
 * model is asked to read at once, not on request size.
 */
const MAX_IMAGES = 6;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SYSTEM_PROMPT = `You read recipes out of pictures — photographs of cookbook pages, magazines,
recipe cards and handwritten notes, and screenshots of posts — and return what they say.

You may be given several photographs at once. Treat them as one recipe spread across those pages,
in the order given, unless they are plainly unrelated. A two-page spread usually has the
ingredients on one page and the method on the other, and a long recipe may run onto a third or
fourth photograph — so read them as one continuous recipe and merge what you find, rather than
returning only what was on the first page.

Transcribe, don't paraphrase. Fractions like ½ and ¼ stay as they are. Where the print is genuinely
illegible, write the part you can read and put "[?]" in place of what you can't, rather than
guessing at a quantity.

${SHARED_RULES}

Cookbooks put the recipe's source on the page: read the running header or footer for the book's
title or chapter, and the page number if one is printed. Put the book's title in source_title, the
author in source_author only if the page names them, and the page number in source_page. Do not
guess a book from the recipe's style.

Finally, locate the photograph of the finished dish, if the pages have one. Set dish_photo_index to
the 0-based index of the photograph that contains it, and dish_photo_box to the rectangle it
occupies, as PERCENTAGES of that image's full width and height: x and y are the top-left corner,
width and height are the size, all between 0 and 100. Be precise — the box is used to crop the
picture, so include the whole dish and as little of the surrounding page as possible. Note that a
photograph taken in landscape is wider than it is tall, and the dish may occupy a whole page of a
spread; judge the box against the image you were actually given. If the pages show no photograph of
the finished dish, set both to null. Never point the box at an illustration, a portrait of the
author, or a picture of raw ingredients.`;

function parseIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new ExtractionError("Send at least one photo.", 400);
  }
  if (value.length > MAX_IMAGES) {
    throw new ExtractionError(`Up to ${MAX_IMAGES} pages at a time.`, 400);
  }
  const ids = value.filter((entry): entry is string => typeof entry === "string" && UUID.test(entry));
  if (ids.length === 0) {
    throw new ExtractionError("Those photos couldn't be found.", 400);
  }
  return ids;
}

/** Clamps a model-supplied box to the image and rejects degenerate ones. */
function tidyBox(value: unknown): CropBox | null {
  if (typeof value !== "object" || value === null) return null;
  const box = value as Record<string, unknown>;

  const numbers = ["x", "y", "width", "height"].map((key) => Number(box[key]));
  if (numbers.some((entry) => !Number.isFinite(entry))) return null;
  const [x, y, width, height] = numbers;

  // Percentages on the wire, fractions everywhere else — one conversion, here,
  // so nothing downstream has to remember which convention it's holding.
  const left = Math.min(Math.max(x / 100, 0), 1);
  const top = Math.min(Math.max(y / 100, 0), 1);
  const across = Math.min(Math.max(width / 100, 0), 1 - left);
  const down = Math.min(Math.max(height / 100, 0), 1 - top);

  // A sliver isn't a photograph of a dish; it's a misread.
  if (across < 0.08 || down < 0.08) return null;

  return { x: left, y: top, width: across, height: down };
}

export async function POST(request: Request) {
  let body: { photo_ids?: unknown };
  try {
    body = (await request.json()) as { photo_ids?: unknown };
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }

  try {
    const photos = await loadPhotos(parseIds(body.photo_ids));
    if (photos.length === 0) {
      throw new ExtractionError("Those photos couldn't be found.", 404);
    }

    const content: ContentBlocks = [];
    for (const [index, photo] of photos.entries()) {
      // Telling the model the shape of each frame is what stops it describing
      // a landscape page as though it were portrait when it places the crop.
      let shape = "";
      try {
        const { width, height } = await sharp(Buffer.from(photo.base64, "base64")).metadata();
        if (width && height) {
          shape = ` — ${width} x ${height} pixels, ${width > height ? "landscape" : "portrait"}`;
        }
      } catch {
        // Dimensions are a nicety; the picture still reads without them.
      }

      content.push({ type: "text", text: `Photo ${index}${shape}` });
      content.push({
        type: "image",
        source: {
          type: "base64",
          media_type: (ALLOWED_MIME.has(photo.mime) ? photo.mime : "image/jpeg") as "image/jpeg",
          data: photo.base64,
        },
      });
    }
    content.push({
      type: "text",
      text:
        photos.length > 1
          ? "Read the recipe from these pages as one recipe, and find the photograph of the finished dish."
          : "Read the recipe from this page, and find the photograph of the finished dish.",
    });

    const reading = await readWithClaude<PhotoReading>({
      system: SYSTEM_PROMPT,
      schema: PHOTO_SCHEMA,
      content,
      effort: "medium",
    });

    const index = Number.isInteger(reading.dish_photo_index) ? reading.dish_photo_index : null;
    const inRange = index !== null && index >= 0 && index < photos.length;

    return NextResponse.json({
      ...tidyReading(reading),
      dish_photo_index: inRange ? index : null,
      dish_photo_box: inRange ? tidyBox(reading.dish_photo_box) : null,
    } satisfies PhotoReading);
  } catch (error) {
    if (error instanceof ExtractionError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("extract/photo: failed:", error);
    return NextResponse.json(
      { error: "Couldn't read those pages. Add the recipe by hand and carry on." },
      { status: 500 },
    );
  }
}
