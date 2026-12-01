<script setup lang="ts">
/**
 * The ask again, for whoever read to the end, back on the hero's chart. Same
 * form as the hero's; they share their outcome, so a reader already on the
 * list sees that here too.
 */
</script>

<template>
  <section id="join" class="chart-paper section">
    <div class="shell flex flex-col items-center text-center">
      <h2 class="title max-w-2xl text-base-dark">Get on the map</h2>
      <p class="lede mt-5 max-w-lg">
        We're letting people in a few at a time. Leave your email and we'll
        send an invite.
      </p>
      <ClientOnly>
        <WaitlistForm class="mt-9" />
      </ClientOnly>
      <SocialLinks class="mt-6" />
    </div>
  </section>
</template>
