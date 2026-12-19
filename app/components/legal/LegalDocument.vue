<script setup lang="ts">
import { parseLegalMarkdown } from "~/lib/legal/legal-markdown";

const props = defineProps<{ source: string }>();

const blocks = computed(() => parseLegalMarkdown(props.source));
const HEADING_CLASS = {
  1: "display text-[2.5rem] text-base-dark sm:text-5xl",
  2: "mt-8 text-xl font-semibold text-base-dark",
  3: "mt-4 text-base font-semibold text-base-dark",
} as const;
</script>

<template>
  <article class="flex flex-col gap-4 text-[15px] leading-relaxed text-ink-soft">
    <template v-for="(block, index) in blocks" :key="index">
      <component :is="`h${block.level}`" v-if="block.type === 'heading'" :id="block.id" :class="HEADING_CLASS[block.level]">
        <LegalInline :content="block.content" />
      </component>
      <p v-else-if="block.type === 'paragraph'"><LegalInline :content="block.content" /></p>
      <ul v-else-if="block.type === 'list'" class="flex list-disc flex-col gap-1.5 pl-5 marker:text-base-light">
        <li v-for="(item, i) in block.items" :key="i"><LegalInline :content="item" /></li>
      </ul>
      <div v-else class="overflow-x-auto rounded-lg border border-rule">
        <table class="w-full text-body">
          <thead class="bg-paper-aged text-left text-base-dark">
            <tr>
              <th v-for="(cell, i) in block.head" :key="i" class="px-3 py-2 font-medium"><LegalInline :content="cell" /></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, r) in block.rows" :key="r" class="border-t border-rule align-top">
              <td v-for="(cell, i) in row" :key="i" class="px-3 py-2"><LegalInline :content="cell" /></td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </article>
</template>
