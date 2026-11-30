<script setup lang="ts">
/**
 * One feature: a headline and a line beside a <Showcase>, sides alternating
 * with `reverse`, the copy centred on it.
 */
withDefaults(defineProps<{ title: string; reverse?: boolean }>(), { reverse: false });
</script>

<template>
  <div class="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-12 lg:items-center lg:gap-x-14">
    <div class="lg:col-span-5" :class="reverse && 'lg:order-2'">
      <Heading :title="title">
        <slot />
      </Heading>
    </div>
    <!-- min-w-0: a wide component (the trip timeline) must scroll inside
         its frame, not widen the page. -->
    <div class="min-w-0 lg:col-span-7" :class="reverse && 'lg:order-1'">
      <slot name="showcase" />
    </div>
  </div>
</template>
