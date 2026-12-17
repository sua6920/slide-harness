// Exercises the AI path end to end with the network intercepted, checking the
// exact request shapes sent to OpenAI and Gemini and how replies are used.
import { afterEach, describe, expect, it } from "vitest";
import { splitMarkdown } from "@/lib/markdown";
import { runPipeline } from "@/lib/pipeline";
import { DEFAULT_SETTINGS } from "@/lib/settings";

const MD = `# Demo Project

Intro paragraph that is long enough to become its own section in the deck, with real words in it.

## Caching

- Redis cache, TTL 1h → p95 2.8s → 1.6s
- invalidation on write

## Sync worker

1. Fetch assignments
2. Upsert tasks
3. Notify users`;

type Call = { url: string; headers: Record<string, string>; body: any };
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
function openaiReply(obj: unknown) {
  return json({ output: [{ type: "reasoning", summary: [] }, { type: "message", content: [{ type: "output_text", text: JSON.stringify(obj) }] }] });
}

describe("AI pipeline", () => {
  it("sends well-formed requests and uses the editor, gate and designer results", async () => {
    const calls: Call[] = [];
    let geminiAttempts = 0;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, headers: init.headers as Record<string, string>, body });
      if (url.startsWith("https://api.openai.com/v1/responses")) {
        const name = body.text.format.name;
        if (name === "slide_content") {
          const isCache = JSON.stringify(body.input).includes("Redis");
          return openaiReply({
            title: isCache ? "Caching" : "Sync worker",
            // The first headline is deliberately bad so the readability gate must repair it.
            headline: isCache ? "Redis cache → faster" : "A background worker keeps every task up to date.",
            points: isCache
              ? ["Results are kept in a fast in-memory store for one hour.", "The slowest page loads went from 2.8 to 1.6 seconds."]
              : ["The worker fetches new assignments.", "It updates or creates matching tasks.", "It notifies students about changes."],
            glossary: [{ term: "Redis", plain: "An in-memory database used as a cache." }],
            sources: ["Redis cache, TTL 1h"],
            contentType: isCache ? "metric" : "process",
            speakerNotes: "Notes for the presenter.",
            visualIdea: "A stopwatch made of light.",
          });
        }
        if (name === "repair") return openaiReply({ sentences: ["A Redis cache made the slowest pages about forty percent faster."] });
        if (name === "deck_frame")
          return openaiReply({
            deckTitle: "Demo Project", coverSubtitle: "A planner that keeps students ahead of deadlines.", coverNotes: "Hi.", coverVisual: "A sunrise.",
            closingTitle: "Key takeaways", closingHeadline: "Small changes made the app faster and calmer.",
            closingPoints: ["Caching cut load times.", "The worker keeps data fresh.", "Students get timely reminders."], closingNotes: "Bye.", closingVisual: "A calm desk.",
          });
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        geminiAttempts++;
        // First attempt rejects the schema field, to exercise the fallback.
        if (geminiAttempts === 1) return json({ error: { code: 400, message: 'Invalid JSON payload received. Unknown name "responseJsonSchema"' } }, 400);
        return json({
          candidates: [{
            content: { parts: [
              { text: "thinking...", thought: true },
              { text: JSON.stringify({
                theme: { name: "Night Lab", background: "#101418", surface: "#1A2027", primary: "#FFFFFF", accent: "#22D3EE", text: "#E5E7EB", muted: "#94A3B8", headingFont: "Space Grotesk", bodyFont: "Inter", imageStyle: "moody 3D render" },
                slides: [
                  { index: 0, layout: "cover", imagePrompt: "p0" },
                  { index: 1, layout: "cards", imagePrompt: "p1" },
                  { index: 2, layout: "steps", imagePrompt: "p2" },
                  { index: 3, layout: "statement", imagePrompt: "p3" },
                  { index: 4, layout: "closing", imagePrompt: "p4" },
                ],
              }) },
            ] },
          }],
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    }) as typeof fetch;

    const sections = splitMarkdown(MD);
    const deck = await runPipeline({
      sections, markdown: MD, fileName: "demo.md", mode: "ai", onUpdate: () => undefined,
      settings: { ...DEFAULT_SETTINGS, openaiKey: "sk-test", geminiKey: "AIza-test", generateImages: false },
    });

    // OpenAI request shape.
    const oa = calls.filter((c) => c.url.includes("openai"));
    expect(oa[0].headers.Authorization).toBe("Bearer sk-test");
    expect(oa[0].body.model).toBe(DEFAULT_SETTINGS.openaiModel);
    expect(oa[0].body.reasoning).toEqual({ effort: "low" });
    expect(oa[0].body.text.format).toMatchObject({ type: "json_schema", strict: true });
    expect(oa[0].body.text.format.schema.additionalProperties).toBe(false);
    expect(oa.some((c) => c.body.text.format.name === "repair")).toBe(true);

    // Gemini request shape and schema fallback.
    const gm = calls.filter((c) => c.url.includes("googleapis"));
    expect(gm[0].url).toBe(`https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_SETTINGS.geminiTextModel}:generateContent`);
    expect(gm[0].headers["x-goog-api-key"]).toBe("AIza-test");
    expect(gm[0].body.generationConfig.responseJsonSchema).toBeDefined();
    expect(gm[1].body.generationConfig.responseSchema).toBeDefined();

    // Results used.
    expect(deck.mode).toBe("ai");
    expect(deck.theme.name).toBe("Night Lab");
    expect(deck.slides.map((s) => s.layout)).toEqual(["cover", "cards", "steps", "statement", "closing"]);
    const cache = deck.slides.find((s) => s.content?.title === "Caching")!;
    expect(cache.content?.headline).toBe("A Redis cache made the slowest pages about forty percent faster.");
    const texts = cache.elements.filter((e) => e.kind === "text").map((e) => (e as { text: string }).text).join(" | ");
    expect(texts).toContain("forty percent");
    expect(texts).toContain("Redis: An in-memory database");
    expect(deck.slides[0].elements.some((e) => e.kind === "text" && e.text === "A planner that keeps students ahead of deadlines.")).toBe(true);
  });

  it("falls back to local rules for one failing section without losing the deck", async () => {
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      if (body.text?.format?.name === "slide_content" && JSON.stringify(body.input).includes("Redis")) {
        return json({ error: { message: "Bad request: something odd" } }, 400);
      }
      if (body.text?.format?.name === "slide_content")
        return openaiReply({ title: "T", headline: "A complete headline sentence.", points: ["One complete point here."], glossary: [], sources: [], contentType: "concept", speakerNotes: "", visualIdea: "" });
      return json({ error: { message: "nope" } }, 400);
    }) as typeof fetch;
    const steps: string[][] = [];
    const deck = await runPipeline({
      sections: splitMarkdown(MD), markdown: MD, fileName: "demo.md", mode: "ai",
      onUpdate: (s) => steps.push(s.flatMap((x) => x.warnings ?? [])),
      settings: { ...DEFAULT_SETTINGS, openaiKey: "sk-test", geminiKey: "", generateImages: false },
    });
    expect(deck.slides.length).toBe(5);
    expect(steps[steps.length - 1].join(" ")).toMatch(/Caching.*local rules/);
  });
});
