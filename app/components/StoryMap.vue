<script setup lang="ts">
/**
 * One fixed canvas from the sunrise down to the search results. The only
 * frames left on the page are the chapter panels, which send plain data.
 */
import type { EmbedCamera, EmbedPlan, EmbedPlace, EmbedRect, EmbedTripFrame } from "~/lib/embed-protocol";
import { loadRessel } from "~/lib/load-ressel";
import type { ResselMap } from "~/lib/ressel";
import { addGlobeClouds } from "~/lib/ressel-clouds.mjs";
import { createChapters } from "~/lib/ressel-chapters";
import { subsolarPoint } from "~/lib/story-scenes";

export interface StoryScene {
  id: string;
  theme: "light" | "dark";
  camera: Required<Pick<EmbedCamera, "center" | "zoom">> & EmbedCamera;
  mode: "jump" | "hold";
  layers?: string[];
  trips?: StoryTrips;
  places?: StoryPlaces;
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
    preload?: EmbedCamera[];
    clip?: string;
    navy?: number;
    glow?: { swell: number; left: number };
    time: string;
  }>(),
  { navy: 0, glow: () => ({ swell: 0, left: 0 }) },
);

const { public: config } = useRuntimeConfig();
const emit = defineEmits<{ shown: []; theme: [theme: StoryScene["theme"]] }>();
const canvas = ref<HTMLCanvasElement>();
const shown = ref(false);
const poster = computed(() => {
  if (props.scene.camera.zoom < 6) return "/renders/sunrise.webp";
  return props.scene.theme === "dark" ? "/renders/austin-day-dark.webp" : "/renders/austin-day.webp";
});
const credits = ref<{ name: string; url?: string }[]>([
  { name: "© OpenStreetMap contributors", url: "https://www.openstreetmap.org/copyright" },
  { name: "© Mapterhorn", url: "https://mapterhorn.com/attribution" },
]);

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

let map: ResselMap | undefined;
let chapters: ReturnType<typeof createChapters> | undefined;
let transit: ReturnType<ResselMap["transit"]> | undefined;
let transitOn = false;
let chapter = false;
let returning: Promise<boolean> | undefined;
// The globe uses the full canvas projection. Shift its viewport to place the
// horizon below the copy without changing the location under the sun.
const horizonOffset = computed(() => Math.round((props.scene.camera.padding?.top ?? 0) / 2));
const windowStyle = computed(() => horizonOffset.value ? {
  transform: `translateY(${horizonOffset.value}px)`,
  maskImage: "linear-gradient(transparent, black 17%)",
} : undefined);
let activeLook = "";
let openingLook = "";
let warmTimer: ReturnType<typeof setTimeout> | undefined;
const lifetime = new AbortController();
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function cameraOf({ center: [lon, lat], zoom, bearing = 0, pitch = 0 }: StoryScene["camera"]) {
  return { center: { lon, lat }, zoom, bearing, pitch };
}

function lookKey(scene: StoryScene) {
  return (scene.camera.zoom < 6 ? "sun" : scene.theme) + (scene.detail ? "-quiet" : "");
}

function lookOf(scene: StoryScene) {
  const objects = scene.detail?.objects ?? true;
  return {
    theme: "charlotte",
    // A forced dark palette also removes the physical sun from Ressel's sky.
    // Follow the pinned time in orbit, then use the page palette in the city.
    dark: scene.camera.zoom < 6 ? "sun" as const : scene.theme === "dark",
    shape: "auto" as const,
    terrain: { height: 1 },
    light: "time" as const,
    seasons: false as const,
    show: { stars: true, sky: true, trees: objects, landmarks: objects, names: !scene.detail },
  };
}

function update(scene: StoryScene, initial = false) {
  if (!map) return;
  const instant = initial || reduced();
  const look = lookKey(scene);
  if (activeLook !== look) {
    activeLook = look;
    emit("theme", scene.theme);
    if (!initial || activeLook !== openingLook) void map.setLook(lookOf(scene)).catch((error) => console.warn("Map theme unavailable", error));
  }
  const showTransit = scene.layers?.includes("default:group:transit") ?? false;
  if (transitOn !== showTransit) {
    transitOn = showTransit;
    transit ??= map.transit({ tiles: String(config.transitUrl), visible: false, now: "time" });
    transit.show({ visible: showTransit });
  }

  const wasChapter = chapter;
  chapter = !!(scene.trips || scene.places || scene.mode === "hold");
  if (chapter || wasChapter) chapters?.update(scene, instant);
  if (chapter) {
    returning = undefined;
    return;
  }
  // Scroll writes only the newest pose, directly to the next engine frame.
  // Let the return glide finish before the story's drift takes over again.
  if (returning) return;
  if (wasChapter) map.camera.setCovered({}, { move: false });
  if (!wasChapter || instant) {
    map.camera.jump(cameraOf(scene.camera));
    return;
  }
  const glide = map.camera.ease(cameraOf(scene.camera), { seconds: 1.3 });
  returning = glide;
  void glide.then(() => {
    if (returning !== glide || !map) return;
    returning = undefined;
    update(props.scene);
  });
}

