<script setup lang="ts">
/**
 * The chapters after the hero's story, on the screen over the live map:
 * Directions, Transit, then Search. Each is the app's own component, planned or
 * searched in the story's one city (useStoryCity) from the plans the page
 * fetched for it — they wait in a loading state until those arrive, and
 * never show another city. Fixed like the hero's copy, not
 * laid out down the page: <MapStory> steps through them as stops, and says
 * which is in (`states`).
 *
 * One system for all three: one column on the left, its edge on the nav's;
 * one type scale — the chapter's headline on the display line, the lede,
 * then the app's panel; the map open on the right, where what the
 * panel found is framed. The column is pinned from the top, never centred,
 * so nothing above a panel moves when it changes height.
 *
 * Pieces come and go in order (`--i`): out with a fade up and a little blur,
 * quickly; in with a rise, the panel settling from 98%. `dir` mirrors both
 * going back up. With less motion asked for, a crossfade.
 *
 * The ground under the copy is the night itself, not a panel: a deep
 * gradient off the left of the screen, and a soft vignette round the rest.
 */
import type { ChapterId, PlanEvent } from "~/composables/useMapChapters";
import type { EmbedLivePlans } from "~/lib/embed-protocol";

/** A chapter, or `group`: the title over Directions and Transit. */
export type StageId = "group" | ChapterId;
export type StageState = "before" | "on" | "after";

const props = defineProps<{
  states: Record<StageId, StageState>;
  /** 1 going down the page, -1 going back up. */
  dir: number;
  /** How many of the components may load yet, in order (0–3). */
  armed: number;
  /** The story city's plans, for the components, once known to be for it. */
  liveData: EmbedLivePlans | null;
}>();

const { city } = useStoryCity();
/** The city, as the components take it: `lat,lng,Name`. */
const near = computed(() => `${city.value.center[1]},${city.value.center[0]},${city.value.name}`);

/** The two ends of the planned trip, for the line over the list. */
const ends = ref({ origin: "", destination: "" });
function onPlan(event: PlanEvent) {
  ends.value = { origin: event.origin, destination: event.destination };
}
const searchedNear = ref("");

const chapters = useMapChapters();
const text = { directions: ref<HTMLElement | null>(null), transit: ref<HTMLElement | null>(null), search: ref<HTMLElement | null>(null) };
const panel = { directions: ref<HTMLElement | null>(null), transit: ref<HTMLElement | null>(null), search: ref<HTMLElement | null>(null) };
/* A panel never scrolls on its own: the reader's wheel and swipe are the page's. */
onMounted(() => {
  for (const id of ["directions", "transit", "search"] as const) {
    chapters[id].text.value = text[id].value;
    chapters[id].panel.value = panel[id].value;
  }
});

const anyOn = computed(() => (["directions", "transit", "search"] as const).some((id) => props.states[id] === "on"));
</script>

<template>
  <div class="stage pointer-events-none fixed inset-0 z-20" :style="{ '--dir': dir }">
    <!-- The ground: night off the copy's side, and round the edges. -->
    <div class="ground ground-side" :class="anyOn && 'lit'" />
    <div class="ground ground-vignette" :class="anyOn && 'lit'" />

    <!-- Directions -->
    <section id="directions" class="chapter" :class="`is-${states.directions}`">
      <div class="shell column-wrap solo">
        <div class="column">
          <header :ref="(el) => (text.directions.value = el as HTMLElement)">
            <h2 class="top-line display piece" style="--i: 0">For the multimodal commuter</h2>
            <p class="lede piece" style="--i: 1">Parchment suggests the best directions for all travel modes. Walking, biking, driving, transit, or any combination that will get you where you need to go.</p>
          </header>
          <div :ref="(el) => (panel.directions.value = el as HTMLElement)" class="panel piece app-sheet" style="--i: 2">
            <p
              class="ends flex min-h-[2.75rem] items-center gap-2 border-b px-5 py-3 text-caption transition-opacity duration-300"
              :class="ends.origin ? 'opacity-100' : 'opacity-0'"
            >
              <span class="ends-from size-2 shrink-0 rounded-full border-[1.5px]" />
              <span class="truncate">{{ ends.origin }}</span>
              <span class="ends-rule h-px w-5 shrink-0" />
              <span class="size-2 shrink-0 rounded-full bg-brand" />
              <span class="ends-to truncate">{{ ends.destination }}</span>
            </p>
            <AppComponent
              v-if="armed >= 1"
              name="trip-options"
              :live-data="liveData"
              class="native"
              theme="auto"
              chapter="directions"
              :near="near"
              :label="`Directions${ends.origin ? ` from ${ends.origin} to ${ends.destination}` : ''}, grouped by kind of trip — train, bike share, driving and cycling — each with its duration, fare and when to leave`"
              @plan="onPlan"
            />
          </div>
        </div>
      </div>
    </section>

    <!-- Transit -->
    <section id="transit" class="chapter" :class="`is-${states.transit}`">
      <div class="shell column-wrap solo">
        <div class="column">
          <header :ref="(el) => (text.transit.value = el as HTMLElement)">
            <h2 class="top-line display piece" style="--i: 0">Actually helpful guidance</h2>
            <p class="lede piece" style="--i: 1">
              Parchment's insightful navigation telemetry helps you catch your
              train on time, every time.
            </p>
          </header>
          <div :ref="(el) => (panel.transit.value = el as HTMLElement)" class="panel piece bare" style="--i: 2">
            <AppComponent
              v-if="armed >= 2"
              name="hurry-meter"
              :bleed="96"
              :live-data="liveData"
              class="native"
              theme="auto"
              chapter="transit"
              :near="near"
              label="Walking to the station: a meter of the minutes to spare before the train leaves, and the next two trains"
            />
          </div>
        </div>
      </div>
    </section>

    <!-- Search: no group; its headline takes the display line. -->
    <section id="search" class="chapter" :class="`is-${states.search}`">
      <div class="shell column-wrap solo">
        <div class="column">
          <header :ref="(el) => (text.search.value = el as HTMLElement)">
            <h2 class="top-line display piece" style="--i: 0">Search for <em>anything</em></h2>
            <p class="lede piece" style="--i: 1">
              Need a bottle fill? Somewhere to sit? A cafe with WiFi? Parchment can
              help you find it.
            </p>
          </header>
          <div :ref="(el) => (panel.search.value = el as HTMLElement)" class="panel piece app-sheet" style="--i: 2">
            <AppComponent
              v-if="armed >= 3"
              name="amenities"
              :live-data="liveData"
              class="native"
              theme="auto"
              chapter="search"
              :near="near"
              :label="`Searching for drinking water${searchedNear ? ` near ${searchedNear}` : ''}, nearest first`"
              @places="searchedNear = $event.near"
            />
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
/*
 * The system. One top for the display line, one column, one scale.
 *   --top    where the display line sits: well clear of the nav
 *   --below  where a grouped chapter's headline starts, under it
 *   --col    the column: copy and panel
 */
