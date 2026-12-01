<script setup lang="ts">
/**
 * The hero and the live map's whole timeline, as one scroll-scrubbed shot.
 *
 * A tall track with a sticky screen in it. While it scrolls past:
 *
 * - 0 → 0.25: the hero is a framed window on the page (Railway's inset hero),
 *   the planet's horizon along its foot and the Sun coming up over it. While
 *   the reader is on the hero, the planet turns slowly under the sunrise. The
 *   window grows to the full screen as the copy lifts away.
 * - 0.25 → 1: the camera follows the scroll (lib/story-scenes): up off the
 *   horizon, round to home in the middle of the globe, and down over the
 *   reader's own city.
 *   On the way down, two lines type themselves out over the map, each
 *   letter landing at its own weight and settling into the line's. The transit layer comes on as it
 *   descends, and the globe has its clouds.
 * - Then three chapters on the same track, each a stop (<ChapterStage>):
 *   Directions and Transit under "For the multimodal commuter.", then
 *   Search, in the reader's city, the map gliding to each one's trips or search results
 *   and the copy and panel coming and going around it (see `runStage`).
 * - Past the track: the page slides straight up over the map, the map
 *   framing in above it as it comes.
 *
 * The wheel, a swipe or a key moves it in steps between the stops (hero,
 * globe, city, then the chapters; see STOPS), each a glide at its own pace; the
 * scrollbar still scrubs. Wherever it is stopped, the camera drifts a little,
 * so no view is ever a still.
 *
 * The sky is the real one, pinned to the moment the page was asked for, and
 * the sunrise is set from where the Sun is then: it is always just breaking
 * over the horizon. Until the map has drawn the hero is night sky; then the
 * planet rises into the frame from below (StoryMap).
 */
import type { LatestRelease } from "~~/server/api/release.get";
import { scrubScene, storyPreload, subsolarPoint, sunriseAzimuth, STORY_TIME } from "~/lib/story-scenes";
import type { StoryScene } from "~/components/StoryMap.vue";
import type { EmbedCommand, EmbedRect } from "~/lib/embed-protocol";
import { CHAPTER_IDS, type ChapterId } from "~/composables/useMapChapters";
import type { StageId, StageState } from "./ChapterStage.vue";
import type { LivePlans } from "~/composables/useStoryCity";

defineProps<{ release: LatestRelease | null }>();

/**
 * The one city the story is told in (useStoryCity). If the server already
 * knows the reader's city cannot be planned, the story is New York's from
 * the first frame.
 */
const { city, plans, delivered, NEW_YORK } = useStoryCity();
/**
 * The map's basemap follows the page's theme. The frame opens in it (StoryMap
 * reads the page's class before the frame loads), and switches with the page.
 */
const { isDark } = useSiteTheme();
const mapTheme = computed(() => (isDark.value ? "dark" : "light") as "light" | "dark");
/**
 * Where on the descent a light page's map turns to the day basemap: the
 * hero and the globe are night in either theme (space, the sunrise, the
 * clouds and the night side are about the hour, not the page), and the city
 * is the page's. Past the globe, once the planet fills the frame; the map
 * fades through paper as it switches (StoryMap).
 */
const THEME_AT = 0.86;
/** The basemap actually on screen (it changes behind StoryMap's fade): what the lines over it are set for. */
const mapOnScreen = ref<"light" | "dark">("dark");
/** On the server, proof this is the page, and who its visitor is (server/utils/page-origin.ts). */
function internalHeaders() {
  const event = useRequestEvent();
  const visitor = event?.node.req.headers["x-nf-client-connection-ip"] ?? event?.node.req.socket?.remoteAddress ?? "";
  return { "x-landing-internal": String(useRuntimeConfig().internalKey ?? ""), "x-landing-visitor": String(visitor) };
}
const { data: storyCity } = await useAsyncData("story-city", () =>
  $fetch<{ fallback: boolean | null }>("/api/story-city", {
    query: { near: nearOf(city.value) },
    // Rendered on the server, the page proves it is the page (server/utils/page-origin.ts).
    headers: import.meta.server ? internalHeaders() : undefined,
  }).catch(() => ({ fallback: null })),
);
if (storyCity.value?.fallback && kmBetween(city.value.center, NEW_YORK.center) > STORY_RADIUS_KM) city.value = NEW_YORK;
const route = useRoute();
/**
 * `?still` (development only): the opening shot alone, full-bleed, at the
 * fixed sunrise `STORY_TIME`, for rendering stills of it.
 */
const still = import.meta.dev && route.query.still !== undefined;

/**
 * The map's moment: when the page was asked for, read once on the server and
 * carried to the browser in the page's state, so the frame's address and the
 * camera agree on both sides. `?still` renders the still's own moment.
 */
const now = useState("story-time", () => new Date(Math.floor(Date.now() / 1000) * 1000).toISOString());
const time = still ? STORY_TIME : now.value;
const sun = subsolarPoint(new Date(time));


const { public: config } = useRuntimeConfig();
const embedOrigin = (() => {
  try {
    return config.embedUrl ? new URL(config.embedUrl as string).origin : "";
  } catch {
    return "";
  }
})();
useHead({
  link: [
    ...(embedOrigin ? [{ rel: "preconnect" as const, href: embedOrigin }] : []),
  ],
  htmlAttrs: still ? { class: "still" } : {},
});

const track = ref<HTMLElement | null>(null);

/** Where the scroll is (0–1), and where the camera is on its way there. */
const target = ref(0);
const progress = ref(0);
const height = ref(800);
const width = ref(1280);
/** Whether any of the map is on screen: past the track, the page covers it. */
const mapVisible = ref(true);
const pageComing = ref(false);

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => t * t * (3 - 2 * t);

