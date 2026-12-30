<script setup lang="ts">
/**
 * One of the app's own components, live, in a frame.
 *
 * Rendered by the app (`/embed.html?view=component`, parchment repo
 * web/src/embed/components.ts) from fixture data, so it is the real UI and
 * changes when the app's does. It is interactive — sliders, pickers, a
 * departure board — and signed out, with nothing it can save.
 *
 * `color-scheme` on the frame matches the theme it asks for. When an iframe's
 * scheme differs from its document's, the browser paints the frame an opaque
 * canvas colour to keep text legible — a grey slab behind every dark
 * component, instead of the page showing through.
 *
 * The frame sizes itself to the height the component reports; until it does
 * (or if the embed is not reachable at all) it holds a modest minimum and
 * stays invisible rather than showing an empty box or an error page.
 *
 * A component about a trip plans it in the reader's city (`near`) and says
 * what it planned and what the reader points at in it: handed to the page's
 * live map for its `chapter` (useMapChapters), and the plan emitted.
 */
import { EMBED_CHANNEL, type EmbedEvent, type EmbedLivePlans } from "~/lib/embed-protocol";
import type { ChapterId, PlacesEvent, PlanEvent } from "~/composables/useMapChapters";

const props = withDefaults(
  /** `auto` follows the page's theme; a fixed theme is for frames that are
      dark (or light) whatever the page is, like a night scene. */
  defineProps<{
    name: string;
    theme?: "light" | "dark" | "auto";
    label: string;
    /** A CSS height to cap the component at; past it, it scrolls in place. */
    maxHeight?: string;
    /** The reader's city, `lat,lng,Name`, for a component that plans a trip there. */
    near?: string;
    /** The map chapter this component's trips are drawn in. */
    chapter?: ChapterId;
    /** The story city's plans, handed to a component that shows them (`live-data`). */
    liveData?: EmbedLivePlans | null;
    /**
     * Room (px) for the component's own shadows past its edges. The frame
     * grows by this on every side and is pulled back out by as much, so the
     * component sits where it would and its shadows aren't cut at the frame.
     */
    bleed?: number;
  }>(),
  { theme: "auto", bleed: 0 },
);
const emit = defineEmits<{ plan: [event: PlanEvent]; places: [event: PlacesEvent] }>();
const chapters = useMapChapters();

const { isDark } = useSiteTheme();
const theme = computed(() => (props.theme === "auto" ? (isDark.value ? "dark" : "light") : props.theme));

const { public: config } = useRuntimeConfig();
const embedUrl = (config.embedUrl as string) || "";
const origin = embedUrl ? new URL(embedUrl).origin : "";

const src = computed(() => {
  if (!embedUrl) return "";
  const u = new URL(embedUrl);
  u.searchParams.set("view", "component");
  u.searchParams.set("name", props.name);
  u.searchParams.set("theme", theme.value);
  if (props.near) u.searchParams.set("near", props.near);
  if (props.bleed) u.searchParams.set("bleed", String(props.bleed));
  return u.toString();
});

const frame = ref<HTMLIFrameElement | null>(null);
const height = ref(0);
/** Whether the frame has had its first size: later ones animate. */
const sized = ref(false);
const ready = ref(false);

function onMessage(e: MessageEvent) {
  if (e.origin !== origin || e.source !== frame.value?.contentWindow) return;
  if (e.data?.channel !== EMBED_CHANNEL) return;
  const event = e.data as EmbedEvent;
  if (event.type === "ready") {
    ready.value = true;
    tellLiveData();
  }
  if (event.type === "size") {
    if (height.value) sized.value = true;
    height.value = event.height;
  }
  if (event.type === "plan") {
    if (props.chapter) {
      chapters[props.chapter].focus.value = null;
      chapters[props.chapter].plan.value = event;
    }
    emit("plan", event);
  }
  if (event.type === "trip-focus" && props.chapter) chapters[props.chapter].focus.value = event;
  if (event.type === "places") {
    if (props.chapter) chapters[props.chapter].places.value = event;
    emit("places", event);
  }
  if (event.type === "place-focus" && props.chapter) chapters[props.chapter].placeFocus.value = event.id;
  // A wheel over the frame, handed back: scroll the component's own box while
  // it has further to go that way, then the page, as if the frame weren't there.
  if (event.type === "wheel") {
    const left = takeWheel(event.deltaY);
    if (!left) return;
    // To the page as a wheel of its own first, so a page that steps its
    // scroll (the story's stops) steps it; only if nothing takes it, scroll.
    const wheel = new WheelEvent("wheel", { deltaY: left, deltaMode: 0, cancelable: true });
    window.dispatchEvent(wheel);
    if (!wheel.defaultPrevented) window.scrollBy({ top: left, left: 0, behavior: "instant" });
  }
}