const warmed = new Set<string>();
async function warmScenes() {
  if (!shown.value || warmTimer) return;
  for (const { center, zoom } of props.preload ?? []) {
    if (!map || !center || zoom === undefined || document.hidden || chapter) return;
    const [lon, lat] = center;
    const key = `${lon},${lat},${zoom}`;
    if (warmed.has(key)) continue;
    warmed.add(key);
    // A small area around the destination, not the entire flight corridor.
    await map.fetchTiles({
      area: { west: lon - 0.02, east: lon + 0.02, south: lat - 0.015, north: lat + 0.015 },
      zooms: [Math.floor(zoom), Math.ceil(zoom)],
      include: ["map", "terrain"],
      limit: 12,
    }, { signal: lifetime.signal }).catch(() => {});
  }
}

function reveal() {
  if (shown.value || !map?.stats?.tiles) return;
  shown.value = true;
  performance.mark("map-shown");
  emit("shown");
  // Wait out the entrance and keep prefetches small on mobile networks.
  warmTimer = setTimeout(() => {
    warmTimer = undefined;
    void warmScenes();
  }, 2600);
}

function dispose() {
  lifetime.abort();
  clearTimeout(warmTimer);
  chapters?.destroy();
  chapters = undefined;
  map?.destroy();
  map = undefined;
  shown.value = false;
}

async function openMap() {
  const { Ressel } = await loadRessel();
  if (!canvas.value || lifetime.signal.aborted) return;
  const initial = props.scene;
  openingLook = lookKey(initial);
  const surface = canvas.value;
  const engine = await Ressel.open(surface, {
    tiles: config.tilesUrl,
    camera: cameraOf(initial.camera),
    look: lookOf(initial),
    language: [navigator.language.split("-")[0] || "en", "local"],
    maxDensity: 2,
    maxPixels: 3000000,
    gestures: false,
    pins: false,
    motion: "auto",
  });
  if (lifetime.signal.aborted) return engine.destroy();
  chapters = createChapters(engine);
  credits.value = engine.credits();
  engine.on("credits", event => { credits.value = event.credits; });
  engine.on("lost", () => { shown.value = false; });
  engine.on("error", event => {
    if (event.source === "graphics") dispose();
  });
  try {
    await engine.time.set(new Date(props.time));
  } catch (error) {
    engine.destroy();
    throw error;
  }
  if (lifetime.signal.aborted) return engine.destroy();
  map = engine;
  const [lon, lat] = subsolarPoint(new Date(props.time));
  void addGlobeClouds(engine, { canvas: surface, image: "/images/ressel-clouds.webp", sun: { lon, lat } })
    .catch((error) => console.warn("Cloud cover unavailable", error));
  engine.on("frame", reveal);
  update(props.scene, true);
  reveal();
}

watch(() => props.scene, scene => update(scene));
watch(() => props.preload, warmScenes);
onMounted(() => {
  void openMap().catch((error) => {
    if (lifetime.signal.aborted) return;
    console.warn("Live map unavailable", error);
    dispose();
  });
});
onBeforeUnmount(dispose);
</script>

<template>
  <div
    class="story-map pointer-events-none fixed inset-0 z-10 h-[100dvh] bg-space"
    :data-driver="shown ? 'ressel' : 'fallback'"
    :style="{ clipPath: clip }"
    aria-hidden="true"
  >
    <img v-if="!shown" :src="poster" alt="" fetchpriority="high" class="absolute inset-0 h-full w-full object-cover" />
    <div class="reveal absolute inset-0" :class="{ 'reveal-on': shown }" :style="[exposureStyle, windowStyle]">
      <canvas ref="canvas" tabindex="-1" class="absolute inset-0 h-full w-full" />
    </div>
    <!-- The overexposure's white, opening from the middle. -->
    <div v-if="exposure > 0.001" class="white-out absolute inset-0" :style="whiteOutStyle" />
    <!-- The page's navy, screened over the engine's black space: blacks lift to
         --space, bright things (the planet, city lights, the sun) barely move. -->
    <div class="navy absolute inset-0" :style="{ opacity: navy }" />
  </div>
  <div class="pointer-events-none fixed inset-0 z-[21]" :style="{ clipPath: clip }">
    <details
      class="pointer-events-auto absolute right-2 max-w-[80vw] rounded bg-black/60 p-1 text-right text-[10px] text-white"
      :class="scene.trips || scene.places ? 'bottom-[env(safe-area-inset-bottom,0px)] lg:bottom-2' : 'bottom-2'"
    >
      <summary class="cursor-pointer">© OpenStreetMap · Map credits</summary>
      <div v-for="credit in credits" :key="credit.name">
        <a v-if="credit.url" :href="credit.url" target="_blank" rel="noopener" class="underline">{{ credit.name }}</a>
        <span v-else>{{ credit.name }}</span>
      </div>
      <a href="https://earthobservatory.nasa.gov/" target="_blank" rel="noopener" class="underline">Clouds · NASA Earth Observatory</a>
    </details>
  </div>
</template>

<style scoped>
.reveal {
  opacity: 0;
  transition: opacity 0.5s ease;
}
.reveal-on {
  opacity: 1;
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

@media (prefers-reduced-motion: reduce) {
  .reveal { transition: none; }
}
</style>