/**
 * The map's own motion, on one frame loop, and only while the map is on
 * screen and the tab in front. None at all for a reader who has asked for less.
 *
 * - `progress` follows the scroll with a short lag (a critically damped
 *   glide), so the steps of a wheel or a trackpad's flick become one move.
 * - `spin`: the planet turning under the sunrise, degrees. Slows to a stop
 *   over the hero: the rest of the flight starts from wherever it has got to.
 * - `clock`: seconds of drift, for the slow pan and turn on every other view.
 */
const SPIN_RATE = 1.2; // degrees a second
const GLIDE_S = 0.22; // how far behind the scroll the camera trails
/** Closer behind while the stops steer: the spring is smooth already. */
const STEER_GLIDE_S = 0.06;
const spin = ref(0);
const clock = ref(0);
let motionFrame = 0;
let lastFrame = 0;
let reduce = false;

/**
 * The entrance: once the map has drawn, the planet rises into the hero. A
 * camera move, not a slide of the frame, so the stars hold still behind it:
 * it starts a little further out, its limb low in the frame, and grows up
 * into the sunrise. `intro` runs 0 → 1; the frames before it are at 0, so
 * the map's first frame is the start of it.
 */
const INTRO_S = 2.2;
const INTRO_ZOOM = 0.9; // how much further out it starts
const intro = ref(still ? 1 : 0);
/** `?out=0.5` (development only): the entrance held at that many zoom levels back, for tuning. */
const frozenOut = import.meta.dev && route.query.out !== undefined ? Number(route.query.out) : null;
let introStart = 0;
function onMapShown() {
  if (reduce || still) intro.value = 1;
  else introStart = performance.now();
}
const easeOut = (t: number) => 1 - (1 - t) ** 4;

function move(now: number) {
  motionFrame = requestAnimationFrame(move);
  const dt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 0;
  lastFrame = now;
  if (document.hidden || !mapVisible.value) {
    progress.value = target.value;
    return;
  }
  const gap = target.value - progress.value;
  const gliding = Math.abs(gap) >= 1e-4;
  const lag = steering() ? STEER_GLIDE_S : GLIDE_S;
  progress.value = gliding ? progress.value + gap * (1 - Math.exp(-dt / lag)) : target.value;
  // At rest the camera only drifts, and a drift this slow looks the same at
  // thirty steps a second as at sixty, for half the drawing: a city in 3D is
  // the heaviest thing on the page.
  const entering = introStart > 0 && intro.value < 1;
  if (entering) intro.value = clamp((now - introStart) / 1000 / INTRO_S);
  pending += dt;
  if (!gliding && !entering && pending < 1 / 30) return;
  // Full speed at the top, easing to a stop as the hero opens up: a page
  // reloaded a little way down (the browser keeps the scroll) still turns.
  const turning = 1 - ease(clamp(progress.value / 0.25));
  if (turning > 0) spin.value = (spin.value + SPIN_RATE * turning * pending) % 360;
  clock.value += pending;
  pending = 0;
}
let pending = 0;

// ---- The story's city and its plans ------------------------------------------

/**
 * The city's plans, once they are known to be for the story's city. Plans
 * for somewhere else (the server fell back to New York) move the story there
 * only while the reader is still on the hero — the planet is turned so that
 * nothing on screen moves — and otherwise are not shown at all: the
 * chapters wait in the story's city rather than show another.
 */
function reconcile(next: LivePlans | null) {
  if (!next) return;
  const there: [number, number] = [next.pair.destination.lng, next.pair.destination.lat];
  if (kmBetween(there, city.value.center) <= STORY_RADIUS_KM) {
    delivered.value = next;
    return;
  }
  const onHero = progress.value < 0.05 && stageTarget.value === 0;
  if (onHero && next.city === NEW_YORK.name) {
    // The sunrise stands round the Sun from home; keep it where it is on
    // screen while home changes under it.
    const before = sunriseAzimuth(sun, city.value.center);
    const after = sunriseAzimuth(sun, NEW_YORK.center);
    spin.value += before - after;
    city.value = NEW_YORK;
    delivered.value = next;
    return;
  }
  console.warn(`[story] plans for ${next.city} are not for the story's city, ${city.value.name}: the chapters wait.`);
}
watch(plans, reconcile);

// ---- The chapters ----------------------------------------------------------------

/**
 * After the city, three more stops on the same track (see STOPS):
 * Directions, Transit and Search (<ChapterStage>), each in the reader's
 * city. Directions and Transit are one group, under the title "For the
 * multimodal commuter.", which comes in with the first of them and holds
 * while they change beneath it. The scroll only decides which stop the
 * reader is going to (`stageTarget`); a change runs the move between them in
 * order (`runStage`):
 *
 * 1. the copy and panel leaving go, quickly (the group's title too, if the
 *    reader is leaving the group);
 * 2. the camera glides to the next chapter's scene (`cameraStage`);
 * 3. the next chapter's copy, then its panel, come in once the camera is most
 *    of the way there, as its trip draws itself in along the way.
 *
 * With less motion asked for: a crossfade, and the camera cuts.
 */
const STAGES = ["directions", "transit", "search"] as const;
type Stage = 0 | 1 | 2 | 3; // 0: the story itself
/** The stops under the group title. */
const GROUP: Stage[] = [1, 2];
const stageTarget = ref<Stage>(0);
const cameraStage = ref<Stage>(0);
const stageDir = ref(1);
const stageStates = reactive<Record<StageId, StageState>>({ group: "before", directions: "before", transit: "before", search: "before" });
/** The camera's glide between chapters, ms. */
const CAM_MS = 1400;
/** How long the outgoing copy has before the camera sets off. */
const LEAVE_MS = 200;
/** Of the glide, how much before the incoming copy starts. */
const ENTER_AT = 0.6;
let stageTimers: ReturnType<typeof setTimeout>[] = [];

