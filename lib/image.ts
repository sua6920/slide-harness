// Browser-side image utilities for layer editing: compress, crop a region,
// paste an edited region back with feathered edges, and cut out an object
// from a flat background when the model cannot return real transparency.
import type { InlineImage } from "./ai/gemini";
import { Asset, uid } from "./types";

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image."));
    img.src = src;
  });
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  return [c, ctx];
}

export function inlineToDataUrl(i: InlineImage): string {
  return `data:${i.mimeType};base64,${i.data}`;
}

export function dataUrlToInline(dataUrl: string): InlineImage {
  const m = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
  if (!m) throw new Error("Unsupported image data.");
  return { mimeType: m[1], data: m[2] };
}

export async function hasAlpha(dataUrl: string): Promise<boolean> {
  if (!/^data:image\/(png|webp)/.test(dataUrl)) return false;
  const img = await loadImage(dataUrl);
  const [, ctx] = canvas(Math.min(img.width, 256), Math.min(img.height, 256));
  ctx.drawImage(img, 0, 0, ctx.canvas.width, ctx.canvas.height);
  const d = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data;
  for (let i = 3; i < d.length; i += 4 * 7) if (d[i] < 250) return true;
  return false;
}

/** Normalizes an image into an Asset; opaque images become JPEG to keep decks small. */
export async function toAsset(dataUrl: string, opts: { maxSide?: number; keepAlpha?: boolean } = {}): Promise<Asset> {
  const img = await loadImage(dataUrl);
  const maxSide = opts.maxSide ?? 2048;
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);
  const alpha = opts.keepAlpha ?? (await hasAlpha(dataUrl));
  const [c, ctx] = canvas(w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const out = alpha ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.9);
  return { id: uid("img"), dataUrl: out, width: w, height: h };
}

/** Prepares an image for sending to Gemini: bounded size keeps requests fast. */
export async function forModel(dataUrl: string, maxSide = 1536): Promise<InlineImage> {
  const img = await loadImage(dataUrl);
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  if (scale === 1 && dataUrl.length < 4_000_000) return dataUrlToInline(dataUrl);
  const [c, ctx] = canvas(img.width * scale, img.height * scale);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const alpha = await hasAlpha(dataUrl);
  return dataUrlToInline(alpha ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.92));
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Maps a rectangle drawn on an on-slide image element to pixel coordinates in the source image. */
export function elementRectToImageRect(
  sel: Rect,
  el: { w: number; h: number; fit: "cover" | "contain" },
  natural: { width: number; height: number },
): Rect {
  const s = el.fit === "cover" ? Math.max(el.w / natural.width, el.h / natural.height) : Math.min(el.w / natural.width, el.h / natural.height);
  const dw = natural.width * s;
  const dh = natural.height * s;
  const ox = (el.w - dw) / 2;
  const oy = (el.h - dh) / 2;
  const x0 = Math.max(0, (sel.x - ox) / s);
  const y0 = Math.max(0, (sel.y - oy) / s);
  const x1 = Math.min(natural.width, (sel.x + sel.w - ox) / s);
  const y1 = Math.min(natural.height, (sel.y + sel.h - oy) / s);
  return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}

/** Grows a rectangle by a ratio (context for the model), clamped to the image. */
export function padRect(r: Rect, ratio: number, maxW: number, maxH: number): Rect {
  const px = r.w * ratio;
  const py = r.h * ratio;
  const x = Math.max(0, r.x - px);
  const y = Math.max(0, r.y - py);
  return { x, y, w: Math.min(maxW, r.x + r.w + px) - x, h: Math.min(maxH, r.y + r.h + py) - y };
}

export async function cropToDataUrl(dataUrl: string, r: Rect): Promise<string> {
  const img = await loadImage(dataUrl);
  const [c, ctx] = canvas(r.w, r.h);
  ctx.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
  return (await hasAlpha(dataUrl)) ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.95);
}

/**
 * Pastes an edited patch back into the base image at rect `r`, fading the
 * patch's outer band so the seam blends. Pixels outside `r` are untouched.
 */
