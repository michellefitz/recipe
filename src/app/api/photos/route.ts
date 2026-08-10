import { NextResponse } from "next/server";
import { PhotoError, normalizeOrientation, parseDataUrl, storePhoto } from "@/lib/photos";

export const runtime = "nodejs";

/**
 * Stores a photo. The client downscales and re-encodes to JPEG before posting,
 * so these land at roughly 200-400 KB each.
 */
export async function POST(request: Request) {
  let body: { dataUrl?: unknown };
  try {
    body = (await request.json()) as { dataUrl?: unknown };
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }

  try {
    const parsed = parseDataUrl(body.dataUrl);
    const upright = await normalizeOrientation(parsed.mime, parsed.base64);
    const id = await storePhoto(upright.mime, upright.base64);
    return NextResponse.json({ id }, { status: 201 });
  } catch (error) {
    if (error instanceof PhotoError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("photos: store failed:", error);
    return NextResponse.json({ error: "Couldn't save that photo." }, { status: 500 });
  }
}
