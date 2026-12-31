type Place = { lon: number; lat: number };
interface GlobeMap {
  readonly camera: { readonly state: { zoom: number } };
  unproject(point: { x: number; y: number }): Place | undefined;
  on(event: "frame" | "destroy", run: () => void): () => void;
}
export interface GlobeCloudOptions {
  /** Ressel's canvas, filling a positioned parent. */
  canvas: HTMLCanvasElement;
  /** A 2:1 equirectangular grayscale cloud density image. */
  image: string;
  /** Geographic position directly beneath the sun. */
  sun: Place;
  /** Vertical field of view, matching the map in degrees. Defaults to 37. */
  lens?: number;
  /** Opacity from zero to one. */
  opacity?: number;
}
export function addGlobeClouds(map: GlobeMap, options: GlobeCloudOptions): Promise<{ remove(): void }>;
/** Unit-radius eye and column-major ray matrix, absent if the ground cannot be sampled. */
export function globeView(map: Pick<GlobeMap, "unproject">, width: number, height: number, lens?: number): { eye: number[]; basis: number[] } | undefined;
