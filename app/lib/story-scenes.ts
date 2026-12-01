/**
 * The page's camera: one continuous shot, scrubbed by scroll.
 *
 * 1. Sunrise: from low over the night side, looking along the planet toward
 *    the Sun as it breaks over the horizon — the app's own view. The horizon
 *    sits where parchment.app's hero globe always has: a wide curve along the
 *    bottom of the hero.
 * 2. Orbit: the camera rises and levels off over the whole planet.
 * 3. Home: it turns the planet to the reader's own city (from their IP, see
 *    `useVisitorCity`; New York when we can't tell) and comes down into it.
 *
 * The sky is the real one, at the moment the page was asked for: the map is
 * pinned to that instant, and the sunrise is worked out from where the Sun
 * really is then, so it is always breaking over the horizon at the start.
 *
 * The keyframes are joined by a smooth curve (monotone cubic, through every
 * key, with no stop at any of them), so the flight reads as one move rather
 * than a list of stops. Each view drifts slowly while the reader is on it.
 * The basemap is the page's theme throughout, so the map never switches
 * theme mid-page (only when the reader switches the page's).
 */
import type { StoryScene } from "~/components/StoryMap.vue";
import type { EmbedCamera } from "~/lib/embed-protocol";

const rad = Math.PI / 180;
const deg = 180 / Math.PI;

export type LngLat = [number, number];

/**
 * A fixed sunrise: late November over the Gulf of Guinea, the view the hero
 * was designed around. The live map uses the real time instead; this is for
 * stills of the opening shot (`?still`), which should be the same every time.
 */
export const STORY_TIME = "2026-11-28T04:20:00Z";

// ---- The Sun ------------------------------------------------------------------

const OBLIQUITY = 23.4397 * rad;
const julianDays = (d: Date) => d.getTime() / 86_400_000 - 10_957.5; // days since J2000.0

/** Greenwich sidereal angle, radians. */
const sidereal = (d: Date) => (280.16 + 360.9856235 * julianDays(d)) * rad;

/** The point on Earth beneath a body at ecliptic longitude/latitude (radians). */
function subPoint(d: Date, lon: number, lat: number): LngLat {
  const dec = Math.asin(Math.sin(lat) * Math.cos(OBLIQUITY) + Math.cos(lat) * Math.sin(OBLIQUITY) * Math.sin(lon));
  const ra = Math.atan2(Math.sin(lon) * Math.cos(OBLIQUITY) - Math.tan(lat) * Math.sin(OBLIQUITY), Math.cos(lon));
  const lng = ((((ra - sidereal(d)) * deg) % 360) + 540) % 360 - 180;
  return [lng, dec * deg];
}

/** Where the Sun is overhead (SunCalc's low-precision orbit, as the app uses). */
export function subsolarPoint(d: Date): LngLat {
  const days = julianDays(d);
  const m = (357.5291 + 0.98560028 * days) * rad;
  const c = (1.9148 * Math.sin(m) + 0.02 * Math.sin(2 * m) + 0.0003 * Math.sin(3 * m)) * rad;
  const lon = m + c + 102.9372 * rad + Math.PI;
  return subPoint(d, lon, 0);
}

// ---- Sphere helpers -------------------------------------------------------------

type Vec = [number, number, number];
const toVec = ([lng, lat]: LngLat): Vec => [
  Math.cos(lat * rad) * Math.cos(lng * rad),
  Math.cos(lat * rad) * Math.sin(lng * rad),
  Math.sin(lat * rad),
];
const toLngLat = ([x, y, z]: Vec): LngLat => [Math.atan2(y, x) * deg, Math.asin(z / Math.hypot(x, y, z)) * deg];

/** Angular distance between two points, degrees. */
export function distance(a: LngLat, b: LngLat): number {
  const [x1, y1, z1] = toVec(a), [x2, y2, z2] = toVec(b);
  return Math.acos(Math.min(1, Math.max(-1, x1 * x2 + y1 * y2 + z1 * z2))) * deg;
}

/** The point `dist` degrees from `from` along initial bearing `brg`. */
function destination([lng, lat]: LngLat, brg: number, dist: number): LngLat {
  const p1 = lat * rad, l1 = lng * rad, b = brg * rad, d = dist * rad;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [((l2 * deg + 540) % 360) - 180, p2 * deg];
}

/** Great-circle interpolation. */
function slerp(a: LngLat, b: LngLat, t: number): LngLat {
  const va = toVec(a), vb = toVec(b);
  const w = distance(a, b) * rad;
  if (w < 1e-6) return a;
  // Near-antipodal points have no single great circle; bow north a little.
  if (Math.PI - w < 1e-3) return slerp(a, destination(b, 0, 1), t);
  const s1 = Math.sin((1 - t) * w) / Math.sin(w), s2 = Math.sin(t * w) / Math.sin(w);
  return toLngLat([s1 * va[0] + s2 * vb[0], s1 * va[1] + s2 * vb[1], s1 * va[2] + s2 * vb[2]]);
}

