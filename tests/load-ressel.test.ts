import { describe, expect, it, vi } from "vitest";
import { loadRessel } from "../app/lib/load-ressel";
import { build } from "../app/lib/ressel-release.json";

describe("Ressel loading", () => {
  it("shares requests, retries once, and still allows a new import after both fail", async () => {
    const unavailable = new Error("network offline");
    const module = { Ressel: { open: vi.fn() } };
    const importer = vi.fn().mockRejectedValueOnce(unavailable).mockRejectedValueOnce(unavailable).mockResolvedValue(module);
    const first = loadRessel(importer);
    expect(loadRessel(importer)).toBe(first);
    await expect(first).rejects.toBe(unavailable);
    expect(importer).toHaveBeenCalledTimes(2);
    await expect(loadRessel(importer)).resolves.toBe(module);
    await expect(loadRessel(importer)).resolves.toBe(module);
    const url = `${location.origin}/engines/ressel/public/${build}/ressel.mjs`;
    expect(importer.mock.calls).toEqual([[url], [url + "?retry=1"], [url + "?retry=2"]]);
  });
});
