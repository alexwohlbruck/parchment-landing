# Ressel on the web

The landing page uses Ressel's public browser SDK. Run `bun run dev` or
`bun run build` to stage the approved distribution and the cloud extension.
For a standalone test or a fresh download, run `node scripts/prepare-ressel.mjs`.

The build reads the release and SHA-256 digests from
[`ressel-release.json`](../app/lib/ressel-release.json). It checks each local
file, tries the public API and map site, then the versioned copy on
parchment.app if the upstream hosts have rotated to a new release. Each
download must match the pinned bytes. A build fails if no host has them.

When upgrading, copy the current manifest to `app/lib/ressel-previous.json`
and replace the active build identifier and hashes together. The build stages
both versions, using parchment.app first for the previous release. This lets
open tabs finish loading their own workers, Wasm and fonts after a deploy.
Only the compiled files in those manifests are fetched. Keep the module, worker, Wasm files, fonts and helpers together
under the same versioned path on the site's origin. The browser loader retries
a failed dynamic import once while online, using a fresh URL.

## Globe clouds

[`addGlobeClouds`](../app/lib/ressel-clouds.mjs) is an optional web extension for
Ressel's perspective globe. It runs in a browser as an ES module with no build
tools. Copy the module and its [TypeScript declaration](../app/lib/ressel-clouds.d.mts)
together, or use the files served under `/engines/ressel/extensions/`.
The [runnable example](./ressel-clouds.html) is served with its version
filled in at [`/engines/ressel/extensions/example.html`](https://parchment.app/engines/ressel/extensions/example.html).
It includes the code you can copy into a second app. On a preview, open the
same path on that preview's host.

### Use from another site

1. Copy the verified `public/engines/ressel/public/r32-7a1df3e79/` directory
   to your site's public root under the same path. The worker, Wasm, helper
   scripts and fonts must stay beside the SDK. Serve Wasm as `application/wasm`
   and modules and workers as JavaScript. Your app needs a WebGL2 browser and
   a CORS-enabled Ressel tile endpoint.
2. Provide a positioned container with a canvas that fills it. Display map data
   and texture credits in your page. The example uses the public Parchment tile
   endpoint. Configure your own provider for production use.
3. Import the SDK from your site and the extension from its host. To self-host
   both, copy the extension and texture too and set `extensionOrigin` to
   `location.origin`. For TypeScript, import a local copy of the module with
   `ressel-clouds.d.mts` next to it. No package or build tool is required.

```html
<div style="position:relative;height:420px">
  <canvas id="earth" style="width:100%;height:100%"></canvas>
</div>
<p>© OpenStreetMap contributors · Mapterhorn · Clouds by NASA Earth Observatory</p>
<script type="module">
  import { Ressel } from "/engines/ressel/public/r32-7a1df3e79/ressel.mjs";
  const extensionOrigin = "https://parchment.app";
  const canvas = document.querySelector("#earth");
  const map = await Ressel.open(canvas, {
    tiles: "https://api.parchment.app/proxy/barrelman",
    camera: { center: { lon: 0, lat: 0 }, zoom: 2 },
    look: { shape: "globe", light: { time: new Date("2026-03-20T12:07:00Z") } },
  });
  const { addGlobeClouds } = await import(extensionOrigin + "/engines/ressel/extensions/ressel-clouds.mjs");
  const layer = await addGlobeClouds(map, {
    canvas,
    image: extensionOrigin + "/images/ressel-clouds.webp",
    sun: { lon: 0, lat: 0 },
    lens: 37,
    opacity: 0.88,
  });
  // Call layer.remove() to turn it off early. Destroying the map removes it too.
</script>
```

Use the subsolar longitude and latitude in degrees at the map's fixed time.
The example approximates this at the March equinox near noon UTC.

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


To exercise a separate origin, run `node scripts/check-cloud-extension.mjs
http://localhost:4792/` against a Node production build. It imports the
extension across origins, reads its declaration and loads the NASA image,
then checks that the SDK starts a worker on the consumer's own origin.
