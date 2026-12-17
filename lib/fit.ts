// Text fitting: shrinks a font size until the wrapped text fits its box.
// In the browser it measures with a real canvas; in tests it falls back to
// an average-glyph-width estimate.

export type Measure = (text: string, fontPx: number, font: string, bold: boolean) => number;

const HANGUL = /[가-힣぀-ヿ一-鿿]/;

export const estimateMeasure: Measure = (text, fontPx, _font, bold) => {
  let w = 0;
  for (const ch of text) w += HANGUL.test(ch) ? 0.95 : ch === " " ? 0.28 : /[A-Z]/.test(ch) ? 0.64 : 0.52;
  return w * fontPx * (bold ? 1.06 : 1);
};

let canvasMeasure: Measure | null = null;
export function browserMeasure(): Measure {
  if (canvasMeasure) return canvasMeasure;
  if (typeof document === "undefined") return estimateMeasure;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return estimateMeasure;
  canvasMeasure = (text, fontPx, font, bold) => {
    ctx.font = `${bold ? 700 : 400} ${fontPx}px "${font}", "Noto Sans KR", sans-serif`;
    return ctx.measureText(text).width;
  };
  return canvasMeasure;
}

/** Number of wrapped lines a paragraph needs in the given width. */
export function wrapLines(text: string, width: number, fontPx: number, font: string, bold: boolean, measure: Measure): number {
  let lines = 0;
  for (const para of text.split("\n")) {
    const words = para.split(/(\s+)/).filter((w) => w.length);
    let line = "";
    let count = 1;
    for (const w of words) {
      const candidate = line + w;
      if (measure(candidate.trimEnd(), fontPx, font, bold) <= width || !line.trim()) {
        // A single word wider than the box wraps by characters.
        if (!line.trim() && measure(w, fontPx, font, bold) > width) {
          let chunk = "";
          for (const ch of w) {
            if (measure(chunk + ch, fontPx, font, bold) > width && chunk) {
              count++;
              chunk = ch;
            } else chunk += ch;
          }
          line = chunk;
        } else line = candidate;
      } else {
        count++;
        line = w.trimStart();
      }
    }
    lines += count;
  }
  return lines;
}

export interface FitInput {
  text: string;
  w: number;
  h: number;
  font: string;
  bold: boolean;
  lineHeight: number;
  start: number;
  min: number;
  bullets?: boolean;
}

export function fitFontSize(i: FitInput, measure: Measure = estimateMeasure): number {
  const pad = 8;
  const indent = i.bullets ? 28 : 0;
  const paraGap = i.bullets ? 0.35 : 0;
  const paras = i.text.split("\n").length;
  for (let size = i.start; size >= i.min; size -= 1) {
    const lines = wrapLines(i.text, i.w - pad * 2 - indent, size, i.font, i.bold, measure);
    const height = lines * size * i.lineHeight + (paras - 1) * size * paraGap + pad * 2;
    if (height <= i.h) return size;
  }
  return i.min;
}
