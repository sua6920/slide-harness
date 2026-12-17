// Readability linter: catches the habits that make AI-written developer
// slides hard to follow (fragments, slash/arrow shorthand, bare jargon).
// It runs locally, so it works with or without an API key, and the
// pipeline uses it as the gate for GPT's automatic repair pass.

export type LintRule =
  | "fragment"
  | "terse-ending"
  | "symbol-shorthand"
  | "too-long"
  | "bare-term"
  | "undefined-acronym"
  | "code-identifier";

export interface LintIssue {
  rule: LintRule;
  message: string;
  severity: "error" | "warn";
  match?: string;
}

export interface LintResult {
  text: string;
  issues: LintIssue[];
  score: number;
}

const COMMON_ACRONYMS = new Set([
  "AI", "UI", "UX", "URL", "PDF", "OK", "ID", "IT", "PC", "TV", "USA", "EU", "CEO", "FAQ", "PPT", "PPTX",
  "GPT", "CPU", "GPU", "RAM", "USB", "HTML", "CSS", "AM", "PM", "Q1", "Q2", "Q3", "Q4", "KPI", "MD",
  "JSON", "HTTP", "HTTPS", "PNG", "JPG", "JPEG", "SVG", "LLM",
]);

const TERMINAL = /[.!?。！？…]["')\]」』]*\s*$/;
// Korean nominal (개조식) endings such as "구현함", "완료됨", "필요" without a full verb ending.
const KO_TERSE = /(함|됨|임|음|완료|필요|가능|예정|구현|적용|처리|지원|사용)\s*[.。]?\s*$/;
const HANGUL = /[가-힣]/;

function countWords(s: string): number {
  if (HANGUL.test(s)) return s.trim().split(/\s+/).filter(Boolean).length;
  return s.trim().split(/\s+/).filter(Boolean).length;
}

export function lintSentence(text: string, glossaryTerms: string[] = []): LintResult {
  const t = text.trim();
  const issues: LintIssue[] = [];
  if (!t) return { text, issues, score: 100 };
  const words = countWords(t);
  const defined = new Set(glossaryTerms.map((g) => g.toLowerCase()));

  if (words <= 3) {
    issues.push({
      rule: "bare-term",
      severity: "error",
      message: "Only a word or two. Write a full sentence that says what it means or why it matters.",
    });
  } else if (!TERMINAL.test(t)) {
    issues.push({ rule: "fragment", severity: "error", message: "Not a complete sentence: it has no ending punctuation." });
  }

  if (HANGUL.test(t) && KO_TERSE.test(t)) {
    issues.push({
      rule: "terse-ending",
      severity: "warn",
      message: "Note-style ending (개조식). End with a full verb, for example '~합니다' or '~했습니다'.",
    });
  }

  const shorthand: RegExp[] = [
    /(?<![:/\w.])\b[\w가-힣]+\s?\/\s?[\w가-힣]+\b(?!\/)/, // word/word (not URLs or paths)
    /→|⇒|->|=>|←|<-/,
    /\s[·•]\s/,
    /\s&\s/,
    /\b(w\/o?|b\/c|e\.g\.,?$|etc\.?\s*$)/i,
    /\s\+\s/,
  ];
  for (const re of shorthand) {
    const m = t.match(re);
    if (m && !/https?:\/\//.test(t.slice(Math.max(0, (m.index ?? 0) - 8), (m.index ?? 0) + m[0].length))) {
      issues.push({
        rule: "symbol-shorthand",
        severity: "error",
        match: m[0].trim(),
        message: `Symbol shorthand "${m[0].trim()}". Spell out the relation in words (and, or, leads to, instead of).`,
      });
      break;
    }
  }

  const maxWords = HANGUL.test(t) ? 22 : 32;
  if (words > maxWords || t.length > 190) {
    issues.push({ rule: "too-long", severity: "warn", message: `Long sentence (${words} words). Split it or cut detail.` });
  }

  const acronyms = Array.from(new Set(t.match(/\b[A-Z][A-Z0-9]{1,6}s?\b/g) ?? []))
    .map((a) => a.replace(/s$/, ""))
    .filter((a) => !COMMON_ACRONYMS.has(a) && !defined.has(a.toLowerCase()));
  const explainedInline = (a: string) => new RegExp(`${a}\\s*\\(|\\(\\s*${a}\\s*\\)`).test(t);
  const undefinedAcr = acronyms.filter((a) => !explainedInline(a));
  if (undefinedAcr.length) {
    issues.push({
      rule: "undefined-acronym",
      severity: "warn",
      match: undefinedAcr.join(", "),
      message: `Acronym without explanation: ${undefinedAcr.join(", ")}. Expand it once or add it to the glossary.`,
    });
  }

  const code = t.match(/`[^`]+`|\b[a-z]+[A-Z][a-zA-Z]+\b|\b[a-z]+_[a-z_]+\b|\b\w+\(\)/);
  if (code) {
    issues.push({
      rule: "code-identifier",
      severity: "warn",
      match: code[0],
      message: `Code identifier "${code[0]}". Describe what it does in plain words.`,
    });
  }

  const penalty = issues.reduce((p, i) => p + (i.severity === "error" ? 25 : 10), 0);
  return { text, issues, score: Math.max(0, 100 - penalty) };
}

export function lintTexts(texts: string[], glossaryTerms: string[] = []): { results: LintResult[]; score: number } {
  const results = texts.map((t) => lintSentence(t, glossaryTerms));
  const score = results.length ? Math.round(results.reduce((s, r) => s + r.score, 0) / results.length) : 100;
  return { results, score };
}

export function hasBlockingIssues(r: LintResult): boolean {
  return r.issues.some((i) => i.severity === "error");
}
