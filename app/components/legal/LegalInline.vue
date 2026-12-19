<script setup lang="ts">
import type { Inline } from "~/lib/legal/legal-markdown";
import { resolveLegalHref } from "~/lib/legal/legal-markdown";

defineProps<{ content: Inline[] }>();

const { public: config } = useRuntimeConfig();
const isExternal = (href: string) => /^https?:/.test(href);
</script>

<template>
  <template v-for="(part, index) in content" :key="index">
    <strong v-if="part.type === 'strong'" class="font-semibold text-base-dark">{{ part.text }}</strong>
    <code v-else-if="part.type === 'code'" class="rounded bg-paper-aged px-1 font-mono text-[0.9em]">{{ part.text }}</code>
    <a
      v-else-if="part.type === 'link'"
      :href="resolveLegalHref(part.href, config.appUrl as string)"
      class="link text-base-dark"
      :target="isExternal(part.href) ? '_blank' : undefined"
      :rel="isExternal(part.href) ? 'noopener noreferrer' : undefined"
    >{{ part.text }}</a>
    <template v-else>{{ part.text }}</template>
  </template>
</template>
