/**
 * A block of ingredients or steps under an optional heading — "For the sauce",
 * "For the topping". A recipe without headings is a single group whose heading
 * is null, so nothing downstream needs a special case for the simple shape.
 */
export type IngredientGroup = {
  heading: string | null;
  items: string[];
};

export type MethodGroup = {
  heading: string | null;
  steps: string[];
};

/** Where a recipe came from. `manual` means you typed it in yourself. */
export type SourceType = "book" | "url" | "social" | "manual";

/**
 * A cookbook on the shelf. Its own row rather than a string copied onto every
 * recipe, so it can carry a cover photograph and answer "what have I cooked
 * out of this one".
 */
export type Book = {
  id: string;
  title: string;
  author: string | null;
  cover_photo_id: string | null;
  created_at: string;
  /** How many recipes in the log came from it. Filled in by listing queries. */
  recipe_count?: number;
};

export type Recipe = {
  id: string;
  title: string;
  subtitle: string | null;
  servings: string | null;
  prep_time: string | null;
  cook_time: string | null;
  ingredients: IngredientGroup[];
  method: MethodGroup[];
  notes: string | null;
  source_type: SourceType;
  source_title: string | null;
  source_author: string | null;
  source_page: string | null;
  source_url: string | null;
  tags: string[];
  cooked_on: string | null;
  created_at: string;
  updated_at: string;
  /** Every image, main first. Empty when the recipe has no pictures. */
  photo_ids: string[];
  /** Set when the recipe came out of a book on the shelf. */
  book_id: string | null;
  book: Book | null;
};

/**
 * A recipe as the book lists it. Everything except the method, which is by far
 * the largest field and is never shown on a card — leaving it out keeps the
 * list page to one query without shipping the whole collection's prose to a
 * phone that only wants to show titles.
 */
export type RecipeSummary = Omit<Recipe, "method">;

/** Body accepted by POST/PATCH on the recipes endpoints. */
export type RecipeInput = {
  title: string;
  subtitle?: string | null;
  servings?: string | null;
  prep_time?: string | null;
  cook_time?: string | null;
  ingredients?: IngredientGroup[];
  method?: MethodGroup[];
  notes?: string | null;
  source_type?: string | null;
  source_title?: string | null;
  source_author?: string | null;
  source_page?: string | null;
  source_url?: string | null;
  tags?: string[];
  cooked_on?: string | null;
  photo_ids?: string[];
  book_id?: string | null;
};

/**
 * A box on a photograph, as fractions of the image's width and height. Kept
 * fractional rather than in pixels so it survives the browser downscaling the
 * photo before upload — the numbers mean the same thing at any resolution.
 */
export type CropBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/**
 * What every extraction route gives back, whatever it read — a photograph of a
 * book, a recipe site, or a pasted caption. One shape means the form and the
 * capture flow don't care which route filled them in.
 */
export type RecipeReading = {
  is_recipe: boolean;
  title: string | null;
  subtitle: string | null;
  servings: string | null;
  prep_time: string | null;
  cook_time: string | null;
  ingredients: IngredientGroup[];
  method: MethodGroup[];
  source_title: string | null;
  source_author: string | null;
  source_page: string | null;
  confidence: "high" | "medium" | "low";
  note: string | null;
};

/** A photo route reading, plus where the dish itself sits on the page. */
export type PhotoReading = RecipeReading & {
  /** Which of the photos you sent carries the picture of the dish. */
  dish_photo_index: number | null;
  /** Where on that photo the dish sits, as fractions of width and height. */
  dish_photo_box: CropBox | null;
};

/** A picture found alongside a recipe on a page, before we've stored it. */
export type FoundImage = {
  url: string;
  /** Set once the image has been fetched and written to the photos table. */
  photo_id?: string;
};

export type UrlReading = RecipeReading & {
  images: FoundImage[];
  /** True when the page parsed as schema.org Recipe — no model involved. */
  from_structured_data: boolean;
};

/**
 * What the URL route says when it couldn't read the page at all. Social posts
 * are the usual cause: Instagram and TikTok serve a login wall to anything
 * that isn't a browser session.
 */
export type UrlBlocked = {
  blocked: true;
  /** Plain-language explanation to show the person, not a status code. */
  reason: string;
  /** Whether pasting the caption is likely to work better than retrying. */
  suggest_paste: boolean;
  images: FoundImage[];
  title: string | null;
  source_title: string | null;
};
