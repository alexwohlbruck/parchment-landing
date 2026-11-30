<script setup lang="ts">
/**
 * parchment.app (PAR-202).
 *
 * The argument, in order: it is beautiful (the live map, from the hero's
 * planet down into the reader's own city); it gets you around (directions,
 * transit, cycling); it finds what you need; it has everything else you
 * expect; it is private and open; and it costs almost nothing. Each feature
 * is shown in a different US city (the map's data covers the US): Chicago,
 * Boston, Portland, San Francisco, Los Angeles, Seattle, Washington,
 * New Orleans, Yosemite.
 *
 * One live map runs the whole page (<StoryMap>, inside <MapStory>), fixed
 * behind everything: the hero's story, then the getting-around and search
 * chapters as further stops over it, in the reader's city; sections that should hide it are
 * opaque. Everything in a frame is the app's own UI (<AppComponent>).
 */
import type { LatestRelease } from "~~/server/api/release.get";

/**
 * The latest release, for the hero's pill. Fetched here, at page level, so
 * the server's result travels to the browser in the payload; awaited inside
 * the hero component it came back empty on the client. Ornamental: if
 * GitHub is unreachable the pill just isn't there.
 */
const { data: release } = await useFetch<LatestRelease | null>("/api/release", { default: () => null });
</script>

<template>
  <div>
    <main id="top">
      <SiteNav />
      <!-- The hero's story, and the chapters after it over the same map. -->
      <MapStory :release="release" />
      <!-- Opaque from here down, and above the fixed map. -->
      <div class="relative z-20 bg-parchment">
        <Bento />
        <PrivacyBand />
        <!-- Pricing is hidden until the plans are settled; the section is kept in site/Pricing.vue. -->
        <Pricing v-if="false" />
        <Closing />
      </div>
    </main>
    <SiteFooter class="relative z-20" />
  </div>
</template>

