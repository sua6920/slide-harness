// Prompts and JSON schemas for the three roles of the harness.
import { ALL_FONTS, KOREAN_FONTS } from "../themes";
import type { Audience } from "../settings";
import type { LayoutKind, Section, SlideContent, Theme } from "../types";
import { LAYOUTS } from "../layouts";

const AUDIENCE: Record<Audience, string> = {
  mixed: "a mixed audience of developers, designers and managers",
  developers: "software developers who did not work on this project",
  "non-technical": "non-technical stakeholders such as managers, clients or professors",
};

export function languageName(lang: "en" | "ko"): string {
  return lang === "ko" ? "Korean (한국어, 합니다체)" : "English";
}

// ---------- Editor (GPT) ----------

export const CONTENT_TYPES = ["concept", "process", "comparison", "architecture", "metric", "summary"] as const;

export const sectionSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    title: { type: "string", description: "Slide title, 2-8 words, a natural phrase (not a sentence fragment with symbols)." },
    headline: { type: "string", description: "The single key takeaway as one complete sentence." },
    points: { type: "array", items: { type: "string" }, description: "2-4 complete supporting sentences." },
    glossary: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: { term: { type: "string" }, plain: { type: "string" } },
        required: ["term", "plain"],
      },
    },
    sources: { type: "array", items: { type: "string" }, description: "Verbatim source lines used." },
    contentType: { type: "string", enum: [...CONTENT_TYPES] },
    speakerNotes: { type: "string" },
    visualIdea: { type: "string" },
  },
  required: ["title", "headline", "points", "glossary", "sources", "contentType", "speakerNotes", "visualIdea"],
};

export function editorSystem(audience: Audience, lang: "en" | "ko"): string {
  return `You are the EDITOR in a three-role slide production harness.
The source is a developer document written by an AI coding assistant. Such documents are accurate but written in shorthand: sentence fragments, slashes and arrows instead of words, bare jargon, and lists compressed until only experts can read them.
Your job: decide what matters in ONE section and rewrite it as slide text that ${AUDIENCE[audience]} can follow without reading the source.

Rules:
1. The headline and every point are complete, grammatical sentences with a subject and a verb, ending with a period.
2. Never use "/", "→", "->", "=>", "&", "+", "·" or similar symbols in place of words. Write "and", "or", "leads to", "instead of", "because".
3. Never leave a technical term or acronym unexplained. Explain it inside the sentence the first time it appears, or add it to glossary with a one-sentence plain-language explanation.
4. Do not over-compress. Aim for 12 to 24 words per English sentence, or 8 to 18 words (어절) per Korean sentence. One idea per sentence.
5. The headline is a claim that states the takeaway ("Caching cut page load time in half."), never a topic label ("Caching").
6. points: 2 to 4 sentences, each adding new information: why it matters, how it works, or what changed. If the section describes a process, the points are the steps in order.
7. Keep names, numbers and facts exactly as in the source. Never invent facts, numbers or results.
8. Code identifiers (function names, file paths, variables) do not belong on the slide. Describe what the code does in words. If a name is essential, explain it.
9. sources: copy the original lines from the section that the headline and points rely on, verbatim.
10. speakerNotes: 3 to 5 sentences the presenter can say out loud, adding context that did not fit on the slide.
11. visualIdea: one concrete visual scene or metaphor that illustrates the headline. It must contain no text, letters, numbers, logos, user interface screenshots or code.
12. title: 2 to 8 words, natural wording.
${lang === "ko" ? "13. 한국어로 작성하되 '~함', '~됨', '~임' 같은 개조식 어미를 쓰지 말고 '~합니다', '~입니다'로 끝나는 완결된 문장으로 쓰세요." : ""}
Write every field in ${languageName(lang)}, except that "sources" stays verbatim.`;
}

export function editorUser(section: Section, deckTitle: string): string {
  return `Document: ${deckTitle}
Section path: ${section.path.join(" > ")}

<section>
${section.body.slice(0, 12000)}
</section>`;
}

export const deckSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    deckTitle: { type: "string" },
    coverSubtitle: { type: "string", description: "One complete sentence that says what the project does and for whom." },
    coverNotes: { type: "string" },
    coverVisual: { type: "string" },
    closingTitle: { type: "string" },
    closingHeadline: { type: "string" },
    closingPoints: { type: "array", items: { type: "string" } },
    closingNotes: { type: "string" },
    closingVisual: { type: "string" },
  },
  required: ["deckTitle", "coverSubtitle", "coverNotes", "coverVisual", "closingTitle", "closingHeadline", "closingPoints", "closingNotes", "closingVisual"],
};

export function deckUser(docTitle: string, slides: SlideContent[]): string {
  return `Write the cover and the closing slide for this deck. The cover subtitle and every closing sentence follow the same rules: complete sentences, no symbol shorthand, no unexplained jargon. closingPoints holds exactly 3 takeaways that summarize the whole deck. Visual fields describe a scene with no text in it.

Document title: ${docTitle}
Slides:
${slides.map((s, i) => `${i + 1}. ${s.title}: ${s.headline}`).join("\n")}`;
}

export const repairSchema = {
  type: "object",
  additionalProperties: false,
  properties: { sentences: { type: "array", items: { type: "string" } } },
  required: ["sentences"],
};

export function repairUser(items: { text: string; problems: string[] }[], context: string): string {
  return `Rewrite each sentence so that it fixes the listed problems while keeping its meaning and facts. Return the same number of sentences, in the same order.
Context (slide title and headline): ${context}

${items.map((x, i) => `${i + 1}. "${x.text}"\n   Problems: ${x.problems.join(" ")}`).join("\n")}`;
}

