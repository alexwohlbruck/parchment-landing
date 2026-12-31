/** Public web SDK surface used by the landing page. Coordinates are degrees,
 * distances on screen are CSS pixels, and animation durations are seconds. */
export interface ResselPosition { lon: number; lat: number; height?: number }
export interface ResselCameraState {
  center: ResselPosition;
  zoom: number;
  pitch: number;
  bearing: number;
  roll?: number;
}
interface Bounds { west: number; south: number; east: number; north: number }
type Insets = Partial<Record<"top" | "right" | "bottom" | "left", number>>;
interface Move { seconds?: number }
interface ResselCamera {
  readonly state: ResselCameraState;
  jump(to: Partial<ResselCameraState>): void;
  ease(to: Partial<ResselCameraState>, options?: Move): Promise<boolean>;
  fly(to: Partial<ResselCameraState>, options?: Move): Promise<boolean>;
  frame(area: Bounds | ResselPosition[], options?: { margin?: number | Insets; maxZoom?: number; pitch?: number; bearing?: number }): ResselCameraState;
  setCovered(insets: Insets, options?: Move & { move?: boolean }): void;
  setLimits(limits: { minZoom?: number; maxZoom?: number; maxPitch?: number }): void;
  stop(): void;
}

export interface ResselLook {
  theme?: string;
  dark?: boolean | "sun";
  show?: Partial<Record<"sky" | "stars" | "buildings" | "facades" | "landmarks" | "trees" | "borders" | "landCover" | "roads" | "shading" | "shadows", boolean>> & { names?: boolean | Record<string, boolean> };
  shape?: "globe" | "auto" | "flat";
  terrain?: boolean | { height: number };
  seasons?: boolean | "time";
  light?: "time" | { time: Date | number } | { azimuth: number; elevation: number } | null;
  lens?: number;
  hazeRange?: number;
  colors?: Partial<Record<"land" | "water" | "parks" | "roads" | "buildings" | "names" | "accent" | "horizon", string>>;
}

type Motion = "auto" | "full" | "less";
export interface ResselOptions {
  tiles: string;
  graphics?: "webgl2" | "webgpu";
  maxDensity?: number;
  maxPixels?: number;
  language?: string[];
  camera?: Partial<ResselCameraState>;
  look?: ResselLook;
  motion?: Motion;
  pins?: boolean;
  gestures?: false | { sharePage?: boolean; keys?: boolean };
  keepTiles?: boolean;
  bicycleLanes?: boolean;
}
export interface ResselModule {
  Ressel: { open(canvas: HTMLCanvasElement, options: ResselOptions): Promise<ResselMap> };
}
export interface ResselCredit { name: string; url?: string }
export interface ResselEvents {
  frame: { camera: ResselCameraState; time: number; seconds: number };
  settled: { camera: ResselCameraState };
  camera: { camera: ResselCameraState };
  credits: { credits: ResselCredit[] };
  status: { loading: number; failing: number };
  error: { error: Error; source?: string; status?: number };
  lost: Record<string, never>;
  restored: { resting: string[] };
  destroy: Record<string, never>;
}

export interface ResselOverlayLook {
  slot?: "land" | "ground" | "road" | "building" | "label" | "top";
  order?: number;
  lines?: {
    color?: string;
    width?: number;
    casing?: string;
    casingWidth?: number;
    cap?: "round" | "square";
    flat?: boolean;
    opacity?: number;
    dash?: number[];
    trim?: [number, number];
  };
}
export interface ResselOverlay {
  set(data: { type: "FeatureCollection"; features: object[] }): void;
  setLook(look: ResselOverlayLook): void;
  show(visible?: boolean): void;
  remove(): void;
}
export interface ResselTransit {
  show(view: { visible?: boolean; now?: "time" | null; network?: "full" | "faint" | "hidden" }): void;
  remove(): void;
}
export interface ResselMap {
  readonly camera: ResselCamera;
  readonly time: { set(to: Date | number | null, options?: Move): Promise<boolean> };
  readonly settled: boolean;
  readonly sun?: { azimuth: number; elevation: number };
  readonly stats?: { loading: number; failing: number; tiles: number; triangles: number; graphics: string };
  on<K extends keyof ResselEvents>(name: K, run: (event: ResselEvents[K]) => void): () => void;
  credits(): ResselCredit[];
  setLook(look: ResselLook): Promise<void>;
  setMotion(motion: Motion): void;
  setPace(pace: { most?: number; names?: number } | null): void;
  project(at: ResselPosition): { x: number; y: number } | undefined;
  unproject(point: { x: number; y: number }): ResselPosition | undefined;
  overlay(name: string, look?: ResselOverlayLook): ResselOverlay;
  attach(element: HTMLElement, options: { at: ResselPosition; anchor?: "center" | "bottom"; clears?: boolean; offset?: [number, number]; stand?: "ground" | "surface" }): { remove(): void };
  transit(options: { tiles: string; visible?: boolean; now?: "time" | null }): ResselTransit;
  fetchTiles(options: { area: Bounds | { along: ResselPosition[]; metres: number }; zooms: [number, number]; include?: ("map" | "terrain" | "buildings")[]; limit?: number }, more?: { signal?: AbortSignal }): Promise<{ fetched: number; failed: number }>;
  redraw(): void;
  destroy(): void;
}
