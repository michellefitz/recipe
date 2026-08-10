import { NextResponse } from "next/server";
import {
  ExtractionError,
  RECIPE_SCHEMA,
  SHARED_RULES,
  readWithClaude,
  tidyReading,
} from "@/lib/extract";
import {
  FetchError,
  fetchPage,
  findImages,
  isSocialUrl,
  pageTitle,
  parsePublicUrl,
  siteName,
  structuredRecipe,
  textFromHtml,
} from "@/lib/fetch-page";
import { storeRemoteImage } from "@/lib/photos";
import type { FoundImage, RecipeReading, UrlBlocked, UrlReading } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

/** How many pictures we're willing to download and keep per recipe. */
const MAX_STORED_IMAGES = 5;

const SYSTEM_PROMPT = `You read recipes from the text of a web page and return what the page says.

The text you are given is a whole page with the markup stripped out: it will contain navigation,
a personal essay, advert captions, related-recipe links and comments alongside the recipe. Find the
recipe and ignore the rest.

${SHARED_RULES}

Put the name of the site or publication in source_title and the recipe's writer in source_author,
if the page names them. Leave source_page null — web pages don't have page numbers.`;

/**
 * Downloads the pictures a page offered, in the order they were found, and
 * keeps our own copies. Done in parallel because a recipe blog's images are
 * on a CDN and the round trips dominate.
 */
async function storeImages(found: FoundImage[]): Promise<FoundImage[]> {
  const candidates = found.slice(0, MAX_STORED_IMAGES);
  const stored = await Promise.all(
    candidates.map(async (image): Promise<FoundImage | null> => {
      const photoId = await storeRemoteImage(image.url);
      return photoId ? { url: image.url, photo_id: photoId } : null;
    }),
  );
  return stored.filter((image): image is FoundImage => image !== null);
}

export async function POST(request: Request) {
  let rawUrl = "";
  try {
    const body = (await request.json()) as { url?: unknown };
    rawUrl = typeof body.url === "string" ? body.url : "";
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }

  let url: URL;
  try {
    url = parsePublicUrl(rawUrl);
  } catch (error) {
    const message = error instanceof FetchError ? error.message : "That link can't be read.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  let html: string;
  let finalUrl: string;
  try {
    ({ html, finalUrl } = await fetchPage(url));
  } catch (error) {
    if (error instanceof FetchError) {
      // Not being able to read the page is an ordinary outcome, especially for
      // social posts — so it comes back as a normal response describing what
      // to do next, not as an error the flow has to treat as a failure.
      return NextResponse.json({
        blocked: true,
        reason: error.message,
        suggest_paste: error.suggestPaste || isSocialUrl(url),
        images: [],
        title: null,
        source_title: url.hostname.replace(/^www\./, ""),
      } satisfies UrlBlocked);
    }
    console.error("extract/url: fetch failed:", error);
    return NextResponse.json({ error: "Couldn't reach that page." }, { status: 502 });
  }

  const site = siteName(html, finalUrl);
  const structured = structuredRecipe(html);
  const pictures = findImages(html, finalUrl, structured?.images ?? []);

  // The page publishes its own recipe markup. That's the recipe as the site
  // describes it — better than anything inferred from the rendered text, and
  // it costs neither a model call nor the wait for one.
  if (structured) {
    const images = await storeImages(pictures);
    return NextResponse.json({
      is_recipe: true,
      title: structured.title ?? pageTitle(html),
      subtitle: structured.subtitle,
      servings: structured.servings,
      prep_time: structured.prep_time,
      cook_time: structured.cook_time,
      ingredients: structured.ingredients,
      method: structured.method,
      source_title: site,
      source_author: structured.source_author,
      source_page: null,
      confidence: "high",
      note: null,
      images,
      from_structured_data: true,
    } satisfies UrlReading);
  }

  const text = textFromHtml(html);
  if (text.length < 400) {
    return NextResponse.json({
      blocked: true,
      reason: "There was almost nothing readable on that page.",
      suggest_paste: true,
      images: await storeImages(pictures),
      title: pageTitle(html),
      source_title: site,
    } satisfies UrlBlocked);
  }

  try {
    const reading = await readWithClaude<RecipeReading>({
      system: SYSTEM_PROMPT,
      schema: RECIPE_SCHEMA,
      content: [
        {
          type: "text",
          text: `Page address: ${finalUrl}\nSite: ${site ?? "unknown"}\n\n---\n\n${text}`,
        },
      ],
      effort: "low",
    });

    const images = await storeImages(pictures);
    return NextResponse.json({
      ...tidyReading(reading),
      source_title: reading.source_title ?? site,
      source_page: null,
      images,
      from_structured_data: false,
    } satisfies UrlReading);
  } catch (error) {
    if (error instanceof ExtractionError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("extract/url: read failed:", error);
    return NextResponse.json(
      { error: "Couldn't read that page. Add the recipe by hand and carry on." },
      { status: 500 },
    );
  }
}
