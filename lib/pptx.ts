// PPTX export. Text stays as real, editable text boxes and every layer stays
// a separate object, so the file can be opened and edited in PowerPoint,
// Keynote or Google Slides (File > Import slides, or open from Drive).
import type PptxGenJS from "pptxgenjs";
import { loadImage } from "./image";
import { Asset, Deck, ImageEl, SLIDE_H, SLIDE_W } from "./types";

const PX_PER_IN = 96; // 1280 px canvas = 13.333 in (PowerPoint widescreen)
export const inch = (px: number) => +(px / PX_PER_IN).toFixed(4);
export const pt = (px: number) => +(px * 0.75).toFixed(2);
const color = (hex: string) => hex.replace("#", "").toUpperCase();

/** Crops or letterboxes the image to the element box, mirroring what the editor shows. */
async function fittedImage(asset: Asset, el: ImageEl): Promise<{ data: string; x: number; y: number; w: number; h: number }> {
  const img = await loadImage(asset.dataUrl);
  if (el.fit === "contain") {
    const s = Math.min(el.w / img.width, el.h / img.height);
    const w = img.width * s;
    const h = img.height * s;
    return { data: asset.dataUrl, x: el.x + (el.w - w) / 2, y: el.y + (el.h - h) / 2, w, h };
  }
  const s = Math.max(el.w / img.width, el.h / img.height);
  const sw = el.w / s;
  const sh = el.h / s;
  const c = document.createElement("canvas");
  const scale = Math.min(1, 2048 / Math.max(sw, sh));
  c.width = Math.round(sw * scale);
  c.height = Math.round(sh * scale);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, c.width, c.height);
  const png = asset.dataUrl.startsWith("data:image/png");
  return { data: png ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.9), x: el.x, y: el.y, w: el.w, h: el.h };
}

export async function exportPptx(deck: Deck): Promise<void> {
  const pres = await buildPptx(deck);
  const safe = deck.title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "deck";
  await pres.writeFile({ fileName: `${safe}.pptx`, compression: true });
}

export async function buildPptx(deck: Deck): Promise<PptxGenJS> {
  const { default: PptxGen } = await import("pptxgenjs");
  const pres: PptxGenJS = new PptxGen();
  pres.layout = "LAYOUT_WIDE";
  pres.title = deck.title;
  pres.subject = `Generated from ${deck.source.fileName}`;
  pres.company = "Slide Harness";

  for (const s of deck.slides) {
    const slide = pres.addSlide();
    slide.background = { color: color(s.background) };
    for (const el of s.elements) {
      if (el.hidden) continue;
      const transparency = el.opacity !== undefined && el.opacity < 1 ? Math.round((1 - el.opacity) * 100) : undefined;
      if (el.kind === "image") {
        const asset = deck.assets[el.assetId];
        if (!asset) continue;
        const f = await fittedImage(asset, el);
        slide.addImage({
          data: f.data.replace(/^data:/, ""), x: inch(f.x), y: inch(f.y), w: inch(f.w), h: inch(f.h),
          altText: el.prompt?.slice(0, 250) || el.name, ...(transparency ? { transparency } : {}),
        });
      } else if (el.kind === "shape") {
        const type = el.shape === "ellipse" ? pres.ShapeType.ellipse : el.shape === "roundRect" ? pres.ShapeType.roundRect : pres.ShapeType.rect;
        slide.addShape(type, {
          x: inch(el.x), y: inch(el.y), w: inch(el.w), h: inch(el.h),
          fill: { color: color(el.fill), ...(transparency ? { transparency } : {}) },
          line: { color: color(el.fill), width: 0, ...(transparency ? { transparency } : {}) },
          ...(el.shape === "roundRect" ? { rectRadius: Math.min(1, (el.radius ?? 16) / (Math.min(el.w, el.h) / 2)) } : {}),
        });
      } else {
        const lines = el.text.split("\n");
        const runs = lines.map((line, i) => ({
          text: line,
          options: { ...(el.bullets ? { bullet: { indent: 18 } } : {}), breakLine: i < lines.length - 1 },
        }));
        slide.addText(runs, {
          x: inch(el.x), y: inch(el.y), w: inch(el.w), h: inch(el.h),
          fontFace: el.fontFamily, fontSize: pt(el.fontSize), color: color(el.color), bold: el.bold, italic: !!el.italic,
          align: el.align, valign: el.valign, lineSpacingMultiple: el.lineHeight * 0.92, margin: 6,
          paraSpaceAfter: el.bullets ? pt(el.fontSize * 0.35) : 0,
          ...(el.fill ? { fill: { color: color(el.fill) } } : {}),
          ...(transparency ? { transparency } : {}),
        });
      }
    }
    if (s.notes.trim()) slide.addNotes(s.notes);
  }
  return pres;
}

export const SLIDE_INCHES = { w: inch(SLIDE_W), h: inch(SLIDE_H) };
