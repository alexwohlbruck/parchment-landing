<script setup lang="ts">
const { public: config } = useRuntimeConfig();
const year = new Date().getFullYear();

const columns = [
  {
    title: "Product",
    links: [
      { label: "Open the app", href: config.appUrl as string },
      { label: "Download", href: config.releasesUrl as string },
      { label: "Changelog", href: config.changelogUrl as string },
    ],
  },
  {
    title: "Developers",
    links: [
      { label: "Docs", href: config.docsUrl as string },
      { label: "Source", href: config.githubUrl as string },
      { label: "Barrelman", href: config.barrelmanUrl as string },
      { label: "Landmarks", href: "https://landmarks.barrelman.dev/" },
      { label: "Portolan", href: "https://github.com/alexwohlbruck/portolan" },
    ],
  },
];
</script>

<template>
  <footer class="border-t border-rule bg-parchment py-16">
    <div class="shell">
      <div class="grid gap-10 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
        <div>
          <a href="#top" class="flex items-center gap-2 text-base-dark">
            <BrandMark class="size-6" />
            <span class="display text-[1.35rem]">Parchment</span>
          </a>
          <p class="mt-4 max-w-xs text-body leading-relaxed text-ink-soft">
            Explore the world with beautiful, detailed maps crafted by the community.
          </p>
          <!-- The same marks as under the hero's form; the first sits flush with the text. -->
          <SocialLinks class="-ml-2 mt-4 sm:-ml-2.5" />
        </div>
        <div v-for="column in columns" :key="column.title">
          <h3 class="text-caption font-medium text-base-dark">{{ column.title }}</h3>
          <ul class="mt-4 flex flex-col gap-2.5 text-sm">
            <li v-for="link in column.links" :key="link.label">
              <a :href="link.href" target="_blank" rel="noopener" class="text-ink-soft transition-colors hover:text-base-dark">{{ link.label }}</a>
            </li>
          </ul>
        </div>
      </div>
      <div class="mt-14 flex flex-col gap-2 border-t border-rule pt-6 text-caption text-ink-soft sm:flex-row sm:justify-between">
        <p class="flex gap-4">
          <span>&copy; {{ year }} Parchment</span>
          <a href="/privacy" class="transition-colors hover:text-base-dark">Privacy</a>
          <a href="/terms" class="transition-colors hover:text-base-dark">Terms</a>
        </p>
        <p>
          Map data &copy;
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" class="link">OpenStreetMap contributors</a>
        </p>
      </div>
    </div>
  </footer>
</template>
