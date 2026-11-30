/**
 * The ONE city the page's live story is told in: the hero's flight lands
 * there, and every chapter — Directions, Transit, Search — plans, searches
 * and frames its camera there. Nothing picks a city of its own.
 *
 * It is the reader's (useVisitorCity: their IP's, or `?near=`, else New
 * York), unless that city cannot be planned: then New York, from a recording
 * (server/utils/live-plans.ts). Decided as early as it can be —
 * while the page is rendered, when the server already knows — and otherwise
 * once the plans arrive, if the reader is still on the hero (MapStory moves
 * the story home then, with nothing on screen jumping). Past that, the
 * story stays where it is and its chapters wait rather than show another city.
 *
 * `plans` are the city's plans (`/api/live-plans`), fetched the moment the
 * page is up; `delivered` is them once they are known to be for this city.
 */
import type { EmbedLivePlans } from "~/lib/embed-protocol";
import { DEFAULT_CITY, type StoryCity } from "~/lib/story-scenes";

export type LivePlans = EmbedLivePlans & { center: [number, number]; plannedAt: string };

/** How far from the story city's centre anything it shows may be. */
export const STORY_RADIUS_KM = 60;

export function kmBetween([lng1, lat1]: [number, number], [lng2, lat2]: [number, number]) {
  const k = Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180);
  return Math.hypot((lng2 - lng1) * k, lat2 - lat1) * 111.32;
}

/** `lat,lng,Name`, as the API and the components take a city. */
export const nearOf = (city: StoryCity) => `${city.center[1]},${city.center[0]},${city.name}`;

const plans = shallowRef<LivePlans | null>(null);
const delivered = shallowRef<LivePlans | null>(null);
let loading: Promise<void> | null = null;

export function useStoryCity() {
  const visitor = useVisitorCity();
  const city = useState<StoryCity>("story-city", () => visitor.value);
  return { city, plans, delivered, NEW_YORK: DEFAULT_CITY };
}

/** Fetch the city's plans, once. */
export function loadLivePlans(near: string) {
  loading ??= $fetch<LivePlans>("/api/live-plans", { query: { near } })
    .then((value) => void (plans.value = value))
    .catch(() => void (plans.value = null));
  return loading;
}
