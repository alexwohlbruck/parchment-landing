/**
 * The component frames speak the Parchment embed protocol. Keep the events
 * mirrored from web/src/embed/protocol.ts in the Parchment app. The page
 * draws their results itself and never sends a map command to a frame.
 */

export interface EmbedCamera {
  center?: [number, number]
  zoom?: number
  pitch?: number
  bearing?: number
  /** Insets, in px: the view is centred in what is left. */
  padding?: { top?: number; bottom?: number; left?: number; right?: number }
}

/**
 * Trips as the app's directions list holds them (`TripsResponse`): what a
 * component planned, for a map to draw. Opaque to the host, which only passes
 * it on. Dates may arrive as ISO strings.
 */
export type EmbedPlan = Record<string, unknown> & { trips: { id: string }[] }

/** A place as the app holds it (`Place`): opaque to the host, which only passes it on. */
export type EmbedPlace = Record<string, unknown> & { id: string }

/**
 * The host's plans for its story's city: the planner's answers as it gives
 * them, for the components to map as the app does. `live` false: a recording
 * of the city (the host's fallback), its times moved up to now.
 */
export interface EmbedLivePlans {
  live: boolean
  city: string
  pair: {
    city: string
    origin: { name: string; lat: number; lng: number }
    destination: { name: string; lat: number; lng: number }
  }
  directions: unknown
  transit: unknown
  /** By amenity preset, nearest first, around the pair's destination. */
  places: Record<string, { place: Record<string, unknown>; meters: number }[]>
}

/** A rectangle in the frame's own pixels. */
export interface EmbedRect {
  x: number
  y: number
  width: number
  height: number
}

/** How a map frames the trips it shows. */
export type EmbedTripFrame = 'trips' | 'first-leg'

/** Embed → host. */
export type EmbedEvent =
  | { type: 'ready' }
  /** A component view's rendered height, so the host can size its frame. */
  | { type: 'size'; height: number }
  /**
   * A wheel turned over a component frame, in pixels. A frame swallows the
   * wheel — the page around it does not scroll, and Safari will not hand it
   * on — so the component passes it to the host to scroll by.
   */
  | { type: 'wheel'; deltaX: number; deltaY: number }
  | { type: 'arrived'; id?: string; camera: Required<Omit<EmbedCamera, 'padding'>> }
  | { type: 'error'; message: string }
  /**
   * A component's trips, planned: live where the reader is (`live`), or its
   * fixture city's when that could not be done. `origin` and `destination`
   * name the two ends; `center` is the middle of the plan, [lng, lat].
   */
  | {
      type: 'plan'
      plan: EmbedPlan
      show: string[]
      live: boolean
      city: string
      origin: string
      destination: string
      center: [number, number]
      frame?: EmbedTripFrame
    }
  /**
   * The trips the reader is pointing at in a component — a hovered row, the
   * route a preference picks — or the plan's default when nothing is.
   */
  | { type: 'trip-focus'; ids: string[]; frame?: EmbedTripFrame }
  /**
   * What a component's search found, nearest first, around `center`
   * ([lng, lat]) — live where the reader is, or its fixture city's.
   * `near` names where, as the component says it.
   */
  | { type: 'places'; places: EmbedPlace[]; center: [number, number]; live: boolean; city: string; near: string }
  /** The place the reader is pointing at in a component's results, or none. */
  | { type: 'place-focus'; id: string | null }

/** Every message carries this, so neither side mistakes another script's traffic for its own. */
export const EMBED_CHANNEL = 'parchment-embed'

export type Envelope<T> = T & { channel: typeof EMBED_CHANNEL }
