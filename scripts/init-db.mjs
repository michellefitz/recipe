#!/usr/bin/env node
/**
 * Creates (or brings up to date) the tables the app needs, by running
 * scripts/schema.sql. Safe to run repeatedly.
 *
 *   DATABASE_URL=... npm run db:init
 *
 * The schema lives in the .sql file rather than in here so it can also be
 * pasted straight into the Neon SQL Editor — one source of truth either way.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";

const here = dirname(fileURLToPath(import.meta.url));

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

/**
 * Splits the file into statements. Neon's HTTP driver takes one statement per
 * round trip, so they can't be sent as a single script.
 *
 * Splitting on semicolons is only safe because the schema has none inside
 * string literals or function bodies — keep it that way, or this needs a real
 * parser.
 */
function statements(sql) {
  return sql
    .split(";")
    .map((chunk) => chunk.trim())
    .filter((chunk) => stripComments(chunk).length > 0);
}

function stripComments(chunk) {
  return chunk
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n")
    .trim();
}

loadDotEnv();

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  process.exit(1);
}

const schema = readFileSync(join(here, "schema.sql"), "utf8");
const sql = neon(process.env.DATABASE_URL);

for (const statement of statements(schema)) {
  await sql.query(statement);
  console.log("ok:", stripComments(statement).split("\n")[0].trim());
}

console.log("\nDatabase ready.");
