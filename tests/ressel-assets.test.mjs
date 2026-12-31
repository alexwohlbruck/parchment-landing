// @vitest-environment node
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stageRelease } from "../scripts/ressel-assets.mjs";

const bytes = "export const version = 1;";
const hash = createHash("sha256").update(bytes).digest("hex");
const active = { build: "r2-abcdef", sha256: { "ressel.mjs": hash } };
const previous = { ...active, build: "r1-123456" };
let directory;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "ressel-test-"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await rm(directory, { recursive: true, force: true });
});

describe("pinned Ressel builds", () => {
  it("recovers a clean build after upstream rollover and keeps the old worker URL available", async () => {
    const fetch = vi.fn(async url => {
      if (url.startsWith("https://api.")) throw new Error("offline");
      if (url.startsWith("https://map.")) return new Response("gone", { status: 404 });
      return new Response(bytes);
    });
    vi.stubGlobal("fetch", fetch);
    await stageRelease(active, directory);
    await stageRelease(previous, directory, { previous: true });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "https://api.parchment.app/engines/ressel/public/r2-abcdef/ressel.mjs",
      "https://map.parchment.app/engines/ressel/public/r2-abcdef/ressel.mjs",
      "https://parchment.app/engines/ressel/public/r2-abcdef/ressel.mjs",
      "https://parchment.app/engines/ressel/public/r1-123456/ressel.mjs",
    ]);
    for (const { build } of [active, previous]) {
      expect(await readFile(join(directory, build, "ressel.mjs"), "utf8")).toBe(bytes);
    }
    // A damaged local file is checked again, while a healthy one needs no network.
    await writeFile(join(directory, active.build, "ressel.mjs"), "damaged");
    await stageRelease(active, directory);
    expect(await readFile(join(directory, active.build, "ressel.mjs"), "utf8")).toBe(bytes);
    await stageRelease(active, directory);
    expect(fetch).toHaveBeenCalledTimes(7);
  });

  it("fails closed on HTML, wrong bytes and an unavailable host", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(bytes, { headers: { "Content-Type": "text/html; charset=utf-8" } }))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(new Response("another release")));
    await expect(stageRelease(active, directory)).rejects.toThrow("Could not verify");
    expect(await readdir(directory)).toEqual([]);
  });

  it.each(["../source.js", "ressel.js.map", "fonts/../../secret.ttf"])("rejects %s before fetching", async name => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(stageRelease({ ...active, sha256: { [name]: hash } }, directory)).rejects.toThrow("Invalid Ressel");
    expect(fetch).not.toHaveBeenCalled();
  });
});
