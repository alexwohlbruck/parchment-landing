// Canonical external URLs for the Parchment product. Keeping these in one
// place avoids the "Launch app" button silently pointing at the wrong host.
//
// These are the *defaults*. nuxt.config reads them into runtimeConfig, where
// a deployment can override any of them by environment variable — so a staging
// build can point at staging without a code change, and there is still exactly
// one place the real address is written down. Read them through
// `useRuntimeConfig().public` in components rather than importing them
// directly, or the override will not reach the page.

// The live map app. This is where "Launch app" should send visitors.
export const APP_URL = "https://map.parchment.app";

// The docs site.
export const DOCS_URL = "https://docs.parchment.app";

// The source repository, and the releases page the nav's "Download" points at.
export const GITHUB_URL = "https://github.com/alexwohlbruck/parchment";
export const RELEASES_URL = `${GITHUB_URL}/releases`;

// The sibling site. Parchment is the map; Barrelman is the API it is drawn
// from, and each site links to the other.
export const BARRELMAN_URL = "https://barrelman.dev";

// The social accounts, all @parchmentmaps. GitHub is the repository above
// rather than a fifth address: the project's account *is* its source, and a
// second copy of that URL is how the two drift apart.
export const X_URL = "https://x.com/parchmentmaps";
export const THREADS_URL = "https://www.threads.com/@parchmentmaps";
export const INSTAGRAM_URL = "https://www.instagram.com/parchmentmaps/";

// Where the landing page's live maps fetch vector tiles: the app server's
// public Barrelman proxy, which answers with CORS `*` and a day of caching.
// It is metered upstream on the app's key, so if the maps ever draw real
// traffic, point PARCHMENT_TILES_URL at an unmetered demo key's host instead,
// as barrelman-landing does.
export const TILES_URL = "https://api.parchment.app/proxy/barrelman";

// The changelog, for the footer and the release pill's neighbours.
export const CHANGELOG_URL = `${GITHUB_URL}/blob/main/CHANGELOG.md`;

// The app's embeddable map (parchment repo, web/src/embed): the real engine,
// framed by the story section. Until the app serves it, <StoryMap> notices
// that it never reports ready and falls back to stock MapLibre. Point
// PARCHMENT_EMBED_URL at a local app (http://localhost:5199/embed.html) to
// develop against it, or set it empty to force the fallback.
export const EMBED_URL = `${APP_URL}/embed.html`;
