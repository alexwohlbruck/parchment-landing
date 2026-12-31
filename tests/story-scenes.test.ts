import { describe, expect, it } from "vitest";
import {
  DEFAULT_CITY, HORIZON_DIST, STORY_TIME, distance, initialBearing,
  scrubCamera, scrubScene, subsolarPoint, sunriseKey,
} from "../app/lib/story-scenes";

const sun = subsolarPoint(new Date(STORY_TIME));

describe("Ressel story camera", () => {
  it("holds the sun at the same horizon through the spin", () => {
    const opening = sunriseKey(0, sun);
    for (const angle of [0, 35, 90, 170, 270, 359]) {
      const key = sunriseKey(angle, sun);
      expect(key.bearing).toBeCloseTo(initialBearing(key.center, sun), 5);
      expect(distance(key.center, sun)).toBeCloseTo(90 + HORIZON_DIST, 5);
      expect(key.zoom).toBe(opening.zoom);
    }
  });

  it("compensates for canvas height and lowers the horizon for the entrance", () => {
    const atRest = sunriseKey(0, sun, 800);
    const entering = sunriseKey(0, sun, 800, 270, 0.9);
    expect(sunriseKey(0, sun, 1600).zoom).toBeCloseTo(atRest.zoom + 1);
    expect(entering.pad).toBeGreaterThan(atRest.pad);
    expect(entering.zoom).toBeLessThan(atRest.zoom);
  });

  it("finishes the orbit at the reader's city and switches on transit for the descent", () => {
    const globe = scrubCamera(0.6875, 844, DEFAULT_CITY, sun);
    expect(globe.center).toEqual(DEFAULT_CITY.center);
    expect(globe.pitch).toBe(0);
    expect(globe.padding?.top).toBe(0);
    expect(scrubScene(0.6875, 844, DEFAULT_CITY, sun).layers).not.toContain("default:group:transit");
    expect(scrubScene(1, 844, DEFAULT_CITY, sun).layers).toContain("default:group:transit");
  });
});
