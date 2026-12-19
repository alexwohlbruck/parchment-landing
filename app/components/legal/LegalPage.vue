<script setup lang="ts">
import documents from "#build/legal-documents.mjs";
import type { LegalDoc } from "~/lib/legal/legal-source";

const props = defineProps<{ doc: LegalDoc; title: string; description: string }>();

useState("nav-over-night").value = false;

useSeoMeta({
  title: `${props.title} · Parchment`,
  description: props.description,
  ogTitle: `${props.title} · Parchment`,
  ogDescription: props.description,
});
</script>

<template>
  <div class="flex min-h-screen flex-col bg-parchment">
    <SiteNav />
    <main id="top" class="mx-auto w-full max-w-2xl flex-1 px-6 pb-20 pt-32">
      <LegalDocument :source="documents[props.doc]" />
    </main>
    <SiteFooter />
  </div>
</template>