export async function compositePatch(baseUrl: string, patchUrl: string, r: Rect, featherRatio = 0.08): Promise<string> {
  const [base, patch] = await Promise.all([loadImage(baseUrl), loadImage(patchUrl)]);
  const [c, ctx] = canvas(base.width, base.height);
  ctx.drawImage(base, 0, 0);
  const [pc, pctx] = canvas(r.w, r.h);
  pctx.drawImage(patch, 0, 0, pc.width, pc.height);
  const f = Math.max(2, Math.round(Math.min(r.w, r.h) * featherRatio));
  // Alpha mask: opaque core, linear fade to 0 at each edge that is inside the image.
  const [mc, mctx] = canvas(r.w, r.h);
  const mask = mctx.createImageData(mc.width, mc.height);
  const touchL = r.x <= 0.5, touchT = r.y <= 0.5, touchR = r.x + r.w >= base.width - 0.5, touchB = r.y + r.h >= base.height - 0.5;
  for (let y = 0; y < mc.height; y++) {
    for (let x = 0; x < mc.width; x++) {
      const dl = touchL ? f : x, dr = touchR ? f : mc.width - 1 - x, dt = touchT ? f : y, db = touchB ? f : mc.height - 1 - y;
      const a = Math.min(1, Math.min(dl, dr, dt, db) / f);
      mask.data[(y * mc.width + x) * 4 + 3] = Math.round(a * 255);
    }
  }
  mctx.putImageData(mask, 0, 0);
  pctx.globalCompositeOperation = "destination-in";
  pctx.drawImage(mc, 0, 0);
  ctx.drawImage(pc, Math.round(r.x), Math.round(r.y));
  return (await hasAlpha(baseUrl)) ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.92);
}

/**
 * Removes a flat background (sampled from the border) and trims empty margins.
 * Used when the image model returns the object on solid green instead of alpha.
 */
export async function cutOutBackground(dataUrl: string, tolerance = 70): Promise<string> {
  const img = await loadImage(dataUrl);
  const [c, ctx] = canvas(img.width, img.height);
  ctx.drawImage(img, 0, 0);
  const id = ctx.getImageData(0, 0, c.width, c.height);
  const d = id.data;
  const W = c.width, H = c.height;
  // Average border colour.
  let r = 0, g = 0, b = 0, n = 0;
  const sample = (x: number, y: number) => {
    const i = (y * W + x) * 4;
    r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
  };
  for (let x = 0; x < W; x += 4) { sample(x, 0); sample(x, H - 1); }
  for (let y = 0; y < H; y += 4) { sample(0, y); sample(W - 1, y); }
  r /= n; g /= n; b /= n;
  const greenScreen = g > 150 && g > r + 60 && g > b + 60;
  for (let i = 0; i < d.length; i += 4) {
    const dist = Math.sqrt((d[i] - r) ** 2 + (d[i + 1] - g) ** 2 + (d[i + 2] - b) ** 2);
    if (dist < tolerance) d[i + 3] = 0;
    else if (dist < tolerance * 1.6) d[i + 3] = Math.round(((dist - tolerance) / (tolerance * 0.6)) * d[i + 3]);
    // Despill: pull leftover green fringe towards neutral.
    if (greenScreen && d[i + 3] > 0 && d[i + 1] > Math.max(d[i], d[i + 2])) d[i + 1] = Math.max(d[i], d[i + 2]);
  }
  ctx.putImageData(id, 0, 0);
  return trimTransparent(c);
}

function trimTransparent(c: HTMLCanvasElement): string {
  const ctx = c.getContext("2d")!;
  const { data, width: W, height: H } = ctx.getImageData(0, 0, c.width, c.height);
  let minX = W, minY = H, maxX = -1, maxY = -1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (data[(y * W + x) * 4 + 3] > 12) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
  if (maxX < 0) return c.toDataURL("image/png");
  const pad = 4;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
  maxX = Math.min(W - 1, maxX + pad); maxY = Math.min(H - 1, maxY + pad);
  const [o, octx] = canvas(maxX - minX + 1, maxY - minY + 1);
  octx.drawImage(c, minX, minY, o.width, o.height, 0, 0, o.width, o.height);
  return o.toDataURL("image/png");
}

/** Trims transparent margins of an image that already has alpha. */
export async function trimAlpha(dataUrl: string): Promise<string> {
  const img = await loadImage(dataUrl);
  const [c, ctx] = canvas(img.width, img.height);
  ctx.drawImage(img, 0, 0);
  return trimTransparent(c);
}

export async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(file);
  });
}
