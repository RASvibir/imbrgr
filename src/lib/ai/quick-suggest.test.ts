import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { suggestAltText, suggestCaption, suggestTags } from "./quick-suggest";

describe("quick-suggest provider cascade", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
    delete process.env.OLLAMA_API_KEY;
    delete process.env.GROQ_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODEL;
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.unstubAllGlobals();
  });

  it("uses gemini when ollama and groq fail", async () => {
    process.env.GROQ_API_KEY = "groq-test-key";
    process.env.GEMINI_API_KEY = "gemini-test-key";

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes("/api/chat")) {
        return new Response("ollama down", { status: 503 });
      }
      if (url.includes("api.groq.com")) {
        return new Response("groq down", { status: 500 });
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "Golden sunset over calm ocean" }] } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const caption = await suggestCaption("a very long context describing a sunset over the ocean");
    expect(caption).toBe("Golden sunset over calm ocean");

    const geminiCall = fetchMock.mock.calls.find(([url]) =>
      String(url).includes("generativelanguage.googleapis.com"),
    );
    expect(geminiCall).toBeDefined();
    expect(String(geminiCall?.[0])).toContain(
      "/v1beta/models/gemini-flash-latest:generateContent?key=gemini-test-key",
    );
    const body = JSON.parse(String((geminiCall?.[1] as RequestInit | undefined)?.body));
    expect(body.generationConfig).toEqual({ maxOutputTokens: 48, temperature: 0.4 });
  });

  it("respects GEMINI_MODEL override when falling back to gemini", async () => {
    process.env.GEMINI_API_KEY = "gemini-test-key";
    process.env.GEMINI_MODEL = "gemini-2.5-flash-lite";

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes("/api/chat")) {
        throw new Error("ECONNREFUSED");
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "sunset, ocean, golden" }] } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const tags = await suggestTags("sunset ocean");
    expect(tags).toEqual(["sunset", "ocean", "golden"]);

    const geminiCall = fetchMock.mock.calls.find(([url]) =>
      String(url).includes("generativelanguage.googleapis.com"),
    );
    expect(String(geminiCall?.[0])).toContain(
      "/v1beta/models/gemini-2.5-flash-lite:generateContent?key=gemini-test-key",
    );
  });

  it("falls through to truncation when no gemini key is configured and earlier tiers fail", async () => {
    const fetchMock = vi.fn(async () => new Response("down", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    const longContext = "a".repeat(120);
    expect(await suggestCaption(longContext)).toBe("a".repeat(80));
    expect(await suggestAltText(longContext)).toBe("a".repeat(80));
    expect(await suggestTags(longContext)).toEqual([]);
  });

  it("falls through to truncation when ollama, groq, and gemini all fail", async () => {
    process.env.GROQ_API_KEY = "groq-test-key";
    process.env.GEMINI_API_KEY = "gemini-test-key";

    const fetchMock = vi.fn(async () => new Response("error", { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);

    const longContext = "b".repeat(120);
    expect(await suggestCaption(longContext)).toBe("b".repeat(80));
    expect(await suggestAltText(longContext)).toBe("b".repeat(80));
    expect(await suggestTags(longContext)).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(9);
  });
});
