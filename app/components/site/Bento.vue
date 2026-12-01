<script setup lang="ts">
/**
 * The features people expect from a good map, as a bento in the manner of
 * Apple's product pages: flat tiles, the headline and a line at the top, and
 * the picture below running off the tile's edges: a render of the engine,
 * or the app's own component rising out of one. Paper or night only: the
 * colour is in the renders and the components.
 *
 * Every claim is in the app's CHANGELOG.
 */
interface Tile {
  title: string;
  body: string;
  /** Where it sits at lg: first column, columns (of twelve), first row, rows (of 7.5rem). */
  at: [number, number, number, number];
  /** `dark` is night in both themes; `auto` is paper by day, night in the dark variant. */
  tone: "auto" | "dark";
  image?: { src: string; alt: string; dark?: string; /** object-position, where the crop keeps the subject */ focus?: string; /** Attribution the image's licence asks for, set small in its corner, linked to the original. */ credit?: { text: string; href: string } };
  /** An app component over the image, rising from it and cut off by the tile's foot. */
  component?: { name: string; label: string; surface?: "sheet" | "none"; width?: string };
  /** An app component over the foot of the picture, the map running on under it: the list that goes with the map. */
  below?: { name: string; label: string };
  /** A link under the body, to where the feature lives. */
  link?: { href: string; label: string };
  /** A designed piece of the page instead of a render: the privacy card. */
  custom?: "privacy";
}

/*
 * lg: placed by hand on twelve columns of short rows, so tiles interlock
 * rather than line up. Sized by how much the feature matters and what its
 * picture needs: a whole city wants width, a component wants height, a
 * facade wants a portrait, a route wants a strip.
 *   TR  TR  TR  TR  TR  TR  TR  TBT TBT TBT TBT TBT
 *   TR  ×5 rows                 TBT ×3 rows
 *   TR                          OFF OFF OFF OFF OFF  ×2
 *   ASK ASK ASK ASK SV  SV  SV  SV  TL  TL  TL  TL
 *   ASK ×5          SV ×3           TL ×5
 *   ASK             RT  RT  RT  RT  TL               RT ×2
 *   LO  LO  LO  COL COL COL PRV PRV PRV 3D  3D  3D
 *   LO ×4       COL ×4      PRV ×5      3D ×5
 *   IND IND IND IND IND IND PRV         3D
 *   IND ×3                  CAN CAN CAN CAN CAN CAN  ×2
 */
