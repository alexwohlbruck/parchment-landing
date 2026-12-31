// Serve the public SDK beside the page. Workers need the same origin, and the
// module resolves its Wasm, helpers and fonts relative to its own URL.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const { build, sha256 } = JSON.parse(await readFile(new URL("../app/lib/ressel-release.json", import.meta.url), "utf8"));
const root = `/engines/ressel/public/${build}/`;
const target = fileURLToPath(new URL(`../public${root}`, import.meta.url));
const digest = (data) => createHash("sha256").update(data).digest("hex");

async function stage([name, hash]) {
  const path = resolve(target, name);
  const cached = await readFile(path).catch(() => null);
  if (cached && digest(cached) === hash) return;
  for (const host of ["api.parchment.app", "map.parchment.app"]) {
    try {
      const response = await fetch(`https://${host}${root}${name}`, { signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = new Uint8Array(await response.arrayBuffer());
      if (digest(data) !== hash) throw new Error("SHA-256 mismatch");
      await mkdir(dirname(path), { recursive: true });
      const temp = `${path}.${process.pid}.tmp`;
      await writeFile(temp, data);
      await rename(temp, path);
      return;
    } catch (error) {
      console.warn(`Ressel ${name} from ${host}: ${error.message}`);
    }
  }
  throw new Error(`Could not verify Ressel ${build}/${name}`);
}

const files = Object.entries(sha256);
for (let i = 0; i < files.length; i += 5) await Promise.all(files.slice(i, i + 5).map(stage));
console.log(`Ressel ${build}: verified ${files.length} public assets`);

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
