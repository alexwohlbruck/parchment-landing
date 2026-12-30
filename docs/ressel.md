# Ressel on the web

The landing page uses Ressel's public browser SDK. Run `bun run dev` or
`bun run build` to stage the approved distribution and the cloud extension.
For a standalone test or a fresh download, run `node scripts/prepare-ressel.mjs`.

The build reads the release and SHA-256 digests from
[`ressel-release.json`](../app/lib/ressel-release.json). It checks each local
file, fetches missing or damaged files from the public API or the map site,
and fails if neither returns the pinned bytes. To upgrade, review and replace the
build identifier and all hashes together. Only the compiled files in that list
are fetched. Keep the module, worker, Wasm files, fonts and helpers together
under the same versioned path on the site's origin. The browser loader retries
a failed dynamic import once while online, using a fresh URL.

## Globe clouds

[`addGlobeClouds`](../app/lib/ressel-clouds.mjs) is an optional web extension for
Ressel's perspective globe. It runs in a browser as an ES module with no build
tools. Copy the module and its [TypeScript declaration](../app/lib/ressel-clouds.d.mts)
together, or use the files served under `/engines/ressel/extensions/`.
The host canvas should fill a positioned container. For a map with a fixed
sun, pass the corresponding subsolar longitude and latitude in degrees.

```js
import { addGlobeClouds } from "/engines/ressel/extensions/ressel-clouds.mjs";

// Given an open Ressel map and its HTML canvas, at the March equinox near noon UTC.
const layer = await addGlobeClouds(map, {
  canvas,
  image: "/images/ressel-clouds.webp",
  sun: { lon: 0, lat: 0 },
  lens: 37,
  opacity: 0.88,
});
// Call layer.remove() to turn it off early. Destroying the map removes it too.
```

Supply a 2:1 equirectangular grayscale image with north at the top and Greenwich
at its center. White represents thick clouds. Remote images must allow CORS.
This site's [texture](../public/images/ressel-clouds.webp) is Parchment's
resized [NASA Earth Observatory cloud composite](https://eoimages.gsfc.nasa.gov/images/imagerecords/57000/57747/cloud_combined_8192.tif).
Credit NASA Earth Observatory alongside the map data providers when using it.

The extension fits the camera from three public `unproject` samples on every
map frame and draws the illuminated shell on a transparent WebGL2 canvas.
The lens must match the map's vertical field of view. The overlay takes no
pointer input, runs no timer and uses at most 1440 pixels along its long side.
It fades from zoom 5 to 6 and skips frames where the center scanline misses
the globe. It requires a second graphics context. If the image or context is
unavailable the host can catch the rejection and continue without clouds.
The texture and sun are fixed for the lifetime of the layer. Use a composited
browser screenshot for stills, since the SDK's own picture export only captures
the underlying map. Run `bun run test` for projection, teardown and import tests.
