import { describe, expect, it, vi } from "vitest";
import { addGlobeClouds, globeView } from "../app/lib/ressel-clouds.mjs";

describe("globe cloud projection", () => {
  it.each([0, 65])("recovers an equatorial view pitched %i degrees from screen picks", (degrees) => {
    const pitch = degrees * Math.PI / 180;
    const focal = 400 / Math.tan(37 * Math.PI / 360);
    const eye = [1 + Math.cos(pitch), 0, -Math.sin(pitch)];
    const forward = [-Math.cos(pitch), 0, Math.sin(pitch)];
    const unproject = ({ x }: { x: number }) => {
      // Intersect a horizontal scanline with the WGS84 ellipsoid.
      const dx = (x - 600) / focal;
      const a = forward[0]! ** 2 + dx ** 2 + forward[2]! ** 2 / .99330562;
      const b = eye[0]! * forward[0]! + eye[2]! * forward[2]! / .99330562;
      const c = eye[0]! ** 2 + eye[2]! ** 2 / .99330562 - 1;
      const t = (-b - Math.sqrt(b * b - a * c)) / a;
      const east = dx * t, north = eye[2]! + forward[2]! * t, front = eye[0]! + forward[0]! * t;
      return {
        lon: Math.atan2(east, front) * 180 / Math.PI,
        lat: Math.atan2(north / .99330562, Math.hypot(front, east)) * 180 / Math.PI,
      };
    };
    const view = globeView({ unproject }, 1200, 800)!;
    eye.forEach((value, i) => expect(view.eye[i]).toBeCloseTo(value, 5));
    forward.forEach((value, i) => expect(view.basis[6 + i]).toBeCloseTo(value, 5));
  });

  it("skips frames where the scanline misses the globe", () => {
    expect(globeView({ unproject: () => undefined }, 200, 300)).toBeUndefined();
  });

  it("does not allocate a canvas context after the host map has been destroyed", async () => {
    const abort = vi.fn();
    let destroy = () => {};
    const map = {
      camera: { state: { zoom: 3 } }, unproject: () => undefined,
      on: (_: string, run: () => void) => { destroy = run; return abort; },
    };
    const decode = vi.spyOn(HTMLImageElement.prototype, "decode").mockResolvedValue(undefined);
    try {
      const adding = addGlobeClouds(map, { canvas: document.createElement("canvas"), image: "/clouds.webp", sun: { lon: 0, lat: 0 } });
      destroy();
      (await adding).remove();
      expect(abort).toHaveBeenCalledOnce();
    } finally {
      decode.mockRestore();
    }
  });
});
