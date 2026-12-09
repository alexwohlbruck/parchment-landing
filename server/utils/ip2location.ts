import { isIP } from "node:net";
import { getHeader, getRequestIP, type H3Event } from "h3";

export interface IpLocation {
  country: string;
  countryCode: string;
}

interface Ip2LocationApiResponse {
  country_code?: string | null;
  country_name?: string | null;
  error?: {
    error_code?: number;
    error_message?: string;
  };
}

interface CacheEntry {
  value: IpLocation | null;
  expiresAt: number;
}

const IP2LOCATION_ENDPOINT = "https://api.ip2location.io/";
const DEFAULT_TIMEOUT_MS = 2500;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const CACHE_MAX_ENTRIES = 500;

const locationCache = new Map<string, CacheEntry>();

export function clearIpLocationCache(): void {
  locationCache.clear();
}

/**
 * Normalize a raw IP string (header value or socket address) into a plain,
 * validated IPv4 or IPv6 address, or `undefined` if it is missing or invalid.
 */
export function normalizeIp(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  let candidate = raw.split(",")[0]?.trim() ?? "";
  if (!candidate) return undefined;

  // Unwrap bracketed IPv6, e.g. "[2001:db8::1]" or "[2001:db8::1]:443"
  if (candidate.startsWith("[")) {
    const closeBracket = candidate.indexOf("]");
    if (closeBracket !== -1) {
      candidate = candidate.slice(1, closeBracket);
    }
  } else if (candidate.includes(".") && candidate.includes(":")) {
    // Handle IPv4-mapped IPv6 ("::ffff:203.0.113.5") and IPv4 with port ("203.0.113.5:54321")
    if (candidate.toLowerCase().startsWith("::ffff:")) {
      const mapped = candidate.slice(7);
      if (isIP(mapped) === 4) {
        candidate = mapped;
      }
    } else if (candidate.indexOf(":") === candidate.lastIndexOf(":")) {
      const host = candidate.slice(0, candidate.indexOf(":"));
      if (isIP(host) === 4) {
        candidate = host;
      }
    }
  }

  return isIP(candidate) !== 0 ? candidate : undefined;
}

/**
 * Resolve the visitor's client IP address.
 *
 * Prefers Netlify's unspoofable `x-nf-client-connection-ip` header when
 * deployed on Netlify, falling back to `X-Forwarded-For` / socket address
 * for local development or other proxies.
 */
export function getClientIp(event: H3Event): string | undefined {
  const netlifyIp = normalizeIp(getHeader(event, "x-nf-client-connection-ip"));
  if (netlifyIp) return netlifyIp;

  return normalizeIp(getRequestIP(event, { xForwardedFor: true }));
}

function isPublicIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b, c] = parts as [number, number, number, number];

  if (a === 0) return false; // 0.0.0.0/8 unspecified
  if (a === 10) return false; // 10.0.0.0/8 private
  if (a === 100 && b >= 64 && b <= 127) return false; // 100.64.0.0/10 CGNAT
  if (a === 127) return false; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return false; // 169.254.0.0/16 link-local
  if (a === 172 && b >= 16 && b <= 31) return false; // 172.16.0.0/12 private
  if (a === 192 && b === 0 && c === 0) return false; // 192.0.0.0/24 IETF protocol
  if (a === 192 && b === 0 && c === 2) return false; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return false; // 192.168.0.0/16 private
  if (a === 198 && (b === 18 || b === 19)) return false; // 198.18.0.0/15 benchmarking
  if (a === 198 && b === 51 && c === 100) return false; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return false; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return false; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved

  return true;
}

function isPublicIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::" || lower === "::1") return false;
  if (lower.startsWith("::ffff:")) {
    const mapped = lower.slice(7);
    if (isIP(mapped) === 4) return isPublicIpv4(mapped);
  }
  // Unique local (fc00::/7), link-local (fe80::/10), multicast (ff00::/8)
  if (/^f[cd][0-9a-f]{2}:/.test(lower)) return false;
  if (/^fe[89ab][0-9a-f]:/.test(lower)) return false;
  if (/^ff[0-9a-f]{2}:/.test(lower)) return false;
  // Documentation (2001:db8::/32)
  if (lower.startsWith("2001:db8:") || lower.startsWith("2001:0db8:")) return false;

  return true;
}

/**
 * Returns true if `ip` is a publicly routable IPv4 or IPv6 address worth
 * looking up in IP2Location (skips localhost, LAN, and reserved addresses).
 */
export function isPublicIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return isPublicIpv4(ip);
  if (version === 6) return isPublicIpv6(ip);
  return false;
}

function cleanField(value: string | null | undefined): string {
  const trimmed = (value ?? "").trim();
  return trimmed && trimmed !== "-" ? trimmed : "";
}

function setCache(ip: string, value: IpLocation | null, now: number): void {
  if (locationCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = locationCache.keys().next().value;
    if (oldestKey !== undefined) {
      locationCache.delete(oldestKey);
    }
  }
  locationCache.set(ip, { value, expiresAt: now + CACHE_TTL_MS });
}

export interface LookupIp2LocationOptions {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Look up the country for an IP address via the IP2Location.io API.
 *
 * Works out of the box on IP2Location.io's keyless tier (1,000 queries/day)
 * and uses Bearer authentication when `apiKey` is provided (50,000 queries/mo
 * on the free plan). Never throws: any network, quota, or timeout error
 * returns `null` so waitlist signups are never blocked by geolocation.
 */
export async function lookupIp2Location(
  rawIp: string | undefined,
  options: LookupIp2LocationOptions = {},
): Promise<IpLocation | null> {
  const ip = normalizeIp(rawIp);
  if (!ip || !isPublicIp(ip)) return null;

  const now = Date.now();
  const cached = locationCache.get(ip);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  const apiKey = options.apiKey?.trim();
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  try {
    const url = `${IP2LOCATION_ENDPOINT}?ip=${encodeURIComponent(ip)}`;
    const response = await fetchImpl(url, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      console.warn(
        `[ip2location] Lookup failed for ${ip} with HTTP ${response.status}`,
      );
      return null;
    }

    const data = (await response.json()) as Ip2LocationApiResponse;
    if (data?.error) {
      console.warn(
        `[ip2location] API error ${data.error.error_code ?? "unknown"}: ${data.error.error_message ?? "unknown"}`,
      );
      return null;
    }

    const countryName = cleanField(data?.country_name);
    const countryCode = cleanField(data?.country_code);
    if (!countryName && !countryCode) {
      setCache(ip, null, now);
      return null;
    }

    const result: IpLocation = {
      country: countryName || countryCode,
      countryCode,
    };
    setCache(ip, result, now);
    return result;
  } catch (err) {
    console.warn(`[ip2location] Lookup error for ${ip}:`, err);
    return null;
  }
}
