/**
 * The chapters' data for the reader's city, planned here on the server:
 * the trip the Directions chapter lists, the one the Transit chapter's
 * meter walks, and what Search finds for every amenity a chip can switch to.
 *
 * Planned server-side so it can start the moment the page asks — before the
 * chapters' widget frames have booted — and so it can be shared: cached per
 * city for a few minutes (and served stale while it re-plans), so a second
 * visitor from the same city, or the same visitor reloading, gets it at
 * once. The API's own CORS only answers the app's origin; here there is none.
 *
 * The ends of the trip: a hand-picked pair when the reader is near a city
 * with one (neighbourhood to landmark, a few kilometres apart, with transit
 * between), else found with the API's search: a museum near the middle of the
 * city and a start a few kilometres from it: a train station, else a bus
 * station or transit centre, else a park (bus-only cities plan too).
 *
 * When that cannot be done — no ends found, the planner down or empty — the
 * answer is New York's, from a plan recorded from the same API
 * (`server/data/new-york.json`, its times moved up to now), and says so
 * (`live: false`, `city: "New York"`): the page then tells the whole story in
 * New York, so the reader never flies between cities.
 */
import recorded from "../data/new-york.json";

const API = process.env.PARCHMENT_API_URL || "https://api.parchment.app";

export interface Place {
  name: string;
  lat: number;
  lng: number;
}
export interface CityPair {
  city: string;
  origin: Place;
  destination: Place;
}

/** The amenity searches the Search chapter's chips make. */
export const AMENITY_PRESETS = [
  "amenity/drinking_water",
  "amenity/bicycle_parking",
  "amenity/toilets",
  "group/seating",
  "amenity/atm",
  "internet_access:fee/no",
];

export interface LivePlans {
  /** Planned for the reader's city now, or New York's recorded plan. */
  live: boolean;
  city: string;
  /** Where the story should be told: the city's centre, [lng, lat]. */
  center: [number, number];
  pair: CityPair;
  /** The planner's answers, as it gives them (less what a map and list never read). */
  directions: unknown;
  transit: unknown;
  /** Per preset, places nearest first, around `pair.destination`. */
  places: Record<string, { place: unknown; meters: number }[]>;
  plannedAt: string;
}

const PAIRS: CityPair[] = [
  { city: "New York", origin: { name: "Williamsburg", lat: 40.7172, lng: -73.9568 }, destination: { name: "Bryant Park", lat: 40.7536, lng: -73.9832 } },
  { city: "Chicago", origin: { name: "Wicker Park", lat: 41.9083, lng: -87.6773 }, destination: { name: "Millennium Park", lat: 41.8827, lng: -87.6233 } },
  { city: "Boston", origin: { name: "Harvard Square", lat: 42.3734, lng: -71.1189 }, destination: { name: "Boston Common", lat: 42.3551, lng: -71.0656 } },
  { city: "San Francisco", origin: { name: "Dolores Park", lat: 37.7596, lng: -122.4269 }, destination: { name: "Ferry Building", lat: 37.7955, lng: -122.3937 } },
  { city: "Los Angeles", origin: { name: "Echo Park", lat: 34.0726, lng: -118.2606 }, destination: { name: "Grand Central Market", lat: 34.0508, lng: -118.2489 } },
  { city: "Seattle", origin: { name: "Capitol Hill", lat: 47.6192, lng: -122.3202 }, destination: { name: "Pike Place Market", lat: 47.6097, lng: -122.3422 } },
  { city: "Washington", origin: { name: "Dupont Circle", lat: 38.9097, lng: -77.0434 }, destination: { name: "National Mall", lat: 38.8913, lng: -77.0261 } },
  { city: "Philadelphia", origin: { name: "Fishtown", lat: 39.9713, lng: -75.134 }, destination: { name: "Independence Hall", lat: 39.9489, lng: -75.15 } },
  { city: "Portland", origin: { name: "Hawthorne", lat: 45.5121, lng: -122.6365 }, destination: { name: "Pioneer Courthouse Square", lat: 45.5189, lng: -122.6793 } },
  { city: "Atlanta", origin: { name: "Inman Park", lat: 33.7573, lng: -84.3524 }, destination: { name: "Centennial Olympic Park", lat: 33.7603, lng: -84.3933 } },
  { city: "Denver", origin: { name: "City Park", lat: 39.7475, lng: -104.9504 }, destination: { name: "Union Station", lat: 39.7532, lng: -105.0002 } },
  { city: "Minneapolis", origin: { name: "Uptown", lat: 44.9489, lng: -93.2983 }, destination: { name: "Stone Arch Bridge", lat: 44.9809, lng: -93.2533 } },
];
const PAIR_RADIUS_M = 60_000;

