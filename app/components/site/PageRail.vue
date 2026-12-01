<script setup lang="ts">
/**
 * The page's rail, on the right edge: a dot per section (the story's stops,
 * then the page's sections), the one in view lit, each a link to its
 * section by hash; and, along the same edge, a thin overlay scroll thumb in
 * place of the browser's bar, which only shows while the page is moving.
 *
 * The section in view is written to the address (replaceState, so it is not
 * a history entry each); a hash on arrival, or a hash link anywhere, takes
 * the page there. Where a section is on the page is the host's to say
 * (`sections`): the story's stops are scroll positions, not elements.
 */
export interface RailSection {
  id: string;
  label: string;
  /** Where the section starts, as a scroll position. */
  y: () => number;
}

const props = defineProps<{
  sections: RailSection[];
  /** Light marks, for the night sky and the night map behind them. */
  night: boolean;
  /** Go to a section; the host may step the story there rather than jump. */
  go?: (y: number, instant: boolean) => void;
}>();

const active = ref(0);
const thumb = ref({ top: 0, height: 0, shown: false });
let hideTimer: ReturnType<typeof setTimeout> | undefined;
let frame = 0;

function update() {
  frame = 0;
  const y = window.scrollY;
  const h = window.innerHeight;
  const doc = document.documentElement.scrollHeight;
  // The section in view: the last one started by a third of the way down the screen.
  let at = 0;
  props.sections.forEach((s, i) => {
    if (s.y() <= y + h * 0.34) at = i;
  });
  if (at !== active.value) {
    active.value = at;
    const id = props.sections[at]!.id;
    const hash = at === 0 ? " " : `#${id}`;
    if ((location.hash || " ") !== hash) history.replaceState(history.state, "", at === 0 ? location.pathname + location.search : hash);
  }
  const height = Math.max(32, (h / doc) * h);
  thumb.value = { top: (y / Math.max(1, doc - h)) * (h - height), height, shown: true };
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => (thumb.value = { ...thumb.value, shown: false }), 900);
}
const onScroll = () => {
  if (!frame) frame = requestAnimationFrame(update);
};

function goTo(i: number, instant = false) {
  const s = props.sections[i];
  if (!s) return;
  const y = Math.round(s.y());
  if (props.go) props.go(y, instant);
  else window.scrollTo({ top: y, behavior: instant ? "instant" : "smooth" });
}

/** A hash link anywhere on the page, or the address's own on arrival. */
function fromHash(instant: boolean) {
  const id = decodeURIComponent(location.hash.slice(1));
  const i = props.sections.findIndex((s) => s.id === id);
  if (i < 0) return false;
  goTo(i, instant);
  return true;
}
function onClick(e: MouseEvent) {
  const a = (e.target as HTMLElement).closest?.("a[href^='#']") as HTMLAnchorElement | null;
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey) return;
  const id = a.getAttribute("href")!.slice(1);
  const i = props.sections.findIndex((s) => s.id === id);
  if (i < 0) return;
  e.preventDefault();
  history.replaceState(history.state, "", `#${id}`);
  goTo(i);
}

onMounted(() => {
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  document.addEventListener("click", onClick);
  window.addEventListener("hashchange", () => fromHash(false));
  // After the first layout, so the sections know where they are.
  requestAnimationFrame(() => {
    if (!fromHash(true)) update();
    thumb.value = { ...thumb.value, shown: false };
  });
});
onBeforeUnmount(() => {
  window.removeEventListener("scroll", onScroll);
  window.removeEventListener("resize", onScroll);
  document.removeEventListener("click", onClick);
  cancelAnimationFrame(frame);
  clearTimeout(hideTimer);
});
</script>

<template>
  <nav class="rail fixed right-3 top-1/2 z-50 hidden -translate-y-1/2 flex-col items-center gap-2.5 sm:flex" :class="night && 'night'" aria-label="Sections">
    <a
      v-for="(s, i) in sections"
      :key="s.id"
      :href="`#${s.id}`"
      class="dot group relative grid size-4 place-items-center"
      :class="i === active && 'on'"
      :aria-label="s.label"
      :aria-current="i === active ? 'location' : undefined"
    >
      <span class="mark block rounded-full" />
      <span class="label pointer-events-none absolute right-6 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-medium opacity-0 transition-opacity group-hover:opacity-100">{{ s.label }}</span>
    </a>
  </nav>
  <div class="thumb pointer-events-none fixed right-[3px] top-0 z-50 w-[3px] rounded-full" :class="[thumb.shown && 'shown', night && 'night']" :style="{ height: `${thumb.height}px`, transform: `translateY(${thumb.top}px)` }" aria-hidden="true" />
</template>

<style scoped>
.rail {
  --mark: var(--base-dark);
  --mark-soft: color-mix(in srgb, var(--base-dark) 28%, transparent);
  --label-bg: color-mix(in srgb, var(--parchment) 85%, transparent);
  transition: color 0.4s ease;
}
.rail.night {
  --mark: var(--night-ink);
  --mark-soft: color-mix(in srgb, var(--night-ink) 32%, transparent);
  --label-bg: color-mix(in srgb, var(--space) 75%, transparent);
}
.mark {
  width: 6px;
  height: 6px;
  background: var(--mark-soft);
  transition:
    height 0.35s cubic-bezier(0.2, 0.7, 0.2, 1),
    background-color 0.35s ease;
}
.dot:hover .mark {
  background: var(--mark);
}
/* The section in view: a short bar, not a dot. */
.dot.on .mark {
  height: 16px;
  background: var(--mark);
}
.label {
  color: var(--mark);
  background: var(--label-bg);
  backdrop-filter: blur(8px);
}
.dot:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
  border-radius: 999px;
}
.thumb {
  background: color-mix(in srgb, var(--base-dark) 38%, transparent);
  opacity: 0;
  transition: opacity 0.4s ease;
  will-change: transform;
}
.thumb.night {
  background: color-mix(in srgb, var(--night-ink) 40%, transparent);
}
.thumb.shown {
  opacity: 1;
  transition-duration: 0.1s;
}
@media (prefers-reduced-motion: reduce) {
  .mark {
    transition: none;
  }
}
</style>
