-- Recipe book — schema.
--
-- Safe to run repeatedly: every statement is guarded, so this both creates a
-- fresh database and brings an existing one up to date.
--
-- Paste into the Neon SQL Editor, or run `npm run db:init`, which executes
-- this same file.

-- No CREATE EXTENSION here: gen_random_uuid() has been core Postgres since 13,
-- so pgcrypto isn't needed, and asking for an extension is the one statement in
-- this file that can fail on a database that won't grant it.

-- Pictures, stored as base64. One row per image, referenced by id from
-- recipe_images — a photo is written once and never edited, which is what lets
-- the browser and the service worker cache it forever.
CREATE TABLE IF NOT EXISTS photos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mime        text NOT NULL,
  data        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Ingredients and method are stored as groups, because real recipes have them:
-- "For the sauce", "For the topping". A recipe with no headings is one group
-- whose heading is null, so the shape never needs a special case.
CREATE TABLE IF NOT EXISTS recipes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title         text NOT NULL,
  subtitle      text,
  servings      text,
  prep_time     text,
  cook_time     text,
  ingredients   jsonb NOT NULL DEFAULT '[]'::jsonb,
  method        jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes         text,
  source_type   text NOT NULL DEFAULT 'manual',
  source_title  text,
  source_author text,
  source_page   text,
  source_url    text,
  tags          jsonb NOT NULL DEFAULT '[]'::jsonb,
  cooked_on     date,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS recipes_created_at_idx ON recipes (created_at DESC);
CREATE INDEX IF NOT EXISTS recipes_source_type_idx ON recipes (source_type);

-- Full-text search over the parts you'd actually search by, weighted so a
-- title match outranks an ingredient match. Generated, so it can never drift
-- from the row it describes.
ALTER TABLE recipes ADD COLUMN IF NOT EXISTS search tsvector
  GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(subtitle, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(source_title, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(source_author, '')), 'C') ||
    setweight(to_tsvector('english', coalesce(notes, '')), 'C') ||
    setweight(to_tsvector('english', coalesce(ingredients::text, '')), 'D')
  ) STORED;

CREATE INDEX IF NOT EXISTS recipes_search_idx ON recipes USING gin (search);

-- Books are their own thing, not a string repeated on every recipe. That's
-- what lets a book carry a cover photograph, and what lets you ask which
-- recipes you've cooked out of it.
CREATE TABLE IF NOT EXISTS books (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title          text NOT NULL,
  author         text,
  cover_photo_id uuid REFERENCES photos(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- One row per book, however it was capitalised the day you typed it. Matching
-- case-insensitively on title+author is what stops "Ottolenghi Simple" and
-- "ottolenghi simple" becoming two shelves.
CREATE UNIQUE INDEX IF NOT EXISTS books_identity_idx
  ON books (lower(title), lower(coalesce(author, '')));

ALTER TABLE recipes ADD COLUMN IF NOT EXISTS book_id uuid
  REFERENCES books(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS recipes_book_idx ON recipes (book_id);

-- One row per image on a recipe. position 0 is the main image — the one the
-- card shows — and the rest are what you swipe through. Reordering is an
-- UPDATE, not a re-upload, and deleting a recipe takes its images with it.
CREATE TABLE IF NOT EXISTS recipe_images (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id  uuid NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  photo_id   uuid NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  position   integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS recipe_images_order_idx
  ON recipe_images (recipe_id, position);
CREATE INDEX IF NOT EXISTS recipe_images_recipe_idx ON recipe_images (recipe_id);
