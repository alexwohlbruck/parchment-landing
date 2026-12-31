import { build } from "./ressel-release.json";
import type { ResselModule } from "./ressel";

const path = `/engines/ressel/public/${build}/ressel.mjs`;
let attempt = 0;
let pending: Promise<ResselModule> | undefined;

/** Share one import across maps. A failed module URL can stay failed for the
 * lifetime of a mobile tab, so both automatic and manual retries need new URLs. */
export function loadRessel(
  importer: (url: string) => Promise<ResselModule> = url => import(/* @vite-ignore */ url),
): Promise<ResselModule> {
  const next = () => {
    const url = new URL(path, location.origin);
    if (attempt) url.searchParams.set("retry", String(attempt));
    attempt++;
    return importer(url.href);
  };
  return pending ??= next().catch(error => {
    if (!navigator.onLine) throw error;
    return next();
  }).catch(error => {
    pending = undefined;
    throw error;
  });
}
