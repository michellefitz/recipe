import type { FoundImage, IngredientGroup, MethodGroup } from "@/lib/types";

const TIMEOUT_MS = 15_000;
const MAX_HTML_BYTES = 3_000_000;
const MAX_TEXT_CHARS = 60_000;

/**
 * A desktop browser string. Recipe sites routinely serve a stripped page — or
 * nothing at all — to anything that announces itself as a script, and the
 * whole point of pasting a link is to get what you'd see in a browser.
 */
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

/** Hosts that reliably refuse server-side fetches without a logged-in session. */
const SOCIAL_HOSTS = [
  "instagram.com",
  "tiktok.com",
  "facebook.com",
  "threads.net",
  "threads.com",
  "x.com",
  "twitter.com",
  "pinterest.com",
  "pinterest.co.uk",
  "reddit.com",
];

export class FetchError extends Error {
  readonly suggestPaste: boolean;
  constructor(message: string, suggestPaste: boolean) {
    super(message);
    this.suggestPaste = suggestPaste;
  }
}

export function isSocialUrl(url: URL): boolean {
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  return SOCIAL_HOSTS.some((social) => host === social || host.endsWith(`.${social}`));
}

/**
 * Rejects anything that isn't a public web address. The link comes from you,
 * not a stranger, but this route makes the server fetch whatever it's given —
 * so it should refuse to be pointed at the machine it's running on.
 */
export function parsePublicUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new FetchError("That doesn't look like a web address.", false);
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new FetchError("Only http and https links can be read.", false);
  }

  const host = url.hostname.toLowerCase();
  const isPrivate =
    host === "localhost" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host);

  if (isPrivate) {
    throw new FetchError("That address points somewhere private, not to the web.", false);
  }

  return url;
}

export type FetchedPage = {
  html: string;
  finalUrl: string;
};

export async function fetchPage(url: URL): Promise<FetchedPage> {
  const social = isSocialUrl(url);

  let response: Response;
  try {
    response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-GB,en;q=0.9",
      },
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new FetchError(
      timedOut ? "That page took too long to answer." : "Couldn't reach that page.",
      social,
    );
  }

  if (!response.ok) {
    const refused = response.status === 401 || response.status === 403 || response.status === 429;
    throw new FetchError(
      refused
        ? social
          ? "That post is behind a login wall, so the app can't read it."
          : "That site refused to hand the page over."
        : `That page came back as ${response.status}.`,
      refused,
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType && !/text\/html|application\/xhtml|text\/plain/i.test(contentType)) {
    throw new FetchError("That link isn't a web page.", false);
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > MAX_HTML_BYTES) {
    throw new FetchError("That page is unusually large — try the printer-friendly version.", false);
  }

  const html = new TextDecoder("utf-8").decode(buffer);
  const finalUrl = response.url || url.toString();

  if (looksLikeWall(html)) {
    throw new FetchError(
      social
        ? "That post only loads for someone signed in, so the app can't read it."
        : "That page asked for a sign-in or a robot check before showing anything.",
      true,
    );
  }

  return { html, finalUrl };
}

/**
 * A 200 that isn't the page. Login walls, Cloudflare interstitials, and
 * client-rendered shells all come back as a successful response with nothing
 * worth reading in it, so status codes alone don't tell you what happened.
 */
function looksLikeWall(html: string): boolean {
  const head = html.slice(0, 30_000).toLowerCase();
  const markers = [
    "just a moment...",
    "checking your browser",
    "enable javascript and cookies to continue",
    "log in to instagram",
    "log into instagram",
    "sign up to see photos",
    "you must log in to continue",
    "please enable javascript to view",
    "captcha",
  ];
  if (markers.some((marker) => head.includes(marker))) return true;

  // A page whose whole body is a mounting point has nothing in it for us.
  return textFromHtml(html).length < 400;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  "#39": "'",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
  frac13: "⅓",
  frac23: "⅔",
  deg: "°",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z0-9]+);/gi, (match, entity: string) => {
    const key = entity.toLowerCase();
    if (key.startsWith("#x")) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (key.startsWith("#")) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[key] ?? match;
  });
}

/** Everything a reader would see, and nothing a reader wouldn't. */
export function textFromHtml(html: string): string {
  const stripped = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ")
    .replace(/<(nav|footer|header|aside|form)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    // Keep block boundaries as newlines so ingredient lists don't run together
    // into one unreadable paragraph.
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|br)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  return decodeEntities(stripped)
    .replace(/[ \t ]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .trim()
    .slice(0, MAX_TEXT_CHARS);
}

function metaContent(html: string, property: string): string | null {
  const pattern = new RegExp(
    `<meta[^>]+(?:property|name)\\s*=\\s*["']${property}["'][^>]*>`,
    "i",
  );
  const tag = html.match(pattern)?.[0];
  if (!tag) return null;
  const content = tag.match(/content\s*=\s*["']([^"']*)["']/i)?.[1];
  return content ? decodeEntities(content).trim() || null : null;
}

export function pageTitle(html: string): string | null {
  return (
    metaContent(html, "og:title") ??
    (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
      ? decodeEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)![1]).trim() || null
      : null)
  );
}

