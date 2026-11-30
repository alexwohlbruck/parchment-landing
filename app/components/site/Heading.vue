<script setup lang="ts">
/** How every section opens: a title, and optionally a line under it. */
withDefaults(
  defineProps<{ title: string; center?: boolean; tone?: "paper" | "night" }>(),
  { center: false, tone: "paper" },
);
</script>

<template>
  <header :class="center && 'mx-auto max-w-2xl text-center'">
    <h2 class="title" :class="tone === 'night' ? 'text-night-ink' : 'text-base-dark'">{{ title }}</h2>
    <p
      v-if="$slots.default"
      class="lede mt-5"
      :class="[center ? 'mx-auto max-w-xl' : 'max-w-md', tone === 'night' && '!text-fog']"
    >
      <slot />
    </p>
  </header>
</template>
