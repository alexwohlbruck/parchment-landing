<script setup lang="ts">
/**
 * The hero: the ask, over the real planet.
 *
 * The section has no ground of its own. Behind it is the page's one live map
 * (<StoryMap>), which in this scene is the app's night-side view of the
 * Earth with the Sun breaking over it, tinted to the page's navy. The copy
 * sits on the sky above the planet.
 */
import type { LatestRelease } from "~~/server/api/release.get";

/** The latest release, for the pill above the headline; fetched by the page. */
defineProps<{ release: LatestRelease | null }>();


const fadeUp = (delay: number) =>
  ({
    initial: { opacity: 0, y: 20 },
    enter: { opacity: 1, y: 0, transition: { duration: 0.7, delay } },
  }) as const;

</script>

<template>
  <!-- Night in either theme: the hero is the night sky, so it wears the dark theme throughout. -->
  <section id="hero" class="dark relative h-full">

    <div class="shell relative z-20 flex flex-col items-center pt-32 text-center sm:pt-36">
      <ClientOnly>
        <div v-motion="fadeUp(0)">
          <ReleasePill :release="release" />
        </div>
        <h1 v-motion="fadeUp(0.1)" class="display mt-7 max-w-4xl text-balance text-[clamp(2.2rem,5.2vw,3.9rem)] text-night-ink">
          The <span class="text-brand-night">next generation</span> of<br />
          digital maps
        </h1>
        <p v-motion="fadeUp(0.25)" class="mt-7 max-w-2xl text-lead leading-relaxed text-fog">
          Explore the world with beautiful, detailed maps crafted by the community.
        </p>
        <WaitlistForm id="waitlist" v-motion="fadeUp(0.4)" tone="night" class="mt-9 scroll-mt-40" />
        <div v-motion="fadeUp(0.55)" class="hero-socials mt-5">
          <SocialLinks />
        </div>
      </ClientOnly>
    </div>

  </section>
</template>

<style scoped>
/* The marks are brown ink for paper; on the night sky they take the fog. */
.hero-socials :deep(a) {
  color: var(--fog);
}
.hero-socials :deep(a:hover) {
  color: var(--night-ink);
}
</style>