const tiles: Tile[] = [
  {
    title: "Beautiful transit maps",
    at: [1, 7, 1, 5],
    body: "Explore your city's public transportation network with our stunning, live-service transit diagrams.",
    tone: "auto",
    image: { src: "/bento/chicago-transit-day.webp", dark: "/bento/chicago-transit-day-dark.webp", alt: "Downtown Chicago with the transit layer on: the elevated Loop and the Red, Blue, Green, Brown and Pink lines in their colors" },
  },
  {
    title: "Turn-by-turn navigation",
    at: [8, 5, 1, 3],
    body: "Intuitive, natural-sounding voice guidance gets you there without having to look at your phone.",
    tone: "auto",
    image: { src: "/bento/la-street-day.webp", dark: "/bento/la-street-night.webp", alt: "Downtown Los Angeles in 3D, looking up Figueroa Street toward the towers of Bunker Hill" },
    component: { name: "maneuver", label: "A turn-by-turn instruction: in 0.2 miles, turn right onto Sunset Boulevard, with the right-turn lane lit", surface: "none", width: "22rem" },
  },
  {
    title: "Offline maps",
    at: [8, 5, 4, 2],
    body: "Download your city or next trip to search and navigate offline.",
    tone: "auto",
    image: { src: "/bento/yosemite-terrain.webp", dark: "/bento/yosemite-terrain-dark.webp", alt: "Yosemite Valley in 3D terrain, El Capitan and Half Dome" },
  },
  {
    title: "Ask",
    at: [1, 4, 6, 5],
    body: "Easily plan a road trip, a night out, or a bike ride around the city with our built-in agent",
    tone: "auto",
    image: { src: "/renders/austin-day.webp", dark: "/renders/austin-day-dark.webp", alt: "Downtown Austin in 3D, Lady Bird Lake curving past Auditorium Shores below the towers" },
    component: { name: "ask", label: "Ask answering “quiet cafe with outdoor seating open now” in Austin with two cafes and why each fits", width: "26rem" },
  },
  {
    title: "3D landmarks",
    at: [10, 3, 11, 5],
    body: "We’ve built an extensive library of 3D models depicting notable buildings, landmarks, bridges, and more from around the world.",
    link: { href: "https://landmarks.barrelman.dev/", label: "See all landmarks" },
    tone: "auto",
    image: { src: "/bento/landmark-day.webp", dark: "/bento/landmark-night.webp",  alt: "The Golden Gate Bridge in 3D, from Fort Point toward the Marin Headlands" },
  },
  {
    title: "Routes",
    at: [5, 4, 9, 2],
    body: "Plan out runs, bike rides and road trips with our dedicated route planner.",
    tone: "auto",
    image: { src: "/bento/route-chain-of-lakes.webp", dark: "/bento/route-chain-of-lakes-dark.webp", alt: "A saved bike route in Minneapolis drawn in blue: a 10-mile loop on the lakeside trails around Lake of the Isles, Bde Maka Ska and Lake Harriet, starting at Bde Maka Ska" },
  },
  {
    title: "Timeline",
    at: [9, 4, 6, 5],
    body: "Connect your Dawarich account to get insights from your location history directly in Parchment.",
    link: { href: "https://dawarich.app/", label: "Visit Dawarich" },
    tone: "auto",
    image: { src: "/bento/philly-day.webp", dark: "/bento/philly-day-dark.webp", alt: "Center City Philadelphia in 3D, Washington Square and the streets around Independence Hall" },
    component: { name: "timeline", label: "A day in the timeline in Philadelphia: four places and 4.1 miles, from Rittenhouse Square by bike to the Museum of Art, by train to Reading Terminal Market, and on foot to Independence Hall", width: "24rem" },
  },
  {
    title: "Lookout",
    at: [1, 3, 11, 4],
    body: "Keep track of friends, family, vehicles, and anything else with a location tracker.",
    tone: "auto",
    below: { name: "lookout-friends", label: "A friend, Abed Nadir, sharing his location a minute ago, and a tracker on Alex's bike, last seen fifteen minutes ago" },
    image: { src: "/bento/lookout-seattle.webp", dark: "/bento/lookout-seattle-dark.webp", alt: "Downtown Seattle in 3D along the waterfront, with three friends on the map by their initials (at Pike Place Market, the Seattle Art Museum and Pioneer Square) and a car tracker parked on First Avenue" },
  },
  {
    title: "Collections",
    at: [4, 3, 11, 4],
    body: "Curate your favorite spots in the city into customizable lists. Securely encrypted by default, or sharable with friends or the public.",
    tone: "auto",
    below: { name: "collections", label: "Three collections in the library: Coffee worth the walk, encrypted on this account; Saturday in the Village, shared by Maya; and Pizza, ranked, public by link" },
    image: { src: "/bento/collection-village.webp", dark: "/bento/collection-village-dark.webp", alt: "A collection called Coffee worth the walk, open on the map of the West Village and Greenwich Village in New York: Blackstone Coffee Roaster, Hungry Ghost Coffee, Partners Coffee, Joe Coffee Company and Stumptown, each a labelled coffee marker" },
  },
  {
    title: "End-to-end encryption",
    at: [7, 3, 11, 5],
    body: "All your personal data is secured with modern encryption standards, so nobody can see your data except you and the people you share it with.",
    tone: "auto",
    custom: "privacy",
  },
  {
    title: "Street view",
    at: [5, 4, 6, 3],
    body: "View street-level imagery sourced from Mapillary",
    link: { href: "https://www.mapillary.com/", label: "Visit Mapillary" },
    tone: "auto",
    image: { src: "/bento/streetview-beacon-hill.webp", alt: "Street-level photo of a Beacon Hill street in Boston: brick row houses with black shutters, gas lamps on a brick sidewalk, and bare winter trees", credit: { text: "Photo by burkco297 on Mapillary, CC BY-SA 4.0", href: "https://www.mapillary.com/app/?pKey=137147301763932" } },
  },
  {
    title: "Indoor maps",
    at: [1, 6, 15, 3],
    body: "See detailed floor plans for malls, airports, train stations, and more.",
    tone: "auto",
    image: { src: "/bento/indoor-denver.webp", dark: "/bento/indoor-denver-dark.webp", alt: "The indoor map of Denver Union Station's Great Hall in 3D: the Amtrak ticket office, Terminal Bar, Tattered Cover Book Store and the hall's cafes and shops, floor by floor" },
  },
  {
    title: "Canvases",
    at: [7, 6, 16, 2],
    body: "Draw, annotate, or bookmark anything from the map in a personal canvas to share or keep as a map layer.",
    tone: "auto",
    image: { src: "/bento/canvas-dc.webp", dark: "/bento/canvas-dc-dark.webp", alt: "A canvas drawn over central Washington, DC: a walking route along the National Mall from the Lincoln Memorial past the Washington Monument to the U.S. Capitol, the Mall shaded in green with the note Picnic on the Mall, 1 pm, and pins on the three landmarks" },
  },
];