.stage {
  --top: max(15vh, 7.5rem);
  --display: clamp(2.5rem, 3.3vw, 3.4rem);
  --below: calc(var(--top) + var(--display) * 1.05 + 2.5rem);
  --col: 28rem;
  /* Night in the dark variant: the map under it is the night basemap. */
  --ground: var(--space);
  --ink: var(--night-ink);
  --soft: var(--fog);
  --sheet: hsl(36 18% 5.5%);
  --sheet-line: hsl(36 10% 16%);
  --sheet-shade: rgba(0, 0, 0, 0.75);
  /* What a panel may take: the screen under the copy, less a margin. */
  --list-cap: calc(100svh - var(--below) - 8.25rem);
}

/* Paper by day, over the day basemap: paper ground, the page's ink, the
   app's light panel. */
:root:not(.dark) .stage {
  --ground: var(--parchment);
  --ink: var(--base-dark);
  --soft: var(--ink-soft);
  --sheet: hsl(36 22% 97%);
  --sheet-line: hsl(36 12% 86%);
  --sheet-shade: rgba(63, 47, 30, 0.35);
}

/* ---- The ground ------------------------------------------------------------ */
.ground {
  position: absolute;
  inset: 0;
  opacity: 0;
  transition: opacity 0.7s ease;
}
.ground.lit {
  opacity: 1;
}
/* Deep under the copy, soft to nothing across the middle of the screen. */
.ground-side {
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--ground) 94%, transparent) 0%,
    color-mix(in srgb, var(--ground) 88%, transparent) 30%,
    color-mix(in srgb, var(--ground) 60%, transparent) 44%,
    color-mix(in srgb, var(--ground) 22%, transparent) 58%,
    transparent 72%
  );
}
.ground-vignette {
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--ground) 55%, transparent) 0%, transparent 18%),
    radial-gradient(120% 95% at 65% 55%, transparent 55%, color-mix(in srgb, var(--ground) 60%, transparent) 100%);
}

/* ---- A chapter ------------------------------------------------------------- */
.chapter {
  position: absolute;
  inset: 0;
  visibility: hidden;
  /* Hidden only once its pieces have gone. */
  transition: visibility 0s linear 0.5s;
}
.chapter.is-on {
  visibility: visible;
  transition-delay: 0s;
}
.is-on .column {
  pointer-events: auto;
}
/* The words sit over a widget's frame: a frame bleeds past its card for the
   shadow, and that clear margin would otherwise take the text's clicks. */
.column header {
  position: relative;
  z-index: 1;
}
.column-wrap {
  display: flex;
  height: 100%;
  align-items: flex-start;
  padding-top: var(--below);
}
.column-wrap.solo {
  padding-top: var(--top);
}
.column {
  width: 100%;
  max-width: var(--col);
}

