<script setup lang="ts">
/**
 * A private collection, Work spots, as two people see it: you, on your phone, and our
 * server. One copy at a time, switched with a quiet two-way control; between
 * them every letter scrambles through ciphertext and lands, the same names
 * on one side and sealed strings of the same length on the other. It starts on
 * the phone's copy, and seals itself to the server's once as it scrolls into
 * view.
 *
 * The ciphertext is illustrative (base64 of the right shape), not a real
 * payload. The claim is the app's own: a collection made Private has its
 * name and places encrypted on the device (web/src/lib/identity).
 */
const trip = {
  title: "Work spots",
  places: [
    { name: "Lincoln Station", note: "Cafe", color: "#b5543a" },
    { name: "Stavros Niarchos Foundation Library", note: "Library", color: "#c0703a" },
    { name: "Dark Necessity", note: "679 Classon Ave", color: "#b5543a" },
    { name: "Poets House", note: "Library", color: "#c0703a" },
    { name: "Bien Cuit", note: "721 Franklin Ave", color: "#b5543a" },
    { name: "Canyon Coffee", note: "Cafe", color: "#b5543a" },
    { name: "Black Cat LES", note: "Cafe", color: "#b5543a" },
  ],
};

/** Base64 of the same length as `text`: what the server holds in its place. */
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function seal(text: string, salt: number) {
  let h = 2166136261 ^ salt;
  return [...text]
    .map((ch, i) => {
      if (ch === " ") return ALPHABET[(i * 7 + salt) % 64];
      h = Math.imul(h ^ ch.charCodeAt(0) ^ i, 16777619);
      return ALPHABET[(h >>> 0) % 64];
    })
    .join("");
}

/** Every string on the card, plain and sealed, in one list so they morph together. */
const lines = [
  { plain: trip.title, sealed: seal(trip.title, 1) },
  ...trip.places.flatMap((p, i) => [
    { plain: p.name, sealed: seal(p.name, 10 + i) },
    { plain: p.note, sealed: seal(p.note, 20 + i) },
  ]),
];

// ---- The morph -----------------------------------------------------------------

/** Which copy is showing, and the text on screen this frame. */
const view = ref<"phone" | "server">("phone");
const shown = ref(lines.map((l) => l.plain));
const morphing = ref(false);

const SCRAMBLE_MS = 520; // each letter's turn of noise before it lands
const STAGGER_MS = 14; // letter after letter, left to right
let frame = 0;

function morphTo(to: "phone" | "server") {
  if (to === view.value && !morphing.value) return;
  view.value = to;
  cancelAnimationFrame(frame);
  const target = lines.map((l) => (to === "phone" ? l.plain : l.sealed));
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    shown.value = target;
    return;
  }
  morphing.value = true;
  const start = performance.now();
  const step = (now: number) => {
    const t = now - start;
    let busy = false;
    shown.value = target.map((text, li) =>
      [...text]
        .map((ch, i) => {
          const at = (li * 6 + i) * STAGGER_MS;
          if (t >= at + SCRAMBLE_MS || ch === " ") return ch;
          busy = true;
          if (t < at) return shown.value[li]?.[i] ?? ch;
          return ALPHABET[Math.floor(Math.random() * 64)];
        })
        .join(""),
    );
    if (busy) frame = requestAnimationFrame(step);
    else morphing.value = false;
  };
  frame = requestAnimationFrame(step);
}

const touched = ref(false);
function choose(to: "phone" | "server") {
  touched.value = true;
  morphTo(to);
}

const card = ref<HTMLElement | null>(null);
let observer: IntersectionObserver | undefined;
onMounted(() => {
  observer = new IntersectionObserver(
    ([e]) => {
      if (!e?.isIntersecting) return;
      observer?.disconnect();
      setTimeout(() => !touched.value && morphTo("server"), 500);
    },
    { threshold: 0.6 },
  );
  if (card.value) observer.observe(card.value);
});
onBeforeUnmount(() => {
  observer?.disconnect();
  cancelAnimationFrame(frame);
});

const plain = computed(() => view.value === "phone" && !morphing.value);
</script>

<template>
  <div ref="card" class="privacy absolute inset-0 flex flex-col px-6 pb-6 pt-1 sm:px-7">
    <!-- Whose copy: a quiet two-way switch. -->
    <div class="switch" role="radiogroup" aria-label="Whose copy of the collection">
      <span class="thumb" :class="view === 'server' && 'thumb-right'" aria-hidden="true" />
      <button type="button" role="radio" :aria-checked="view === 'phone'" :class="view === 'phone' && 'on'" @click="choose('phone')">
        On your phone
      </button>
      <button type="button" role="radio" :aria-checked="view === 'server'" :class="view === 'server' && 'on'" @click="choose('server')">
        On our server
      </button>
    </div>

    <div class="my-auto" :aria-label="view === 'phone' ? 'The collection as you see it' : 'The collection as our server holds it'">
      <p class="leading-snug" :class="plain ? 'display text-balance text-[1.45rem] text-base-dark' : 'cipher truncate text-[1.2rem] text-ink-soft'">
        {{ shown[0] }}
      </p>
      <ul class="mt-4 divide-y divide-rule">
        <li v-for="(p, i) in trip.places" :key="p.name" class="flex items-center gap-3 py-2.5 text-[0.875rem]">
          <span class="dot size-2 shrink-0 rounded-full" :style="{ background: plain ? p.color : 'var(--rule-strong)' }" />
          <span class="truncate" :class="plain ? 'text-base-dark' : 'cipher text-ink-soft'">{{ shown[1 + i * 2] }}</span>
          <span class="ml-auto shrink-0" :class="plain ? 'text-ink-soft' : 'cipher text-ink-soft/60'">{{ shown[2 + i * 2] }}</span>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
/* The sealed copy and the noise between: mono, a little tighter. */
.cipher {
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  letter-spacing: -0.02em;
}
.dot {
  transition: background-color 0.4s ease;
}
/* Two options in a hairline pill; the chosen one sits on a paper thumb. */
.switch {
  position: relative;
  display: inline-grid;
  grid-template-columns: 1fr 1fr;
  width: fit-content;
  padding: 3px;
  border-radius: 999px;
  outline: 1px solid var(--rule);
  outline-offset: -1px;
  background: color-mix(in srgb, var(--paper-deep) 60%, transparent);
}
.switch button {
  position: relative;
  z-index: 1;
  padding: 0.3rem 0.85rem;
  border-radius: 999px;
  font-size: 0.8125rem;
  color: var(--ink-soft);
  transition: color 0.25s ease;
}
.switch button.on {
  color: var(--base-dark);
}
.switch button:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 1px;
}
.thumb {
  position: absolute;
  inset: 3px auto 3px 3px;
  width: calc(50% - 3px);
  border-radius: 999px;
  background: var(--parchment);
  box-shadow:
    0 1px 2px rgba(63, 47, 30, 0.12),
    0 0 0 1px color-mix(in srgb, var(--rule-strong) 40%, transparent);
  transition: transform 0.35s cubic-bezier(0.2, 0.7, 0.2, 1);
}
.thumb-right {
  transform: translateX(100%);
}
@media (prefers-reduced-motion: reduce) {
  .thumb,
  .dot {
    transition: none;
  }
}
</style>