export function initialBearing([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const p1 = lat1 * rad, p2 = lat2 * rad, dl = (lng2 - lng1) * rad;
  return (Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) * deg + 360) % 360;
}

// ---- The curve ------------------------------------------------------------------

/**
 * Monotone cubic interpolation (Fritsch–Carlson) through `(xs, ys)` at `x`.
 * Smooth through every key — the camera keeps moving as it passes one — and
 * never overshoots: between two equal keys it holds still, and it never
 * swings past a key's value and back.
 */
function monotone(xs: number[], ys: number[], x: number): number {
  const n = xs.length;
  if (x <= xs[0]!) return ys[0]!;
  if (x >= xs[n - 1]!) return ys[n - 1]!;
  const h: number[] = [], d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    h.push(xs[i + 1]! - xs[i]!);
    d.push((ys[i + 1]! - ys[i]!) / h[i]!);
  }
  const m: number[] = [0];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1]! * d[i]! <= 0) m.push(0);
    else {
      const w1 = 2 * h[i]! + h[i - 1]!, w2 = h[i]! + 2 * h[i - 1]!;
      m.push((w1 + w2) / (w1 / d[i - 1]! + w2 / d[i]!));
    }
  }
  // The ends start and finish at rest, so the shot eases out of the sunrise
  // and settles into the city.
  m.push(0);
  let i = 0;
  while (x > xs[i + 1]!) i++;
  const t = (x - xs[i]!) / h[i]!;
  const t2 = t * t, t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * ys[i]! +
    (t3 - 2 * t2 + t) * h[i]! * m[i]! +
    (-2 * t3 + 3 * t2) * ys[i + 1]! +
    (t3 - t2) * h[i]! * m[i + 1]!
  );
}

interface Key {
  at: number;
  center: LngLat;
  zoom: number;
  pitch: number;
  bearing: number;
  /** Top inset as a fraction of the viewport height: pushes the planet down. */
  pad: number;
}

/**
 * Sunrise, from low over the night side. Facing the Sun along a great circle,
 * the horizon is about HORIZON_DIST degrees ahead of the camera's ground point
 * at this pitch and zoom, and the Sun sits 90° past the horizon; so the camera
 * stands that far back from the subsolar point, facing it. Measured: 20° puts
 * a sliver of the disc above the limb.
 *
 * `spin` (degrees) turns the planet under the sunrise: the camera circles the
 * axis through the Sun, always the same distance from it and always facing
 * it, so the Sun holds its place on the limb while the land slides past.
 * `sun` is the subsolar point at the map's time (`subsolarPoint`).
 */
export const HORIZON_DIST = 17.6;
const SUNRISE_ZOOM = 3.45;
const SUNRISE_PITCH = 70;

/**
 * The camera's height above the planet decides where the limb falls against
 * the Sun, and at a given zoom MapLibre puts it higher on a taller screen
 * (the frame spans the same pixels of the planet) and, on the globe, lower
 * nearer the poles (the planet is drawn larger by 1/cos(latitude), to match
 * the Mercator scale there). HORIZON_DIST was measured on an 800px-tall
 * screen at the sunrise over the Gulf of Guinea (`STORY_TIME`), so the zoom
 * is moved to put the camera at that same height, in radii, everywhere.
 */
const CALIBRATED_HEIGHT = 800;
let calibratedCos = 0;
function sunriseZoom(center: LngLat, height: number) {
  if (!calibratedCos) calibratedCos = Math.cos(destination(subsolarPoint(new Date(STORY_TIME)), 270, 90 + HORIZON_DIST)[1] * rad);
  return SUNRISE_ZOOM + Math.log2(height / CALIBRATED_HEIGHT) + Math.log2(Math.cos(center[1] * rad) / calibratedCos);
}

/**
 * Which way round from the Sun the sunrise stands, as a bearing from the
 * subsolar point. Any way puts the Sun on the limb; this picks the one that
 * leaves least to do on the way home: the shortest way round the planet to
 * the reader's city, and the least turning to face north over it.
 */
