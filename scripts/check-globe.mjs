#!/usr/bin/env node
/**
 * node scripts/check-globe.mjs [url] [--only live|retry|fallback]
 * Use the same checks on a PR build and in production. A canvas can be empty,
 * and the poster alone can look healthy, so check both pixels and the driver.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { PNG } from "pngjs";

const args = process.argv.slice(2);
const onlyAt = args.indexOf("--only");
const only = onlyAt >= 0 ? args.splice(onlyAt, 2)[1] : null;
const url = args[0] ?? "https://parchment.app/";
const modes = ["live", "retry", "fallback"];
if (only && !modes.includes(only)) throw Error("Expected --only live, retry or fallback");
const MIN_LIT = 0.02;
const LIT_LUMINANCE = 45;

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
  const mobile = mode === "retry";
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    isMobile: mobile, hasTouch: mobile, colorScheme: "dark",
    reducedMotion: mobile ? "reduce" : "no-preference",
  });
  const problems = [];
  page.on("pageerror", e => problems.push(`uncaught: ${e}`));
  const imports = [];
  const wasm = new Set();
  const builds = new Set();
  page.on("response", response => {
    const { pathname } = new URL(response.url());
    const build = pathname.match(/^\/engines\/ressel\/public\/([^/]+)\//)?.[1];
    if (!build) return;
    builds.add(build);
    if (pathname.endsWith(".wasm")) {
      wasm.add(pathname);
      if (!/^application\/wasm\b/i.test(response.headers()["content-type"] ?? "")) {
        problems.push(`invalid Wasm MIME type for ${pathname}`);
      }
    }
  });
  let release;
  const slow = new Promise(resolve => { release = resolve; });
  let started;
  const importing = new Promise(resolve => { started = resolve; });
  await page.route(/\/engines\/ressel\/public\/[^/]+\/ressel\.mjs(\?|$)/, async route => {
    imports.push(route.request().url());
    started();
    if (mode === "retry" && imports.length === 1) await slow;
    if (mode === "fallback" || (mobile && imports.length === 1)) return route.abort();
    return route.continue();
  });

  async function checkPixels(name) {
    const shot = await page.screenshot({ timeout: 60_000 });
    writeFileSync(`globe-check/${name}.png`, shot);
    const lit = litShare(shot);
    console.log(`${name}: ${(lit * 100).toFixed(1)}% lit`);
    if (lit < MIN_LIT) problems.push(`${name}: no visible globe`);
  }

  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await Promise.race([importing, page.waitForTimeout(15_000)]);
    if (!imports.length) problems.push("no Ressel import attempted");
    if (mobile) {
      // Leave the request pending while the reader sees the poster.
      await page.waitForFunction(() => document.querySelector(".story-map img")?.naturalWidth > 0, null, { timeout: 15000 });
      await page.waitForTimeout(2500);
      await checkPixels("slow");
      release();
    }
    if (mode === "fallback") {
      await page.waitForTimeout(3000);
      await page.locator('.story-map[data-driver="fallback"]').waitFor({ timeout: 5000 });
    } else {
      await page.waitForFunction(() =>
        document.querySelector('.story-map[data-driver="ressel"] canvas') &&
        performance.getEntriesByName("map-shown").length > 0,
        null, { timeout: 60_000 },
      );
      if (!wasm.size) problems.push("no Wasm loaded");
      if (builds.size !== 1) problems.push("inconsistent runtime versions");
      if (mobile && new Set(imports).size < 2) problems.push("failed import URL was not renewed");
      await page.waitForTimeout(3000);
    }
    await checkPixels(mode);
  } catch (e) {
    problems.push(e.message);
    await page.screenshot({ path: `globe-check/${mode}-error.png`, timeout: 10_000 }).catch(() => {});
  } finally {
    release();
    await page.close();
  }
  if (problems.length) console.error(`FAIL ${mode}\n  - ${problems.join("\n  - ")}`);
  return problems.length === 0;
}

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"], timeout: 180_000 });
let ok = true;
try {
  for (const mode of only ? [only] : modes) ok = (await run(browser, mode)) && ok;
} finally {
  await browser.close();
}
process.exitCode = ok ? 0 : 1;
