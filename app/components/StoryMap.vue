<script setup lang="ts">
/**
 * The one map on the page: Parchment's own engine, fixed full-screen behind
 * everything. It is the planet in the hero and the bridge further down; the
 * scene of whichever `[data-scene]` block is crossing mid-screen is what it
 * shows (see <MapStory>).
 *
 * Always the whole screen, at the device's resolution. An earlier version
 * hung the hero planet in a box 163vw square, which asked the GPU for a
 * canvas over 4000px a side; browsers cap that and stretch the result, which
 * is where the soft, stepped limb came from.
 *
 * Two drivers, one contract (`lib/embed-protocol.ts`):
 * - **The embed**: the app's `/embed.html` in an iframe — the real thing.
 * - **The fallback**: stock MapLibre with the app's street style baked in,
 *   for when the embed is unset or does not report ready in time.
 */
import { shallowRef, ref, watch, onMounted, onBeforeUnmount } from "vue";
import type { Map as MapLibreMap, StyleSpecification, LayerSpecification } from "maplibre-gl";
import {
  EMBED_CHANNEL,
  type EmbedCommand,
  type EmbedEvent,
  type EmbedOverlay,
  type EmbedCamera,
  type EmbedPlan,
  type EmbedPlace,
  type EmbedRect,
  type EmbedTripFrame,
} from "~/lib/embed-protocol";
import { buildBasicStyle } from "~/lib/basic-map-style";

export interface StoryScene {
  id: string;
  theme: "light" | "dark";
  camera: Required<Pick<EmbedCamera, "center" | "zoom">> & EmbedCamera;
  /**
   * `cut` fades out, jumps, and fades back in once the view has drawn: for
   * arriving somewhere dense in 3D, where animating the camera down into it
   * makes the engine rebuild the city every frame as tiles land. `hold`
   * leaves the camera where it is (a chapter whose trips are not planned yet).
   */
  mode?: "fly" | "ease" | "jump" | "cut" | "hold";
  duration?: number;
  /** Legs flown before `camera`, in order. */
  via?: { camera: EmbedCamera; mode?: "fly" | "ease"; duration?: number }[];
  overlays?: EmbedOverlay[];
  /** Layer groups from the app's default library, e.g. `default:group:cycling`. */
  layers?: string[];
  /**
   * A chapter's trips (see useMapChapters): drawn by the app's own trip
   * layers and framed by the embed in the part of the screen `obstruction`
   * leaves free. The scene's camera is not sent; the embed works it out.
   */
  trips?: StoryTrips | null;
  /** A chapter's search results, drawn as the app draws them and framed like trips. */
  places?: StoryPlaces | null;
  /**
   * A chapter's own camera (an overview, say): sent as a glide like any
   * other, but the way back to the story from it glides too.
   */
  chapter?: boolean;
  /** How much the basemap shows (see the embed's `map-detail`); labels on when left out. */
  detail?: { pois: boolean; transit: boolean; objects: boolean; roads: boolean; places: boolean };
}

export interface StoryPlaces {
  places: EmbedPlace[];
  center: [number, number];
  hovered: string | null;
  free: EmbedRect | null;
  pitch?: number;
  duration?: number;
}

export interface StoryTrips {
  plan: EmbedPlan;
  show: string[];
  frame?: EmbedTripFrame;
  /** The part of the screen the chapter's copy and panel leave open, in px. */
  free: EmbedRect | null;
  pitch?: number;
  /** How long the camera takes to get there, ms; and when the lines start drawing in. */
  duration?: number;
  reveal?: number;
}

