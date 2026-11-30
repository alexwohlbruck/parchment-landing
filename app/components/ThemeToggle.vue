<script setup lang="ts">
/** Light paper or the night variant. Both icons mounted and cross-faded. */
import { Moon, Sun } from "lucide-vue-next";

const { isDark, toggle, init } = useSiteTheme();
onMounted(init);
</script>

<template>
  <button
    type="button"
    class="relative rounded-full p-1.5 text-ink-soft transition-colors hover:bg-base-dark/5 hover:text-base-dark"
    :aria-label="isDark ? 'Switch to the light theme' : 'Switch to the dark theme'"
    :aria-pressed="isDark"
    @click="toggle"
  >
    <span class="relative block size-5">
      <Sun class="absolute inset-0 size-5 transition-all duration-200" :class="isDark ? 'rotate-90 scale-50 opacity-0' : 'opacity-100'" stroke-width="1.5" />
      <Moon class="absolute inset-0 size-5 transition-all duration-200" :class="isDark ? 'opacity-100' : '-rotate-90 scale-50 opacity-0'" stroke-width="1.5" />
    </span>
  </button>
</template>
