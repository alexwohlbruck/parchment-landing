# Parchment Maps – Landing

Quickstart

```bash
# dev
bun install
bun run dev

# build static
bun run generate

# preview
bun run preview
```

Features

- Nuxt 4 + Tailwind CSS
- Minimal landing scaffold
- Server routes: auth status + waitlist
- Simple A/B variant via cookie

---

Look at the [Nuxt documentation](https://nuxt.com/docs/getting-started/introduction) to learn more.

## Setup

Make sure to install dependencies:

```bash
# npm
npm install

# pnpm
pnpm install

# yarn
yarn install

# bun
bun install
```

## Development Server

Start the development server on `http://localhost:3000`:

```bash
# npm
npm run dev

# pnpm
pnpm dev

# yarn
yarn dev

# bun
bun run dev
```

## Production

Build the application for production:

```bash
# npm
npm run build

# pnpm
pnpm build

# yarn
yarn build

# bun
bun run build
```

Locally preview production build:

```bash
# npm
npm run preview

# pnpm
pnpm preview

# yarn
yarn preview

# bun
bun run preview
```

Check out the [deployment documentation](https://nuxt.com/docs/getting-started/deployment) for more information.

## Live map

The story runs [Ressel](docs/ressel.md) in one canvas. Development and production
builds stage the pinned public SDK on the site's own origin. Set
`PARCHMENT_TILES_URL` or `PARCHMENT_TRANSIT_URL` to override the tile sources.

The directions, transit and search panels still use the app's component frames.
Set `PARCHMENT_EMBED_URL` to a local app's `/embed.html` to develop against it.
When a frame is unavailable, a compact panel shows the same city's planner
results and controls the map. Set the variable to an empty string to test this.

With the dev server running, capture the fixed sunrise poster and exercise
the live, slow-loading, retry and failure paths with Chromium.

```bash
node scripts/render-sunrise.mjs http://localhost:3000/
bun run check:globe http://localhost:3000/
```