/** The story city's plans, to the frame once it is ready, and again if they change. */
function tellLiveData() {
  if (!props.liveData || !ready.value) return;
  const message = JSON.parse(JSON.stringify({ type: "live-data", plans: props.liveData, channel: EMBED_CHANNEL }));
  frame.value?.contentWindow?.postMessage(message, origin);
}
watch(() => props.liveData, tellLiveData);

const box = ref<HTMLElement | null>(null);
/** Scrolled to the end: the fade at the foot comes off, the last row is all there is. */
const atEnd = ref(false);
function onBoxScroll() {
  const el = box.value;
  if (el) atEnd.value = el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
}
/** Scroll the capped box by `dy`; returns what it couldn't take. */
function takeWheel(dy: number) {
  const el = box.value;
  if (!el || !props.maxHeight) return dy;
  const room = dy > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop : -el.scrollTop;
  const take = dy > 0 ? Math.min(dy, room) : Math.max(dy, room);
  el.scrollTop += take;
  onBoxScroll();
  return dy - take;
}

/**
 * The frame only exists once this is listening. Server-rendered, it would
 * start loading with the page and could report its size before hydration
 * attached the listener — a message nobody hears, and a frame stuck at zero
 * height for good.
 */
const listening = ref(false);
const delayed = ref(false);
let timeout: ReturnType<typeof setTimeout>;

onMounted(() => {
  window.addEventListener("message", onMessage);
  listening.value = true;
  timeout = setTimeout(() => { delayed.value = true; }, src.value ? 6000 : 0);
});
onBeforeUnmount(() => {
  clearTimeout(timeout);
  window.removeEventListener("message", onMessage);
});
</script>

<template>
  <div
    ref="box"
    class="app-component"
    :class="maxHeight && ['capped', atEnd && 'at-end']"
    :style="{ ...(maxHeight ? { maxHeight } : {}), ...(bleed ? { '--bleed': `${bleed}px` } : {}) }"
    @scroll="onBoxScroll"
  >
  <LazyChapterFallback
    v-if="delayed && !ready && liveData && chapter"
    :chapter="chapter" :data="liveData"
    @plan="emit('plan', $event)" @places="emit('places', $event)"
  />
  <iframe
    v-if="src && listening"
    ref="frame"
    :src="src"
    :title="label"
    loading="lazy"
    class="block border-0 bg-transparent transition-opacity duration-300"
    :class="ready ? 'opacity-100' : 'opacity-0'"
    :style="{
      height: `${height || 0}px`,
      width: bleed ? `calc(100% + ${2 * bleed}px)` : '100%',
      margin: bleed && ready ? `-${bleed}px` : undefined,
      colorScheme: theme,
      // The first size lands at once; later changes (a list loading, a
      // dropdown opening) ease, so whatever sits round the frame does not jump.
      transition: sized ? 'height 220ms cubic-bezier(0.2, 0.7, 0.2, 1), opacity 300ms ease' : undefined,
    }"
  />
  </div>
</template>

<style scoped>
.capped {
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, currentColor 25%, transparent) transparent;
  /* The list runs out under a soft edge rather than a hard cut. */
  mask-image: linear-gradient(to bottom, black calc(100% - 2.5rem), transparent);
}
.capped.at-end {
  mask-image: none;
}
</style>
