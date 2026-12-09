import { getClientIp, lookupIp2Location } from "../utils/ip2location";

const memorySubmissions: Array<{
  name: string;
  email: string;
  variant: "A" | "B";
  ts: string;
  ip?: string;
  country?: string;
  countryCode?: string;
}> = [];

// Simple in-memory rate limiter per IP
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const RATE_LIMIT_MAX = 5; // max submissions per IP per window
const ipToTimestamps: Map<string, number[]> = new Map();

/**
 * What a signup reports back.
 *
 * `duplicate` is the part the page actually branches on. Both paths below have
 * always known whether an address was already on the list — the Apps Script
 * returns it, and the in-memory backstop checks for it — and both used to
 * spend that knowledge writing one of two English sentences into `message`,
 * which left the client unable to tell the two apart without matching on
 * prose. The flag is the answer; the sentence is one rendering of it, kept so
 * an older client still has something to show.
 */
export interface WaitlistResult {
  ok: true;
  duplicate: boolean;
  message: string;
}

function result(duplicate: boolean): WaitlistResult {
  return {
    ok: true,
    duplicate,
    message: duplicate
      ? "You're already on the waitlist."
      : "Thanks! You're on the waitlist.",
  };
}

// Backstop store used when the waitlist endpoint isn't configured or the
// request to it fails, so a signup is never lost to an unhandled error.
function recordInMemory(entry: {
  name: string;
  email: string;
  variant: "A" | "B";
  ip?: string;
  country?: string;
  countryCode?: string;
}) {
  const already = memorySubmissions.some((s) => s.email === entry.email);
  if (!already) {
    memorySubmissions.push({ ...entry, ts: new Date().toISOString() });
  }
  return result(already);
}

export default defineEventHandler(async (event) => {
  const body = await readBody<{
    name?: string;
    email?: string;
    variant?: "A" | "B";
  }>(event);
  const name = (body?.name || "").trim();
  const email = body?.email?.trim().toLowerCase() || "";
  const variant = (body?.variant || "A") as "A" | "B";

  // Backend validation
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;
  if (!name || name.length > 100) {
    throw createError({
      statusCode: 400,
      statusMessage: "Invalid name",
      message: "Invalid name",
    });
  }
  if (!email || !emailRegex.test(email)) {
    throw createError({
      statusCode: 400,
      statusMessage: "Invalid email",
      message: "Invalid email",
    });
  }

  const ip = getClientIp(event);
  // Rate limit by IP
  const ipKey = ip || "unknown";
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const timestamps = ipToTimestamps.get(ipKey) || [];
  const recent = timestamps.filter((t) => t > windowStart);
  if (recent.length >= RATE_LIMIT_MAX) {
    throw createError({
      statusCode: 429,
      statusMessage: "Too Many Requests",
      message: "Please try again later.",
    });
  }
  recent.push(now);
  ipToTimestamps.set(ipKey, recent);

  const config = useRuntimeConfig(event);
  const scriptUrl = config.waitlistScriptUrl as string | undefined;
  const ip2locationApiKey = config.ip2locationApiKey as string | undefined;

  const location = await lookupIp2Location(ip, { apiKey: ip2locationApiKey });
  const country = location?.country || undefined;
  const countryCode = location?.countryCode || undefined;

  // No endpoint configured (e.g. local dev) — use the in-memory backstop.
  if (!scriptUrl) {
    return recordInMemory({
      name,
      email,
      variant,
      ip,
      country,
      countryCode,
    });
  }

  // Forward to the Google Apps Script web app (see scripts/waitlist-apps-script.gs).
  // Sends JSON with `name`, `email`, `variant`, `ts`, `ip`, `country`, and
  // `countryCode`, and expects `{ ok: boolean, duplicate?: boolean }`. If the
  // call fails for any reason, log it and fall back to memory rather than
  // losing the signup.
  try {
    const upstream = await $fetch<{ ok?: boolean; duplicate?: boolean }>(
      scriptUrl,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: {
          name,
          email,
          variant,
          ts: new Date().toISOString(),
          ip: ip || "",
          country: country || "",
          countryCode: countryCode || "",
        },
      }
    );
    if (!upstream?.ok) {
      throw new Error("Waitlist endpoint returned a non-ok response");
    }
    return result(Boolean(upstream.duplicate));
  } catch (err) {
    console.error(
      "[waitlist] Apps Script submission failed; falling back to in-memory store:",
      err
    );
    return recordInMemory({
      name,
      email,
      variant,
      ip,
      country,
      countryCode,
    });
  }
});
