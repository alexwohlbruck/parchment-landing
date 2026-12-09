import { afterEach, describe, expect, it, vi } from "vitest";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { createEvent } from "h3";
import {
  clearIpLocationCache,
  getClientIp,
  isPublicIp,
  lookupIp2Location,
  normalizeIp,
} from "../server/utils/ip2location";

function makeEvent(headers: Record<string, string> = {}, remoteAddress = "127.0.0.1") {
  const socket = new Socket();
  Object.defineProperty(socket, "remoteAddress", { value: remoteAddress });
  const req = new IncomingMessage(socket);
  req.headers = headers;
  const res = new ServerResponse(req);
  return createEvent(req, res);
}

afterEach(() => {
  clearIpLocationCache();
  vi.restoreAllMocks();
});

describe("normalizeIp", () => {
  it("normalizes IPv4, IPv6, IPv4-mapped IPv6, and comma-separated values", () => {
    expect(normalizeIp("8.8.8.8")).toBe("8.8.8.8");
    expect(normalizeIp(" 2001:4860:4860::8888 ")).toBe("2001:4860:4860::8888");
    expect(normalizeIp("::ffff:203.0.113.5")).toBe("203.0.113.5");
    expect(normalizeIp("198.51.100.7, 10.0.0.1")).toBe("198.51.100.7");
    expect(normalizeIp("203.0.113.5:54321")).toBe("203.0.113.5");
    expect(normalizeIp("[2001:4860:4860::8888]:443")).toBe("2001:4860:4860::8888");
  });

  it("rejects empty or invalid IP strings", () => {
    expect(normalizeIp("")).toBeUndefined();
    expect(normalizeIp(undefined)).toBeUndefined();
    expect(normalizeIp("not-an-ip")).toBeUndefined();
    expect(normalizeIp("999.999.999.999")).toBeUndefined();
  });
});

describe("getClientIp", () => {
  it("prefers Netlify's x-nf-client-connection-ip over x-forwarded-for", () => {
    const event = makeEvent({
      "x-nf-client-connection-ip": "8.8.8.8",
      "x-forwarded-for": "1.1.1.1",
    });
    expect(getClientIp(event)).toBe("8.8.8.8");
  });

  it("falls back to x-forwarded-for when Netlify header is absent", () => {
    const event = makeEvent({
      "x-forwarded-for": "1.1.1.1, 10.0.0.2",
    });
    expect(getClientIp(event)).toBe("1.1.1.1");
  });

  it("falls back to socket remoteAddress", () => {
    const event = makeEvent({}, "::ffff:9.9.9.9");
    expect(getClientIp(event)).toBe("9.9.9.9");
  });
});

describe("isPublicIp", () => {
  it("returns true for public IPv4 and IPv6 addresses", () => {
    expect(isPublicIp("8.8.8.8")).toBe(true);
    expect(isPublicIp("1.1.1.1")).toBe(true);
    expect(isPublicIp("2001:4860:4860::8888")).toBe(true);
  });

  it("returns false for loopback, private, link-local, CGNAT, and reserved ranges", () => {
    for (const ip of [
      "127.0.0.1",
      "10.0.0.5",
      "172.16.0.1",
      "192.168.1.10",
      "169.254.1.1",
      "100.64.0.1",
      "0.0.0.0",
      "224.0.0.1",
      "::1",
      "::",
      "fc00::1",
      "fe80::1",
      "2001:db8::1",
    ]) {
      expect(isPublicIp(ip), `expected ${ip} to be non-public`).toBe(false);
    }
  });
});

describe("lookupIp2Location", () => {
  it("queries the keyless IP2Location.io API and caches the result", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          ip: "8.8.8.8",
          country_code: "US",
          country_name: "United States of America",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const first = await lookupIp2Location("8.8.8.8", { fetchImpl: fetchMock });
    const second = await lookupIp2Location("8.8.8.8", { fetchImpl: fetchMock });

    expect(first).toEqual({
      country: "United States of America",
      countryCode: "US",
    });
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.ip2location.io/?ip=8.8.8.8");
    expect((init?.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("sends Bearer Authorization header when an API key is provided", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          ip: "1.1.1.1",
          country_code: "AU",
          country_name: "Australia",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const result = await lookupIp2Location("1.1.1.1", {
      apiKey: "test-secret-key",
      fetchImpl: fetchMock,
    });

    expect(result).toEqual({ country: "Australia", countryCode: "AU" });
    const [, init] = fetchMock.mock.calls[0]!;
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      "Bearer test-secret-key",
    );
  });

  it("skips external requests for private or invalid IPs", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    expect(await lookupIp2Location("127.0.0.1", { fetchImpl: fetchMock })).toBeNull();
    expect(await lookupIp2Location("::1", { fetchImpl: fetchMock })).toBeNull();
    expect(await lookupIp2Location("192.168.0.1", { fetchImpl: fetchMock })).toBeNull();
    expect(await lookupIp2Location(undefined, { fetchImpl: fetchMock })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("degrades gracefully on API error, non-200 status, or network failure", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const errFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({ error: { error_code: 10007, error_message: "Quota exceeded" } }),
        { status: 429 },
      ),
    );
    expect(await lookupIp2Location("8.8.4.4", { fetchImpl: errFetch })).toBeNull();

    const throwFetch = vi.fn<typeof fetch>().mockRejectedValue(new Error("timeout"));
    expect(await lookupIp2Location("9.9.9.9", { fetchImpl: throwFetch })).toBeNull();
  });

  it("treats placeholder dash values from IP2Location as unknown", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          ip: "8.8.4.4",
          country_code: "-",
          country_name: "-",
        }),
        { status: 200 },
      ),
    );

    expect(await lookupIp2Location("8.8.4.4", { fetchImpl: fetchMock })).toBeNull();
  });
});
