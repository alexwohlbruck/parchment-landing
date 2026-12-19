import { describe, expect, it, vi } from "vitest";
import { parseLegalMarkdown, resolveLegalHref } from "../app/lib/legal/legal-markdown";
import { fetchLegalDocument, LEGAL_SOURCE_URL } from "../app/lib/legal/legal-source";

describe("parseLegalMarkdown", () => {
  it("parses headings, wrapped list items, inline marks and tables", () => {
    const blocks = parseLegalMarkdown(
      [
        "# Privacy policy",
        "",
        "- **Email address** (required). We use it",
        "  to sign you in.",
        "- See [Terms](/terms) and `api.parchment.app`.",
        "",
        "| Who | Why |",
        "| --- | --- |",
        "| Neon | Database |",
      ].join("\n"),
    );
    expect(blocks[0]).toEqual({ type: "heading", level: 1, id: "privacy-policy", content: [{ type: "text", text: "Privacy policy" }] });
    expect(blocks[1]).toEqual({
      type: "list",
      items: [
        [
          { type: "strong", text: "Email address" },
          { type: "text", text: " (required). We use it to sign you in." },
        ],
        [
          { type: "text", text: "See " },
          { type: "link", text: "Terms", href: "/terms" },
          { type: "text", text: " and " },
          { type: "code", text: "api.parchment.app" },
          { type: "text", text: "." },
        ],
      ],
    });
    expect(blocks[2]).toMatchObject({ type: "table", rows: [[[{ text: "Neon" }], [{ text: "Database" }]]] });
  });
});

describe("resolveLegalHref", () => {
  it("keeps the legal pages local and sends other app paths to the map app", () => {
    expect(resolveLegalHref("/privacy", "https://map.parchment.app")).toBe("/privacy");
    expect(resolveLegalHref("/delete-account", "https://map.parchment.app/")).toBe("https://map.parchment.app/delete-account");
    expect(resolveLegalHref("#ask", "https://map.parchment.app")).toBe("#ask");
    expect(resolveLegalHref("mailto:a@b.c", "https://map.parchment.app")).toBe("mailto:a@b.c");
  });
});

describe("fetchLegalDocument", () => {
  it("fetches the document from the parchment repo", async () => {
    const fetcher = vi.fn(async () => new Response("# Terms of Service\n\nHello"));
    await expect(fetchLegalDocument("terms", fetcher)).resolves.toContain("Hello");
    expect(fetcher).toHaveBeenCalledWith(`${LEGAL_SOURCE_URL}/terms-of-service.md`);
  });

  it("fails on an error response or a body that isn't the document", async () => {
    await expect(fetchLegalDocument("privacy", async () => new Response("nope", { status: 404 }))).rejects.toThrow("404");
    await expect(fetchLegalDocument("privacy", async () => new Response("<html>"))).rejects.toThrow("not a Markdown document");
  });
});
