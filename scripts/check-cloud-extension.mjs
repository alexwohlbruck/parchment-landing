#!/usr/bin/env node
// Verify a separate web app can import the built extension, read its types
// and fetch its texture while keeping the complete SDK on its own origin.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const site = new URL(process.argv[2] ?? "http://127.0.0.1:4792/");
const consumer = new URL(site);
assert.ok(["localhost", "127.0.0.1"].includes(site.hostname), "Run against the local Node build");
consumer.hostname = site.hostname === "localhost" ? "127.0.0.1" : "localhost";
const example = new URL("/engines/ressel/extensions/example.html", consumer);
const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  timeout: 180_000,
});
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 760 } });
  const workers = [], errors = [];
  page.on("worker", worker => workers.push(new URL(worker.url())));
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", msg => {
    if (["warning", "error"].includes(msg.type())) console.log(msg.text());
  });
  // Navigate for real so Chromium knows both origins are loopback. A mock
  // response for the navigation would trigger its local network permission.
  await page.goto(new URL("/robots.txt", consumer).href);
  const html = await (await page.request.get(example.href)).text();
  assert.ok(html.includes("const extensionOrigin = location.origin;"));
  await page.setContent(html.replace("const extensionOrigin = location.origin;",
    `const extensionOrigin = ${JSON.stringify(site.origin)};`), { waitUntil: "domcontentloaded" });
  const types = await page.evaluate(async origin => {
    const response = await fetch(origin + "/engines/ressel/extensions/ressel-clouds.d.mts");
    return [response.status, response.headers.get("content-type"), await response.text()];
  }, site.origin);
  assert.equal(types[0], 200);
  assert.match(types[1], /^text\/plain/);
  assert.match(types[2], /export function addGlobeClouds/);
  await page.waitForFunction(() => !document.getElementById("status").textContent.includes("…"), null, { timeout: 90_000 });
  assert.equal(await page.locator("#status").textContent(), "Globe with static clouds");
  await page.locator("#globe canvas + canvas").waitFor({ state: "visible" });
  assert.ok(workers.some(worker => worker.origin === consumer.origin && worker.pathname.endsWith("/ressel_worker.js")),
    `Expected a same-origin Ressel worker, got ${workers.join(", ")}`);
  assert.deepEqual(errors, []);
  console.log("Cross-origin module, texture and declarations loaded with the consumer's own Ressel worker");
} finally {
  await browser.close();
}
