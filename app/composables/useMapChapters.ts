/**
 * The chapters the page's one live map continues into after the hero's
 * story: each a stop on the screen over the map (<ChapterStage>), with an
 * app component that plans a trip or searches in the reader's city, and the
 * map drawing what it found.
 *
 * - The component's frame (<AppComponent :chapter>) puts what it planned or
 *   found, and what the reader points at in it, here: the embed's `plan` and
 *   `trip-focus` events, or `places` and `place-focus`.
 * - The stage registers each chapter's copy and panel, on mount, so the
 *   story knows what part of the screen they leave the map.
 * - <MapStory> reads it all back for the chapter it is stopped at.
 *
 * Client-side state only, and kept shallow: a plan is a large object that
 * the page never looks inside, only passes on to the map.
 */
import { shallowRef, type ShallowRef } from "vue";
import type { EmbedEvent } from "~/lib/embed-protocol";

export type ChapterId = "directions" | "transit" | "search";
export type PlanEvent = Extract<EmbedEvent, { type: "plan" }>;
export type FocusEvent = Extract<EmbedEvent, { type: "trip-focus" }>;
export type PlacesEvent = Extract<EmbedEvent, { type: "places" }>;

export interface MapChapter {
  plan: ShallowRef<PlanEvent | null>;
  focus: ShallowRef<FocusEvent | null>;
  /** What a search found, and the result the reader points at. */
  places: ShallowRef<PlacesEvent | null>;
  placeFocus: ShallowRef<string | null>;
  /** The chapter's copy, and its panel, over the map: what the map frames around. */
  text: ShallowRef<HTMLElement | null>;
  panel: ShallowRef<HTMLElement | null>;
}

const chapter = (): MapChapter => ({
  plan: shallowRef(null),
  focus: shallowRef(null),
  places: shallowRef(null),
  placeFocus: shallowRef(null),
  text: shallowRef(null),
  panel: shallowRef(null),
});

const chapters: Record<ChapterId, MapChapter> = {
  directions: chapter(),
  transit: chapter(),
  search: chapter(),
};

export const CHAPTER_IDS = Object.keys(chapters) as ChapterId[];

export function useMapChapters() {
  return chapters;
}

const groupTitle = shallowRef<HTMLElement | null>(null);
/** The title over Directions and Transit: the chapters' open side starts under it. */
export function useGroupTitle() {
  return groupTitle;
}
