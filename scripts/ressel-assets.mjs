// Only the files and bytes approved in a local manifest may be staged. Never
// follow redirects to a different release, even when a host rotates its SDK.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const upstream = ["api.parchment.app", "map.parchment.app"];
const landing = "parchment.app";
const digest = data => createHash("sha256").update(data).digest("hex");

export async function stageRelease({ build, sha256 }, directory, { previous = false } = {}) {
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(build)) throw new Error("Invalid Ressel build");
  const files = Object.entries(sha256);
  if (!files.length) throw new Error("Empty Ressel manifest");
  for (const [name, hash] of files) {
    if (!/^(?:fonts\/[\w-]+\.ttf|ressel[\w-]*\.(?:m?js|wasm)|surface\.webp)$/.test(name) || !/^[a-f0-9]{64}$/.test(hash)) {
      throw new Error(`Invalid Ressel manifest entry: ${name}`);
    }
  }

  const hosts = previous ? [landing, ...upstream] : [...upstream, landing];
  async function stage([name, hash]) {
    const path = join(directory, build, name);
    const cached = await readFile(path).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    if (cached && digest(cached) === hash) return;
    for (const host of hosts) {
      try {
        const response = await fetch(`https://${host}/engines/ressel/public/${build}/${name}`, {
          signal: AbortSignal.timeout(60000), redirect: "error",
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        if (/text\/html/i.test(response.headers.get("content-type"))) throw new Error("Received HTML");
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
  for (let i = 0; i < files.length; i += 5) await Promise.all(files.slice(i, i + 5).map(stage));
  console.log(`Ressel ${build}: verified ${files.length} public assets`);
}
