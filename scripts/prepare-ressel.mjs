// Serve the public SDK beside the page. Workers need the same origin, and the
// module resolves its Wasm, helpers and fonts relative to its own URL.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stageRelease } from "./ressel-assets.mjs";

const directory = fileURLToPath(new URL("../public/engines/ressel/public/", import.meta.url));
const active = JSON.parse(await readFile(new URL("../app/lib/ressel-release.json", import.meta.url), "utf8"));
const { build } = active;
// Tabs loaded just before a deploy can still request a worker, helper or font
// from the previous release. Keep it intact under its original URL.
const previous = await readFile(new URL("../app/lib/ressel-previous.json", import.meta.url), "utf8").catch(error => {
  if (error.code !== "ENOENT") throw error;
});
await stageRelease(active, directory);
if (previous !== undefined) await stageRelease(JSON.parse(previous), directory, { previous: true });

// Also publish the standalone browser module and its public declaration for
// embedders. This directory has normal revalidation, unlike the pinned SDK.
const extensions = fileURLToPath(new URL("../public/engines/ressel/extensions/", import.meta.url));
await mkdir(extensions, { recursive: true });
for (const file of ["ressel-clouds.mjs", "ressel-clouds.d.mts"]) {
  const source = await readFile(new URL(`../app/lib/${file}`, import.meta.url));
  await writeFile(resolve(extensions, file), source);
}

// The example imports the same pinned build from the consumer's own origin.
const example = await readFile(new URL("../docs/ressel-clouds.html", import.meta.url), "utf8");
await writeFile(resolve(extensions, "example.html"), example.replaceAll("__RESSEL_BUILD__", build));
