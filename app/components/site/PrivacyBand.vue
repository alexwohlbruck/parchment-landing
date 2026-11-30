<script setup lang="ts">
/**
 * Open: three tiles, each showing the thing itself — the source, the map's
 * data, and running your own. (The privacy card lives in the bento:
 * PrivacyCard.)
 */
import { Github } from "lucide-vue-next";

const { public: config } = useRuntimeConfig();

/** The self-hosting quick start, as the repository's README and start.sh give it. */
const COMMANDS = [
  "git clone https://github.com/alexwohlbruck/parchment.git",
  "cd parchment && cp .env.example .env",
  "./start.sh prod",
];

/**
 * A real excerpt of the server, verbatim, with its line numbers: how search
 * folds the results of several lookups into one list, each place once,
 * nearest first (server/src/services/search.service.ts).
 */
const SOURCE_FILE = "server/src/services/search.service.ts";
const SOURCE: [number | null, string][] = [
  [617, "/** Nearest-first union of per-filter result lists, each a place once. */"],
  [618, "function mergeNearest(lists: Place[][], bounds: MapBounds): Place[] {"],
  [619, "  const byId = new Map<string, Place>()"],
  [620, "  for (const place of lists.flat()) {"],
  [621, "    if (!byId.has(place.id)) byId.set(place.id, place)"],
  [622, "  }"],
  [623, "  return [...byId.values()].sort("],
  [624, "    (a, b) => distanceToCenter(a, bounds) - distanceToCenter(b, bounds),"],
  [625, "  )"],
  [626, "}"],
];

/** Just enough colouring to read as code: comments, types, calls, numbers. */
function highlight(line: string) {
  if (line.trimStart().startsWith("/*")) return [{ text: line, cls: "text-white/40" }];
  const out: { text: string; cls: string }[] = [];
  const re = /('[^']*'|`[^`]*`)|\b(export|async|function|await|return|if|for|of|try|catch|const|new|false|true)\b|\b([A-Z]\w*)\b|\b([a-zA-Z_]\w*)(?=\()|\b(\d[\d_]*)\b/g;
  let last = 0;
  for (const m of line.matchAll(re)) {
    if (m.index! > last) out.push({ text: line.slice(last, m.index), cls: "" });
    const cls = m[1] ? "text-[#f5c38a]" : m[2] ? "text-[#ff7ab2]" : m[3] ? "text-[#7fdbca]" : m[4] ? "text-[#9fd1ff]" : "text-[#f5c38a]";
    out.push({ text: m[0], cls });
    last = m.index! + m[0].length;
  }
  out.push({ text: line.slice(last), cls: "" });
  return out;
}
</script>

<template>
  <section id="open" class="bg-parchment pb-20 sm:pb-28">
    <div class="mx-auto max-w-[86rem] px-3 sm:px-4">
      <!-- The open half. -->
      <div class="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-3">
        <a :href="config.githubUrl as string" target="_blank" rel="noopener" class="tile group lg:col-span-2">
          <div class="px-5 pt-5 sm:px-7 sm:pt-7">
            <div class="code overflow-hidden rounded-t-xl">
              <div class="flex items-center gap-2 border-b border-white/10 px-4 py-2.5">
                <Github class="size-3.5 text-white/50" stroke-width="1.75" />
                <span class="truncate font-mono text-[11px] text-white/50">{{ SOURCE_FILE }}</span>
              </div>
              <pre class="code-fade overflow-hidden px-4 py-3 font-mono text-[12px] leading-[1.75] text-white/70"><span v-for="([num, line], n) in SOURCE" :key="n" class="block whitespace-pre"><span class="mr-4 inline-block w-7 select-none text-right text-white/25">{{ num ?? "⋮" }}</span><span v-for="(t, k) in highlight(line)" :key="k" :class="t.cls">{{ t.text }}</span></span></pre>
            </div>
          </div>
          <div class="p-6 sm:p-7">
            <h3 class="text-[1.1rem] font-medium text-base-dark">100% source available</h3>
            <p class="mt-1.5 max-w-[52ch] text-body leading-relaxed text-ink-soft">
              We never track you, store or sell your personal data. All our source code is public to audit.
            </p>
            <span class="link mt-3 inline-block text-caption font-medium text-brand">View full source on GitHub</span>
          </div>
        </a>

        <a href="https://osmfoundation.org/" target="_blank" rel="noopener" class="tile group flex flex-col lg:row-span-2">
          <div class="relative min-h-64 flex-1 overflow-hidden">
            <img src="/renders/sf-embarcadero-day.webp" alt="San Francisco's Embarcadero in 3D, drawn from OpenStreetMap" loading="lazy" class="absolute inset-0 h-full w-full object-cover dark:hidden" />
            <img src="/renders/sf-embarcadero-day-dark.webp" alt="" loading="lazy" class="absolute inset-0 hidden h-full w-full object-cover dark:block" />
          </div>
          <div class="p-6 sm:p-7">
            <h3 class="text-[1.1rem] font-medium text-base-dark">Built on OpenStreetMap</h3>
            <p class="mt-1.5 text-body leading-relaxed text-ink-soft">
              The world's largest database of geospatial data, meticulously mapped by people like you.
            </p>
            <span class="link mt-3 inline-block text-caption font-medium text-brand">OpenStreetMap Foundation</span>
          </div>
        </a>

        <a :href="config.docsUrl as string" target="_blank" rel="noopener" class="tile group grid grid-cols-[minmax(0,1fr)] lg:col-span-2 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div class="flex items-center p-5 sm:p-7">
            <div class="code w-full overflow-hidden rounded-xl">
              <pre class="overflow-hidden px-4 py-4 font-mono text-[12px] leading-[1.9] text-white/85"><span v-for="c in COMMANDS" :key="c" class="block truncate"><span class="text-[#9fd1ff]">$</span> {{ c }}</span></pre>
            </div>
          </div>
          <div class="flex flex-col justify-center p-6 sm:p-7 lg:pl-2">
            <h3 class="text-[1.1rem] font-medium text-base-dark">Host it yourself</h3>
            <p class="mt-1.5 text-body leading-relaxed text-ink-soft">
              Three commands, every feature included. Friends on other servers can still share with you.
            </p>
            <span class="link mt-3 inline-block text-caption font-medium text-brand">Read the self-hosting guide</span>
          </div>
        </a>
      </div>
    </div>
  </section>
</template>

<style scoped>
.tile {
  overflow: hidden;
  border-radius: 28px;
  background: var(--paper-aged);
}
.tile:focus-visible {
  outline: 2px solid var(--brand);
}
.code {
  background: #1d1914;
}
/* Long lines run off the edge of the editor, as they would in one. */
.code-fade {
  mask-image: linear-gradient(to right, black 82%, transparent);
}
.link {
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, var(--brand) 35%, transparent);
  text-underline-offset: 4px;
}
.group:hover /* Long lines run off the edge of the editor, as they would in one. */
.code-fade {
  mask-image: linear-gradient(to right, black 82%, transparent);
}
.link {
  text-decoration-color: currentColor;
}
</style>
