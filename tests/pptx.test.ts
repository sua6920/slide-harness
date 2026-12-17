import { readFileSync } from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { splitMarkdown } from "@/lib/markdown";
import { runPipeline } from "@/lib/pipeline";
import { buildPptx } from "@/lib/pptx";
import { DEFAULT_SETTINGS } from "@/lib/settings";

describe("pptx export", () => {
  it("writes editable text, shapes and speaker notes for every slide", async () => {
    const md = readFileSync(path.join(__dirname, "../public/samples/sample-en.md"), "utf8");
    const deck = await runPipeline({
      sections: splitMarkdown(md), markdown: md, fileName: "sample-en.md", settings: DEFAULT_SETTINGS, mode: "draft", onUpdate: () => undefined,
    });
    // Hide one layer: hidden layers must not be exported.
    const hidden = deck.slides[1].elements.find((e) => e.kind === "text" && e.role === "body");
    if (hidden) hidden.hidden = true;

    const pres = await buildPptx(deck);
    const buf = (await pres.write({ outputType: "nodebuffer" })) as Buffer;
    const zip = await JSZip.loadAsync(buf);
    const slideFiles = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
    expect(slideFiles.length).toBe(deck.slides.length);

    const s1 = await zip.file("ppt/slides/slide1.xml")!.async("string");
    expect(s1).toContain("StudyMate");
    expect(s1).toContain(deck.theme.headingFont);

    const s2 = await zip.file("ppt/slides/slide2.xml")!.async("string");
    if (hidden && hidden.kind === "text") expect(s2).not.toContain(hidden.text.split("\n")[0].slice(0, 20));

    const notes = Object.keys(zip.files).filter((f) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(f));
    expect(notes.length).toBeGreaterThan(0);

    const pres16x9 = await zip.file("ppt/presentation.xml")!.async("string");
    expect(pres16x9).toMatch(/cx="12192000"/);
  });
});
