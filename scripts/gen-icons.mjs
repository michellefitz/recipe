#!/usr/bin/env node
/**
 * Draws the home-screen icons, so they're a build artefact rather than a pair
 * of binaries nobody can edit.
 *
 *   npm run icons
 */
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";

const PAPER = "#f8f6f0";
const INK = "#26221b";
const HERB = "#4a6b45";

/** A cookbook seen edge-on: a spine, a leaf, and a bookmark. */
function icon(size) {
  const unit = size / 512;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="${PAPER}"/>
  <g transform="translate(0 ${8 * unit})">
    <!-- covers -->
    <path d="M112 96 h288 a16 16 0 0 1 16 16 v288 a16 16 0 0 1 -16 16 h-288 z"
          fill="none" stroke="${INK}" stroke-width="18" stroke-linejoin="round"/>
    <!-- the spine, inked solid so the mark reads at 48px -->
    <path d="M112 96 h34 v320 h-34 z" fill="${INK}"/>
    <!-- ruled lines standing in for a recipe -->
    <g stroke="${INK}" stroke-width="14" stroke-linecap="round" opacity="0.85">
      <path d="M196 176 h150"/>
      <path d="M196 232 h150"/>
      <path d="M196 288 h96"/>
    </g>
    <!-- bookmark: the one piece of colour, and the thing you'd recognise -->
    <path d="M300 96 v104 l32 -26 l32 26 v-104 z" fill="${HERB}"/>
  </g>
</svg>`;
}

await mkdir("public/icons", { recursive: true });

for (const size of [192, 512]) {
  const png = await sharp(Buffer.from(icon(size))).png().toBuffer();
  await writeFile(`public/icons/icon-${size}.png`, png);
  console.log(`ok: public/icons/icon-${size}.png`);
}

// A favicon too, so browser tabs aren't a blank page glyph.
const favicon = await sharp(Buffer.from(icon(48))).resize(48, 48).png().toBuffer();
await writeFile("public/icons/favicon.png", favicon);
console.log("ok: public/icons/favicon.png");