/** Spans, written out so Tailwind sees every class. sm is two columns: anything wider than one column at lg takes both. */
/** Below lg the grid is one or two columns of 10rem rows: wide tiles take both, and a tile is as tall as its place in the mosaic asks, within reason. */
const ROW_SPANS = { 2: "row-span-2", 3: "row-span-3", 4: "row-span-4" } as const;
const span = (t: Tile) =>
  [t.at[1] >= 5 && "sm:col-span-2", ROW_SPANS[Math.min(4, Math.max(2, t.at[3])) as 2 | 3 | 4]].filter(Boolean).join(" ");
/** At lg, the tile's place in the mosaic. */
const place = (t: Tile) => ({
  "--c": `${t.at[0]} / span ${t.at[1]}`,
  "--r": `${t.at[2]} / span ${t.at[3]}`,
  // Tiles side by side come in left to right, a beat apart.
  "--d": `${(t.at[0] - 1) * 45}ms`,
});

/**
 * Each tile comes in once, as it scrolls into view: its words rise, its
 * picture settles from a little close, and an app component rises out of
 * the picture after it.
 */
const seen = ref(new Set<string>());
let watcher: IntersectionObserver | undefined;
onMounted(() => {
  watcher = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const title = (e.target as HTMLElement).dataset.tile!;
        seen.value = new Set(seen.value).add(title);
        watcher?.unobserve(e.target);
      }
    },
    { threshold: 0.25, rootMargin: "0px 0px -8% 0px" },
  );
  document.querySelectorAll<HTMLElement>("#features [data-tile]").forEach((el) => watcher!.observe(el));
});
onBeforeUnmount(() => watcher?.disconnect());
/** Headline size by tile size: the big tiles speak up, the small ones don't shout. */
const titleSize = (t: Tile) =>
  t.at[1] * t.at[3] >= 30 ? "text-[1.75rem] sm:text-[2.25rem]" : t.at[3] >= 3 ? "text-[1.6rem]" : "text-[1.35rem]";
</script>