function runStage(to: Stage, from: Stage) {
  stageTimers.forEach(clearTimeout);
  stageTimers = [];
  stageDir.value = to >= from ? 1 : -1;
  const leaving: StageId[] = STAGES.filter((id, i) => i + 1 !== to && stageStates[id] === "on");
  // The group's title holds while its chapters change, and goes with the last of them.
  const inGroup = GROUP.includes(to);
  if (!inGroup && stageStates.group === "on") leaving.push("group");
  for (const id of leaving) stageStates[id] = "after";
  // Reset once gone, so it comes in fresh from the right side next time.
  stageTimers.push(
    setTimeout(() => {
      for (const id of [...STAGES, "group" as const]) if (stageStates[id] === "after") stageStates[id] = "before";
    }, 520),
  );
  const incoming: StageId[] = to > 0 ? [STAGES[to - 1]!] : [];
  if (inGroup && stageStates.group !== "on") incoming.unshift("group");
  if (reduce) {
    cameraStage.value = to;
    for (const id of incoming) stageStates[id] = "on";
    return;
  }
  const lead = leaving.length ? LEAVE_MS : 0;
  stageTimers.push(setTimeout(() => (cameraStage.value = to), lead));
  for (const id of incoming) {
    if (stageStates[id] === "on") continue;
    stageStates[id] = "before";
    stageTimers.push(setTimeout(() => (stageStates[id] = "on"), lead + CAM_MS * ENTER_AT));
  }
}
watch(stageTarget, runStage);

/**
 * How many of the chapters' components may load (0–3), one at a time: each
 * is the app booting in a frame, on this page's thread. Not during the
 * hero's entrance: once the planet has risen into place, while the reader
 * is on the hero and it only turns; or as soon as the reader scrolls.
 */
const armed = ref(0);
let arming = false;
function arm() {
  if (arming) return;
  arming = true;
  const next = () => {
    armed.value++;
    if (armed.value < 3) setTimeout(next, 600);
  };
  next();
}
// Once the planet has risen into place, or the moment the reader sets off
// down the story, whichever is first: booted, and planned, before the
// fastest reader can be at Directions (globe, city, then there).
watch(intro, (t) => {
  if (t >= 1) arm();
});
watch(progress, (p) => {
  if (p > 0.02) arm();
});

const chapters = useMapChapters();
const groupTitle = useGroupTitle();
/** The pitch the chapters are seen at: low, so a whole trip reads. */
const CHAPTER_PITCH = 32;
/** Each chapter's part of the screen left open, by its copy and panel. */
const openArea = shallowRef<Partial<Record<ChapterId, EmbedRect>>>({});

function measureOpen() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const out: Partial<Record<ChapterId, EmbedRect>> = {};
  const M = 24;
  // Under the group's title, for the chapters it heads.
  const titleEl = groupTitle.value;
  const titleBottom = titleEl ? titleEl.getBoundingClientRect().top + titleEl.offsetHeight : 72;
  for (const id of CHAPTER_IDS) {
    const text = chapters[id].text.value;
    const panel = chapters[id].panel.value;
    if (!text || !panel) continue;
    // Untransformed boxes: the pieces may be mid-move.
    const box = (el: HTMLElement) => {
      let x = 0, y = 0;
      for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) {
        x += e.offsetLeft;
        y += e.offsetTop;
      }
      return { x, y, width: el.offsetWidth, height: el.offsetHeight };
    };
    const t = box(text);
    const pn = box(panel);
    if (w >= 1024) {
      const left = Math.min(t.x, pn.x);
      const right = Math.max(t.x + t.width, pn.x + pn.width);
      const top = id === "search" ? 72 : Math.max(72, titleBottom + 8);
      out[id] =
        left < w / 2
          ? { x: right + M, y: top, width: w - right - 2 * M, height: h - top - M }
          : { x: M, y: top, width: left - 2 * M, height: h - top - M };
    } else {
      // A phone: between the copy up top and the sheet at the foot.
      const top = t.y + t.height + 12;
      // The sheet's cap, not its height: it grows and shrinks, and the map
      // should not re-frame every time it does.
      const bottom = h - h * 0.58 - 12;
      out[id] = { x: 12, y: top, width: w - 24, height: Math.max(80, bottom - top) };
    }
  }
  openArea.value = out;
}

/**
 * Each chapter's scene, warmed as soon as its component has planned or
 * searched (long before the reader is there): the tiles where its camera
 * will frame what was found, so the glide in draws from cache.
 */
/** `?no-warm` (development only): without, to measure what warming buys. */
const noWarm = import.meta.dev && route.query["no-warm"] !== undefined;
const warmScenes = computed(() => {
  const out: Record<string, EmbedCommand> = {};
  if (noWarm) return out;
  for (const id of CHAPTER_IDS) {
    const free = openArea.value[id] ?? null;
    const plan = chapters[id].plan.value;
    const found = chapters[id].places.value;
    if (plan) out[id] = { type: "preload-scene", plan: plan.plan, show: plan.show, frame: plan.frame, free, pitch: CHAPTER_PITCH };
    else if (found) out[id] = { type: "preload-scene", places: found.places, center: found.center, free, pitch: CHAPTER_PITCH };
  }
  return out;
});

/** The story's camera where it ends, for a chapter scene to carry (it is not sent). */
const storyEnd = computed(() => scrubScene(1, height.value, city.value, sun, 0, 0, 0, mapTheme.value));
/** Under a chapter: no labels at all — shops, transit, streets, places — and no trees or landmark models. */
const QUIET = { pois: false, transit: false, objects: false, roads: false, places: false };

