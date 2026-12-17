#!/usr/bin/env node
/**
 * Canary for the hero globe: loads the page in Chromium and fails unless the
 * planet is actually on screen.
 *
 *   node scripts/check-globe.mjs [url] [--only embed|fallback]   (default https://parchment.app/)
 *
 * The embed refuses to be framed off parchment.app (frame-ancestors), so a
 * local build can only check the fallback: `--only fallback`.
 *
 * Two runs, both must pass:
 * - **embed**: the real thing. The map app's embed (map.parchment.app/embed.html)
 *   must start without an uncaught error, say `ready`, and draw.
 * - **fallback**: the embed is replaced with a page that throws on load, the
 *   way a broken map deploy looks, and the landing's own MapLibre fallback
 *   must draw the globe instead.
 *
 * "Drawn" is checked in pixels, not by the presence of a canvas: on
 * 2026-12-17 the embed crashed at startup (a circular import evaluated out
 * of order in its bundle) and the fallback had a canvas 0px tall, so the
 * page had a canvas and a blank sky. The bottom of the hero, where the
 * planet's limb sits, is near-uniform navy when the globe is missing (0% lit
 * pixels) and ~13% lit when it is there.
 *
 * Exit code 1 on failure, with screenshots in ./globe-check/.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { PNG } from "pngjs";

const args = process.argv.slice(2);
const onlyAt = args.indexOf("--only");
const only = onlyAt >= 0 ? args.splice(onlyAt, 2)[1] : null;
const url = args[0] ?? "https://parchment.app/";
const EMBED_ORIGIN = "https://map.parchment.app";
/** Share of pixels in the hero's bottom band brighter than the sky. */
const MIN_LIT = 0.02;
const LIT_LUMINANCE = 45;
/** The landing gives the embed 12 s to say ready before falling back. */
const SETTLE_MS = { embed: 20_000, fallback: 30_000 };

mkdirSync("globe-check", { recursive: true });

function litShare(png) {
  const { width, height, data } = PNG.sync.read(png);
  let lit = 0;
  let n = 0;
  for (let y = Math.floor(height * 0.72); y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const l = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      n++;
      if (l > LIT_LUMINANCE) lit++;
    }
  }
  return lit / n;
}

async function run(browser, mode) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  const problems = [];
  page.on("pageerror", (e) => {
    // The fallback run's stand-in embed throws on purpose.
    if (!(mode === "fallback" && /canary: broken embed/.test(String(e)))) problems.push(`uncaught: ${e}`);
  });
  if (mode === "fallback") {
    await page.route(`${EMBED_ORIGIN}/embed.html*`, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: '<script>throw new ReferenceError("canary: broken embed")</script>',
      }),
    );
  }
  let ready = false;
  await page.exposeFunction("__canaryReady", () => (ready = true));
  await page.addInitScript(() => {
    addEventListener("message", (e) => {
      if (e.data?.type === "ready") window.__canaryReady?.();
    });
  });

  await page.goto(url, { waitUntil: "load", timeout: 60_000 });
  await page.waitForTimeout(SETTLE_MS[mode]);

  if (mode === "embed" && !ready) problems.push("embed never said ready (the landing fell back or the embed crashed)");
  const shown = await page.evaluate(() => performance.getEntriesByName("map-shown").length > 0);
  if (!shown) problems.push("the map never revealed (no map-shown mark)");

  const shot = await page.screenshot();
  writeFileSync(`globe-check/${mode}.png`, shot);
  const lit = litShare(shot);
  if (lit < MIN_LIT) problems.push(`no globe on screen: ${(lit * 100).toFixed(2)}% lit pixels in the hero's bottom band (need ${MIN_LIT * 100}%)`);

  await page.close();
  console.log(`${problems.length ? "FAIL" : "ok  "} ${mode}: ${(lit * 100).toFixed(1)}% lit${problems.length ? `\n  - ${problems.join("\n  - ")}` : ""}`);
  return problems.length === 0;
}

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
let ok = true;
for (const mode of only ? [only] : ["embed", "fallback"]) ok = (await run(browser, mode)) && ok;
await browser.close();
process.exit(ok ? 0 : 1);
