import Anthropic from "@anthropic-ai/sdk";
import type { IngredientGroup, MethodGroup, RecipeReading } from "@/lib/types";

const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-opus-5";

/** Thrown with a message that is safe — and useful — to show the person. */
export class ExtractionError extends Error {
  readonly status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

/**
 * The house rules for reading a recipe, whatever it was read from. Kept in one
 * place because a recipe photographed from a book and one pasted from a blog
 * should land in the log looking the same — the difference is where it came
 * from, not how it's written down.
 */
export const SHARED_RULES = `Write ingredients exactly as the source gives them, one per line, keeping the
quantity with the ingredient ("200g plain flour", not "flour"). Keep the source's units — never
convert grams to cups or the other way round.

Split ingredients and method into groups only where the source itself does ("For the sauce",
"For the topping"). A recipe with no such headings is a single group whose heading is null.

Method steps are whole instructions in the source's own words, lightly cleaned of line-break
artefacts. Do not renumber, summarise, merge or reorder them, and do not add steps that aren't
there. Strip any leading step numbers — the app numbers them itself.

Leave out blog preamble, stories, adverts, comments, nutrition tables, and calls to subscribe.

Return null for anything the source doesn't state. Never invent a serving count, a timing, or an
author. If a field is genuinely absent, null is the correct answer.

Set is_recipe to false if what you were given isn't a recipe, and put a short, plain explanation
in "note".`;

const GROUP_ITEMS = {
  type: "object",
  properties: {
    heading: { anyOf: [{ type: "string" }, { type: "null" }] },
    items: { type: "array", items: { type: "string" } },
  },
  required: ["heading", "items"],
  additionalProperties: false,
} as const;

const GROUP_STEPS = {
  type: "object",
  properties: {
    heading: { anyOf: [{ type: "string" }, { type: "null" }] },
    steps: { type: "array", items: { type: "string" } },
  },
  required: ["heading", "steps"],
  additionalProperties: false,
} as const;

const RECIPE_PROPERTIES = {
  is_recipe: { type: "boolean" },
  title: { anyOf: [{ type: "string" }, { type: "null" }] },
  subtitle: { anyOf: [{ type: "string" }, { type: "null" }] },
  servings: { anyOf: [{ type: "string" }, { type: "null" }] },
  prep_time: { anyOf: [{ type: "string" }, { type: "null" }] },
  cook_time: { anyOf: [{ type: "string" }, { type: "null" }] },
  ingredients: { type: "array", items: GROUP_ITEMS },
  method: { type: "array", items: GROUP_STEPS },
  source_title: { anyOf: [{ type: "string" }, { type: "null" }] },
  source_author: { anyOf: [{ type: "string" }, { type: "null" }] },
  source_page: { anyOf: [{ type: "string" }, { type: "null" }] },
  confidence: { type: "string", enum: ["high", "medium", "low"] },
  note: { anyOf: [{ type: "string" }, { type: "null" }] },
} as const;

const RECIPE_REQUIRED = Object.keys(RECIPE_PROPERTIES);

export const RECIPE_SCHEMA = {
  type: "object",
  properties: RECIPE_PROPERTIES,
  required: RECIPE_REQUIRED,
  additionalProperties: false,
} as const;

const BOX = {
  type: "object",
  properties: {
    x: { type: "number" },
    y: { type: "number" },
    width: { type: "number" },
    height: { type: "number" },
  },
  required: ["x", "y", "width", "height"],
  additionalProperties: false,
} as const;

export const PHOTO_SCHEMA = {
  type: "object",
  properties: {
    ...RECIPE_PROPERTIES,
    dish_photo_index: { anyOf: [{ type: "integer" }, { type: "null" }] },
    dish_photo_box: { anyOf: [BOX, { type: "null" }] },
  },
  required: [...RECIPE_REQUIRED, "dish_photo_index", "dish_photo_box"],
  additionalProperties: false,
} as const;

/** The content of a user turn: either plain text, or blocks. */
export type MessageContent = Anthropic.MessageParam["content"];

/** Just the blocks form — text and images, in the order they should be read. */
export type ContentBlocks = Extract<MessageContent, readonly unknown[]>;

/**
 * One call, one JSON object back. Every failure is turned into an
 * ExtractionError carrying a sentence worth showing the person — extraction is
 * never load-bearing here, so the caller's job is to show the message and put
 * the form up anyway.
 */
export async function readWithClaude<T>(options: {
  system: string;
  schema: Record<string, unknown>;
  content: MessageContent;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
}): Promise<T> {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new ExtractionError(
      "ANTHROPIC_API_KEY isn't set — you can still add the recipe by hand.",
      500,
    );
  }

  const client = new Anthropic();

  let response: Anthropic.Message;
  try {
    response = await client.messages.create({
      model: MODEL,
      max_tokens: options.maxTokens ?? 8192,
      system: options.system,
      thinking: { type: "adaptive" },
      output_config: {
        effort: options.effort ?? "medium",
        format: { type: "json_schema", schema: options.schema },
      },
      messages: [{ role: "user", content: options.content }],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("extract: Anthropic call failed:", message);
    throw new ExtractionError("Couldn't read that just now. Fill it in by hand and carry on.");
  }

  if (response.stop_reason === "refusal") {
    throw new ExtractionError(
      "Couldn't process that one. Try another, or add the details by hand.",
      422,
    );
  }

  if (response.stop_reason === "max_tokens") {
    throw new ExtractionError(
      "That recipe was too long to read in one go. Try photographing fewer pages at once.",
      422,
    );
  }

  const textBlock = response.content.find((block) => block.type === "text");
  if (!textBlock || textBlock.type !== "text") {
    throw new ExtractionError("Got an empty reading back. Add the details by hand.");
  }

  try {
    return JSON.parse(textBlock.text) as T;
  } catch {
    console.error("extract: response was not valid JSON:", textBlock.text.slice(0, 200));
    throw new ExtractionError("Got an unreadable reading back. Add the details by hand.");
  }
}

/**
 * Model output is shaped by the schema but not sanity-checked by it: a group
 * can still come back empty, a step can still be whitespace. Tidy here so the
 * form never has to render a blank row.
 */
export function tidyGroups<T extends { heading: string | null }>(
  groups: unknown,
  key: "items" | "steps",
): T[] {
  if (!Array.isArray(groups)) return [];
  return groups
    .map((group) => {
      if (typeof group !== "object" || group === null) return null;
      const record = group as Record<string, unknown>;
      const lines = Array.isArray(record[key])
        ? (record[key] as unknown[])
            .map((line) => (typeof line === "string" ? line.trim() : ""))
            // Sources number their own steps; the app numbers them again when
            // it renders, so a leading "1." would show up twice.
            .map((line) => line.replace(/^(?:step\s*)?\d{1,2}[.):]\s+/i, ""))
            .filter((line) => line.length > 0)
        : [];
      if (lines.length === 0) return null;
      const heading = typeof record.heading === "string" ? record.heading.trim() : "";
      return { heading: heading || null, [key]: lines } as unknown as T;
    })
    .filter((group): group is T => group !== null);
}

/** Applies the tidying above to a whole reading, in place of trusting it raw. */
export function tidyReading<T extends RecipeReading>(reading: T): T {
  return {
    ...reading,
    ingredients: tidyGroups<IngredientGroup>(reading.ingredients, "items"),
    method: tidyGroups<MethodGroup>(reading.method, "steps"),
  };
}