const props = withDefaults(
  defineProps<{
    scene: StoryScene;
    /**
     * Shots further down the page, whose tiles are fetched once the map has
     * drawn its first. In order along the way down: the embed fills in the
     * zooms between successive shots over one place. `layers` names layers
     * that will be on by then (transit, say), so their data comes too.
     */
    preload?: (EmbedCamera & { layers?: string[] })[];
    /**
     * The window: how far the map is inset from the screen's edges (px) and
     * how round its corners are. The hero opens as a framed window on the
     * page and grows to the full screen as the reader scrolls.
     */
    inset?: number;
    radius?: number;
    /**
     * The window's edges and corners individually, when they differ — e.g. a
     * bottom edge that rides above the page as it comes up. A CSS `inset()`
     * shape; overrides `inset` and `radius`.
     */
    clip?: string;
    /** How much of the page's navy to screen over the engine's black sky (0–1). */
    navy?: number;
    /** The exposure glow over the map across a theme change: how far it has swelled, and how much of it is left. */
    glow?: { swell: number; left: number };
    /** Pins the map's sky (sun, moon, stars, night lights) to an instant (ISO 8601). */
    time?: string;
    /** Cloud cover on the globe: the bundled cover, not the live one. */
    clouds?: boolean;
    /**
     * Scenes further on to warm, by key (`preload-scene` commands): each is
     * sent once, after the opening preload has had its turn.
     */
    warm?: Record<string, EmbedCommand>;
  }>(),
  { inset: 0, radius: 0, navy: 0, glow: () => ({ swell: 0, left: 0 }) },
);

const { public: config } = useRuntimeConfig();
const embedUrl = (config.embedUrl as string) || "";
const debugSettle = useRoute().query["debug-settle"] !== undefined;
const EMBED_TIMEOUT_MS = 12000;
/** How long after `ready` to start warming the way down: past the entrance. */
const PRELOAD_AFTER_MS = 2600;

const driver = ref<"embed" | "fallback" | null>(null);
const shown = ref(false);
const emit = defineEmits<{ shown: []; theme: [theme: "light" | "dark"] }>();
watch(shown, (on) => {
  if (!on) return;
  // For measuring how long the live map takes to arrive (DevTools, or
  // `performance.getEntriesByName("map-shown")`).
  performance.mark("map-shown");
  emit("shown");
});
const fading = ref(false);
const frame = ref<HTMLIFrameElement | null>(null);
const fallbackEl = ref<HTMLDivElement | null>(null);
const map = shallowRef<MapLibreMap | null>(null);

const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---- Scenes → commands, sending only what changed ---------------------------

let shownTheme: StoryScene["theme"] | null = null;
let shownLayers = new Set<string>();
const shownOverlays = new Map<string, EmbedOverlay>();
/** Camera legs still to fly, sent one per arrival. */
let legs: EmbedCommand[] = [];
let cutFinal = false;
/** The chapter trips on the map, as last sent. */
let shownPlan: EmbedPlan | null = null;
let shownTripIds = "";
let shownTripFrame: EmbedTripFrame | undefined;
let shownObstruction = "";
let shownPlaces: EmbedPlace[] | null = null;
let shownHovered: string | null = null;
let shownDetail = JSON.stringify({ pois: true, transit: true, objects: true, roads: true, places: true });
/** Whether the last scene was a chapter's: the story's camera then comes back gently. */
let inChapter = false;
/** How long the camera takes back from a chapter to the story, and holds the story's jumps meanwhile. */
const BACK_MS = 1300;

