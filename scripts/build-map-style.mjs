#!/usr/bin/env node
/**
 * Bakes the app's street basemap into two static styles for the landing page's
 * live maps: `public/map/style.light.json` and `public/map/style.dark.json`.
 *
 * The app builds its style in code (`web/src/lib/map-style/build.ts`, ~40
 * modules: landmarks, decks, indoor, POI badges…) on a forked MapLibre. None of
 * that can come here. What can is the part that makes it look like Parchment:
 * `spec.json`, the layer list with every colour as an `@token`, and the two
 * token files that resolve them. So this does what `resolve()` in build.ts
 * does for plain tokens, merges the per-flavor overrides, and drops what the
 * landing page has no use for or cannot draw:
 *
 * - POI, house-number and aerodrome labels, and anything with an icon. They
 *   need the app's sprite, which map.parchment.app serves without CORS, and a
 *   flyover full of shop badges is noise anyway.
 * - Properties only the fork understands (`fill-extrusion-rounded-corner-…`).
 *   Upstream MapLibre rejects a style with an unknown property outright.
 *
 * Glyphs are copied too, for the same CORS reason: the Latin ranges of the
 * four Geist weights the spec names, which is every label these cameras show.
 *
 * Run it after the app's cartography changes:
 *
 *   PARCHMENT_REPO=../parchment node scripts/build-map-style.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from "node:fs";
import { join, resolve as resolvePath } from "node:path";

const repo = resolvePath(process.env.PARCHMENT_REPO || "../parchment");
const styleDir = join(repo, "web/src/lib/map-style");
const fontDir = join(repo, "web/public/fonts");
const out = resolvePath("public/map");

if (!existsSync(join(styleDir, "spec.json"))) {
  console.error(`No spec.json under ${styleDir}. Set PARCHMENT_REPO to the app checkout.`);
  process.exit(1);
}

const read = (f) => JSON.parse(readFileSync(join(styleDir, f), "utf8"));
const spec = read("spec.json");

const DROPPED_SOURCE_LAYERS = new Set(["poi", "housenumber", "aerodrome_label", "mountain_peak"]);
const FORK_ONLY = /^fill-extrusion-(rounded-corner|facade|cast-shadows)/;

/** `@token` → value, recursively. Category tokens only appear on POI layers, which are gone. */
function resolve(value, tokens) {
  if (typeof value === "string") {
    if (!value.startsWith("@") || value.startsWith("@@")) return value;
    return tokens[value.slice(1)] ?? value;
  }
  if (Array.isArray(value)) return value.map((v) => resolve(v, tokens));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolve(v, tokens)]));
  }
  return value;
}

/** Any `@token` left over is a colour this script does not know about yet. */
function unresolved(value, found = new Set()) {
  if (typeof value === "string" && value.startsWith("@")) found.add(value);
  else if (Array.isArray(value)) value.forEach((v) => unresolved(v, found));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => unresolved(v, found));
  return found;
}

function stripForkOnly(props = {}) {
  return Object.fromEntries(Object.entries(props).filter(([k]) => !FORK_ONLY.test(k)));
}

mkdirSync(out, { recursive: true });

for (const flavor of ["light", "dark"]) {
  const tokens = read(`tokens.${flavor}.json`);
  const overrides = spec.flavorStyles?.[flavor] ?? {};

  const layers = spec.layers
    .filter((l) => !DROPPED_SOURCE_LAYERS.has(l["source-layer"]))
    .filter((l) => !l.layout?.["icon-image"])
    .map((l) => {
      const o = overrides[l.id] ?? {};
      const layer = {
        ...l,
        layout: stripForkOnly({ ...l.layout, ...o.layout }),
        paint: stripForkOnly({ ...l.paint, ...o.paint }),
      };
      return resolve(layer, tokens);
    });

  const left = unresolved(layers);
  if (left.size) console.warn(`[${flavor}] unresolved tokens: ${[...left].join(", ")}`);

  // `sources` and `glyphs` are filled in at runtime by <LiveMap>: the tile host
  // is configuration, and MapLibre wants an absolute glyph URL, which depends
  // on the origin the page is served from.
  const style = {
    version: 8,
    name: `Parchment ${flavor} (landing)`,
    sources: {},
    layers,
  };
  writeFileSync(join(out, `style.${flavor}.json`), JSON.stringify(style));
  console.log(`style.${flavor}.json: ${layers.length} layers`);
}

/** Basic Latin, Latin-1 + Extended-A/B, and General Punctuation (dashes, quotes). */
const RANGES = ["0-255", "256-511", "8192-8447"];
const fonts = new Set(
  spec.layers.flatMap((l) => l.layout?.["text-font"] ?? []).filter((f) => typeof f === "string"),
);
for (const font of fonts) {
  mkdirSync(join(out, "fonts", font), { recursive: true });
  for (const range of RANGES) {
    const src = join(fontDir, font, `${range}.pbf`);
    if (existsSync(src)) copyFileSync(src, join(out, "fonts", font, `${range}.pbf`));
    else console.warn(`missing glyphs: ${font} ${range}`);
  }
}
console.log(`glyphs: ${[...fonts].join(", ")}`);
