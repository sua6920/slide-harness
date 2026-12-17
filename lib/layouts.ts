// Layout engine: turns GPT's slot-shaped content and Gemini's design choice
// into positioned, editable layers. Geometry comes from fixed templates so
// text never collides with images, and every text box is auto-fitted.
import { estimateMeasure, fitFontSize, Measure } from "./fit";
import { El, ImageEl, LayoutKind, ShapeEl, Slide, SlideContent, TextEl, TextRole, Theme, uid, SLIDE_W, SLIDE_H } from "./types";

/** Name of the grey box shown where a picture will go. The old English name is still recognised for saved decks. */
export const PLACEHOLDER_NAME = "그림 자리";
export const isPlaceholder = (e: { name: string }) => e.name === PLACEHOLDER_NAME || e.name === "Image placeholder";

export const LAYOUTS: { kind: LayoutKind; label: string; description: string }[] = [
  { kind: "cover", label: "표지", description: "Full-bleed image, large title and subtitle. For the first slide." },
  { kind: "split-left", label: "왼쪽 그림", description: "Image fills the left half, text on the right." },
  { kind: "split-right", label: "오른쪽 그림", description: "Text on the left, image fills the right half." },
  { kind: "full-bleed", label: "전면 그림 + 패널", description: "Image behind everything, text on a solid panel." },
  { kind: "cards", label: "카드", description: "Headline plus one card per point. Good for 3-4 parallel ideas." },
  { kind: "steps", label: "단계", description: "Numbered left-to-right flow. Good for processes." },
  { kind: "statement", label: "핵심 문장", description: "One big sentence over an image. Good for a key insight." },
  { kind: "closing", label: "마무리", description: "Summary of takeaways beside an image." },
];

export interface ImageSlot {
  x: number;
  y: number;
  w: number;
  h: number;
  role: "background" | "illustration";
}

const M = 72; // outer margin

export function imageSlot(layout: LayoutKind): ImageSlot | null {
  switch (layout) {
    case "cover":
    case "full-bleed":
    case "statement":
      return { x: 0, y: 0, w: SLIDE_W, h: SLIDE_H, role: "background" };
    case "split-left":
      return { x: 0, y: 0, w: 560, h: SLIDE_H, role: "illustration" };
    case "split-right":
    case "closing":
      return { x: SLIDE_W - 560, y: 0, w: 560, h: SLIDE_H, role: "illustration" };
    default:
      return null;
  }
}