function commandsFor(scene: StoryScene, jump: boolean): EmbedCommand[] {
  const out: EmbedCommand[] = [];
  if (scene.theme !== shownTheme) {
    // Mid-story (the descent into a light page's city, or the reader's own
    // toggle), the style is rebuilt: done behind a fade, not on screen.
    if (shownTheme !== null && !jump && !reduceMotion()) fadeTheme(scene.theme);
    else {
      out.push({ type: "theme", theme: scene.theme });
      groundTheme.value = scene.theme;
    }
  }
  shownTheme = scene.theme;

  const next = new Set(scene.layers ?? []);
  const show = [...next].filter((l) => !shownLayers.has(l));
  const hide = [...shownLayers].filter((l) => !next.has(l));
  if (show.length || hide.length) out.push({ type: "layers", show, hide });
  shownLayers = next;

  const nextOverlays = new Map((scene.overlays ?? []).map((o) => [o.id, o]));
  for (const id of shownOverlays.keys()) if (!nextOverlays.has(id)) out.push({ type: "clear-overlay", id });
  for (const [id, o] of nextOverlays) if (shownOverlays.get(id) !== o) out.push({ type: "overlay", overlay: o });
  shownOverlays.clear();
  for (const [id, o] of nextOverlays) shownOverlays.set(id, o);

  // Labels come back with the story; the 3D objects, once off, stay off (the
  // story's last view is a city from high up, where they are not seen).
  const was = JSON.parse(shownDetail) as { objects: boolean };
  const detail = scene.detail ?? { pois: true, transit: true, objects: was.objects, roads: true, places: true };
  const detailKey = JSON.stringify(detail);
  if (detailKey !== shownDetail) out.push({ type: "map-detail", ...detail });
  shownDetail = detailKey;

  // A chapter's trips or places go: taken off the map when it leaves for another.
  if (shownPlan && !scene.trips) {
    out.push({ type: "clear-trips" });
    shownPlan = null;
    shownTripIds = "";
    shownTripFrame = undefined;
  }
  if (shownPlaces && !scene.places) {
    out.push({ type: "clear-places" });
    shownPlaces = null;
    shownHovered = null;
  }

  // A chapter: what it found drawn and framed by the embed, and no camera sent.
  if (scene.trips || scene.places || scene.mode === "hold") {
    inChapter = true;
    legs = [];
    const found = scene.trips ?? scene.places;
    if (!found) return out;
    const rect = JSON.stringify(found.free);
    if (rect !== shownObstruction) out.push({ type: "obstruction", rect: null, free: found.free });
    shownObstruction = rect;
    const pl = scene.places;
    if (pl) {
      if (pl.places !== shownPlaces) {
        out.push({ type: "places", places: pl.places, center: pl.center, hovered: pl.hovered, pitch: pl.pitch, duration: pl.duration });
      } else if (pl.hovered !== shownHovered) {
        out.push({ type: "hover-place", id: pl.hovered });
      }
      shownPlaces = pl.places;
      shownHovered = pl.hovered;
      return out;
    }
    const t = scene.trips!;
    const ids = t.show.join(",");
    if (t.plan !== shownPlan) {
      out.push({ type: "trips", plan: t.plan, show: t.show, frame: t.frame, pitch: t.pitch, duration: t.duration, reveal: t.reveal });
    } else if (ids !== shownTripIds || t.frame !== shownTripFrame) {
      out.push({ type: "show-trips", ids: t.show, frame: t.frame, pitch: t.pitch });
    }
    shownPlan = t.plan;
    shownTripIds = ids;
    shownTripFrame = t.frame;
    return out;
  }

  const final: EmbedCommand = {
    type: "camera",
    mode: scene.mode === "cut" || scene.mode === "jump" ? "jump" : scene.mode ?? "fly",
    camera: { pitch: 0, bearing: 0, ...scene.camera },
    duration: scene.duration ?? 6000,
    id: scene.id,
  };
  if (jump || reduceMotion()) {
    legs = [];
    inChapter = false;
    out.push({ ...final, mode: "jump" });
    return out;
  }
  // A chapter's own camera: a glide, and from here the way back glides too.
  if (scene.chapter) {
    inChapter = true;
    legs = [];
    out.push({ ...final, mode: "ease", duration: scene.duration ?? 1400 });
    return out;
  }
  // Back from a chapter into the story: glide to where the story is, rather
  // than cut, and let the story's frame-by-frame jumps wait until it is there.
  if (inChapter) {
    inChapter = false;
    legs = [];
    out.push({ ...final, mode: "ease", duration: BACK_MS, id: "back" });
    holdJumps(BACK_MS + 150);
    return out;
  }
  const all: EmbedCommand[] = [
    ...(scene.via ?? []).map((leg, i): EmbedCommand => ({
      type: "camera",
      mode: leg.mode ?? "fly",
      camera: { pitch: 0, bearing: 0, ...leg.camera },
      duration: leg.duration ?? 4000,
      id: `${scene.id}:${i}`,
    })),
    final,
  ];
  cutFinal = scene.mode === "cut";
  if (cutFinal && all.length === 1) {
    legs = [final];
    arrived();
    return out;
  }
  out.push(all[0]!);
  legs = all.slice(1);
  return out;
}

