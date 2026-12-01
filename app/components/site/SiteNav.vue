<script setup lang="ts">
/**
 * The page's nav. Its own component, outside the hero: the hero's copy is
 * moved by the scroll with a transform, and a transformed ancestor would turn
 * this fixed bar into one that scrolls away with it.
 */
const { public: config } = useRuntimeConfig();

const links = [
  { href: config.releasesUrl as string, label: "Download", external: true },
  { href: config.docsUrl as string, label: "Docs", external: true },
  { href: config.barrelmanUrl as string, label: "Barrelman", external: true },
];
const cta = { href: config.appUrl as string, label: "Launch app →" };
/** Over the night hero and the globe, the nav wears the dark theme (MapStory decides when). */
const overNight = useState("nav-over-night", () => true);
</script>

<template>
  <div class="relative z-40" :class="overNight && 'dark'">
    <UiNavbar :links="links" :cta="cta">
      <template #brand>
        <a href="/" class="flex shrink-0 items-center gap-2 text-base-dark">
          <BrandMark class="size-[1.375rem]" />
          <span class="display text-lg leading-none max-[359px]:hidden">Parchment</span>
        </a>
      </template>
      <template #actions>
        <ThemeToggle />
      </template>
    </UiNavbar>
  </div>
</template>