export function sunriseAzimuth(sun: LngLat, home: LngLat): number {
  let best = 270;
  let bestCost = Infinity;
  for (let a = 0; a < 360; a += 3) {
    const c = destination(sun, a, 90 + HORIZON_DIST);
    // Keep the sunrise off the poles, where the turn round to north is wild.
    if (Math.abs(c[1]) > 60) continue;
    const turn = Math.abs(((((initialBearing(c, sun) - 0) % 360) + 540) % 360) - 180);
    const cost = distance(c, home) + 0.5 * turn;
    if (cost < bestCost) {
      bestCost = cost;
      best = a;
    }
  }
  return best;
}

let lastAzimuth: { key: string; value: number } | null = null;
/** `sunriseAzimuth`, worked out once per sun and home (it is called every frame). */
function azimuthFor(sun: LngLat, home: LngLat) {
  const key = `${sun}|${home}`;
  if (lastAzimuth?.key !== key) lastAzimuth = { key, value: sunriseAzimuth(sun, home) };
  return lastAzimuth.value;
}

/**
 * How far ahead the limb is with the camera `out` zoom levels further back
 * than the sunrise's: a camera at height h (in radii) sees the horizon
 * acos(1 / (1 + h)) of the way round, and backing off a zoom level doubles h.
 * HORIZON_DIST is that angle at `out` = 0, which fixes h there.
 */
const HORIZON_HEIGHT = 1 / Math.cos(HORIZON_DIST * rad) - 1;
/** Pitched this far over, height grows by less than the zoom's doubling; measured. */
const HORIZON_GAIN = 0.15;
function horizonDist(out: number) {
  return out <= 0 ? HORIZON_DIST : Math.acos(1 / (1 + HORIZON_HEIGHT * 2 ** (HORIZON_GAIN * out))) * deg;
}

/**
 * `out` (zoom levels) backs the camera off for the entrance, keeping the
 * Sun on the limb: the planet is smaller and lower, and grows up into place.
 */
export function sunriseKey(spin: number, sun: LngLat, height = CALIBRATED_HEIGHT, azimuth = 270, out = 0): Key {
  const center = destination(sun, azimuth + spin, 90 + horizonDist(out));
  return { at: 0, center, zoom: sunriseZoom(center, height) - out, pitch: SUNRISE_PITCH, bearing: initialBearing(center, sun), pad: 0.6 };
}

/** Where the shot ends: a city, and the camera it is seen from. */
export interface StoryCity {
  /** What the page calls it, in the headline that names it on the way down. */
  name: string;
  center: LngLat;
  zoom: number;
  pitch: number;
  bearing: number;
}

/** A city: over its centre, low and close, in 3D. */
export function cityView(name: string, center: LngLat): StoryCity {
  return { name, center, zoom: 15.4, pitch: 50, bearing: -18 };
}

/** For a reader we can't place: New York, like anywhere else. */
export const DEFAULT_CITY: StoryCity = cityView("New York", [-73.9857, 40.7484]);

function keys(city: StoryCity, spin: number, sun: LngLat, height: number, out: number): Key[] {
  const sunrise = sunriseKey(spin, sun, height, azimuthFor(sun, city.center), out);
  return [
    sunrise,
    // Home turned to the middle of the disc before the descent: coming down
    // while still turning lands on open ocean. On the way there the camera
    // swings up and round the planet (see SWING), within the one move.
    { at: 0.6875, center: city.center, zoom: 2.8, pitch: 0, bearing: 0, pad: 0 },
    // Down over the city, where the story ends and the chapters begin.
    { at: 1, center: city.center, zoom: city.zoom - 4.5, pitch: city.pitch * 0.55, bearing: city.bearing - 24, pad: 0 },
  ];
}

/**
 * The slow drift every view has, `w` (0–1) of it: the camera never quite
 * stops, as if held rather than mounted. A few degrees of turn, a little pan
 * (sized to the zoom, so it reads the same over the planet as over a street)
 * and a breath of tilt, each on its own long period so they never line up
 * into a loop. `t` is in seconds.
 */
function drift(cam: Key, t: number, w: number): Key {
  if (w <= 0) return cam;
  const wave = (period: number, phase = 0) => Math.sin((2 * Math.PI * t) / period + phase) * w;
  const pan = (0.05 * 360) / 2 ** cam.zoom; // about a twentieth of a tile, in degrees
  return {
    ...cam,
    center: destination(cam.center, cam.bearing + 90, pan * wave(37)),
    bearing: cam.bearing + 4 * wave(53, 1),
    pitch: Math.max(0, cam.pitch + 2.5 * wave(61, 2)),
  };
}

/**
 * The swing from the sunrise round to home, inside that one move rather than
 * as a key of its own (a key reads as a stop on the way): the camera rises
 * `SWING_RISE` zoom levels off its straight path, most in the middle, and
 * turns along the great circle home, slow to leave the horizon and slow to
 * arrive, at full speed as it tops out. Every curve here is at rest at both
 * ends, so the swing has no corner at the globe, where the shot pauses.
 */
