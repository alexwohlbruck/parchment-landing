import { randomUUID } from "node:crypto";
// https://nuxt.com/docs/api/configuration/nuxt-config
import tailwindcss from "@tailwindcss/vite";
import {
  APP_URL,
  BARRELMAN_URL,
  CHANGELOG_URL,
  DOCS_URL,
  EMBED_URL,
  GITHUB_URL,
  INSTAGRAM_URL,
  RELEASES_URL,
  THREADS_URL,
  TILES_URL,
  X_URL,
} from "./app/lib/links";

export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  // Nuxt excludes declarations from public assets by default. Ship the SDK extension types.
  ignore: ["!**/engines/ressel/extensions/ressel-clouds.d.mts"],
  routeRules: {
    // The runtime, workers and fonts share a versioned directory.
    "/engines/ressel/public/**": {
      headers: { "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
    },
    "/engines/ressel/extensions/ressel-clouds.mjs": {
      headers: { "Content-Type": "text/javascript; charset=utf-8", "Access-Control-Allow-Origin": "*" },
    },
    "/images/ressel-clouds.webp": {
      headers: { "Access-Control-Allow-Origin": "*" },
    },
    // The .mts suffix alone is commonly inferred to be MPEG transport video.
    "/engines/ressel/extensions/ressel-clouds.d.mts": {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*" },
    },
  },
  devtools: { enabled: true },
  css: ["~/assets/css/tailwind.css"],
  components: [
    {
      path: "~/components",
      extensions: ["vue"],
      pathPrefix: false,
    },
  ],
  vite: {
    plugins: [tailwindcss()],
  },
  nitro: {
    // parchment.app deploys to Netlify, which serves SSR via functions — the
    // "bun" preset builds a standalone Bun server Netlify can't run (→ 404).
    preset: "netlify",
  },
  runtimeConfig: {
    // Proves a request to the chapters' endpoints is this server rendering
    // its own page (server/utils/page-origin.ts). Server-only; a fresh one
    // each build unless set (NUXT_INTERNAL_KEY).
    internalKey: randomUUID(),
    // The Parchment API token the server plans the chapters with (sent as a
    // bearer token, server-side only). Set NUXT_PARCHMENT_API_KEY; without
    // it the server plans as an anonymous client, under the API's per-IP limit.
    parchmentApiKey: "",
    // Google Apps Script web app that appends signups to the waitlist sheet.
    // Override per-environment with WAITLIST_SCRIPT_URL if the deployment changes.
    waitlistScriptUrl:
      process.env.WAITLIST_SCRIPT_URL ||
      "https://script.google.com/macros/s/AKfycbwBGeQ7nInvLh7rQzMWscvPMnFGHFKWqoM_a8YgLQlqgS8rtzdvHVIZT4gstJ2be27K8Q/exec",
    // Optional IP2Location.io API key used to resolve the visitor's country on
    // waitlist signups. Set IP2LOCATION_API_KEY or NUXT_IP2LOCATION_API_KEY;
    // when unset, IP2Location.io's keyless tier (1,000 queries/day) is used.
    ip2locationApiKey: process.env.IP2LOCATION_API_KEY || "",
    public: {
      abCookieName: "ab_variant",
      // Where the nav points, on barrelman-landing's pattern, so a staging
      // deploy can retarget any of them without a code change.
      //
      // The defaults come from app/lib/links.ts rather than being written out
      // again here. That file exists because the "Launch app" button once
      // pointed at the marketing site instead of the map app, and a second
      // copy of the address in this file is exactly how that happens again —
      // it is also what this merge had to undo, since the runtimeConfig added
      // on the feature branch had defaulted `appUrl` back to parchment.app.
      appUrl: process.env.PARCHMENT_APP_URL || APP_URL,
      docsUrl: process.env.PARCHMENT_DOCS_URL || DOCS_URL,
      githubUrl: GITHUB_URL,
      releasesUrl: RELEASES_URL,
      barrelmanUrl: process.env.BARRELMAN_URL || BARRELMAN_URL,
      transitUrl: process.env.PARCHMENT_TRANSIT_URL || "https://api.parchment.app/proxy/portolan",
      tilesUrl: process.env.PARCHMENT_TILES_URL || TILES_URL,
      // `??`, not `||`: an empty PARCHMENT_EMBED_URL means "no embed".
      embedUrl: process.env.PARCHMENT_EMBED_URL ?? EMBED_URL,
      changelogUrl: CHANGELOG_URL,
      // No env overrides on these: a staging deploy points at staging APIs,
      // not at a staging Instagram.
      xUrl: X_URL,
      threadsUrl: THREADS_URL,
      instagramUrl: INSTAGRAM_URL,
    },
  },
  app: {
    head: {
      title: "Parchment",
      // The theme, before first paint: the stored choice, else the system's.
      // Inline and first so a dark-mode reader never sees a flash of paper.
      // The key is useSiteTheme's THEME_STORAGE_KEY.
      script: [
        {
          innerHTML:
            "(function(){try{var t=localStorage.getItem('parchment-landing-theme');var d=t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark')}catch(e){}})()",
          tagPosition: "head",
        },
      ],
      meta: [
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        {
          name: "description",
          content:
            "A modern mapping and navigation app based on open data and open source software.",
        },
      ],
      link: [
        // Geist from the Google Fonts CDN, the same request barrelman-landing
        // makes, so the body copy on the two sites is one face served from one
        // place. The preconnects are what make it worth using a CDN at all:
        // without them the stylesheet and the woff2 behind it are two cold
        // connections on the critical path.
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        {
          rel: "preconnect",
          href: "https://fonts.gstatic.com",
          crossorigin: "anonymous",
        },
        {
          rel: "stylesheet",
          href: "https://fonts.googleapis.com/css2?family=Geist:wght@400..700&display=swap",
        },
        {
          // Without this the hero title reflows once Exposure arrives, because
          // the @font-face is only discovered after the CSS parses.
          rel: "preload",
          as: "font",
          type: "font/woff2",
          href: "/fonts/Exposure.woff2",
          crossorigin: "anonymous",
        },
        {
          rel: "icon",
          type: "image/svg+xml",
          href: "/favicon.svg",
        },
      ],
    },
  },
});