/** The scene a chapter shows: its trips or search results beside its copy. */
const chapterScene = computed<StoryScene | null>(() => {
  const stage = cameraStage.value;
  if (stage === 0) return null;
  const base = storyEnd.value;
  const duration = reduce ? 0 : CAM_MS;
  const id = STAGES[stage - 1] as ChapterId;
  const plan = chapters[id].plan.value;
  const focus = chapters[id].focus.value;
  const found = chapters[id].places.value;
  const free = openArea.value[id] ?? null;
  const common = { ...base, id: `chapter:${id}`, layers: ["default:group:daynight"], detail: QUIET };
  if (found) {
    return {
      ...common,
      places: {
        places: found.places,
        center: found.center,
        hovered: chapters[id].placeFocus.value,
        free,
        pitch: CHAPTER_PITCH,
        duration,
      },
    };
  }
  if (!plan) return { ...common, mode: "hold" };
  // A focus left over from an earlier plan names trips this one does not have.
  const ids = focus?.ids.filter((t) => plan.plan.trips.some((trip) => trip.id === t));
  return {
    ...common,
    trips: {
      plan: plan.plan,
      show: ids?.length ? ids : plan.show,
      frame: focus?.frame ?? plan.frame,
      free,
      pitch: CHAPTER_PITCH,
      duration,
      reveal: reduce ? undefined : duration * ENTER_AT,
    },
  };
});

/** Development: shout if anything a chapter shows is outside the story's city. */
if (import.meta.dev) {
  watch(chapterScene, (sc) => {
    const at = sc?.places?.center ?? (sc?.trips ? (chapters[STAGES[cameraStage.value - 1] as ChapterId].plan.value?.center ?? null) : null);
    if (at && kmBetween(at, city.value.center) > STORY_RADIUS_KM) {
      console.error(`[story] ${sc!.id} is ${Math.round(kmBetween(at, city.value.center))} km from the story's city, ${city.value.name}. Every chapter must be in one city.`);
    }
  });
}

const scene = computed<StoryScene>(() => {
  if (chapterScene.value) return chapterScene.value;
  // The entrance: the sunrise backed off (lib/story-scenes keeps the Sun on
  // the limb as it does), easing into place.
  const out = frozenOut ?? INTRO_ZOOM * (1 - easeOut(intro.value));
  return scrubScene(progress.value, height.value, city.value, sun, spin.value, clock.value, out, progress.value >= THEME_AT ? mapTheme.value : "dark");
});

/**
 * The window: framed on the page at first, full-bleed by a fifth of the way,
 * and framed again at the end as the page comes up over it — the hero's
 * transition, run backwards.
 */
const closing = ref(0);
/** Where the page's top edge is, from the top of the screen (px). */
const pageTop = ref(Infinity);
const open = computed(() => (still ? 1 : ease(clamp(progress.value / 0.25))));
// Full-bleed from the start: no frame round the hero.
const inset = computed(() => 0);
const radius = computed(() => 0);
/**
 * The hero's frame on the sides and the bottom, the top full-bleed; at the
 * end, the sides and the bottom frame again — the bottom edge riding just
 * above the page as it comes up, rounded where it meets it.
 */
const clip = computed(() => {
  const c = ease(closing.value);
  const gap = c * (width.value < 640 ? 8 : 14);
  const side = Math.max(inset.value, gap);
  const covered = Number.isFinite(pageTop.value) ? Math.max(0, height.value - pageTop.value) : 0;
  const bottom = Math.max(inset.value, covered + gap);
  const lower = Math.max(radius.value, c * 28);
  // The top is always flush with the screen: a strip of paper above the
  // window, under the nav, only cut the nav in two.
  return `inset(0px ${side}px ${bottom}px ${side}px round 0px 0px ${lower}px ${lower}px)`;
});
// Navy over the sky while it is the hero's; black space once in orbit.
const navy = computed(() => (still ? 0 : 1 - ease(clamp(progress.value / 0.4375))));
/**
 * The exposure glow over the light page's switch to the day map: it swells
 * as the scroll nears THEME_AT until it fills the screen white where the map
 * recolours, then fades out past it; tied to the scroll both ways.
 */
/**
 * How far before the switch the glow starts to swell, how long it holds
 * white on either side of it (so the recolouring is never seen), and how
 * far after it is gone.
 */
// Starts just after the globe's stop (STOPS: 0.6875), so it is part of the
// way down to the city, never of resting on the globe.
const GLOW_BEFORE = 0.15;
const GLOW_HOLD = 0.03;
// Gone just as the city stop (1) is reached.
const GLOW_AFTER = 0.1;
/** How the glow swells (0–1) on the way to the switch, and how much of it is left (1–0) past it. */
const glow = computed(() => {
  if (still || mapTheme.value !== "light") return { swell: 0, left: 0 };
  const d = progress.value - THEME_AT;
  const smooth = (x: number) => { const g = clamp(x); return g * g * (3 - 2 * g); };
  // Swells to fill the screen, holds white over the switch, then simply fades away.
  return {
    // Eased in: barely there at first, gathering toward the switch.
    swell: d < -GLOW_HOLD ? clamp(1 + (d + GLOW_HOLD) / GLOW_BEFORE) ** 1.8 : 1,
    left: d < GLOW_HOLD ? 1 : 1 - smooth((d - GLOW_HOLD) / GLOW_AFTER),
  };
});

const heroStyle = computed(() => ({
  opacity: 1 - clamp(progress.value / 0.175),
  transform: `translateY(${-progress.value * 128}px)`,
}));

// ---- The way down ---------------------------------------------------------------

/**
 * Two lines on the way down, set in Exposure. The scroll decides when a line
 * is up; its letters come into focus one after another, each settling from
 * a little large, and blur away the same way when the scroll leaves.
 */
const beats = computed(() => [
  // Each line up at one of the stops (see STOPS): the globe, then the city.
  { text: "The entire planet.", from: 0.42, to: 0.85 },
  // Up at the city, the story's last stop, until the chapters take over.
  { text: "Mapped by locals.", from: 0.85, to: 1.01 },
]);

/** A line's letters, by word (so it breaks between words), each with its place in the line. */
function words(text: string) {
  const out: { ch: string; i: number }[][] = [[]];
  [...text].forEach((ch, i) => (ch === " " ? out.push([]) : out[out.length - 1]!.push({ ch, i })));
  return out;
}

/** Per line: whether it is up. */
const lineOn = computed(() =>
  beats.value.map((b) => progress.value >= b.from && progress.value < b.to && stageTarget.value === 0),
);

