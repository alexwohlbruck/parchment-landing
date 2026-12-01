/**
 * The page's colour theme: light paper or the night variant.
 *
 * Follows the system unless the reader has picked one with the toggle, which
 * is remembered. The `dark` class on <html> is what the stylesheet keys off;
 * an inline script in the head (nuxt.config) sets it before first paint, so a
 * dark-mode reader never sees a flash of paper. This keeps Vue's view of it in
 * step and lets live parts of the page (the map, the app's components) follow.
 *
 * Client-only in effect: the server cannot know the reader's preference, so
 * anything that renders differently per theme is either CSS (`dark:`), or
 * already client-only (the map, the component frames).
 */
export const THEME_STORAGE_KEY = "parchment-landing-theme";

type Choice = "light" | "dark" | "system";

export function useSiteTheme() {
  const choice = useState<Choice>("site-theme-choice", () => "system");
  const systemDark = useState<boolean>("site-theme-system", () => false);
  const isDark = computed(() => (choice.value === "system" ? systemDark.value : choice.value === "dark"));

  function apply() {
    if (import.meta.client) document.documentElement.classList.toggle("dark", isDark.value);
  }

  function set(next: Choice) {
    choice.value = next;
    try {
      if (next === "system") localStorage.removeItem(THEME_STORAGE_KEY);
      else localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Private mode or blocked storage: the choice lasts for the visit.
    }
    apply();
  }

  /** Flip between light and dark (an explicit choice from then on). */
  function toggle() {
    set(isDark.value ? "light" : "dark");
  }

  /** Read the stored choice and the system preference; call once on mount. */
  function init() {
    if (!import.meta.client) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    systemDark.value = media.matches;
    media.addEventListener("change", (e) => {
      systemDark.value = e.matches;
      apply();
    });
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === "light" || stored === "dark") choice.value = stored;
    } catch {
      // Storage unavailable: follow the system.
    }
    apply();
  }

  return { isDark, choice, set, toggle, init };
}
