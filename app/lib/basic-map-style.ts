/**
 * The fallback map's style: the app's street cartography, baked.
 *
 * <StoryMap> draws with the real engine when it can (the app's embed). When
 * it cannot, it draws with stock MapLibre and this: the layer list and colour
 * tokens from the app, resolved to two static styles by
 * `scripts/build-map-style.mjs`, with the app's tiles, sky and Mapterhorn
 * terrain filled in here because those depend on where the page is served.
 */
import type { LayerSpecification, SkySpecification, StyleSpecification } from "maplibre-gl";

/** The app's sky, per flavor (`SKY` in the app's build.ts). */
const SKY: Record<"light" | "dark", SkySpecification> = {
  light: {
    "sky-color": "hsl(199, 88%, 78%)",
    "horizon-color": "hsl(48, 14%, 93.5%)",
    "fog-color": "hsl(48, 16%, 94.5%)",
    "fog-ground-blend": 0.8,
    "horizon-fog-blend": 0.6,
    "sky-horizon-blend": 0.85,
    "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 6, 0],
  },
  dark: {
    "sky-color": "hsl(217, 45%, 10%)",
    "horizon-color": "hsl(216, 34%, 22%)",
    "fog-color": "hsl(216, 37%, 24%)",
    "fog-ground-blend": 0.72,
    "horizon-fog-blend": 0.6,
    "sky-horizon-blend": 0.85,
    // The globe's halo out in orbit, fading as the camera comes down to the
    // street, where it would only be haze.
    "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 6, 0],
  },
};

const cache = new Map<string, Promise<StyleSpecification>>();

function baseStyle(flavor: "light" | "dark") {
  if (!cache.has(flavor)) {
    cache.set(flavor, fetch(`/map/style.${flavor}.json`).then((r) => r.json()));
  }
  return cache.get(flavor)!;
}

export async function buildBasicStyle(
  flavor: "light" | "dark",
  tilesUrl: string,
): Promise<StyleSpecification> {
  const base = await baseStyle(flavor);
  const layers = [...base.layers];

  // Shading under the roads, so a valley reads as a valley from above too.
  const firstLine = layers.findIndex((l) => l.type === "line");
  layers.splice(firstLine, 0, {
    id: "hillshade",
    type: "hillshade",
    source: "terrain",
    paint:
      flavor === "dark"
        ? {
            "hillshade-shadow-color": "hsl(217, 50%, 6%)",
            "hillshade-highlight-color": "hsla(210, 40%, 70%, 0.25)",
            "hillshade-exaggeration": 0.45,
          }
        : { "hillshade-shadow-color": "hsl(30, 25%, 40%)", "hillshade-exaggeration": 0.35 },
  } as LayerSpecification);

  return {
    ...base,
    layers,
    glyphs: `${window.location.origin}/map/fonts/{fontstack}/{range}.pbf`,
    sources: {
      openmaptiles: {
        type: "vector",
        tiles: [`${tilesUrl}/basemap/{z}/{x}/{y}`],
        maxzoom: 14,
        attribution:
          '<a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap</a> <a href="https://www.maptiler.com/copyright/" target="_blank">© MapTiler</a>',
      },
      terrain: {
        type: "raster-dem",
        tiles: ["https://tiles.mapterhorn.com/{z}/{x}/{y}.webp"],
        encoding: "terrarium",
        tileSize: 512,
        maxzoom: 15,
        attribution: '<a href="https://mapterhorn.com/attribution" target="_blank">© Mapterhorn</a>',
      },
    },
    terrain: { source: "terrain", exaggeration: 1 },
    projection: { type: "globe" },
    sky: SKY[flavor],
  };
}
