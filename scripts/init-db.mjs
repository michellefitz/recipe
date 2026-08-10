#!/usr/bin/env node
/**
 * Creates (or brings up to date) the tables the app needs.
 * Safe to run repeatedly.
 *
 *   DATABASE_URL=... npm run db:init
 */
import { readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

function loadDotEnv() {
  for (const file of [".env.local", ".env"]) {
    try {
      for (const line of readFileSync(file, "utf8").split("\n")) {
        const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
        if (!match) continue;
        const [, key, rawValue] = match;
        if (process.env[key]) continue;
        process.env[key] = rawValue.replace(/^["']|["']$/g, "");
      }
    } catch {
      // No such file — fine.
    }
  }
}

loadDotEnv();

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);

const STATEMENTS = [
  `CREATE EXTENSION IF NOT EXISTS pgcrypto`,

  `CREATE TABLE IF NOT EXISTS photos (
     id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     mime        text NOT NULL,
     data        text NOT NULL,
     created_at  timestamptz NOT NULL DEFAULT now()
   )`,

  // Ingredients and method are stored as groups, because real recipes have
  // them: "For the sauce", "For the topping". A recipe with no headings is
  // one group with a null heading, so the shape never needs a special case.
  `CREATE TABLE IF NOT EXISTS recipes (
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
   )`,

  `CREATE INDEX IF NOT EXISTS recipes_created_at_idx ON recipes (created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS recipes_source_type_idx ON recipes (source_type)`,

  // Full-text search over the parts you'd actually search by. Generated, so it
  // can never drift from the row it describes.
  `ALTER TABLE recipes ADD COLUMN IF NOT EXISTS search tsvector
     GENERATED ALWAYS AS (
       setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
       setweight(to_tsvector('english', coalesce(subtitle, '')), 'B') ||
       setweight(to_tsvector('english', coalesce(source_title, '')), 'B') ||
       setweight(to_tsvector('english', coalesce(source_author, '')), 'C') ||
       setweight(to_tsvector('english', coalesce(notes, '')), 'C') ||
       setweight(to_tsvector('english', coalesce(ingredients::text, '')), 'D')
     ) STORED`,

  `CREATE INDEX IF NOT EXISTS recipes_search_idx ON recipes USING gin (search)`,

  // One row per image. position 0 is the main image — the one the card shows —
  // and the rest are what you swipe through. Reordering is an UPDATE, not a
  // re-upload, and deleting a recipe takes its images with it.
  `CREATE TABLE IF NOT EXISTS recipe_images (
     id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     recipe_id  uuid NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
     photo_id   uuid NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
     position   integer NOT NULL DEFAULT 0,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,

  `CREATE UNIQUE INDEX IF NOT EXISTS recipe_images_order_idx
     ON recipe_images (recipe_id, position)`,
  `CREATE INDEX IF NOT EXISTS recipe_images_recipe_idx ON recipe_images (recipe_id)`,
];

for (const statement of STATEMENTS) {
  await sql.query(statement);
  console.log("ok:", statement.split("\n")[0].trim());
}

console.log("\nDatabase ready.");