/** The map's basemap theme, as on screen: the frame's ground matches it, so a fade goes through it. */
const groundTheme = ref<"light" | "dark">("dark");
watch(groundTheme, (theme) => emit("theme", theme));
let themeTimers: ReturnType<typeof setTimeout>[] = [];
/**
 * The exposure pushed up across a theme change, as a camera's would be: the
 * map itself brightens, its highlights blooming first and its colour
 * bleaching, until it is white; it recolours there, and the exposure comes
 * back down onto the new map. `glow` is driven by the scroll.
 */
const exposure = computed(() => props.glow.swell * props.glow.left);
const exposureStyle = computed(() => {
  const e = exposure.value;
  if (e < 0.001) return undefined;
  // Highlights go first (brightness), then everything (the white-out).
  const bright = 1 + 4 * e * e;
  const saturate = 1 - 0.6 * e;
  const blur = 4 * e * e;
  return { filter: `brightness(${bright.toFixed(3)}) saturate(${saturate.toFixed(3)}) blur(${blur.toFixed(2)}px)` };
});
/**
 * The white: it opens from the middle of the frame, a soft-edged pool that
 * widens until it covers everything, as the swell nears its peak. Past the
 * switch it stays whole and only fades.
 */
const whiteOutStyle = computed(() => {
  const { swell, left } = props.glow;
  const t = Math.max(0, Math.min(1, (swell - 0.2) / 0.8));
  // A long, eased falloff, so the pool has no edge to see.
  const r = -100 + 200 * t * t * (3 - 2 * t);
  const at = (k: number) => `${(r + k).toFixed(1)}%`;
  const mask = `radial-gradient(ellipse farthest-corner at 50% 50%, #000 ${at(0)}, rgba(0,0,0,0.72) ${at(25)}, rgba(0,0,0,0.38) ${at(50)}, rgba(0,0,0,0.12) ${at(75)}, transparent ${at(100)})`;
  return { opacity: Math.min(1, swell * 2) * left, maskImage: mask, WebkitMaskImage: mask };
});

/**
 * A theme change. The map recolours in place, near instantly; the host
 * covers the moment with an exposure glow tied to the scroll (`glow`).
 */
function fadeTheme(theme: "light" | "dark") {
  themeTimers.forEach(clearTimeout);
  groundTheme.value = theme;
  post({ type: "theme", theme });
}

function arrived() {
  const next = legs.shift();
  if (!next) return;
  if (cutFinal && legs.length === 0) {
    fading.value = true;
    setTimeout(() => {
      send([next]);
      // Long enough for the jump to draw the place once, out of sight.
      setTimeout(() => (fading.value = false), 1400);
    }, 300);
    return;
  }
  send([next]);
}

function send(cmds: EmbedCommand[]) {
  for (const cmd of cmds) {
    if (driver.value === "embed") post(cmd);
    else if (driver.value === "fallback") void runFallback(cmd);
  }
}

// ---- Driver: the embed -------------------------------------------------------

const embedOrigin = (() => {
  try {
    return embedUrl ? new URL(embedUrl).origin : "";
  } catch {
    return "";
  }
})();

/**
 * Plain data only: scenes are Vue state, and `postMessage` cannot clone a
 * reactive proxy — it throws and the command is lost.
 */
function post(cmd: EmbedCommand) {
  if (cmd.type === "camera" && cmd.mode === "jump") return jump(cmd);
  const message = JSON.parse(JSON.stringify({ ...cmd, channel: EMBED_CHANNEL }));
  frame.value?.contentWindow?.postMessage(message, embedOrigin);
}

/**
 * Jumps, one in flight at a time. Scroll and drift move the camera every
 * frame; a view in dense 3D can take longer than a frame to draw, and jumps
 * sent faster than the embed draws them pile up until the tab locks. So the
 * next jump waits for the last to arrive (the embed reports it once drawn),
 * and only the newest waits: the ones in between were stale anyway. A jump
 * that never reports back (a lost message) holds things up for a moment, not
 * for good.
 */