/** How far the map is washed out by the exposure glow (see `glow`). */
const exposed = computed(() => glow.value.swell * glow.value.left);
/** The lines are set for a light ground over the day map, and over the washed-out one. */
const overDay = computed(() => mapOnScreen.value === "light" || exposed.value > 0.62);
/** A shade behind the words while a line is up; none over a washed-out map, where it would show as a grey blot. */
const shade = computed(() => {
  if (!lineOn.value.some(Boolean)) return 0;
  const t = Math.min(1, Math.max(0, (exposed.value - 0.15) / 0.4));
  return 1 - t * t * (3 - 2 * t);
});

// ---- Scroll --------------------------------------------------------------------

let raf = 0;
function measure() {
  raf = 0;
  const el = track.value;
  if (!el) return;
  height.value = window.innerHeight;
  width.value = window.innerWidth;
  const top = el.getBoundingClientRect().top;
  target.value = clamp(-top / ((el.offsetHeight - height.value) * STORY_SHARE));
  if (reduce) progress.value = target.value;
  // The page starts right under the track: at the last stop its top edge is
  // at the foot of the screen, and any further scroll brings it up.
  const bottom = el.getBoundingClientRect().bottom;
  mapVisible.value = bottom > 0;
  pageComing.value = bottom < height.value;
  // From the moment the page's edge comes up from the foot of the screen, to
  // when it has covered a quarter of it.
  closing.value = clamp((height.value - bottom) / (height.value * 0.25));
  pageTop.value = bottom;
  aimStage();
}
const onScroll = () => {
  if (!raf) raf = requestAnimationFrame(measure);
};
const onResize = () => {
  onScroll();
  measureOpen();
};

// ---- Stops ---------------------------------------------------------------------

/**
 * The story rests at three stops: the hero, the globe with home turned to
 * the middle, and over the city; then the chapters. Scrolling moves the camera
 * at once, under the reader's hand; a little way toward the next stop the
 * gesture is taken as meant, and a spring carries the camera the rest of the
 * way, starting at the speed the reader was going. A nudge short of that
 * springs back. One gesture goes one stop, never past it, and its leftover
 * momentum is swallowed so a stop is somewhere you land; but a new flick
 * mid-glide counts, and sends the camera on to the stop after (or back, the
 * other way) without losing its speed. Past the last stop
 * the page scrolls as normal; but coming back up while most of the map still
 * shows (BACK_ZONE), the last chapter is a stop like the others, so the way
 * back lands on it rather than running on up the story. The scrollbar still
 * scrubs freely.
 */
const STOPS = [0, 0.6875, 1];
/**
 * The track: the story takes this share of its scroll (its stops above are
 * fractions of it), and the four chapters after it a step each.
 */
const STORY_SHARE = 240 / 480;
const CHAPTER_STEP = 80 / 480;
/** A pause this long between wheel events ends a gesture. */
const QUIET_MS = 240; // a busy frame mid-flick can leave 150ms+ between events
/** How far toward the next stop (px) before the move is taken as meant. */
const COMMIT_PX = 56;
/** The spring's stiffness (rad/s): a stop's travel takes a second or so. */
const OMEGA = 4.6;
/**
 * Below the last stop, how far down (a fraction of the screen's height) the
 * page can be scrolled and still step back up to it: until the page has
 * covered three quarters of the map.
 */
const BACK_ZONE = 0.75;

function geometry() {
  const el = track.value!;
  const top = el.getBoundingClientRect().top + window.scrollY;
  const span = el.offsetHeight - window.innerHeight;
  const story = span * STORY_SHARE;
  const step = span * CHAPTER_STEP;
  /** Every stop, as a distance down the track: the story's, then the chapters'. */
  const stops = [...STOPS.map((s) => s * story), ...STAGES.map((_, i) => story + (i + 1) * step)];
  return { top, span, story, step, stops };
}

/** The stage at scroll position `y`: 0 anywhere in the story, else the chapter nearest. */
function stageAt(y: number): Stage {
  const { top, story, step } = geometry();
  const d = y - top - story;
  if (d < step * 0.5) return 0;
  return Math.min(STAGES.length, Math.round(d / step)) as Stage;
}

/** Where the scroll is going — the stop a glide is headed for, or here — and so the stage. */
function aimStage() {
  if (!track.value) return;
  const y = spring ? spring.target : gesture?.committed ? gesture.toY : window.scrollY;
  const next = stageAt(y);
  if (next !== stageTarget.value) stageTarget.value = next;
}

/**
 * The next stop going `dir` from scroll position `y` (the page's own by
 * default), as a scroll position; null where the page should scroll itself.
 */
function nextStopY(dir: number, y = window.scrollY): number | null {
  const { top, span, stops } = geometry();
  const d = y - top;
  if (d > span + 1) {
    const end = top + span;
    return dir < 0 && y - end < BACK_ZONE * window.innerHeight ? end : null;
  }
  const stop = dir > 0 ? stops.find((s) => s > d + 1) : [...stops].reverse().find((s) => s < d - 1);
  return stop === undefined ? null : Math.round(top + stop);
}

/** The gesture in hand: where it set out from, the stop it is going to, how far it has pulled. */
let gesture: { fromY: number; toY: number; pull: number; committed: boolean } | null = null;
let spring: { y: number; v: number; target: number; last: number; from: number } | null = null;
let springFrame = 0;
/** The reader's scroll speed, px/s, smoothed. */
let velocity = 0;
/** Whether the steps hold the scroll (the camera then follows it closely). */
const steering = () => gesture !== null || spring !== null;

function begin(dir: number) {
  const toY = nextStopY(dir);
  gesture = toY === null ? null : { fromY: window.scrollY, toY, pull: 0, committed: false };
  return gesture;
}

