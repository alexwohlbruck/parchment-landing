/**
 * The chapters' endpoints (`/api/live-plans`, `/api/story-city`) answer this
 * site's own pages, and nobody else: a request has to come from one of the
 * site's origins, by its `Origin` header (cross-origin fetches and every
 * POST carry it), else its `Referer` (a same-origin GET carries no Origin,
 * but does carry the page it came from), else the page's own server
 * rendering it (which says so with a secret only the server holds).
 *
 * This keeps other sites from building on the endpoints from their visitors'
 * browsers, and casual scrapers off them. It cannot stop a determined script,
 * which can send any header it likes: what bounds the cost of those is the
 * planning budget in live-plans.ts.
 *
 * The origins are `LANDING_ORIGINS` (comma-separated) or the defaults below,
 * and always the address the request itself was made to, so a deploy preview
 * or a local server works without listing it.
 */
import type { H3Event } from "h3";

const DEFAULT_ORIGINS = ["https://parchment.app", "https://www.parchment.app"];

let origins: Set<string> | null = null;
function allowedOrigins() {
  origins ??= new Set(
    (process.env.LANDING_ORIGINS?.split(",") ?? DEFAULT_ORIGINS).map((o) => o.trim().replace(/\/+$/, "")).filter(Boolean),
  );
  return origins;
}

function originOf(url: string | undefined) {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** Throws 403 unless the request came from one of the site's own pages. */
export function requirePageOrigin(event: H3Event) {
  const internal = useRuntimeConfig(event).internalKey as string | undefined;
  if (internal && getHeader(event, "x-landing-internal") === internal) return;
  const from = originOf(getHeader(event, "origin")) ?? originOf(getHeader(event, "referer"));
  if (from && (allowedOrigins().has(from) || from === getRequestURL(event).origin)) return;
  throw createError({ statusCode: 403, statusMessage: "Not from this site" });
}

/**
 * The client's address, for the per-visitor budget: Netlify's own header
 * for it, which a client cannot set; else the connection's. Not
 * X-Forwarded-For, whose first entry the client writes. The page rendering
 * on the server passes its visitor's on (`x-landing-visitor`, honoured only
 * with the internal key), so the visitor is counted, not the server.
 */
export function clientKey(event: H3Event) {
  const internal = useRuntimeConfig(event).internalKey as string | undefined;
  if (internal && getHeader(event, "x-landing-internal") === internal) {
    const visitor = getHeader(event, "x-landing-visitor");
    if (visitor) return visitor;
  }
  return getHeader(event, "x-nf-client-connection-ip") ?? getRequestIP(event) ?? "unknown";
}
