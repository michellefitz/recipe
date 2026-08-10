import { NextResponse } from "next/server";
import sharp from "sharp";
import { sql } from "@/lib/db";
import { storePhoto } from "@/lib/photos";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Turns a stored picture and writes the result as a *new* photo, returning its
 * id. It deliberately doesn't edit the original in place: photo bytes never
 * changing under a given id is what lets the browser and the service worker
 * cache them forever, and rotating one would quietly serve everyone the old
 * orientation until those caches expired.
 *
 * The original is left alone. It costs a row, and it means a wrong turn is
 * undone by turning again rather than by having lost anything.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!UUID.test(id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let quarterTurns = 1;
  try {
    const body = (await request.json()) as { quarterTurns?: unknown };
    if (typeof body.quarterTurns === "number" && Number.isFinite(body.quarterTurns)) {
      quarterTurns = body.quarterTurns;
    }
  } catch {
    // No body is fine — one turn clockwise is the sensible default.
  }

  // Normalise to 0-3 so a stream of taps can't accumulate into silly numbers,
  // and so -1 means the same as three turns the other way.
  const degrees = (((Math.round(quarterTurns) % 4) + 4) % 4) * 90;
  if (degrees === 0) {
    return NextResponse.json({ id });
  }

  const db = sql();
  const rows = await db.query(`SELECT mime, data FROM photos WHERE id = $1`, [id]);
  const photo = (rows as { mime: string; data: string }[])[0];
  if (!photo) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const turned = await sharp(Buffer.from(photo.data, "base64"))
      // .rotate() with no argument first applies any EXIF orientation, so the
      // turn we then apply is relative to what you actually see on screen.
      .rotate()
      .rotate(degrees)
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();

    const newId = await storePhoto("image/jpeg", turned.toString("base64"));
    return NextResponse.json({ id: newId });
  } catch (error) {
    console.error("photos: rotate failed:", error);
    return NextResponse.json({ error: "Couldn't turn that picture." }, { status: 500 });
  }
}
