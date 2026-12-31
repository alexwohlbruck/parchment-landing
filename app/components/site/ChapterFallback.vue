<script setup lang="ts">
/** Keep the map usable where the app's frame cannot load, including previews. */
import type { ChapterId, PlacesEvent, PlanEvent } from "~/composables/useMapChapters";
import type { EmbedLivePlans } from "~/lib/embed-protocol";
import { amenities, chapterPlaces, chapterRoutes } from "~/lib/chapter-fallback";

const props = defineProps<{ chapter: ChapterId; data: EmbedLivePlans }>();
const emit = defineEmits<{ plan: [event: PlanEvent]; places: [event: PlacesEvent] }>();
const chapter = useMapChapters()[props.chapter];
const preset = ref("amenity/drinking_water");
const routes = computed(() => props.chapter === "search" ? null : chapterRoutes(props.data, props.chapter));
const found = computed(() => props.chapter === "search" ? chapterPlaces(props.data, preset.value) : null);
watchEffect(() => {
  if (routes.value) {
    chapter.focus.value = null;
    chapter.plan.value = routes.value.event;
    emit("plan", routes.value.event);
  } else if (found.value) {
    chapter.placeFocus.value = null;
    chapter.places.value = found.value.event;
    emit("places", found.value.event);
  }
});
function focus(id: string | null) {
  if (found.value) chapter.placeFocus.value = id;
  else chapter.focus.value = id ? { type: "trip-focus", ids: [id], frame: routes.value?.event.frame } : null;
}
</script>

<template>
  <div class="fallback rounded-[20px] text-sm" @mouseleave="focus(null)" @focusout="focus(null)">
    <template v-if="routes">
      <button v-for="trip in routes.trips" :key="trip.id" type="button"
        @mouseenter="focus(trip.id)" @focus="focus(trip.id)" @click="focus(trip.id)">
        <span>{{ trip.label }}</span><span>{{ trip.minutes }} min</span>
      </button>
    </template>
    <template v-else-if="found">
      <select v-model="preset" class="w-full bg-transparent px-5 py-3" aria-label="Nearby amenities">
        <option v-for="(label, key) in amenities" :key="key" :value="key">{{ label }}</option>
      </select>
      <button v-for="row in found.rows" :key="row.place.id" type="button"
        @mouseenter="focus(row.place.id)" @focus="focus(row.place.id)" @click="focus(row.place.id)">
        <span class="truncate">{{ row.label }}</span><span class="shrink-0">{{ row.meters }} m</span>
      </button>
      <p v-if="!found.rows.length" class="px-5 py-3">No results nearby</p>
    </template>
  </div>
</template>

<style scoped>
.fallback { background: var(--sheet); color: var(--ink); overflow: hidden; }
button { display: flex; width: 100%; justify-content: space-between; gap: 1rem; padding: .8rem 1.25rem; border-top: 1px solid var(--sheet-line); }
button:hover, button:focus-visible { background: color-mix(in srgb, var(--ink) 10%, transparent); }
</style>
