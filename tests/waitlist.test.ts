import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { createEvent, type H3Event } from "h3";
import { clearIpLocationCache } from "../server/utils/ip2location";

function makeEvent(headers: Record<string, string> = {}, remoteAddress = "127.0.0.1") {
  const socket = new Socket();
  Object.defineProperty(socket, "remoteAddress", { value: remoteAddress });
  const req = new IncomingMessage(socket);
  req.headers = headers;
  const res = new ServerResponse(req);
  return createEvent(req, res);
}

describe("POST /api/waitlist", () => {
  let fetchAppsScript: ReturnType<typeof vi.fn>;
  let readBodyMock: ReturnType<typeof vi.fn>;
  let runtimeConfig: { waitlistScriptUrl?: string; ip2locationApiKey?: string };
  let handler: (event: H3Event) => Promise<{ ok: true; duplicate: boolean; message: string }>;

  beforeEach(async () => {
    clearIpLocationCache();
    vi.resetModules();

    fetchAppsScript = vi.fn().mockResolvedValue({ ok: true, duplicate: false });
    readBodyMock = vi.fn().mockResolvedValue({
      name: "Ada Lovelace",
      email: "Ada@Example.com",
      variant: "A",
    });
    runtimeConfig = {
      waitlistScriptUrl: "https://script.google.com/macros/s/test/exec",
      ip2locationApiKey: "test-key",
    };

    vi.stubGlobal("defineEventHandler", (fn: unknown) => fn);
    vi.stubGlobal("readBody", readBodyMock);
    vi.stubGlobal("createError", (opts: { statusCode?: number; statusMessage?: string; message?: string }) =>
      Object.assign(new Error(opts.message || opts.statusMessage || "Error"), opts),
    );
    vi.stubGlobal("useRuntimeConfig", () => runtimeConfig);
    vi.stubGlobal("$fetch", fetchAppsScript);

    const mod = await import("../server/api/waitlist.post");
    handler = mod.default as typeof handler;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("captures the visitor's IP, resolves country via IP2Location, and posts both to Apps Script", async () => {
    const ip2locFetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          ip: "8.8.8.8",
          country_code: "US",
          country_name: "United States of America",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const event = makeEvent({ "x-nf-client-connection-ip": "8.8.8.8" });
    const res = await handler(event);

    expect(res).toEqual({
      ok: true,
      duplicate: false,
      message: "Thanks! You're on the waitlist.",
    });

    expect(ip2locFetch).toHaveBeenCalledWith(
      "https://api.ip2location.io/?ip=8.8.8.8",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ Authorization: "Bearer test-key" }),
      }),
    );

    expect(fetchAppsScript).toHaveBeenCalledTimes(1);
    const [url, options] = fetchAppsScript.mock.calls[0]!;
    expect(url).toBe("https://script.google.com/macros/s/test/exec");
    expect(options.body).toEqual(
      expect.objectContaining({
        name: "Ada Lovelace",
        email: "ada@example.com",
        variant: "A",
        ip: "8.8.8.8",
        country: "United States of America",
        countryCode: "US",
      }),
    );
    expect(typeof options.body.ts).toBe("string");
  });

  it("still submits the signup with IP when IP2Location lookup fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network down"));

    const event = makeEvent({ "x-nf-client-connection-ip": "1.1.1.1" });
    const res = await handler(event);

    expect(res.ok).toBe(true);
    expect(fetchAppsScript).toHaveBeenCalledTimes(1);
    expect(fetchAppsScript.mock.calls[0]![1].body).toEqual(
      expect.objectContaining({
        email: "ada@example.com",
        ip: "1.1.1.1",
        country: "",
        countryCode: "",
      }),
    );
  });
});