/** Gemini supports a fixed set of aspect ratios; pick the closest one. */
export const GEMINI_RATIOS = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"] as const;
export function nearestRatio(w: number, h: number): string {
  const target = w / h;
  let best: string = GEMINI_RATIOS[0];
  let bestD = Infinity;
  for (const r of GEMINI_RATIOS) {
    const [a, b] = r.split(":").map(Number);
    const d = Math.abs(Math.log(a / b / target));
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return best;
}

interface Ctx {
  theme: Theme;
  measure: Measure;
}

function text(
  ctx: Ctx,
  o: { name: string; role: TextRole; text: string; x: number; y: number; w: number; h: number; size: number; min: number; color: string; bold?: boolean; font?: "heading" | "body"; align?: TextEl["align"]; valign?: TextEl["valign"]; bullets?: boolean; lineHeight?: number },
): TextEl {
  const font = o.font === "heading" ? ctx.theme.headingFont : ctx.theme.bodyFont;
  const lineHeight = o.lineHeight ?? (o.role === "title" ? 1.12 : 1.35);
  const fontSize = fitFontSize(
    { text: o.text, w: o.w, h: o.h, font, bold: !!o.bold, lineHeight, start: o.size, min: o.min, bullets: o.bullets },
    ctx.measure,
  );
  return {
    id: uid("el"), kind: "text", name: o.name, role: o.role, text: o.text, x: o.x, y: o.y, w: o.w, h: o.h,
    fontSize, fontFamily: font, color: o.color, bold: !!o.bold, align: o.align ?? "left", valign: o.valign ?? "top",
    bullets: !!o.bullets, lineHeight,
  };
}

function shape(o: Omit<ShapeEl, "id" | "kind">): ShapeEl {
  return { id: uid("el"), kind: "shape", ...o };
}

export function imageEl(slot: { x: number; y: number; w: number; h: number }, role: ImageEl["role"], assetId: string, prompt: string, name?: string): ImageEl {
  return {
    id: uid("el"), kind: "image", name: name ?? (role === "background" ? "Background image" : "Illustration"),
    role, assetId, fit: role === "object" ? "contain" : "cover", x: slot.x, y: slot.y, w: slot.w, h: slot.h,
    history: [{ assetId, prompt, at: Date.now() }], prompt, locked: role === "background",
  };
}

export interface BuildInput {
  layout: LayoutKind;
  content: SlideContent;
  theme: Theme;
  deckTitle: string;
  imageAssetId?: string;
  measure?: Measure;
}

export function buildSlide(i: BuildInput): Slide {
  const ctx: Ctx = { theme: i.theme, measure: i.measure ?? estimateMeasure };
  const t = i.theme;
  const c = i.content;
  const els: El[] = [];
  const slot = imageSlot(i.layout);
  if (slot && i.imageAssetId) els.push(imageEl(slot, slot.role, i.imageAssetId, c.visualIdea));
  else if (slot && slot.role === "illustration")
    els.push(shape({ name: PLACEHOLDER_NAME, shape: "rect", x: slot.x, y: slot.y, w: slot.w, h: slot.h, fill: t.surface }));
  const points = c.points.filter((p) => p.trim());
  const bodyText = points.join("\n");

  switch (i.layout) {
    case "cover": {
      if (i.imageAssetId) els.push(shape({ name: "어둡게 덮개", shape: "rect", x: 0, y: 0, w: SLIDE_W, h: SLIDE_H, fill: t.background, opacity: 0.62, locked: true }));
      els.push(shape({ name: "강조 막대", shape: "rect", x: M, y: 300, w: 64, h: 6, fill: t.accent }));
      els.push(text(ctx, { name: "머리말", role: "kicker", text: i.deckTitle === c.title ? (/[가-힣]/.test(c.title + c.headline) ? "프로젝트 소개" : "Project briefing") : i.deckTitle, x: M, y: 250, w: 900, h: 40, size: 20, min: 14, color: t.accent, bold: true }));
      els.push(text(ctx, { name: "Title", role: "title", text: c.title, x: M, y: 324, w: 1000, h: 180, size: 72, min: 40, color: t.primary, bold: true, font: "heading" }));
      els.push(text(ctx, { name: "부제", role: "headline", text: c.headline, x: M, y: 516, w: 940, h: 110, size: 28, min: 18, color: t.text }));
      break;
    }
    case "split-left":
    case "split-right":
    case "closing": {
      const left = i.layout === "split-left";
      const x = left ? 560 + 64 : M;
      const w = SLIDE_W - 560 - 64 - M;
      const title = i.layout === "closing" ? c.title || "Key takeaways" : c.title;
      els.push(text(ctx, { name: "Title", role: "title", text: title, x, y: 72, w, h: 120, size: 44, min: 28, color: t.primary, bold: true, font: "heading" }));
      els.push(shape({ name: "강조 막대", shape: "rect", x, y: 204, w: 48, h: 5, fill: t.accent }));
      els.push(text(ctx, { name: "Headline", role: "headline", text: c.headline, x, y: 228, w, h: 130, size: 26, min: 17, color: t.accent, bold: true }));
      els.push(text(ctx, { name: "Points", role: "body", text: bodyText, x, y: 372, w, h: SLIDE_H - 372 - 56, size: 21, min: 14, color: t.text, bullets: true }));
      break;
    }
    case "full-bleed": {
      const pw = 640;
      els.push(shape({ name: "텍스트 패널", shape: "roundRect", radius: 18, x: 56, y: 56, w: pw, h: SLIDE_H - 112, fill: t.surface, opacity: 0.93 }));
      const x = 56 + 44;
      const w = pw - 88;
      els.push(text(ctx, { name: "Title", role: "title", text: c.title, x, y: 92, w, h: 116, size: 42, min: 26, color: t.primary, bold: true, font: "heading" }));
      els.push(text(ctx, { name: "Headline", role: "headline", text: c.headline, x, y: 216, w, h: 120, size: 24, min: 16, color: t.accent, bold: true }));
      els.push(text(ctx, { name: "Points", role: "body", text: bodyText, x, y: 344, w, h: SLIDE_H - 344 - 140, size: 20, min: 13, color: t.text, bullets: true }));
      break;
    }
    case "cards": {
      els.push(text(ctx, { name: "Title", role: "title", text: c.title, x: M, y: 56, w: SLIDE_W - M * 2, h: 76, size: 42, min: 26, color: t.primary, bold: true, font: "heading" }));
      els.push(text(ctx, { name: "Headline", role: "headline", text: c.headline, x: M, y: 140, w: SLIDE_W - M * 2, h: 96, size: 24, min: 16, color: t.muted }));
      const n = Math.max(1, Math.min(4, points.length));
      const gap = 24;
      const cw = (SLIDE_W - M * 2 - gap * (n - 1)) / n;
      points.slice(0, 4).forEach((p, k) => {
        const cx = M + k * (cw + gap);
        els.push(shape({ name: `Card ${k + 1}`, shape: "roundRect", radius: 16, x: cx, y: 264, w: cw, h: 392, fill: t.surface }));
        els.push(shape({ name: `Card ${k + 1} accent`, shape: "rect", x: cx + 28, y: 292, w: 36, h: 5, fill: t.accent }));
        els.push(text(ctx, { name: `Card ${k + 1} text`, role: "body", text: p, x: cx + 20, y: 312, w: cw - 40, h: 324, size: 22, min: 14, color: t.text }));
      });
      break;
    }
    case "steps": {
      els.push(text(ctx, { name: "Title", role: "title", text: c.title, x: M, y: 56, w: SLIDE_W - M * 2, h: 76, size: 42, min: 26, color: t.primary, bold: true, font: "heading" }));
      els.push(text(ctx, { name: "Headline", role: "headline", text: c.headline, x: M, y: 140, w: SLIDE_W - M * 2, h: 96, size: 24, min: 16, color: t.muted }));
      const n = Math.max(1, Math.min(4, points.length));
      const gap = 32;
      const cw = (SLIDE_W - M * 2 - gap * (n - 1)) / n;
      els.push(shape({ name: "흐름 선", shape: "rect", x: M + 32, y: 299, w: SLIDE_W - M * 2 - 64, h: 3, fill: t.muted, opacity: 0.4 }));
      points.slice(0, 4).forEach((p, k) => {
        const cx = M + k * (cw + gap);
        els.push(shape({ name: `Step ${k + 1} marker`, shape: "ellipse", x: cx, y: 268, w: 64, h: 64, fill: t.accent }));
        els.push(text(ctx, { name: `Step ${k + 1} number`, role: "kicker", text: String(k + 1), x: cx, y: 268, w: 64, h: 64, size: 28, min: 20, color: t.background, bold: true, align: "center", valign: "middle", font: "heading" }));
        els.push(text(ctx, { name: `Step ${k + 1} text`, role: "body", text: p, x: cx, y: 356, w: cw, h: 300, size: 21, min: 14, color: t.text }));
      });
      break;
    }
    case "statement": {
      if (i.imageAssetId) els.push(shape({ name: "어둡게 덮개", shape: "rect", x: 0, y: 0, w: SLIDE_W, h: SLIDE_H, fill: t.background, opacity: 0.7, locked: true }));
      els.push(text(ctx, { name: "머리말", role: "kicker", text: c.title, x: 160, y: 168, w: SLIDE_W - 320, h: 44, size: 22, min: 14, color: t.accent, bold: true, align: "center" }));
      els.push(text(ctx, { name: "핵심 문장", role: "headline", text: c.headline, x: 160, y: 228, w: SLIDE_W - 320, h: 240, size: 48, min: 26, color: t.primary, bold: true, align: "center", valign: "middle", font: "heading", lineHeight: 1.2 }));
      els.push(text(ctx, { name: "뒷받침 문장", role: "body", text: points.slice(0, 2).join(" "), x: 200, y: 488, w: SLIDE_W - 400, h: 120, size: 21, min: 14, color: t.text, align: "center" }));
      break;
    }
  }

  if (c.glossary.length && i.layout !== "cover" && i.layout !== "statement") {
    const g = c.glossary.slice(0, 2).map((x) => `${x.term}: ${x.plain}`).join("   ");
    const split = i.layout === "split-left" || i.layout === "split-right" || i.layout === "closing";
    const gx = i.layout === "split-left" ? 560 + 64 : i.layout === "full-bleed" ? 100 : M;
    const gw = split ? SLIDE_W - 560 - 64 - M : i.layout === "full-bleed" ? 552 : SLIDE_W - M * 2;
    els.push(text(ctx, { name: "용어 설명", role: "caption", text: g, x: gx, y: SLIDE_H - (i.layout === "full-bleed" ? 128 : 48), w: gw, h: 36, size: 14, min: 10, color: t.muted }));
  }

  return {
    id: uid("sl"), sectionId: c.sectionId, layout: i.layout, background: t.background, elements: els,
    notes: c.speakerNotes, content: c, visualPrompt: c.visualIdea,
  };
}

/** Rule-based layout choice, used when no designer model is available. */
export function defaultLayout(c: SlideContent, index: number, total: number): LayoutKind {
  if (index === 0) return "cover";
  if (index === total - 1 && total > 2) return "closing";
  if (c.contentType === "process" && c.points.length >= 2) return "steps";
  if (c.contentType === "comparison" && c.points.length >= 2) return "cards";
  if (c.contentType === "metric" || c.points.length <= 1) return "statement";
  return index % 2 ? "split-right" : "split-left";
}
