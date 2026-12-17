import { Section, uid } from "./types";

const FENCE = /^\s*(```|~~~)/;
const ATX = /^(#{1,6})\s+(.+?)\s*#*\s*$/;

/** Splits markdown at its headings without breaking code fences. */
export function splitMarkdown(md: string, opts: { maxChars?: number; minChars?: number } = {}): Section[] {
  const maxChars = opts.maxChars ?? 3500;
  // Only nearly empty sections merge; short "##" sections are normal in assistant-written docs.
  const minChars = opts.minChars ?? 25;
  const lines = md.replace(/\r\n?/g, "\n").split("\n");

  type Raw = { heading: string; level: number; path: string[]; lines: string[] };
  const raws: Raw[] = [];
  const stack: { level: number; text: string }[] = [];
  let current: Raw = { heading: "", level: 0, path: [], lines: [] };
  let inFence = false;
  let fenceMarker = "";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = line.match(FENCE);
    if (fence) {
      if (!inFence) {
        inFence = true;
        fenceMarker = fence[1];
      } else if (line.trim().startsWith(fenceMarker)) {
        inFence = false;
      }
      current.lines.push(line);
      continue;
    }
    if (inFence) {
      current.lines.push(line);
      continue;
    }
    let m = line.match(ATX);
    let level = 0;
    let text = "";
    if (m) {
      level = m[1].length;
      text = m[2];
    } else if (i + 1 < lines.length && line.trim() && /^=+\s*$/.test(lines[i + 1])) {
      level = 1;
      text = line.trim();
      i++;
    } else if (i + 1 < lines.length && line.trim() && /^-{3,}\s*$/.test(lines[i + 1]) && !/^\s*[-*+]\s/.test(line)) {
      level = 2;
      text = line.trim();
      i++;
    }
    if (level) {
      raws.push(current);
      while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
      stack.push({ level, text: cleanInline(text) });
      current = { heading: cleanInline(text), level, path: stack.map((s) => s.text), lines: [] };
      continue;
    }
    current.lines.push(line);
  }
  raws.push(current);

  // Drop empty preamble; keep heading-only sections so deep headings can merge upward.
  let sections = raws
    .filter((r) => r.heading || r.lines.join("\n").trim())
    .map((r) => ({
      heading: r.heading || "Introduction",
      level: r.level || 1,
      path: r.path.length ? r.path : ["Introduction"],
      body: r.lines.join("\n").trim(),
    }));

  // Level-1 heading followed by text before the first H2 acts as the document title section.
  // Merge sections that are too small into the previous one of a shallower or equal level.
  const merged: typeof sections = [];
  for (const s of sections) {
    const prev = merged[merged.length - 1];
    const small = plainText(s.body).length < minChars;
    if (prev && s.level > 2 && prev.level < s.level && plainText(prev.body).length + plainText(s.body).length < maxChars) {
      prev.body = `${prev.body}\n\n### ${s.heading}\n${s.body}`.trim();
      continue;
    }
    if (prev && small && s.level >= prev.level && plainText(prev.body).length < maxChars && s.level > 1) {
      prev.body = `${prev.body}\n\n### ${s.heading}\n${s.body}`.trim();
      continue;
    }
    merged.push({ ...s });
  }
  sections = merged.filter((s) => plainText(s.body).length > 0 || s.level === 1);

  // Split oversized sections at paragraph boundaries.
  const out: Section[] = [];
  for (const s of sections) {
    const parts = chunkByParagraph(s.body, maxChars);
    parts.forEach((body, idx) => {
      out.push({
        id: uid("sec"),
        heading: parts.length > 1 ? `${s.heading} (${idx + 1}/${parts.length})` : s.heading,
        level: s.level,
        path: s.path,
        body,
        include: true,
      });
    });
  }
  return out;
}

function chunkByParagraph(body: string, maxChars: number): string[] {
  if (body.length <= maxChars) return [body];
  const paras = body.split(/\n{2,}/);
  const chunks: string[] = [];
  let buf = "";
  for (const p of paras) {
    if (buf && buf.length + p.length + 2 > maxChars) {
      chunks.push(buf.trim());
      buf = "";
    }
    buf += (buf ? "\n\n" : "") + p;
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks;
}

/** Removes inline markdown (links, emphasis, code ticks) but keeps the words. */
export function cleanInline(s: string): string {
  return s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(^|[^*\w])[*_]([^*_\n]+)[*_](?=[^*\w]|$)/g, "$1$2")
    .replace(/<[^>]+>/g, "")
    .trim();
}

/** Markdown body to plain prose: drops code blocks, tables and list markers. */
export function plainText(body: string): string {
  return body
    .replace(/(```|~~~)[\s\S]*?\1/g, " ")
    .split("\n")
    .filter((l) => !/^\s*\|.*\|\s*$/.test(l) && !/^\s*[-:| ]+\s*$/.test(l))
    .map((l) => cleanInline(l.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "").replace(/^\s*>\s?/, "").replace(/^#+\s*/, "")))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Extracts the first level-1 heading as a document title. */
export function documentTitle(md: string, fallback = "Untitled deck"): string {
  const m = md.replace(/\r\n?/g, "\n").match(/^#\s+(.+)$/m);
  return m ? cleanInline(m[1]) : fallback;
}
