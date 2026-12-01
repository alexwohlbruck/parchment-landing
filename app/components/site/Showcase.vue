<script setup lang="ts">
/**
 * A piece of the app, shown the way the app shows it: one of its own
 * components (<AppComponent>), floating over a render of the place it is
 * about, as the app's panels float over its map. Without an `image` it is
 * just the app's panel, on the page: for widgets where the place isn't the
 * point, it follows the page's theme (`tone` is ignored).
 *
 * `tone`:
 * - `dark` / `light`: fixed, for a scene that is night (or day) whatever
 *   the page's theme is.
 * - `auto`: follows the page. Light by day, and in the dark variant it
 *   switches to the night render (`imageDark`) and the dark sheet. The switch
 *   is CSS (`:root.dark`), not a prop, so the server's HTML and the browser's
 *   agree whatever the reader's theme.
 *
 * `surface` is the app's sheet behind the component: the components are
 * transparent and inherit it in the app. Components that draw their own
 * cards (navigation) take `surface="none"`.
 */
withDefaults(
  defineProps<{
    image?: string;
    /** The same place at night, for the dark variant. Only for `tone="auto"`. */
    imageDark?: string;
    alt?: string;
    tone?: "light" | "dark" | "auto";
    surface?: "sheet" | "none";
    width?: string;
    pad?: "lg" | "sm";
  }>(),
  { tone: "auto", surface: "sheet", width: "26rem", pad: "lg" },
);
</script>

<template>
  <figure v-if="!image" class="plain flex justify-center">
    <div class="w-full" :class="surface === 'sheet' && 'sheet'" :style="{ maxWidth: width }">
      <slot />
    </div>
  </figure>
  <figure
    v-else
    class="showcase relative isolate flex items-center justify-center overflow-hidden rounded-[28px]"
    :class="[`showcase-${tone}`, pad === 'lg' ? 'p-5 sm:p-10' : 'p-4 sm:p-6']"
  >
    <img
      :src="image"
      :alt="alt ?? ''"
      loading="lazy"
      class="absolute inset-0 -z-10 h-full w-full object-cover"
      :class="tone === 'auto' && imageDark && 'dark:hidden'"
    />
    <img
      v-if="tone === 'auto' && imageDark"
      :src="imageDark"
      alt=""
      loading="lazy"
      class="absolute inset-0 -z-10 hidden h-full w-full object-cover dark:block"
    />
    <div class="scrim absolute inset-0 -z-10" aria-hidden="true" />
    <div class="w-full" :class="surface === 'sheet' && 'sheet'" :style="{ maxWidth: width }">
      <slot />
    </div>
  </figure>
</template>

<style scoped>
/* On the page: the app's own panel, lit like the page's other cards. */
.plain .sheet {
  overflow: hidden;
  border-radius: 22px;
  background: hsl(36 22% 97%);
  outline: 1px solid color-mix(in srgb, var(--rule-strong) 55%, transparent);
  outline-offset: -1px;
  box-shadow:
    0 30px 60px -32px rgba(63, 47, 30, 0.38),
    0 10px 20px -12px rgba(63, 47, 30, 0.16);
}
:root.dark .plain .sheet {
  background: hsl(36 18% 5.5%);
  outline-color: rgba(255, 255, 255, 0.08);
  box-shadow: 0 30px 60px -28px rgba(0, 0, 0, 0.6);
}
.showcase {
  box-shadow:
    0 30px 60px -30px rgba(63, 47, 30, 0.35),
    0 12px 24px -12px rgba(63, 47, 30, 0.18);
}
.sheet {
  overflow: hidden;
  border-radius: 22px;
  backdrop-filter: blur(24px);
  box-shadow:
    0 24px 48px -16px rgba(0, 0, 0, 0.42),
    0 8px 16px -8px rgba(0, 0, 0, 0.28);
}

/* Day: paper frame, white sheet. */
.showcase-light,
.showcase-auto {
  background: #f8efe2;
  outline: 1px solid rgba(194, 174, 145, 0.55);
  outline-offset: -1px;
}
.showcase-light .scrim,
.showcase-auto .scrim {
  background:
    radial-gradient(ellipse at center, transparent 35%, rgba(248, 239, 226, 0.5) 100%),
    rgba(255, 249, 243, 0.14);
}
.showcase-light .sheet,
.showcase-auto .sheet {
  /* The app's own panel colour, so the component's bands match it. */
  background: hsl(36 22% 97%);
  outline: 1px solid rgba(0, 0, 0, 0.06);
  outline-offset: -1px;
}

/* Night: space frame, the app's near-black sheet. `auto` joins it in the
   page's dark variant. */
.showcase-dark,
:root.dark .showcase-auto {
  background: var(--space);
  outline: 1px solid rgba(255, 255, 255, 0.07);
  outline-offset: -1px;
}
.showcase-dark .scrim,
:root.dark .showcase-auto .scrim {
  background:
    radial-gradient(ellipse at center, transparent 30%, rgba(8, 22, 40, 0.6) 100%),
    rgba(8, 22, 40, 0.18);
}
.showcase-dark .sheet,
:root.dark .showcase-auto .sheet {
  background: hsl(36 18% 5.5%);
  outline: 1px solid rgba(255, 255, 255, 0.08);
  outline-offset: -1px;
}
</style>
