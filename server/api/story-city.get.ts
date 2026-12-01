/**
 * Where the page's story is told, decided while the page is rendered:
 * `/api/story-city?near=lat,lng,Name`. Answers at once from what is already
 * known, and starts the city's plans (server/utils/live-plans.ts) if they
 * are not under way, so they are planning while the page is still loading.
 * `fallback: true` — the city could not be planned, and the story is told in
 * New York instead; `null` — not known yet.
 */
import { peekFallback } from "../utils/live-plans";

export default defineEventHandler((event) => {
  requirePageOrigin(event);
  const near = String(getQuery(event).near ?? "");
  const [lat, lng, ...name] = near.split(",");
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln) || Math.abs(la) > 85 || Math.abs(ln) > 180) throw createError({ statusCode: 400, statusMessage: "near=lat,lng,Name" });
  setHeader(event, "Cache-Control", "no-store");
  return { fallback: peekFallback({ lat: la, lng: ln, name: name.join(",").trim() || "Your city" }, clientKey(event)) };
});
