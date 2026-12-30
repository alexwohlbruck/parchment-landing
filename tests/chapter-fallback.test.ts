import { describe, expect, it } from "vitest";
import { chapterPlaces, chapterRoutes } from "../app/lib/chapter-fallback";
import recorded from "../server/data/new-york.json";

describe("Chapter fallback with the landing server's recorded response", () => {
  it("turns ranked planner results into map trips with coordinates and transit colors", () => {
    const { trips, event } = chapterRoutes(recorded, "directions");
    expect(event.show).toEqual([trips[0]!.id]);
    expect(trips[0]!.segments[0]!.geometry?.length).toBeGreaterThan(1);
    expect(trips.some(t => t.segments.some(s => s.lineColor))).toBe(true);
    expect(event.plan.request).toEqual({ waypoints: [
      { coordinate: recorded.pair.origin }, { coordinate: recorded.pair.destination },
    ] });
    const transit = chapterRoutes(recorded, "transit");
    expect(transit.event.frame).toBe("first-leg");
    expect(transit.trips.every(t => t.segments.some(s => s.mode === "transit"))).toBe(true);
  });

  it("keeps the result rows and pins in the same order", () => {
    const { rows, event } = chapterPlaces(recorded, "amenity/drinking_water");
    expect(rows.length).toBeGreaterThan(0);
    expect(event.places.map(p => p.id)).toEqual(rows.map(row => row.place.id));
    expect(event.near).toBe(recorded.pair.destination.name);
  });
});