let jumpInFlight = false;
let jumpWaiting: EmbedCommand | null = null;
let jumpTimer: ReturnType<typeof setTimeout> | undefined;
let lastJump = 0;
/**
 * At most sixty a second. A 120 Hz screen would otherwise ask the map to draw
 * a city in 3D twice as often, for motion nobody can tell apart.
 */
const JUMP_EVERY_MS = 16;
function jump(cmd: EmbedCommand) {
  if (jumpInFlight) {
    jumpWaiting = cmd;
    return;
  }
  const wait = lastJump + JUMP_EVERY_MS - performance.now();
  if (wait > 0) {
    jumpWaiting = cmd;
    jumpInFlight = true;
    clearTimeout(jumpTimer);
    jumpTimer = setTimeout(jumpArrived, wait);
    return;
  }
  lastJump = performance.now();
  jumpInFlight = true;
  clearTimeout(jumpTimer);
  jumpTimer = setTimeout(jumpArrived, 500);
  const message = JSON.parse(JSON.stringify({ ...cmd, channel: EMBED_CHANNEL }));
  frame.value?.contentWindow?.postMessage(message, embedOrigin);
}
/** Hold the story's jumps for `ms` (or until a move reports it has arrived): a glide is under way. */
function holdJumps(ms: number) {
  jumpInFlight = true;
  clearTimeout(jumpTimer);
  jumpTimer = setTimeout(jumpArrived, ms);
}
function jumpArrived() {
  jumpInFlight = false;
  clearTimeout(jumpTimer);
  const next = jumpWaiting;
  jumpWaiting = null;
  if (next) jump(next);
}

/**
 * Set from the start, so the frame is in the server's HTML and starts
 * loading with the page rather than after it has hydrated. A `ready` sent
 * before this page's script is listening is asked for again on mount.
 */
const src = ref(embedUrl ? embedSrc(props.scene) : "");

/**
 * The frame's address carries the basemap theme, and the server cannot know
 * the reader's: the page's `dark` class is set by an inline script in the
 * head, from their stored choice or their system's. The scene's own theme is
 * the server's guess (a light page's map is night until the descent, so it
 * is right at the top of the page); a dark page's map is night throughout.
 * So the frame is rendered with its address in `data-story-src` and no
 * `src`, and this script, at the end of the body — after the frame, before
 * hydration — makes it night for a dark page and starts it loading: the map
 * opens in the right theme, with nothing swapped at load. (Mounted without
 * it having run, the same happens on mount.)
 */
const START_FRAME = `(function(){var f=document.querySelector('iframe[data-story-src]');if(!f||f.getAttribute('src'))return;var u=new URL(f.getAttribute('data-story-src'));if(document.documentElement.classList.contains('dark'))u.searchParams.set('theme','dark');f.src=u.toString();})()`;
useHead({ script: [{ key: "story-map-frame", innerHTML: START_FRAME, tagPosition: "bodyClose" }] });
function startFrame() {
  const f = frame.value;
  if (!f || f.getAttribute("src")) return;
  const u = new URL(f.getAttribute("data-story-src")!);
  if (document.documentElement.classList.contains("dark")) u.searchParams.set("theme", "dark");
  shownTheme = u.searchParams.get("theme") as StoryScene["theme"];
  groundTheme.value = shownTheme;
  f.src = u.toString();
}
let readyTimer: ReturnType<typeof setTimeout> | undefined;

function onMessage(e: MessageEvent) {
  if (e.origin !== embedOrigin || e.data?.channel !== EMBED_CHANNEL) return;
  const event = e.data as EmbedEvent;
  if (event.type === "arrived") {
    if (jumpInFlight) jumpArrived();
    return arrived();
  }
  if (event.type === "ready" && driver.value === null) {
    clearTimeout(readyTimer);
    driver.value = "embed";
    send(commandsFor(props.scene, true));
    // Not during the entrance: warming the city's tiles competes with drawing
    // it, and WebKit has no idle callback to hold it back by itself.
    setTimeout(() => {
      for (const { layers, ...camera } of props.preload ?? []) post({ type: "preload", camera, layers });
      warmReady = true;
      sendWarm();
    }, PRELOAD_AFTER_MS);
    // Shown once the opening shot has had a moment to draw at its camera.
    setTimeout(() => (shown.value = true), 250);
  }
}

