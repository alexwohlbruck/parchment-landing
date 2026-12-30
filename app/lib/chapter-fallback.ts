import type { EmbedLivePlans, EmbedPlace } from "./embed-protocol";
import type { ChapterId, PlanEvent, PlacesEvent } from "../composables/useMapChapters";

interface Segment {
  mode: string;
  geometry?: { lat: number; lng: number }[];
  details?: { transitDetails?: { route?: { color?: string; shortName?: string } } };
}
interface Answer {
  trips?: { trip: { segments: Segment[]; tripStats: { totalDuration: number } } }[];
}

const modes: Record<string, string> = { transit: "Transit", driving: "Drive", biking: "Bike", walking: "Walk" };

/** The planner wraps each trip with a score. The map consumes a flat list. */
export function chapterRoutes(data: EmbedLivePlans, chapter: Exclude<ChapterId, "search">) {
  const { origin, destination } = data.pair;
  const answers = data[chapter] as Answer | null;
  const alternatives = new Set<string>();
  const trips = (answers?.trips ?? []).flatMap(({ trip }, index) => {
    const segments = trip.segments.map(s => ({
      mode: s.mode,
      geometry: s.geometry,
      lineColor: s.details?.transitDetails?.route?.color,
    }));
    const routes = trip.segments.flatMap(s => s.details?.transitDetails?.route?.shortName ?? []);
    const byTransit = segments.some(s => s.mode === "transit");
    if (chapter === "transit" && !byTransit) return [];
    const label = byTransit ? ["Transit", ...routes].join(" · ") : modes[segments[0]?.mode ?? ""];
    if (!label || alternatives.has(label)) return [];
    alternatives.add(label);
    return [{ id: String(index), segments, label, minutes: Math.ceil(trip.tripStats.totalDuration / 60) }];
  }).slice(0, 4);
  const event: PlanEvent = {
    type: "plan",
    city: data.city,
    live: data.live,
    origin: origin.name,
    destination: destination.name,
    center: [(origin.lng + destination.lng) / 2, (origin.lat + destination.lat) / 2],
    plan: { trips, request: { waypoints: [{ coordinate: origin }, { coordinate: destination }] } },
    show: trips.slice(0, 1).map(t => t.id),
    frame: chapter === "transit" ? "first-leg" : "trips",
  };
  return { trips, event };
}

export const amenities: Record<string, string> = {
  "amenity/drinking_water": "Drinking water",
  "amenity/bicycle_parking": "Bike parking",
  "amenity/toilets": "Restrooms",
  "group/seating": "Seating",
  "amenity/atm": "ATM",
  "internet_access:fee/no": "Free Wi-Fi",
};

export function chapterPlaces(data: EmbedLivePlans, preset: string) {
  const { destination } = data.pair;
  const rows = (data.places[preset] ?? []).flatMap(({ place, meters }) => {
    if (typeof place.id !== "string") return [];
    const name = (place.name as { value?: string } | null)?.value;
    return [{ place: place as EmbedPlace, label: name || amenities[preset], meters: Math.round(meters) }];
  }).slice(0, 4);
  const event: PlacesEvent = {
    type: "places", live: data.live, city: data.city, near: destination.name,
    center: [destination.lng, destination.lat], places: rows.map(row => row.place),
  };
  return { rows, event };
}