// ---------- Designer (Gemini text) ----------

export const designSchema = {
  type: "object",
  properties: {
    theme: {
      type: "object",
      properties: {
        name: { type: "string" },
        background: { type: "string" },
        surface: { type: "string" },
        primary: { type: "string" },
        accent: { type: "string" },
        text: { type: "string" },
        muted: { type: "string" },
        headingFont: { type: "string" },
        bodyFont: { type: "string" },
        imageStyle: { type: "string" },
      },
      required: ["name", "background", "surface", "primary", "accent", "text", "muted", "headingFont", "bodyFont", "imageStyle"],
    },
    slides: {
      type: "array",
      items: {
        type: "object",
        properties: {
          index: { type: "integer" },
          layout: { type: "string", enum: LAYOUTS.map((l) => l.kind) },
          imagePrompt: { type: "string" },
        },
        required: ["index", "layout", "imagePrompt"],
      },
    },
  },
  required: ["theme", "slides"],
};

export function designerPrompt(o: { title: string; audience: Audience; korean: boolean; slides: SlideContent[]; styleHint?: string }): string {
  return `You are the DESIGNER in a three-role slide production harness. An editor has already written the words; you decide how the deck looks.

Deck: "${o.title}" for ${AUDIENCE[o.audience]}.
${o.styleHint ? `The user asked for this style: ${o.styleHint}\n` : ""}
1. Create ONE cohesive theme:
   - colors as #RRGGBB: background (slide base), surface (cards and panels, slightly different from background), primary (titles), accent (one strong highlight color), text (body), muted (secondary text). Text must have strong contrast with background (WCAG AA or better).
   - headingFont and bodyFont chosen ONLY from: ${(o.korean ? [...KOREAN_FONTS] : ALL_FONTS).join(", ")}.
   - imageStyle: one art-direction sentence that every illustration will share (medium, lighting, palette, mood). Choose a style that suits a technical audience and the topic; avoid clichés such as glowing brains, generic robots or binary code rain.
2. For every slide choose a layout from: ${LAYOUTS.map((l) => `${l.kind} (${l.description})`).join("; ")}.
   Constraints: slide 0 is "cover"; the last slide is "closing"; use "cards" or "steps" only when the slide has 2 to 4 points; use "steps" for processes; do not use the same layout more than twice in a row; prefer variety.
3. For every slide write imagePrompt: a vivid, specific description of the picture for that slide, based on its visual idea, consistent with imageStyle. No text, letters, numbers, logos, screenshots or code may appear in the picture. For cover, full-bleed and statement layouts the picture sits behind text, so ask for a calm area with little detail on the left or center.

Slides (index, layout hint, title, headline, number of points, visual idea):
${o.slides.map((s, i) => `${i}. [${s.contentType}] ${s.title} | ${s.headline} | ${s.points.length} points | visual: ${s.visualIdea}`).join("\n")}

Return JSON with "theme" and "slides" (one entry per slide, index starting at 0).`;
}

// ---------- Illustrator (Gemini image) ----------

const NO_TEXT = "Absolutely no text, letters, numbers, words, captions, labels, logos, user interfaces or watermarks anywhere in the image.";

export function illustrationPrompt(imagePrompt: string, theme: Theme, role: "background" | "illustration", layout: LayoutKind): string {
  const composition =
    role === "background"
      ? layout === "full-bleed"
        ? "Wide 16:9 composition. The left half will be covered by a text panel, so place the main subject on the right half."
        : "Wide 16:9 composition that will sit behind large text. Keep the center and left calm, soft and low in detail; place visual interest near the edges."
      : "The subject fills the frame edge to edge, like a full-height editorial photo or illustration for one side of a slide.";
  return `${imagePrompt}
Art direction: ${theme.imageStyle}.
Palette: harmonize with background ${theme.background}, surface ${theme.surface} and accent ${theme.accent}.
${composition}
${NO_TEXT}`;
}

export function editObjectPrompt(instruction: string): string {
  return `Edit this image: ${instruction}
Change only what the instruction asks for. Keep everything else the same: composition, framing, subject placement, style, lighting and colors. ${NO_TEXT}`;
}

export function editRegionPrompt(instruction: string): string {
  return `This image is a cropped region of a larger picture. Edit it: ${instruction}
The result will be pasted back into the same spot, so keep the outer edges, perspective, lighting, grain and style consistent with the input so the seam is invisible. Keep the same framing. ${NO_TEXT}`;
}

export function isolatePrompt(transparent: boolean): string {
  return transparent
    ? `Extract the single main object from this image and output it alone, centered, uncropped, on a fully transparent background. Keep its exact look, colors and style. No shadow, no floor. ${NO_TEXT}`
    : `Extract the single main object from this image and output it alone, centered, uncropped, on a perfectly flat, uniform pure green (#00FF00) background with no shadow, no gradient and no floor. Keep its exact look, colors and style. Do not use green on the object itself. ${NO_TEXT}`;
}

export function newObjectPrompt(description: string, theme: Theme, transparent: boolean): string {
  return `${description}. A single isolated object, centered, fully visible, in this style: ${theme.imageStyle}. ${
    transparent
      ? "Fully transparent background, no shadow."
      : "On a perfectly flat, uniform pure green (#00FF00) background with no shadow and no gradient. Do not use green on the object itself."
  } ${NO_TEXT}`;
}

export function removeObjectPrompt(): string {
  return `Remove the main object from this cropped image and fill the area naturally with the surrounding background, matching its texture, lighting and style, as if the object was never there. Keep the outer edges unchanged. ${NO_TEXT}`;
}