function embedSrc(scene: StoryScene) {
  const u = new URL(embedUrl);
  const [lng, lat] = scene.camera.center;
  const set = (k: string, v: string | number) => u.searchParams.set(k, String(v));
  set("lng", lng);
  set("lat", lat);
  set("zoom", scene.camera.zoom);
  set("pitch", scene.camera.pitch ?? 0);
  set("bearing", scene.camera.bearing ?? 0);
  set("theme", scene.theme);
  set("interactive", 0);
  if (props.time) set("time", props.time);
  if (props.clouds) set("clouds", "static");
  if (scene.layers?.length) set("layers", scene.layers.join(","));
  // Development: the embed logs how long each chapter's scene takes to settle.
  if (import.meta.dev && debugSettle) set("debug-settle", 1);
  return u.toString();
}

/** The scenes warmed so far, by key and the command sent. */
const warmed = new Map<string, string>();
let warmReady = false;
function sendWarm() {
  if (!warmReady || driver.value !== "embed") return;
  for (const [key, cmd] of Object.entries(props.warm ?? {})) {
    const sig = JSON.stringify(cmd);
    if (warmed.get(key) === sig) continue;
    warmed.set(key, sig);
    post(cmd);
  }
}
watch(() => props.warm, sendWarm);

// ---- Driver: the fallback ----------------------------------------------------

async function startFallback() {
  if (driver.value !== null) return;
  driver.value = "fallback";
  src.value = "";
  const [{ Map: MapLibre, setWorkerUrl }, { default: workerUrl }] = await Promise.all([
    import("maplibre-gl"),
    // MapLibre 6 finds its worker beside its own module URL, which is not
    // where Vite puts either file; `?worker&url` has Vite bundle it and say where.
    import("maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"),
    import("maplibre-gl/dist/maplibre-gl.css"),
  ]);
  setWorkerUrl(workerUrl);
  const scene = props.scene;
  shownTheme = scene.theme;
  const m = new MapLibre({
    container: fallbackEl.value!,
    style: await buildBasicStyle(scene.theme, config.tilesUrl as string),
    center: scene.camera.center,
    zoom: scene.camera.zoom,
    pitch: scene.camera.pitch ?? 0,
    bearing: scene.camera.bearing ?? 0,
    maxPitch: 80,
    interactive: false,
    attributionControl: { compact: false },
    pixelRatio: Math.min(window.devicePixelRatio, 2),
  });
  map.value = m;
  m.once("idle", () => (shown.value = true));
  m.on("style.load", () => {
    for (const o of shownOverlays.values()) drawFallbackOverlay(o);
  });
  send(commandsFor(props.scene, true));
}

function drawFallbackOverlay(o: EmbedOverlay) {
  const m = map.value;
  if (!m?.isStyleLoaded()) return;
  clearFallbackOverlay(o.id);
  const source = `embed-overlay:${o.id}`;
  m.addSource(source, { type: "geojson", data: o.data });
  o.layers.forEach((l, i) =>
    m.addLayer({ source, ...l, id: `${source}:${(l as { id?: string }).id ?? i}` } as LayerSpecification),
  );
}

function clearFallbackOverlay(id: string) {
  const m = map.value;
  if (!m?.getStyle()) return;
  const source = `embed-overlay:${id}`;
  for (const l of m.getStyle().layers) if (l.id.startsWith(`${source}:`)) m.removeLayer(l.id);
  if (m.getSource(source)) m.removeSource(source);
}