/* ---- The type scale -------------------------------------------------------- */
.display {
  font-family: var(--font-title);
  font-variation-settings: "EXPO" -12;
  font-weight: 400;
  color: var(--ink);
  text-wrap: balance;
}
.top-line {
  font-size: var(--display);
  line-height: 1.05;
}
.chapter > .shell > .top-line {
  padding-top: var(--top);
}
.headline {
  font-size: clamp(1.45rem, 1.75vw, 1.8rem);
  line-height: 1.15;
}
.lede {
  margin-top: 0.6rem;
  font-size: 1rem;
  line-height: 1.55;
  color: var(--soft);
  max-width: 26rem;
}
.solo .lede {
  margin-top: 1rem;
}
.panel {
  margin-top: 1.75rem;
}

/* ---- The app's own panel --------------------------------------------------- */
/* Its sheet, as it floats over its map: the panel colour, a hairline in the
   app's border tone, and a soft long shadow. */
.app-sheet {
  max-height: var(--list-cap);
  overflow: hidden;
  border-radius: 20px;
  background: var(--sheet);
  outline: 1px solid var(--sheet-line);
  outline-offset: -1px;
  box-shadow:
    0 1px 0 rgba(255, 255, 255, 0.04) inset,
    0 40px 80px -40px var(--sheet-shade),
    0 12px 24px -16px color-mix(in srgb, var(--sheet-shade) 55%, transparent);
}
/* The line over the trip list: from, to. */
.ends {
  border-color: var(--sheet-line);
  color: color-mix(in srgb, var(--ink) 60%, transparent);
}
.ends-from {
  border-color: color-mix(in srgb, var(--ink) 60%, transparent);
}
.ends-rule {
  background: color-mix(in srgb, var(--ink) 25%, transparent);
}
.ends-to {
  color: var(--ink);
}
.bare {
  margin-inline: -0.5rem;
}
/* The app's type, a touch larger than its own sidebar sets it: read at arm's length. */
@media (min-width: 1024px) {
  .native :deep(iframe) {
    zoom: 1.06;
    /* Zoom scales the frame's shadow room (its bleed margins) with it, so
       only the content's share of the width is divided back out. */
    width: calc(100% / 1.06 + 2 * var(--bleed, 0px)) !important;
  }
}

/* ---- Coming and going ------------------------------------------------------ */
.piece {
  opacity: 0;
  transform: translateY(calc(var(--dir) * 22px));
  filter: blur(4px);
  will-change: opacity, transform;
}
.panel.piece {
  transform: translateY(calc(var(--dir) * 22px)) scale(0.98);
}
.is-on .piece {
  opacity: 1;
  transform: none;
  filter: none;
  transition:
    opacity 0.55s ease calc(var(--i) * 110ms),
    transform 0.75s cubic-bezier(0.16, 1, 0.3, 1) calc(var(--i) * 110ms),
    filter 0.55s ease calc(var(--i) * 110ms);
}
.is-after .piece {
  opacity: 0;
  transform: translateY(calc(var(--dir) * -16px));
  filter: blur(3px);
  transition:
    opacity 0.24s ease calc(var(--i) * 50ms),
    transform 0.3s ease-in calc(var(--i) * 50ms),
    filter 0.24s ease calc(var(--i) * 50ms);
}
.is-after .panel.piece {
  transform: translateY(calc(var(--dir) * -16px)) scale(0.99);
}
@media (prefers-reduced-motion: reduce) {
  .piece,
  .panel.piece,
  .is-after .piece,
  .is-after .panel.piece {
    transform: none;
    filter: none;
  }
  .is-on .piece,
  .is-after .piece {
    transition: opacity 0.3s ease;
  }
}

/* ---- Phones: the copy up top, the panel a sheet at the foot ---------------- */
@media (max-width: 1023px) {
  .stage {
    --top: 5.25rem;
    --display: clamp(1.9rem, 8vw, 2.4rem);
    --below: calc(var(--top) + var(--display) * 2.1 + 1.25rem);
    --list-cap: 50svh;
  }
  /* Behind the copy only: deep at the top, clear by the middle, so the map
     reads between the words and the card. */
  .ground-side {
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--ground) 88%, transparent) 0%,
      color-mix(in srgb, var(--ground) 62%, transparent) 24%,
      transparent 42%
    );
  }
  .ground-vignette {
    background: none;
  }
  .headline {
    font-size: 1.3rem;
  }
  .lede {
    font-size: 0.95rem;
  }
  /* A card floating over the map's foot, inset from the edges, not a sheet
     bolted to them. */
  .panel {
    position: fixed;
    left: 0.75rem;
    right: 0.75rem;
    /* Keep the map credit link below the final route or search result. */
    bottom: calc(1.75rem + env(safe-area-inset-bottom, 0px));
    margin: 0;
    max-height: var(--list-cap);
  }
  .app-sheet {
    border-radius: 22px;
  }
  /* The hurry meter brings its own cards: no sheet behind them. */
  .bare {
    margin: 0;
    padding: 0;
    background: none;
  }
  .panel {
    overflow: hidden;
  }
}
</style>
