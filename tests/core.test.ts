import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { responseText } from "@/lib/ai/openai";
import { mapLimit, parseJSONLoose } from "@/lib/ai/http";
import { applyTheme, findEl } from "@/lib/deckOps";
import { fitFontSize } from "@/lib/fit";
import { draftContent, splitSentences } from "@/lib/heuristic";
import { buildSlide, nearestRatio, LAYOUTS, isPlaceholder } from "@/lib/layouts";
import { lintSentence } from "@/lib/lint";
import { splitMarkdown, plainText, documentTitle } from "@/lib/markdown";
import { normalizeContent, repairLayout, resolveLanguage, runPipeline } from "@/lib/pipeline";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { contrast, PRESET_THEMES, sanitizeTheme } from "@/lib/themes";
import { SLIDE_H, SLIDE_W, SlideContent } from "@/lib/types";

const sampleEn = readFileSync(path.join(__dirname, "../public/samples/sample-en.md"), "utf8");
const sampleKo = readFileSync(path.join(__dirname, "../public/samples/sample-ko.md"), "utf8");

describe("markdown splitting", () => {
  it("splits at H2 headings and keeps code fences inside their section", () => {
    const secs = splitMarkdown(sampleEn);
    const headings = secs.map((s) => s.heading);
    expect(headings).toContain("Architecture");
    expect(headings).toContain("Auth flow");
    const arch = secs.find((s) => s.heading === "Architecture")!;
    expect(arch.body).toContain("syncCourse");
    expect(secs.every((s) => s.include)).toBe(true);
  });

  it("does not treat # inside code as a heading", () => {
    const md = "# Title\n\nIntro text that is long enough to be its own section, more than eighty characters for sure.\n\n## A\n\n```py\n# comment\nx = 1\n```\n\nBody of A is here with enough words to stay a section on its own, really, even after code is removed.";
    const secs = splitMarkdown(md);
    expect(secs.map((s) => s.heading)).toEqual(["Title", "A"]);
  });

  it("extracts the document title and plain text", () => {
    expect(documentTitle(sampleEn)).toBe("StudyMate: Implementation Summary");
    expect(plainText("- **bold** and `code`\n```\nhidden\n```")).toBe("bold and code");
  });

  it("splits very long sections", () => {
    const long = `## Big\n\n${Array.from({ length: 40 }, (_, i) => `Paragraph ${i} has a sentence that is reasonably long to fill the space.`).join("\n\n")}`;
    const secs = splitMarkdown(long, { maxChars: 800 });
    expect(secs.length).toBeGreaterThan(2);
    expect(secs[0].heading).toMatch(/Big \(1\//);
  });
});

describe("readability lint", () => {
  it("flags assistant-style shorthand", () => {
    const r = lintSentence("Auth: JWT + refresh rotation → httpOnly cookie");
    const rules = r.issues.map((i) => i.rule);
    expect(rules).toContain("fragment");
    expect(rules).toContain("symbol-shorthand");
    expect(rules).toContain("undefined-acronym");
    expect(r.score).toBeLessThan(50);
  });

  it("flags slashes, bare terms and Korean note-style endings", () => {
    expect(lintSentence("SSR/ISR for course pages").issues.map((i) => i.rule)).toContain("symbol-shorthand");
    expect(lintSentence("Caching").issues[0].rule).toBe("bare-term");
    expect(lintSentence("캐시 무효화 로직 구현 완료").issues.map((i) => i.rule)).toContain("terse-ending");
  });

  it("passes a plain complete sentence and respects the glossary", () => {
    expect(lintSentence("Course pages are rendered on the server and refreshed every ten minutes.").issues).toEqual([]);
    expect(lintSentence("Each request carries a JWT that expires after fifteen minutes.", ["JWT"]).issues).toEqual([]);
    expect(lintSentence("A JSON Web Token (JWT) proves who the student is.").issues).toEqual([]);
    expect(lintSentence("학생 식당 메뉴를 한 화면에서 확인할 수 있습니다.").issues).toEqual([]);
  });

  it("does not flag URLs as slash shorthand", () => {
    expect(lintSentence("The documentation lives at https://example.com/docs/start for everyone.").issues.map((i) => i.rule)).not.toContain("symbol-shorthand");
  });
});

describe("local draft content", () => {
  it("prefers complete sentences and always ends with punctuation", () => {
    const secs = splitMarkdown(sampleEn);
    const c = draftContent(secs[0]);
    expect(c.headline).toMatch(/[.!?]$/);
    expect(c.points.every((p) => /[.!?]$/.test(p))).toBe(true);
    expect(splitSentences("One. Two! Three?")).toEqual(["One.", "Two!", "Three?"]);
    expect(splitSentences("Load time fell from 2.8s to 1.6s. Done.")).toEqual(["Load time fell from 2.8s to 1.6s.", "Done."]);
  });
});

const content: SlideContent = {
  sectionId: "s1", title: "Planning algorithm",
  headline: "The planner fills free calendar time with the most urgent work first.",
  points: [
    "Each open task gets a score from its urgency and its weight in the course.",
    "Tasks are placed into free calendar slots, with at most three hours per course each day.",
    "The plan is rebuilt whenever a task is finished, added or missed.",
  ],
  glossary: [{ term: "Urgency", plain: "One divided by the days left until the deadline." }],
  sources: [], contentType: "process", speakerNotes: "Notes.", visualIdea: "A calendar.",
};

describe("layout engine", () => {
  it("builds every layout inside the slide bounds", () => {
    for (const l of LAYOUTS) {
      const s = buildSlide({ layout: l.kind, content, theme: PRESET_THEMES[0], deckTitle: "Deck", imageAssetId: "img_1" });
      expect(s.elements.length).toBeGreaterThan(2);
      for (const e of s.elements) {
        expect(e.x).toBeGreaterThanOrEqual(0);
        expect(e.y).toBeGreaterThanOrEqual(0);
        expect(e.x + e.w).toBeLessThanOrEqual(SLIDE_W + 0.5);
        expect(e.y + e.h).toBeLessThanOrEqual(SLIDE_H + 0.5);
      }
    }
  });

  it("puts text into separate editable layers and never into the image", () => {
    const s = buildSlide({ layout: "split-left", content, theme: PRESET_THEMES[0], deckTitle: "Deck", imageAssetId: "img_1" });
    const texts = s.elements.filter((e) => e.kind === "text").map((e) => (e as { text: string }).text);
    expect(texts).toContain(content.headline);
    expect(texts.join("\n")).toContain(content.points[0]);
    expect(s.elements.filter((e) => e.kind === "image")).toHaveLength(1);
  });

  it("adds a placeholder when an illustration slot has no picture", () => {
    const s = buildSlide({ layout: "split-right", content, theme: PRESET_THEMES[0], deckTitle: "Deck" });
    expect(s.elements.some((e) => isPlaceholder(e))).toBe(true);
  });

  it("shrinks long text to fit", () => {
    const long = "word ".repeat(120);
    const size = fitFontSize({ text: long, w: 400, h: 200, font: "Inter", bold: false, lineHeight: 1.3, start: 40, min: 10 });
    expect(size).toBeLessThan(40);
    expect(size).toBeGreaterThanOrEqual(10);
  });

  it("maps boxes to the nearest supported aspect ratio", () => {
    expect(nearestRatio(1280, 720)).toBe("16:9");
    expect(nearestRatio(560, 720)).toBe("4:5");
    expect(nearestRatio(500, 500)).toBe("1:1");
  });

  it("repairs designer layouts that do not fit the content", () => {
    const one = { ...content, points: ["Only one point here."] };
    expect(repairLayout("cards", one, 3, 8)).toMatch(/split/);
    expect(repairLayout("nonsense", content, 0, 8)).toBe("cover");
    expect(repairLayout("steps", content, 7, 8)).toBe("closing");
    expect(repairLayout("steps", content, 2, 8)).toBe("steps");
  });
});

describe("themes", () => {
  it("rejects bad colours and fonts and keeps text readable", () => {
    const t = sanitizeTheme({ background: "#ffffff", text: "#fefefe", headingFont: "Comic Sans", accent: "red" }, false);
    expect(t.headingFont).toBe(PRESET_THEMES[0].headingFont);
    expect(t.accent).toBe(PRESET_THEMES[0].accent);
    expect(contrast(t.text, t.background)).toBeGreaterThanOrEqual(4.5);
  });

  it("switches to Hangul-capable fonts for Korean decks", () => {
    const t = sanitizeTheme({ headingFont: "Playfair Display", bodyFont: "Inter" }, true);
    expect(t.headingFont).toBe("Noto Serif KR");
    expect(t.bodyFont).toBe("Noto Sans KR");
  });

  it("applies a new theme to layers that used the old one", () => {
    const s = buildSlide({ layout: "cards", content, theme: PRESET_THEMES[0], deckTitle: "Deck" });
    const [out] = applyTheme([s], PRESET_THEMES[0], PRESET_THEMES[2]);
    expect(out.background).toBe(PRESET_THEMES[2].background);
    const title = out.elements.find((e) => e.kind === "text" && e.role === "title")!;
    expect(title.kind === "text" && title.color).toBe(PRESET_THEMES[2].primary);
    expect(findEl([out], title.id)?.index).toBeGreaterThanOrEqual(0);
  });
});

describe("AI response handling", () => {
  it("reads Responses API output text and refusals", () => {
    const r = { output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: '{"a":1}' }] }] };
    expect(responseText(r)).toBe('{"a":1}');
    expect(() => responseText({ output: [{ type: "message", content: [{ type: "refusal", refusal: "no" }] }] })).toThrow(/거절/);
    expect(() => responseText({ output: [], incomplete_details: { reason: "max_output_tokens" } })).toThrow(/끊겼/);
  });

  it("parses JSON wrapped in fences or prose", () => {
    expect(parseJSONLoose('```json\n{"x":2}\n```')).toEqual({ x: 2 });
    expect(parseJSONLoose('Here you go: {"y":[1,2]} done')).toEqual({ y: [1, 2] });
  });

  it("normalizes partial editor output with safe fallbacks", () => {
    const sec = splitMarkdown(sampleEn)[1];
    const c = normalizeContent({ title: "  ", headline: "A clear takeaway sentence for the slide.", points: ["", "One real point here."], contentType: "weird" as never }, sec);
    expect(c.title).toBe(sec.heading);
    expect(c.points).toEqual(["One real point here."]);
    expect(["concept", "process", "comparison", "architecture", "metric", "summary"]).toContain(c.contentType);
  });

  it("limits concurrency and keeps order", async () => {
    let active = 0;
    let peak = 0;
    const out = await mapLimit([1, 2, 3, 4, 5, 6], 2, async (x) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return x * 10;
    });
    expect(out).toEqual([10, 20, 30, 40, 50, 60]);
    expect(peak).toBe(2);
  });
});