async function runFallback(cmd: EmbedCommand) {
  const m = map.value;
  if (!m) return;
  switch (cmd.type) {
    case "camera": {
      const target = {
        ...cmd.camera,
        // MapLibre wants every side; the protocol lets a host name only some.
        padding: { top: 0, bottom: 0, left: 0, right: 0, ...cmd.camera.padding },
        duration: cmd.mode === "jump" ? 0 : cmd.duration,
        essential: true,
      };
      m.once("moveend", arrived);
      if (cmd.mode === "fly") m.flyTo({ ...target, curve: 1.6 });
      else if (cmd.mode === "ease") m.easeTo(target);
      else m.jumpTo(target);
      return;
    }
    case "theme":
      m.setStyle((await buildBasicStyle(cmd.theme, config.tilesUrl as string)) as StyleSpecification, { diff: false });
      return;
    case "overlay":
      drawFallbackOverlay(cmd.overlay);
      return;
    case "clear-overlay":
      clearFallbackOverlay(cmd.id);
      return;
  }
}

// ---- Lifecycle ---------------------------------------------------------------

watch(
  () => props.scene,
  (scene) => {
    if (driver.value) send(commandsFor(scene, false));
  },
);

onMounted(() => {
  if (!embedUrl) {
    void startFallback();
    return;
  }
  window.addEventListener("message", onMessage);
  startFrame();
  // The frame may have loaded, and said `ready`, before anyone was listening.
  frame.value?.contentWindow?.postMessage({ type: "hello", channel: EMBED_CHANNEL }, embedOrigin);
  readyTimer = setTimeout(() => {
    if (driver.value === null) void startFallback();
  }, EMBED_TIMEOUT_MS);
});

onBeforeUnmount(() => {
  window.removeEventListener("message", onMessage);
  clearTimeout(readyTimer);
  map.value?.remove();
});
</script>

<template>
  <!-- Fixed, under the page, the whole screen. Night until the map draws, so
       a slow load is dark sky, not a white flash. Never takes the pointer. -->
  <div
    class="story-map pointer-events-none fixed inset-0 z-10 h-[100dvh] bg-space"
    :class="groundTheme === 'light' && 'ground-day'"
    :style="{ clipPath: clip ?? `inset(${inset}px round ${radius}px)` }"
    aria-hidden="true"
  >
    <div class="reveal absolute inset-0" :class="{ 'reveal-on': shown, 'fading-out': fading }" :style="exposureStyle">
      <iframe
        v-if="src"
        ref="frame"
        :data-story-src="src"
        title="Parchment map"
        tabindex="-1"
        class="absolute inset-0 h-full w-full border-0"
        :class="driver === 'fallback' ? 'invisible' : 'visible'"
      />
      <!-- Sized by h-full/w-full, not inset-0: MapLibre's own CSS makes its
           container `position: relative`, which drops inset-0, and a 0px-tall
           container draws the fallback globe into nothing. -->
      <div ref="fallbackEl" class="absolute inset-0 h-full w-full" :class="driver === 'fallback' ? 'visible' : 'invisible'" />
    </div>
    <!-- The overexposure's white, opening from the middle. -->
    <div v-if="exposure > 0.001" class="white-out absolute inset-0" :style="whiteOutStyle" />
    <!-- The page's navy, screened over the engine's black space: blacks lift to
         --space, bright things (the planet, city lights, the sun) barely move. -->
    <div class="navy absolute inset-0" :style="{ opacity: navy }" />
  </div>
</template>

<style scoped>
/* Paper under the day map, so a fade into it goes through the page's own colour. */
.story-map {
  transition: background-color 0.3s ease;
}
.story-map.ground-day {
  background-color: var(--parchment);
}
.reveal {
  opacity: 0;
  transition: opacity 0.5s ease;
}
.reveal-on {
  opacity: 1;
}
.reveal.fading-out {
  opacity: 0;
}
.white-out {
  background: #fffefb;
}
.navy {
  background: var(--space);
  mix-blend-mode: screen;
  /* The sky only: screen lifts every dark pixel, and the planet's night side
     is meant to stay black under its city lights. The planet sits low in the
     hero, so the tint fades out before its limb. */
  mask-image: linear-gradient(to bottom, black 0%, black 35%, transparent 62%);
}
.story-map :deep(.maplibregl-ctrl-attrib) {
  background: color-mix(in srgb, var(--space) 70%, transparent);
  color: var(--fog);
  font-size: 10px;
}
.story-map :deep(.maplibregl-ctrl-attrib a) {
  color: var(--fog);
}
</style>
