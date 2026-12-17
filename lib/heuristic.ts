// Local draft mode: builds slide content from the markdown with plain rules,
// no model involved. Used when the user has no API key, and as the safe
// fallback when an AI step fails for one section.
import { lintSentence } from "./lint";
import { plainText } from "./markdown";
import { ContentType, Section, SlideContent } from "./types";

export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n+/)) {
    const p = para.trim();
    if (!p) continue;
    // Split only where punctuation is followed by whitespace, so "2.8s" or "v1.2" stay intact.
    const parts = p.split(/(?<=[.!?。！？]["')\]]?)\s+/);
    for (const s of parts) {
      const t = s.trim();
      if (t) out.push(t);
    }
  }
  return out;
}

export function detectContentType(body: string): ContentType {
  if (/^\s*\d+[.)]\s+/m.test(body) || /\b(step|then|first|next|finally)\b|단계|순서|먼저|다음/i.test(body)) return "process";
  if (/\|.+\|/.test(body) || /\bvs\.?\b|versus|비교|대비|장단점/i.test(body)) return "comparison";
  if (/(\d+(\.\d+)?\s?(%|ms|s|x|배|초|건|명))/i.test(body)) return "metric";
  if (/architecture|component|module|service|layer|아키텍처|구조|모듈|컴포넌트/i.test(body)) return "architecture";
  return "concept";
}

export function draftContent(section: Section): SlideContent {
  const plain = plainText(section.body);
  const sentences = splitSentences(plain);
  const scored = sentences
    .map((s, idx) => ({ s, idx, lint: lintSentence(s) }))
    .filter((x) => x.s.split(/\s+/).length >= 4);
  const clean = scored.filter((x) => !x.lint.issues.some((i) => i.severity === "error"));
  const pool = (clean.length >= 2 ? clean : scored).slice(0, 8);
  const pick = pool
    .sort((a, b) => b.lint.score - a.lint.score || a.idx - b.idx)
    .slice(0, 4)
    .sort((a, b) => a.idx - b.idx)
    .map((x) => ensureSentence(x.s));
  const headline = pick[0] ?? ensureSentence(section.heading);
  const points = pick.slice(1, 4);
  return {
    sectionId: section.id,
    title: section.heading,
    headline,
    points: points.length ? points : [],
    glossary: [],
    sources: pick,
    contentType: detectContentType(section.body),
    speakerNotes: sentences.slice(0, 5).join(" "),
    visualIdea: `An abstract visual metaphor for: ${section.heading}`,
  };
}

function ensureSentence(s: string): string {
  const t = s.trim().replace(/[:;,]\s*$/, "");
  return /[.!?。！？]["')\]]*$/.test(t) ? t : `${t}.`;
}
