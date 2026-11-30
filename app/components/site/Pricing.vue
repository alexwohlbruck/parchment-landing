<script setup lang="ts">
/**
 * The plans, as the app's billing page lists them (PlanSelector.vue). Premium's
 * price lives only in Polar; until it is set here it says "Soon" rather than
 * guess. Every button goes to the waitlist: it is the only way in for now.
 */
import { Check } from "lucide-vue-next";

const PREMIUM_PRICE: string | null = null;

const plans = [
  {
    name: "Free",
    price: "$0",
    per: "",
    blurb: "Everything you need to get around.",
    features: ["Search and place details", "Directions for every way of travelling", "Map layers", "5 Ask questions a month"],
  },
  {
    name: "Basic",
    price: "$1",
    per: "/ month",
    blurb: "Save places. Share them with friends.",
    features: ["Everything in Free", "Bookmarks and collections", "Friends and live location sharing", "Map notes and custom layers", "50 Ask questions a month"],
    featured: true,
  },
  {
    name: "Premium",
    price: PREMIUM_PRICE ?? "Soon",
    per: PREMIUM_PRICE ? "/ month" : "",
    blurb: "Voice guidance, reviews in Ask, and more.",
    features: ["Everything in Basic", "Richer turn-by-turn and voice guidance", "Business ratings and reviews in Ask", "The Mapbox map engine", "MCP endpoint for AI tools", "1,000 Ask questions a month"],
  },
];
</script>

<template>
  <section id="pricing" class="section bg-paper-aged/50">
    <div class="shell">
      <Heading title="Free to use. $1 a month to save and share" center>
        Search, directions and layers are free. Basic adds bookmarks,
        collections and friends.
      </Heading>
      <div class="mx-auto mt-16 grid max-w-5xl gap-4 lg:grid-cols-3">
        <article
          v-for="p in plans"
          :key="p.name"
          class="relative flex flex-col rounded-[22px] bg-parchment p-7"
          :class="p.featured ? 'plan-featured' : 'plan'"
        >
          <p v-if="p.featured" class="absolute -top-3 left-7 rounded-full bg-brand px-2.5 py-0.5 text-micro font-medium text-white">Recommended</p>
          <h3 class="text-body font-medium text-base-dark">{{ p.name }}</h3>
          <p class="mt-4 flex items-baseline gap-1.5">
            <span class="display text-[2.75rem] leading-none text-base-dark">{{ p.price }}</span>
            <span v-if="p.per" class="text-caption text-ink-soft">{{ p.per }}</span>
          </p>
          <p class="mt-2 text-caption text-ink-soft">{{ p.blurb }}</p>
          <ul class="mt-7 flex flex-1 flex-col gap-3 border-t border-rule pt-6">
            <li v-for="f in p.features" :key="f" class="flex gap-2.5 text-caption text-base-dark/85">
              <Check class="mt-0.5 size-3.5 shrink-0 text-brand" stroke-width="2.5" />
              {{ f }}
            </li>
          </ul>
          <a href="#waitlist" class="mt-8 w-full" :class="p.featured ? 'btn-brand' : 'btn-base btn-outlined text-base-dark'">Join the waitlist</a>
        </article>
      </div>
    </div>
  </section>
</template>

<style scoped>
.plan {
  outline: 1px solid var(--rule);
  outline-offset: -1px;
  box-shadow: 0 16px 32px -24px rgba(63, 47, 30, 0.35);
}
.plan-featured {
  outline: 1.5px solid color-mix(in srgb, var(--brand) 55%, transparent);
  outline-offset: -1.5px;
  box-shadow: 0 24px 48px -24px color-mix(in srgb, var(--brand) 45%, transparent);
}
</style>
