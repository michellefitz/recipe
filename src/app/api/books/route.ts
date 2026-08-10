import { NextResponse } from "next/server";
import { BookError, listBooks, upsertBook } from "@/lib/books";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ books: await listBooks() });
}

/**
 * Creates the book, or returns the one already on the shelf with that title
 * and author. Photographing the cover of a book you've logged before should
 * add to it, not start a second shelf for the same book.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const book = await upsertBook(body);
    return NextResponse.json({ book }, { status: 201 });
  } catch (error) {
    if (error instanceof BookError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("books: create failed:", error);
    return NextResponse.json({ error: "Couldn't save that book." }, { status: 500 });
  }
}