export function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const k = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.hypot((b.lng - a.lng) * k, b.lat - a.lat) * 111_320;
}

async function api(path: string, init?: { method?: string; body?: unknown }, timeoutMs = 20_000): Promise<any> {
  try {
    const key = useRuntimeConfig().parchmentApiKey as string | undefined;
    return await $fetch(`${API}${path}`, {
      method: (init?.method ?? "GET") as "GET" | "POST",
      // The landing's own token: its own budget at the API, not the anonymous per-IP one.
      headers: key ? { Authorization: `Bearer ${key}` } : undefined,
      body: init?.body as Record<string, unknown> | undefined,
      timeout: timeoutMs,
      retry: 0,
    });
  } catch {
    return null;
  }
}

async function search(q: string, at: Place) {
  const data = await api(`/search?${new URLSearchParams({ q, lat: String(at.lat), lng: String(at.lng), autocomplete: "false", maxResults: "12" })}`, undefined, 10_000);
  return ((data?.results ?? []) as any[]).flatMap((r) => {
    const c = r?.metadata?.place?.geometry?.value?.center;
    if (r?.type !== "place" || !c || !r.title) return [];
    return [{ name: String(r.title), lat: c.lat as number, lng: c.lng as number, description: String(r.description ?? "") }];
  });
}

/**
 * Candidate ends in the reader's city, best first: the hand-picked pair when
 * there is one, else a museum near the middle and starts a few kilometres
 * from it that a bus or a train can reach it from: rail stations if the city
 * has them, then bus stations and transit centres, then the places buses run
 * to across town (a mall, a university, a hospital, a park). The planner decides which one transit connects.
 */
export async function choosePairs(near: Place): Promise<CityPair[]> {
  const known = PAIRS.map((p) => ({ p, d: metres(near, p.destination) })).sort((a, b) => a.d - b.d)[0];
  if (known && known.d < PAIR_RADIUS_M) return [known.p];
  const museum = (await search("museum", near)).find((p) => /museum/i.test(p.description) && metres(near, p) < 6_000);
  if (!museum) return [];
  const tries: [string, RegExp][] = [
    ["train station", /station/i],
    ["bus station", /station|terminal|transit|stop/i],
    ["transit center", /transit|station|terminal|center|centre/i],
    ["shopping mall", /mall|shopping|centre|center/i],
    ["university", /universit|college|campus/i],
    ["hospital", /hospital|medical/i],
    ["park", /park/i],
  ];
  const found = await Promise.all(tries.map(([q]) => search(q, museum).catch(() => [])));
  const seen = new Set<string>();
  const pairs: CityPair[] = [];
  tries.forEach(([, kind], i) => {
    for (const p of found[i]!) {
      const d = metres(museum, p);
      // Places, not routes: search also returns bus lines ("Bus 4: … => …").
      const route = /=>|→|^(bus|route|line)\s*\w*:/i.test(p.name);
      if (route || !kind.test(`${p.description} ${p.name}`) || d < 2_000 || d > 9_000 || seen.has(p.name)) continue;
      seen.add(p.name);
      pairs.push({ city: near.name, origin: { name: p.name, lat: p.lat, lng: p.lng }, destination: { name: museum.name, lat: museum.lat, lng: museum.lng } });
      break; // the best of each kind
    }
  });
  return pairs;
}

