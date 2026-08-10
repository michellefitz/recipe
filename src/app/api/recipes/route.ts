import { NextResponse } from "next/server";
import { ValidationError, createRecipe, listRecipes, normalizeInput } from "@/lib/recipes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const recipes = await listRecipes({
    query: params.get("q") ?? undefined,
    tag: params.get("tag") ?? undefined,
  });
  return NextResponse.json({ recipes });
}

export async function POST(request: Request) {
  try {
    const recipe = await createRecipe(normalizeInput(await request.json()));
    return NextResponse.json({ recipe }, { status: 201 });
  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("recipes: create failed:", error);
    return NextResponse.json({ error: "Couldn't save that. Try again." }, { status: 500 });
  }
}
