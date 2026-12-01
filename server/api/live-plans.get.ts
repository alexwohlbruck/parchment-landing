/**
 * The chapters' data for the reader's city (see server/utils/live-plans.ts):
 * `/api/live-plans?near=lat,lng,Name`. Asked for by the page as soon as it
 * loads, not by the widget frames, so it is under way while the reader is
 * still on the hero.
 */
import { livePlans } from "../utils/live-plans";

export default defineEventHandler(async (event) => {
  requirePageOrigin(event);
  const near = String(getQuery(event).near ?? "");
  const [lat, lng, ...name] = near.split(",");
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln) || Math.abs(la) > 85 || Math.abs(ln) > 180) {
    throw createError({ statusCode: 400, statusMessage: "near=lat,lng,Name" });
  }
  const plans = await livePlans({ lat: la, lng: ln, name: name.join(",").trim() || "Your city" }, clientKey(event));
  // The visitor's browser may keep it briefly (departures go stale); no shared cache, which would answer without the origin check.
  setHeader(event, "Cache-Control", "private, max-age=60");
  setHeader(event, "Vary", "Origin, Referer");
  return plans;
});