export function siteName(html: string, url: string): string | null {
  const declared = metaContent(html, "og:site_name");
  if (declared) return declared;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* schema.org Recipe                                                   */
/* ------------------------------------------------------------------ */

type JsonValue = unknown;

function collectNodes(value: JsonValue, into: Record<string, unknown>[]): void {
  if (Array.isArray(value)) {
    for (const entry of value) collectNodes(entry, into);
    return;
  }
  if (typeof value !== "object" || value === null) return;

  const node = value as Record<string, unknown>;
  into.push(node);

  // @graph is how most CMS plugins ship a page's structured data: one document
  // holding the site, the article, the author and the recipe side by side.
  if (node["@graph"]) collectNodes(node["@graph"], into);
  if (node.mainEntity) collectNodes(node.mainEntity, into);
  if (node.mainEntityOfPage) collectNodes(node.mainEntityOfPage, into);
}

function hasType(node: Record<string, unknown>, type: string): boolean {
  const declared = node["@type"];
  if (typeof declared === "string") return declared.toLowerCase() === type.toLowerCase();
  if (Array.isArray(declared)) {
    return declared.some(
      (entry) => typeof entry === "string" && entry.toLowerCase() === type.toLowerCase(),
    );
  }
  return false;
}

export function findRecipeNode(html: string): Record<string, unknown> | null {
  const nodes: Record<string, unknown>[] = [];
  const blocks = html.matchAll(
    /<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  );

  for (const block of blocks) {
    const raw = block[1]?.trim();
    if (!raw) continue;
    try {
      collectNodes(JSON.parse(raw), nodes);
    } catch {
      // A single malformed block shouldn't cost us the others.
    }
  }

  return nodes.find((node) => hasType(node, "Recipe")) ?? null;
}

function asText(value: JsonValue): string | null {
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    const parts = value.map(asText).filter((part): part is string => part !== null);
    return parts.length ? parts.join(", ") : null;
  }
  if (typeof value === "object" && value !== null) {
    const node = value as Record<string, unknown>;
    return asText(node.name ?? node.text ?? node["@value"] ?? null);
  }
  return null;
}

/** "PT1H30M" is correct and unreadable. "1 hr 30 min" is neither. */
export function humanDuration(value: JsonValue): string | null {
  const text = asText(value);
  if (!text) return null;

  const match = text.match(/^P(?:([\d.]+)D)?T?(?:([\d.]+)H)?(?:([\d.]+)M)?/i);
  if (!match || (!match[1] && !match[2] && !match[3])) {
    // Plenty of sites put "about 25 minutes" in the field. Keep it as written.
    return text.slice(0, 80);
  }

  const [, days, hours, minutes] = match;
  const parts: string[] = [];
  if (days) parts.push(`${Number(days)} day${Number(days) === 1 ? "" : "s"}`);
  if (hours) parts.push(`${Number(hours)} hr`);
  if (minutes) parts.push(`${Number(minutes)} min`);
  return parts.join(" ") || null;
}

function ingredientsFromNode(node: Record<string, unknown>): IngredientGroup[] {
  const raw = node.recipeIngredient ?? node.ingredients;
  const items = (Array.isArray(raw) ? raw : [raw])
    .map(asText)
    .filter((item): item is string => item !== null && item.length > 0)
    .map((item) => decodeEntities(item));
  return items.length ? [{ heading: null, items }] : [];
}

/**
 * `recipeInstructions` is the messiest field in the vocabulary: a plain string,
 * an array of strings, an array of HowToStep objects, or — at its best — an
 * array of HowToSection objects, which is the one case that hands us the
 * headings the printed recipe actually had.
 */
function methodFromNode(node: Record<string, unknown>): MethodGroup[] {
  const raw = node.recipeInstructions;
  if (!raw) return [];

  if (typeof raw === "string") {
    const steps = decodeEntities(raw)
      .split(/\n+|(?<=[.!?])\s{2,}/)
      .map((step) => step.trim())
      .filter((step) => step.length > 0);
    return steps.length ? [{ heading: null, steps }] : [];
  }

  const entries = Array.isArray(raw) ? raw : [raw];
  const groups: MethodGroup[] = [];
  let loose: string[] = [];

  const stepText = (entry: JsonValue): string | null => {
    const text = asText(
      typeof entry === "object" && entry !== null
        ? ((entry as Record<string, unknown>).text ?? (entry as Record<string, unknown>).name)
        : entry,
    );
    return text ? decodeEntities(text) : null;
  };

  for (const entry of entries) {
    if (typeof entry === "object" && entry !== null && hasType(entry as Record<string, unknown>, "HowToSection")) {
      const section = entry as Record<string, unknown>;
      const sectionSteps = (Array.isArray(section.itemListElement)
        ? section.itemListElement
        : [section.itemListElement]
      )
        .map(stepText)
        .filter((step): step is string => step !== null);
      if (sectionSteps.length) {
        groups.push({ heading: asText(section.name), steps: sectionSteps });
      }
      continue;
    }

    const text = stepText(entry);
    if (text) loose.push(text);
  }

  if (loose.length) {
    // Loose steps that appeared before any section still belong at the top.
    groups.unshift({ heading: null, steps: loose });
    loose = [];
  }

  return groups;
}