<template>
  <section id="features" class="bg-parchment pb-3 pt-20 sm:pt-28">
    <div class="shell">
      <Heading title="Everything you need and more" center>
        Parchment includes first-class support for everything you expect from a navigation app, powered entirely by open, crowdsourced data.
      </Heading>
    </div>

    <div class="mx-auto mt-14 max-w-[86rem] px-3 sm:px-4">
      <div class="bento grid grid-flow-dense grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
        <article
          v-for="t in tiles"
          :key="t.title"
          class="tile flex flex-col overflow-hidden"
          :data-tile="t.title"
          :style="place(t)"
          :class="[span(t), t.tone === 'dark' ? 'tile-dark' : 'tile-auto', seen.has(t.title) && 'in']"
        >
          <!-- Words first, at the top, as Apple sets them; the picture below. -->
          <div
            class="enter relative z-10 px-6 pt-6 sm:px-7 sm:pt-7"
          >
            <h3
              class="display leading-[1.08] tracking-[-0.01em]"
              :class="[titleSize(t), t.tone === 'dark' ? 'text-night-ink' : 'text-base-dark']"
            >
              {{ t.title }}
            </h3>
            <p class="mt-1.5 max-w-[40ch] leading-snug" :class="['text-[0.875rem]', t.tone === 'dark' ? 'text-fog' : 'text-ink-soft']">{{ t.body }}</p>
            <a
              v-if="t.link"
              :href="t.link.href"
              target="_blank"
              rel="noopener"
              class="mt-2 inline-flex items-center gap-1 text-[0.875rem] font-medium underline-offset-4 hover:underline"
              :class="t.tone === 'dark' ? 'text-night-ink' : 'text-base-dark'"
            >{{ t.link.label }} <span aria-hidden="true">→</span></a>
          </div>
          <!-- The picture: the render runs off the tile's foot and sides; a
               component rises out of it, cut off by the edge. -->
          <div class="media relative mt-4 min-h-0 flex-1">
            <PrivacyCard v-if="t.custom === 'privacy'" />
            <template v-else>
              <img v-if="t.image" :src="t.image.src" :alt="t.image.alt" loading="lazy" class="enter-img absolute inset-0 h-full w-full object-cover" :class="t.image.dark && 'dark:hidden'" :style="{ objectPosition: t.image.focus }" />
              <img v-if="t.image?.dark" :src="t.image.dark" alt="" loading="lazy" class="enter-img absolute inset-0 hidden h-full w-full object-cover dark:block" :style="{ objectPosition: t.image.focus }" />
              <div class="fade absolute inset-x-0 top-0 h-20" aria-hidden="true" />
              <a v-if="t.image?.credit" :href="t.image.credit.href" target="_blank" rel="noopener" class="credit absolute bottom-2 right-3 z-10 text-[10px] text-white/85 hover:text-white hover:underline">{{ t.image.credit.text }}</a>
              <div v-if="t.below" class="enter enter-ui absolute inset-x-0 bottom-0 px-3 pb-3">
                <AppComponent :name="t.below.name" :theme="t.tone" :label="t.below.label" />
              </div>
              <div v-if="t.component" class="enter enter-ui absolute inset-x-0 top-2 flex justify-center px-5 sm:px-7">
                <div
                  class="w-full"
                  :class="t.component.surface !== 'none' && (t.tone === 'dark' ? 'sheet sheet-dark' : 'sheet sheet-auto')"
                  :style="{ maxWidth: t.component.width }"
                >
                  <div :class="t.component.surface !== 'none' && 'p-2'">
                    <AppComponent :name="t.component.name" :theme="t.tone" :label="t.component.label" />
                  </div>
                </div>
              </div>
            </template>
          </div>
        </article>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* Fixed rows: a 2×2 is two of them and a gap, so the grid packs like a wall. */
.bento {
  grid-auto-rows: 10rem;
}
@media (min-width: 1024px) {
  .bento {
    grid-auto-rows: 7.5rem;
  }
  .tile {
    grid-column: var(--c);
    grid-row: var(--r);
  }
}
/* ---- Coming in ------------------------------------------------------------ */
.enter {
  opacity: 0;
  transform: translateY(14px);
  transition:
    opacity 0.7s ease calc(var(--d) + var(--o, 0ms)),
    transform 0.9s cubic-bezier(0.2, 0.7, 0.2, 1) calc(var(--d) + var(--o, 0ms));
}
/* A component rises further, after its picture has settled. */
.enter-ui {
  transform: translateY(32px);
  --o: 260ms;
}
.enter-img {
  opacity: 0;
  transform: scale(1.06);
  transition:
    opacity 0.9s ease var(--d),
    transform 1.6s cubic-bezier(0.2, 0.7, 0.2, 1) var(--d);
}
.in .enter,
.in .enter-img {
  opacity: 1;
  transform: none;
}
@media (prefers-reduced-motion: reduce) {
  .enter,
  .enter-img {
    opacity: 1;
    transform: none;
    transition: none;
  }
}
.credit {
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);
}
/* Flat, borderless, generously rounded: the picture does the work. */
.tile {
  border-radius: 28px;
}
.tile-auto {
  background: var(--paper-aged);
}
.tile-dark {
  background: var(--space);
}
/* The render rises out of the tile's ground under the words. */
.tile-auto .fade {
  background: linear-gradient(to bottom, var(--paper-aged), transparent);
}
.tile-dark .fade {
  background: linear-gradient(to bottom, var(--space), transparent);
}
.sheet {
  overflow: hidden;
  border-radius: 18px;
  box-shadow: 0 24px 48px -18px rgba(0, 0, 0, 0.35);
}
.sheet-auto {
  background: rgba(255, 255, 255, 0.97);
  outline: 1px solid rgba(0, 0, 0, 0.05);
  outline-offset: -1px;
}
.sheet-dark {
  background: rgba(23, 24, 27, 0.94);
  outline: 1px solid rgba(255, 255, 255, 0.08);
  outline-offset: -1px;
}
/* The app's sheet turns near-black with the page. */
:root.dark .sheet-auto {
  background: rgba(23, 24, 27, 0.94);
  outline-color: rgba(255, 255, 255, 0.08);
}
</style>