/** What a map and a list never read from a plan, and most of its weight. */
const DROP = new Set(["laneGeometry", "lanePlan", "edgeSegments", "hazards", "elevation"]);
export function slim<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (k, v) => (DROP.has(k) ? undefined : v)));
}

function plan(pair: CityPair, selectedMode: "multi" | "transit") {
  const now = new Date().toISOString();
  return api("/directions/", {
    method: "POST",
    body: {
      waypoints: [
        { location: { lat: pair.origin.lat, lng: pair.origin.lng }, type: "origin", label: pair.origin.name },
        { location: { lat: pair.destination.lat, lng: pair.destination.lng }, type: "destination", label: pair.destination.name },
      ],
      selectedMode,
      preferredDepartureTime: now,
      requestId: `landing-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    },
  }, 30_000);
}

async function placesNear(presetId: string, at: Place, radiusM = 800, max = 6) {
  const dLat = radiusM / 111_320;
  const dLng = radiusM / (111_320 * Math.cos((at.lat * Math.PI) / 180));
  const data = await api("/search/category", {
    method: "POST",
    body: { presetId, bounds: { north: at.lat + dLat, south: at.lat - dLat, east: at.lng + dLng, west: at.lng - dLng }, maxResults: 30 },
  }, 12_000);
  if (!Array.isArray(data?.results)) return null;
  return (data.results as any[])
    .flatMap((place) => {
      const c = place?.geometry?.value?.center;
      return c ? [{ place, meters: Math.round(metres(at, c)) }] : [];
    })
    .sort((a, b) => a.meters - b.meters)
    .slice(0, max);
}

const hasTransit = (res: any) =>
  (res?.trips ?? []).some((c: any) => (c?.trip?.segments ?? []).some((s: any) => s.mode === "transit"));

/** Planned now for `near`, or null when anything the chapters need is missing. */
async function planLive(near: Place): Promise<LivePlans | null> {
  // The first candidate transit actually connects, tried in order.
  let pair: CityPair | undefined, directions: any, transit: any;
  for (const candidate of (await choosePairs(near)).slice(0, 4)) {
    const [d, t] = await Promise.all([plan(candidate, "multi"), plan(candidate, "transit")]);
    if ((d?.trips?.length ?? 0) >= 3 && hasTransit(d) && hasTransit(t)) {
      [pair, directions, transit] = [candidate, d, t];
      break;
    }
  }
  if (!pair) return null;
  const found = await Promise.all(AMENITY_PRESETS.map((id) => placesNear(id, pair!.destination)));
  const places = Object.fromEntries(AMENITY_PRESETS.map((id, i) => [id, found[i] ?? []]));
  if ((places[AMENITY_PRESETS[0]!]?.length ?? 0) < 3) return null;
  return {
    live: true,
    city: pair.city,
    center: [near.lng, near.lat],
    pair,
    directions: slim(directions),
    transit: slim(transit),
    places: slim(places),
    plannedAt: new Date().toISOString(),
  };
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
/** New York's recorded plan, its times moved up so its departures are now. */
export function recordedNewYork(): LivePlans {
  const data = recorded as unknown as LivePlans;
  const shift = Date.now() - Date.parse(data.plannedAt);
  const moved = JSON.parse(JSON.stringify(data), (_, v) =>
    typeof v === "string" && ISO.test(v) ? new Date(Date.parse(v) + shift).toISOString() : v,
  ) as LivePlans;
  return { ...moved, live: false };
}

// ---- The cache: per city, a few minutes, stale while it re-plans --------------
//
// Every fresh plan costs the API a dozen or two requests (searches, two
// plans per candidate pair, an amenity search per chip), all of them from
// this server's one address, so all of them out of one rate-limit budget
// there. So: one plan per patch of ground, however its name is spelled; a
// bounded cache; and a budget on fresh plans, per visitor and overall. A
// visitor over budget is told the story in New York (the recorded plan),
// not refused. In memory, per server instance: a serverless deploy runs
// several, each with its own (a bound per instance is still a bound).

const FRESH_MS = 5 * 60_000;
const STALE_MS = 30 * 60_000;
/** Most cities kept; the least recently planned go first. */
const MAX_CACHED = 300;
/** The ground a plan stands for: degrees of latitude and longitude, about 5 km. */
const GRID_DEG = 0.05;
/** Fresh plans allowed per window: per visitor, and overall. */
const BUDGET_WINDOW_MS = 10 * 60_000;
const PER_VISITOR = 4;
// With the landing's own API token the API does not limit it, so the overall
// cap is only a ceiling on what the landing will spend; without one, it shares
// the anonymous per-IP budget and stays well inside it.
const OVERALL_WITH_KEY = 200;
const OVERALL_ANONYMOUS = 40;
const overall = () => (useRuntimeConfig().parchmentApiKey ? OVERALL_WITH_KEY : OVERALL_ANONYMOUS);

const cache = new Map<string, { at: number; value: LivePlans }>();
const inFlight = new Map<string, Promise<LivePlans>>();

const snap = (v: number) => Math.round(v / GRID_DEG) * GRID_DEG;
/** A key per patch of ground; the name a caller gives does not enter it. */
const keyFor = (near: Place) => `${snap(near.lat).toFixed(2)}|${snap(near.lng).toFixed(2)}`;

/**
 * The place to plan for: on the grid, named for the hand-picked city it is
 * in when there is one, else the caller's name, kept to letters and the
 * like and to a sensible length (it is shown as the story's city).
 */
export function normalise(near: Place): Place {
  const lat = snap(near.lat);
  const lng = snap(near.lng);
  const known = PAIRS.find((p) => metres({ lat, lng }, p.destination) < PAIR_RADIUS_M);
  const name = known?.city ?? (near.name.normalize("NFC").replace(/[^\p{L}\p{N} .,'’-]/gu, "").trim().slice(0, 48) || "Your city");
  return { lat, lng, name };
}

/** Fixed-window counters for fresh plans. */
const spent = new Map<string, { count: number; resetAt: number }>();
function withinBudget(visitor: string) {
  const now = Date.now();
  for (const [k, v] of spent) if (v.resetAt <= now) spent.delete(k);
  const take = (key: string, limit: number) => {
    const b = spent.get(key);
    return !b || b.count < limit;
  };
  if (!take("*", overall()) || !take(visitor, PER_VISITOR)) return false;
  for (const key of ["*", visitor]) {
    const b = spent.get(key);
    if (b) b.count++;
    else spent.set(key, { count: 1, resetAt: now + BUDGET_WINDOW_MS });
  }
  return true;
}

function remember(key: string, entry: { at: number; value: LivePlans }) {
  cache.delete(key);
  cache.set(key, entry);
  while (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!);
}

function refresh(key: string, near: Place): Promise<LivePlans> {
  const running = inFlight.get(key);
  if (running) return running;
  const job = planLive(near)
    .then((value) => value ?? recordedNewYork())
    .catch(() => recordedNewYork())
    .then((value) => {
      // A fallback is not cached for long: the next visitor tries live again.
      remember(key, { at: value.live ? Date.now() : Date.now() - FRESH_MS + 30_000, value });
      return value;
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}

/** The plans for a place, from the cache, or planned fresh if the budget allows; `visitor` is who is asking. */
export async function livePlans(place: Place, visitor: string): Promise<LivePlans> {
  const near = normalise(place);
  const key = keyFor(near);
  const hit = cache.get(key);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < FRESH_MS) return hit.value;
  const running = inFlight.get(key);
  if (running) return hit && age < STALE_MS ? hit.value : running;
  if (!withinBudget(visitor)) return hit?.value ?? recordedNewYork();
  if (hit && age < STALE_MS) {
    void refresh(key, near);
    return hit.value;
  }
  return refresh(key, near);
}

/**
 * What is already known about the city, without waiting: whether its plans
 * fell back to New York (`true`), planned live (`false`), or are not in yet
 * (`null`). Starts them planning if they are not.
 */
export function peekFallback(place: Place, visitor: string): boolean | null {
  const hit = cache.get(keyFor(normalise(place)));
  void livePlans(place, visitor).catch(() => {});
  return hit ? !hit.value.live : null;
}