function authorFromNode(node: Record<string, unknown>): string | null {
  return asText(node.author) ?? asText(node.creator) ?? null;
}

function imagesFromNode(node: Record<string, unknown>): string[] {
  const raw = node.image ?? node.photo;
  const entries = Array.isArray(raw) ? raw : [raw];
  return entries
    .map((entry) => {
      if (typeof entry === "string") return entry;
      if (typeof entry === "object" && entry !== null) {
        const image = entry as Record<string, unknown>;
        const url = image.url ?? image.contentUrl ?? image["@id"];
        return typeof url === "string" ? url : null;
      }
      return null;
    })
    .filter((url): url is string => typeof url === "string" && url.length > 0);
}

export type StructuredRecipe = {
  title: string | null;
  subtitle: string | null;
  servings: string | null;
  prep_time: string | null;
  cook_time: string | null;
  ingredients: IngredientGroup[];
  method: MethodGroup[];
  source_author: string | null;
  images: string[];
};

/**
 * Reads schema.org Recipe markup, which most recipe sites publish so search
 * engines can show the little card. When it's there it is better than anything
 * a model could infer from the rendered page — it is the recipe as the site
 * itself describes it — and it costs nothing.
 */
export function structuredRecipe(html: string): StructuredRecipe | null {
  const node = findRecipeNode(html);
  if (!node) return null;

  const ingredients = ingredientsFromNode(node);
  const method = methodFromNode(node);

  // Markup that names a recipe but carries neither ingredients nor a method is
  // a stub — a category page, or a card linking somewhere else. Fall through
  // to reading the page properly.
  if (ingredients.length === 0 && method.length === 0) return null;

  const description = asText(node.description);

  return {
    title: asText(node.name),
    subtitle: description ? decodeEntities(description).slice(0, 500) : null,
    servings: asText(node.recipeYield),
    prep_time: humanDuration(node.prepTime),
    cook_time: humanDuration(node.cookTime ?? node.totalTime),
    ingredients,
    method,
    source_author: authorFromNode(node),
    images: imagesFromNode(node),
  };
}

/* ------------------------------------------------------------------ */
/* Pictures                                                            */
/* ------------------------------------------------------------------ */

const IMAGE_JUNK = /sprite|logo|avatar|icon|badge|placeholder|pixel|tracking|1x1|blank/i;

/**
 * The pictures worth offering, best first: whatever the recipe markup names,
 * then the social preview image, then the largest images in the body. Capped,
 * because a recipe blog can carry fifty and you want to swipe through a few.
 */
export function findImages(html: string, baseUrl: string, fromMarkup: string[] = []): FoundImage[] {
  const found: string[] = [...fromMarkup];

  for (const property of ["og:image", "og:image:secure_url", "twitter:image"]) {
    const value = metaContent(html, property);
    if (value) found.push(value);
  }

  for (const tag of html.matchAll(/<img\b[^>]*>/gi)) {
    const attributes = tag[0];
    const src =
      attributes.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1] ??
      // Lazy-loaded images keep the real URL out of `src` until scroll.
      attributes.match(/\bdata-(?:src|lazy-src|original)\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!src) continue;

    const width = Number(attributes.match(/\bwidth\s*=\s*["']?(\d+)/i)?.[1] ?? 0);
    if (width && width < 300) continue;

    found.push(src);
  }

  const seen = new Set<string>();
  const images: FoundImage[] = [];

  for (const candidate of found) {
    let absolute: string;
    try {
      absolute = new URL(decodeEntities(candidate), baseUrl).toString();
    } catch {
      continue;
    }

    if (!/^https?:/i.test(absolute)) continue;
    if (IMAGE_JUNK.test(absolute)) continue;
    if (/\.svg(\?|$)/i.test(absolute)) continue;

    // Query strings are usually resizing parameters for the same picture.
    const key = absolute.split("?")[0];
    if (seen.has(key)) continue;
    seen.add(key);

    images.push({ url: absolute });
    if (images.length >= 8) break;
  }

  return images;
}
