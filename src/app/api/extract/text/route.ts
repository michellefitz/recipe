import { NextResponse } from "next/server";
import {
  ExtractionError,
  RECIPE_SCHEMA,
  SHARED_RULES,
  readWithClaude,
  tidyReading,
} from "@/lib/extract";
import type { RecipeReading } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_CHARS = 40_000;

const SYSTEM_PROMPT = `You read recipes out of text someone has pasted in — most often the caption
of a social post, sometimes an email, a message, or something typed from memory.

Captions are written for people scrolling, not for cooks. Expect the ingredients as a run-on list
with line breaks in odd places, the method as a paragraph, emoji used as bullet points, and hashtags
and "link in bio" at the end. Read past all of that to the recipe underneath.

${SHARED_RULES}

If the text names the account, cook, or publication it came from, put that in source_title. Leave
source_page null.`;

export async function POST(request: Request) {
  let text = "";
  let context = "";
  try {
    const body = (await request.json()) as { text?: unknown; context?: unknown };
    text = typeof body.text === "string" ? body.text.trim() : "";
    context = typeof body.context === "string" ? body.context.trim() : "";
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }

  if (text.length < 30) {
    return NextResponse.json(
      { error: "That's too short to read a recipe from." },
      { status: 400 },
    );
  }

  try {
    const reading = await readWithClaude<RecipeReading>({
      system: SYSTEM_PROMPT,
      schema: RECIPE_SCHEMA,
      content: [
        {
          type: "text",
          text: context
            ? `This was posted at ${context}.\n\n---\n\n${text.slice(0, MAX_CHARS)}`
            : text.slice(0, MAX_CHARS),
        },
      ],
      effort: "low",
    });

    return NextResponse.json(tidyReading(reading) satisfies RecipeReading);
  } catch (error) {
    if (error instanceof ExtractionError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("extract/text: failed:", error);
    return NextResponse.json(
      { error: "Couldn't read that. Add the recipe by hand and carry on." },
      { status: 500 },
    );
  }
}