/** Follow the reader's hand toward the stop, until the move is taken as meant. */
function pull(dy: number) {
  const g = gesture;
  if (!g || g.committed) return;
  stopSpring();
  const room = g.toY - g.fromY;
  g.pull = room > 0 ? Math.min(room, Math.max(0, g.pull + dy)) : Math.max(room, Math.min(0, g.pull + dy));
  window.scrollTo({ top: g.fromY + g.pull, behavior: "instant" });
  if (Math.abs(g.pull) >= Math.min(COMMIT_PX, Math.abs(room))) {
    g.committed = true;
    settle(g.toY);
  }
}

/** Spring to `target` (critically damped), from where the scroll is and as fast as the reader was going. */
function settle(target: number) {
  const y = window.scrollY;
  if (reduce) return void window.scrollTo({ top: target, behavior: "instant" });
  // Carried speed is capped where it would overshoot the stop.
  const toward = Math.sign(target - y);
  const v = Math.sign(velocity) === toward ? toward * Math.min(Math.abs(velocity), OMEGA * Math.abs(target - y)) : 0;
  spring = { y, v, target, last: performance.now(), from: y };
  glideStarted = performance.now();
  aimStage();
  cancelAnimationFrame(springFrame);
  springFrame = requestAnimationFrame(springStep);
}
function springStep(now: number) {
  const s = spring;
  if (!s) return;
  const dt = Math.min(0.05, (now - s.last) / 1000);
  s.last = now;
  const x = s.y - s.target;
  s.v += (-OMEGA * OMEGA * x - 2 * OMEGA * s.v) * dt;
  s.y += s.v * dt;
  const done = Math.abs(s.y - s.target) < 0.5 && Math.abs(s.v) < 8;
  window.scrollTo({ top: done ? s.target : s.y, behavior: "instant" });
  if (done) {
    spring = null;
    aimStage();
  }
  else springFrame = requestAnimationFrame(springStep);
}
/**
 * A new gesture while the spring is still going: on to the stop past the one
 * it is heading for, or back the other way. The spring keeps its speed, and
 * the flick adds to it. False where there is nowhere further to go.
 */
function redirect(dir: number, push = 0) {
  const s = spring;
  if (!s) return false;
  const ahead = Math.sign(s.target - s.y) === Math.sign(dir) || Math.abs(s.target - s.y) < 1;
  const next = ahead ? nextStopY(dir, s.target) : nextStopY(dir, s.y);
  if (next === null) return false;
  s.target = next;
  s.from = s.y;
  aimStage();
  const room = Math.abs(next - s.y);
  const v = s.v + push;
  s.v = Math.sign(v) === Math.sign(next - s.y) ? Math.sign(v) * Math.min(Math.abs(v), OMEGA * room) : v * 0.3;
  return true;
}

function stopSpring() {
  cancelAnimationFrame(springFrame);
  spring = null;
  aimStage();
}

/** A gesture that ends short of the stop goes back where it came from. */
function letGo() {
  const g = gesture;
  gesture = null;
  if (g && !g.committed && g.pull !== 0) settle(g.fromY);
}

let lastWheel = 0;
let wheelHeld = false;
/**
 * One flick's steps grow to a peak and then die away; a second flick shows
 * as steps growing again after they had died well down. The smallest step
 * since the peak, and the peak.
 */
let wheelPeak = 0;
let wheelFloor = 0;
let wheelDir = 0;
let lastWheelSize = 0;
/** No redirect this soon after a glide starts: the flick that started it is still arriving. */
const REDIRECT_AFTER_MS = 350;
/**
 * Going on past the stop a glide is heading for takes a second, deliberate
 * gesture (after a pause, or a clear new push inside the first one's
 * momentum), once the glide is a third of the way there: soon enough that
 * nobody waits for the animation to end, late enough that one flick never
 * carries through two stops. Turning back is always at once.
 */
const CHAIN_AFTER = 0.3;
/** How far (0–1) the glide in progress has come toward its stop. */
function glideDone(s: NonNullable<typeof spring>) {
  const travel = Math.abs(s.target - s.from) || 1;
  return 1 - Math.abs(s.target - s.y) / travel;
}
let glideStarted = 0;
let quietTimer: ReturnType<typeof setTimeout> | undefined;
function onWheel(e: WheelEvent) {
  if (e.ctrlKey || !e.deltaY) return; // a pinch, or sideways
  // When the event was made, not when it got here: the map shares this
  // page's thread, and a frame it spends drawing holds the events back, then
  // hands them over at once, which would read as a pause and a new flick.
  const now = e.timeStamp > 0 ? e.timeStamp : performance.now();
  const gap = now - lastWheel;
  lastWheel = now;
  const dy = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * window.innerHeight : e.deltaY;
  const size = Math.abs(dy);
  const dir = Math.sign(dy);
  // A pause, a turn the other way, or steps growing again after the
  // momentum had died down: the reader has scrolled anew.
  const regrown = wheelFloor < wheelPeak * 0.25 && size > Math.max(30, wheelFloor * 4);
  // A busy stretch (the map drawing a city) can hold a flick's dying steps
  // back past QUIET_MS. Still shrinking, the same way: that is the tail of
  // the same flick, not a new one. A new flick shows itself by growing.
  const tail = gap > QUIET_MS && gap < 1000 && dir === wheelDir && size <= lastWheelSize * 1.1 && size < 40;
  lastWheelSize = size;
  // Only a stop being taken has a tail to swallow. Out on the page, slow
  // small steps with pauses between are just scrolling, and holding them
  // locked the page.
  if (tail && (spring || gesture)) wheelHeld = true;
  const fresh = (gap > QUIET_MS && !tail) || (dir !== wheelDir && size > 4) || regrown;
  if (fresh || size > wheelPeak) wheelPeak = wheelFloor = size;
  else wheelFloor = Math.min(wheelFloor, size);
  wheelDir = dir;
  velocity = fresh ? dy * 60 : 0.6 * velocity + 0.4 * (dy / Math.max(gap / 1000, 1 / 120));
  clearTimeout(quietTimer);
  quietTimer = setTimeout(() => {
    wheelHeld = false;
    letGo();
  }, QUIET_MS);
  // On down from the last stop is the page, not another stop: nothing to
  // overshoot. A new, deliberate flick down while the glide into it is
  // under way hands the wheel straight back to the page, rather than being
  // swallowed for want of a stop further on. (The first flick's own tail is
  // still held below, so one flick never carries past it.)
  if (dir > 0 && fresh && spring && track.value) {
    const { top, span } = geometry();
    if (spring.target >= top + span - 1 && glideDone(spring) >= CHAIN_AFTER) {
      stopSpring();
      gesture = null;
      wheelHeld = false;
      return;
    }
  }
  if (!fresh && wheelHeld) {
    e.preventDefault();
    if (gesture && Math.sign(dy) === Math.sign(gesture.toY - gesture.fromY)) pull(dy);
    return;
  }
  if (spring && performance.now() - glideStarted < REDIRECT_AFTER_MS) return e.preventDefault();
  if (spring && Math.sign(spring.target - spring.y) === dir) {
    const deliberate = (gap > QUIET_MS && !tail) || regrown;
    if (!deliberate || glideDone(spring) < CHAIN_AFTER) {
      wheelHeld = true;
      return e.preventDefault(); // one gesture, one stop
    }
  }
  if (spring && redirect(dir, dy * 30)) {
    wheelHeld = true;
    gesture = null;
    return e.preventDefault();
  }
  if (spring && wheelHeld) return e.preventDefault(); // nowhere further: let it land
  wheelHeld = begin(dy) !== null;
  if (!wheelHeld) return;
  e.preventDefault();
  pull(dy);
}

