import { NextResponse } from "next/server";
import { deleteBook, getBook, updateBook } from "@/lib/books";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const { id } = await context.params;
  const book = await getBook(id);
  if (!book) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ book });
}

export async function PATCH(request: Request, context: Context) {
  const { id } = await context.params;
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const book = await updateBook(id, body);
    if (!book) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ book });
  } catch (error) {
    console.error("books: update failed:", error);
    return NextResponse.json({ error: "Couldn't save that book." }, { status: 500 });
  }
}

/** The book leaves the shelf; its recipes stay in the log, just unshelved. */
export async function DELETE(_request: Request, context: Context) {
  const { id } = await context.params;
  const removed = await deleteBook(id);
  if (!removed) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
