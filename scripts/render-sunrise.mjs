#!/usr/bin/env node
/**
 * Capture the real hero, at its fixed sky time and without the page copy.
 * Run against a Nuxt development server; production ignores ?still.
 */
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const url = new URL(process.argv[2] ?? "http://localhost:3000/");
url.searchParams.set("still", "");
const browser = await chromium.launch({ timeout: 180000, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 0.65,
    reducedMotion: "reduce",
  });
  await page.goto(url.href, { waitUntil: "domcontentloaded" });
  console.log("Waiting for live map and clouds");
  await page.waitForSelector('html.still .story-map[data-driver="ressel"] canvas + canvas:visible', { timeout: 90000 });
  await page.addStyleTag({ content: "#nuxt-devtools-container { display: none !important; }" });
  // Allow the atmosphere and globe texture to finish fading in.
  await page.waitForTimeout(2500);
  console.log("Capturing sunrise");
  const session = await page.context().newCDPSession(page);
  const { data } = await session.send("Page.captureScreenshot", { format: "webp", quality: 91 });
  await writeFile(new URL("../public/renders/sunrise.webp", import.meta.url), Buffer.from(data, "base64"));
} finally {
  await browser.close();
}