let touch: { y: number; t: number; decided: boolean; gliding: boolean } | null = null;
function onTouchStart(e: TouchEvent) {
  if (e.touches.length > 1) return void (touch = null);
  touch = { y: e.touches[0]!.clientY, t: performance.now(), decided: false, gliding: spring !== null };
  velocity = 0;
}
function onTouchMove(e: TouchEvent) {
  if (!touch || e.touches.length > 1) return;
  const y = e.touches[0]!.clientY;
  const now = performance.now();
  const dy = touch.y - y; // up the screen: down the page
  // Decided on the first move, or the browser has already started scrolling.
  if (!touch.decided) {
    if (!dy) return;
    touch.decided = true;
    // Mid-glide, a swipe sends the camera on (or back); the rest of it is spent.
    const onward = spring && Math.sign(spring.target - spring.y) === Math.sign(dy);
    if (touch.gliding && spring && onward && glideDone(spring) < CHAIN_AFTER) {
      // Too soon to go on past this stop: the swipe is spent, the glide lands.
      gesture = { fromY: window.scrollY, toY: spring.target, pull: 0, committed: true };
    } else if (touch.gliding && spring && redirect(dy, 0)) {
      gesture = { fromY: window.scrollY, toY: spring.target, pull: 0, committed: true };
    } else if (!begin(dy)) return void (touch = null);
    else stopSpring();
  }
  if (!gesture) return;
  if (e.cancelable) e.preventDefault();
  velocity = 0.6 * velocity + 0.4 * (dy / Math.max((now - touch.t) / 1000, 1 / 120));
  touch.y = y;
  touch.t = now;
  const g = gesture;
  if (g.committed) return;
  // The finger drags the camera; the stop is only taken on lifting it.
  const room = g.toY - g.fromY;
  g.pull = room > 0 ? Math.min(room, Math.max(0, g.pull + dy)) : Math.max(room, Math.min(0, g.pull + dy));
  window.scrollTo({ top: g.fromY + g.pull, behavior: "instant" });
}
function onTouchEnd() {
  const g = gesture;
  touch = null;
  if (!g || g.committed) {
    gesture = null;
    // The swipe that sent it on adds its speed.
    const s = spring;
    if (s && g && Math.sign(s.target - s.y) === Math.sign(velocity)) {
      const v = s.v + velocity * 0.5;
      s.v = Math.sign(v) * Math.min(Math.abs(v), OMEGA * Math.abs(s.target - s.y));
    }
    return;
  }
  const toward = Math.sign(g.toY - g.fromY);
  const meant = Math.abs(g.pull) >= COMMIT_PX || Math.sign(velocity) === toward && Math.abs(velocity) > 400;
  gesture = null;
  if (meant) settle(g.toY);
  else if (g.pull) settle(g.fromY);
}

const STEP_KEYS: Record<string, number> = { ArrowDown: 1, PageDown: 1, " ": 1, ArrowUp: -1, PageUp: -1 };
function onKey(e: KeyboardEvent) {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  if ((e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable], [role=slider]")) return;
  const dir = (STEP_KEYS[e.key] ?? 0) * (e.key === " " && e.shiftKey ? -1 : 1);
  if (!dir) return;
  if (spring && redirect(dir)) return e.preventDefault();
  const toY = nextStopY(dir);
  if (toY === null) return;
  e.preventDefault();
  velocity = 0;
  settle(toY);
}

onMounted(() => {
  reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  measure();
  measureOpen();
  // The city's plans, the moment the page is up.
  void loadLivePlans(nearOf(city.value));
  progress.value = target.value;
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onResize);
  if (!reduce && !still) motionFrame = requestAnimationFrame(move);
  if (!still) {
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd);
    window.addEventListener("touchcancel", onTouchEnd);
    window.addEventListener("keydown", onKey);
  }
});
/**
 * Over the night hero, the globe and the night map, the nav wears the dark
 * theme like the hero under it; it turns to the page's own once the map is
 * day (or washed out on the way to it), or the page comes up under it.
 */
const navOverNight = useState("nav-over-night", () => true);

/**
 * The rail's sections (PageRail): the story's stops, where the scroll rests,
 * then the page's sections below it, where their elements start.
 */