describe("pipeline", () => {
  it("detects the document language", () => {
    expect(resolveLanguage(DEFAULT_SETTINGS, sampleKo)).toBe("ko");
    expect(resolveLanguage(DEFAULT_SETTINGS, sampleEn)).toBe("en");
  });

  it("builds a complete local draft deck without any key", async () => {
    const sections = splitMarkdown(sampleKo);
    const updates: string[] = [];
    const deck = await runPipeline({
      sections, markdown: sampleKo, fileName: "sample-ko.md", settings: DEFAULT_SETTINGS, mode: "draft",
      onUpdate: (steps) => updates.push(steps.map((s) => s.status).join(",")),
    });
    expect(deck.mode).toBe("draft");
    expect(deck.slides.length).toBe(sections.length + 2);
    expect(deck.slides[0].layout).toBe("cover");
    expect(deck.slides[deck.slides.length - 1].layout).toBe("closing");
    expect(deck.theme.bodyFont).toMatch(/KR|Nanum|Gowun/);
    expect(updates.length).toBeGreaterThan(3);
  });

  it("stops with a clear error when a key is rejected", async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(JSON.stringify({ error: { message: "Incorrect API key provided" } }), { status: 401 })) as typeof fetch;
    try {
      await expect(
        runPipeline({
          sections: splitMarkdown(sampleEn), markdown: sampleEn, fileName: "a.md", mode: "ai",
          settings: { ...DEFAULT_SETTINGS, openaiKey: "sk-bad" }, onUpdate: () => undefined,
        }),
      ).rejects.toMatchObject({ status: 401, hint: expect.stringContaining("설정") });
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