const SWING_RISE = 1.15;
/** How the swing's height grows and falls over the move (0–1 in and out). */
const rise = (u: number) => Math.sin(Math.PI * u) ** 2;
/** How far round toward home (0–1): a smootherstep, so it eases in under the lift. */
const sweep = (u: number) => u * u * u * (u * (6 * u - 15) + 10);

export type StoryCamera = Required<Pick<EmbedCamera, "center" | "zoom" | "pitch" | "bearing">> & EmbedCamera;

/**
 * The camera at scroll progress `p` (0–1), for a viewport `height` px tall,
 * with the Sun overhead at `sun`: the planet turned `spin` degrees under the sunrise, drifting as it is `t`
 * seconds in. No drift at the sunrise, which has the spin, nor for a reader
 * who has asked for less motion (`t` stays 0).
 */
export function scrubCamera(p: number, height: number, city: StoryCity, sun: LngLat, spin = 0, t = 0, out = 0): StoryCamera {
  const ks = keys(city, spin, sun, height, out);
  const at = Math.min(1, Math.max(0, p));
  const xs = ks.map((k) => k.at);
  const curve = (ys: number[]) => monotone(xs, ys, at);
  /** Where in the swing (0–1), or 1 once past it. */
  const swing = Math.min(1, at / ks[1]!.at);

  // Round the planet along the great circle home; from there on, the path is
  // a curve through 3D points on the globe, put back on it.
  const vs = ks.map((k) => toVec(k.center));
  const center =
    swing < 1
      ? slerp(ks[0]!.center, ks[1]!.center, sweep(swing))
      : toLngLat([curve(vs.map((v) => v[0])), curve(vs.map((v) => v[1])), curve(vs.map((v) => v[2]))]);

  // Bearings unwrapped first, so the curve turns the short way round.
  const bearings = [ks[0]!.bearing];
  for (let i = 1; i < ks.length; i++) {
    const prev = bearings[i - 1]!;
    bearings.push(prev + ((((ks[i]!.bearing - prev) % 360) + 540) % 360) - 180);
  }

  const cam = drift(
    {
      at,
      center,
      zoom: curve(ks.map((k) => k.zoom)) - SWING_RISE * rise(swing),
      pitch: curve(ks.map((k) => k.pitch)),
      bearing: curve(bearings),
      pad: Math.max(0, curve(ks.map((k) => k.pad))),
    },
    t,
    Math.min(1, Math.max(0, (at - 0.05) / 0.2)) ** 2,
  );
  // Rounded well below a pixel: the server and the browser can disagree in
  // the last digit of a sine, and the opening camera is in the frame's
  // address on both, which then would not hydrate.
  const round = (v: number, places: number) => Math.round(v * 10 ** places) / 10 ** places;
  return {
    center: [round(cam.center[0], 7), round(cam.center[1], 7)],
    zoom: round(cam.zoom, 5),
    pitch: round(cam.pitch, 4),
    bearing: round(cam.bearing, 4),
    padding: { top: Math.round(cam.pad * height), bottom: 0, left: 0, right: 0 },
  };
}

/**
 * Where on the way down the transit layer comes on: once the camera has
 * turned home and starts to descend, so the lines are there as the city
 * comes up to meet it.
 */
const TRANSIT_FROM = 0.725;

/** The scrubbed shot as a scene, for <StoryMap>. */
export function scrubScene(
  p: number,
  height: number,
  city: StoryCity,
  sun: LngLat,
  spin = 0,
  t = 0,
  out = 0,
  /** The basemap's: the page's own theme. Space, the Sun and the night side are the same in both. */
  theme: "light" | "dark" = "dark",
): StoryScene {
  return {
    id: "scrub",
    theme,
    layers: p >= TRANSIT_FROM ? ["default:group:daynight", "default:group:transit"] : ["default:group:daynight"],
    camera: scrubCamera(p, height, city, sun, spin, t, out),
    mode: "jump",
  };
}

/** Tiles to fetch while the reader is still on the hero: the way down home, and the chapters after. */
export function storyPreload(city: StoryCity): (EmbedCamera & { layers?: string[] })[] {
  // Transit comes on during the descent (TRANSIT_FROM): fetch its tiles too.
  const transit = ["default:group:transit"];
  // The city overview the story ends on, then the scale the chapters' trips
  // are drawn at round its middle (their exact framing waits on the plan).
  return [
    { center: city.center, zoom: 8 },
    { center: city.center, zoom: city.zoom - 4.5, layers: transit },
    { center: city.center, zoom: 12.5, pitch: 32 },
  ];
}