const STOP_NAMES = [
  { id: "top", label: "Parchment" },
  { id: "planet", label: "The entire planet" },
  { id: "locals", label: "Mapped by locals" },
  { id: "directions", label: "Directions" },
  { id: "transit", label: "Transit" },
  { id: "search", label: "Search" },
];
const PAGE_SECTIONS = [
  { id: "features", label: "Features" },
  { id: "open", label: "Open source" },
  { id: "join", label: "Join the waitlist" },
];
const railSections = computed(() => [
  ...STOP_NAMES.map((s, i) => ({ ...s, y: () => (track.value ? geometry().top + geometry().stops[i]! : 0) })),
  ...PAGE_SECTIONS.map((s) => ({ ...s, y: () => (document.getElementById(s.id)?.getBoundingClientRect().top ?? 0) + window.scrollY })),
]);
/** To a section from the rail or a hash: a stop in the story is glided to like any step; the page below, scrolled to. */
function railGo(y: number, instant: boolean) {
  arm();
  if (instant || reduce) {
    stopSpring();
    return void window.scrollTo({ top: y, behavior: "instant" });
  }
  if (track.value && y <= geometry().top + geometry().span + 1) {
    velocity = 0;
    settle(y);
  } else {
    stopSpring();
    window.scrollTo({ top: y, behavior: "smooth" });
  }
}
watchEffect(() => {
  navOverNight.value = !still && !overDay.value && pageTop.value > 80;
});
onBeforeUnmount(() => {
  navOverNight.value = false;
  window.removeEventListener("wheel", onWheel);
  window.removeEventListener("touchstart", onTouchStart);
  window.removeEventListener("touchmove", onTouchMove);
  window.removeEventListener("touchend", onTouchEnd);
  window.removeEventListener("touchcancel", onTouchEnd);
  window.removeEventListener("keydown", onKey);
  cancelAnimationFrame(springFrame);
  clearTimeout(quietTimer);
  window.removeEventListener("scroll", onScroll);
  window.removeEventListener("resize", onResize);
  stageTimers.forEach(clearTimeout);
  cancelAnimationFrame(raf);
  cancelAnimationFrame(motionFrame);
});
</script>

<template>
  <StoryMap
    :scene="scene"
    :preload="storyPreload(city)"
    :clip="clip"
    :navy="navy"
    :glow="glow"
    :time="time"
    :warm="warmScenes"
    clouds
    @shown="onMapShown"
    @theme="mapOnScreen = $event"
  />
  <!-- The way down: two lines, over the map and under the page,
       which slides up over all of it. -->
  <div v-if="!still" class="pointer-events-none fixed inset-0 z-[15] overflow-hidden" aria-hidden="true">
    <div class="beat-shade absolute inset-0" :class="overDay && 'over-day'" :style="{ opacity: shade }" />
    <p
      v-for="(b, n) in beats"
      :key="n"
      class="beat display absolute inset-x-0 top-1/2 mx-auto max-w-[18ch] px-6 text-center text-night-ink"
      :class="[lineOn[n] && 'beat-on', overDay && 'over-day']"
    >
      <template v-for="(word, w) in words(b.text)" :key="w">
        <span class="whitespace-nowrap"><span v-for="l in word" :key="l.i" class="ch" :style="{ '--i': l.i }">{{ l.ch }}</span></span>{{ " " }}
      </template>
    </p>
  </div>
  <!-- For screen readers, the words the way down spells out. -->
  <h2 class="sr-only">The entire planet, mapped by locals.</h2>

  <PageRail v-if="!still" :sections="railSections" :night="navOverNight" :go="railGo" />
  <div ref="track" class="relative z-20 h-[580vh]">
    <div class="sticky top-0 h-[100dvh] overflow-hidden">
      <div v-if="!still" class="h-full will-change-transform" :style="heroStyle">
        <SiteHero :release="release" />
      </div>
    </div>
  </div>
  <!-- The chapters, over the hero's screen (so their panels take the pointer)
       and under the page, which comes up over everything. -->
  <ChapterStage v-if="!still" :states="stageStates" :dir="stageDir" :armed="armed" :live-data="delivered" />
</template>

<style>
/* `?still`: nothing on the page but the map. */
html.still body * {
  visibility: hidden;
}
html.still .story-map,
html.still .story-map * {
  visibility: visible;
}
</style>

<style scoped>
.beat {
  font-variation-settings: "EXPO" -12;
  font-size: clamp(2rem, 5vw, 4.25rem);
  line-height: 1.05;
  letter-spacing: -0.01em;
  transform: translateY(-50%);
}
/* Each letter in turn: out of a blur, settling from a little large. */
.ch {
  display: inline-block;
  opacity: 0;
  filter: blur(10px);
  transform: scale(1.35);
  transition:
    opacity 0.35s ease calc(var(--i) * 18ms),
    filter 0.45s ease calc(var(--i) * 18ms),
    transform 0.6s cubic-bezier(0.2, 0.7, 0.2, 1) calc(var(--i) * 18ms);
}
.beat-on .ch {
  opacity: 1;
  filter: blur(0);
  transform: none;
  transition:
    opacity 0.45s ease calc(var(--i) * 22ms),
    filter 0.6s ease calc(var(--i) * 22ms),
    transform 0.8s cubic-bezier(0.2, 0.7, 0.2, 1) calc(var(--i) * 22ms);
}
@media (prefers-reduced-motion: reduce) {
  .ch {
    filter: none;
    transform: none;
  }
}
/* Enough dark behind the words to read them over a lit city, and no more:
   a soft pool in the middle, nothing at the edges. */
.beat-shade {
  background: radial-gradient(55% 40% at 50% 50%, rgba(4, 9, 18, 0.5), transparent 75%);
  transition: opacity 0.6s ease;
}
/* Over the day basemap (a light page, past the globe): the line in the
   page's ink, on a soft glow of paper. Over the night map, as ever. */
.beat.over-day {
  color: var(--base-dark);
}
.beat-shade.over-day {
  background: radial-gradient(55% 40% at 50% 50%, color-mix(in srgb, var(--parchment) 78%, transparent), transparent 75%);
}
</style>
