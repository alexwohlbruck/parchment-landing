/**
 * The city the page's flight ends in: the reader's own.
 *
 * Netlify geolocates every request from its IP at the edge and hands the
 * result to the server function as `x-nf-geo` (base64 JSON: city, country,
 * latitude, longitude). Nothing leaves for a third-party lookup, and only the
 * coordinates and the city's name are kept. Read once, on the server, and carried to the browser
 * in the page's state.
 *
 * Only inside the US, where the map has its data; New York for everyone
 * else, and when we can't tell (local development, a request with no
 * location). `?near=lat,lng,Name` to try anywhere.
 */
import { DEFAULT_CITY, cityView, type StoryCity } from "~/lib/story-scenes";

function fromGeoHeader(value: string | undefined): StoryCity | null {
  if (!value) return null;
  try {
    const geo = JSON.parse(Buffer.from(value, "base64").toString("utf8")) as {
      city?: string;
      country?: { code?: string };
      latitude?: number;
      longitude?: number;
    };
    if (typeof geo.latitude !== "number" || typeof geo.longitude !== "number") return null;
    // The map's streets and buildings cover the US; anywhere else the flight
    // would land on empty ground, so it goes to New York instead.
    if (geo.country?.code !== "US") return null;
    return cityView(geo.city || "Your city", [geo.longitude, geo.latitude]);
  } catch {
    return null;
  }
}

function fromQuery(value: unknown): StoryCity | null {
  if (typeof value !== "string") return null;
  const [lat, lng, ...name] = value.split(",");
  const la = Number(lat), ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln) || Math.abs(la) > 85 || Math.abs(ln) > 180) return null;
  return cityView(name.join(",").trim() || "Your city", [ln, la]);
}

export function useVisitorCity() {
  const route = useRoute();
  return useState<StoryCity>("visitor-city", () => {
    const asked = fromQuery(route.query.near);
    if (asked) return asked;
    if (import.meta.server) {
      const located = fromGeoHeader(useRequestHeaders(["x-nf-geo"])["x-nf-geo"]);
      if (located) return located;
    }
    return DEFAULT_CITY;
  });
}
