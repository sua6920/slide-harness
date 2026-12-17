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
      message: "단어 한두 개뿐입니다. 무엇을 뜻하는지, 왜 중요한지 완결된 문장으로 써 주세요.",
    });
  } else if (!TERMINAL.test(t)) {
    issues.push({ rule: "fragment", severity: "error", message: "완결된 문장이 아닙니다. 마침표 같은 문장 부호로 끝나지 않습니다." });
  }

  if (HANGUL.test(t) && KO_TERSE.test(t)) {
    issues.push({
      rule: "terse-ending",
      severity: "warn",
      message: "개조식 어미입니다. '~합니다', '~했습니다'처럼 서술어로 끝내 주세요.",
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
        message: `기호 축약 "${m[0].trim()}"이(가) 있습니다. 관계를 말로 풀어 주세요(그리고, 또는, ~로 이어져, ~ 대신).`,
      });
      break;
    }
  }

  const maxWords = HANGUL.test(t) ? 22 : 32;
  if (words > maxWords || t.length > 190) {
    issues.push({ rule: "too-long", severity: "warn", message: `문장이 깁니다(${words}단어). 나누거나 세부 내용을 줄여 주세요.` });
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
      message: `설명 없는 약어: ${undefinedAcr.join(", ")}. 한 번 풀어 쓰거나 용어 설명에 추가해 주세요.`,
    });
  }

  const code = t.match(/`[^`]+`|\b[a-z]+[A-Z][a-zA-Z]+\b|\b[a-z]+_[a-z_]+\b|\b\w+\(\)/);
  if (code) {
    issues.push({
      rule: "code-identifier",
      severity: "warn",
      match: code[0],
      message: `코드 이름 "${code[0]}"이(가) 있습니다. 무엇을 하는지 쉬운 말로 설명해 주세요.`,
    });
  }

  const penalty = issues.reduce((p, i) => p + (i.severity === "error" ? 25 : 10), 0);
  return { text, issues, score: Math.max(0, 100 - penalty) };
}

/** English description of each rule, sent to the model in repair requests. */
export const RULE_FOR_MODEL: Record<LintRule, string> = {
  fragment: "Not a complete sentence; it must have a subject and a verb and end with a period.",
  "terse-ending": "Korean note-style ending (개조식); end with a full verb such as ~합니다.",
  "symbol-shorthand": "Uses a symbol (/, →, &, +, ·) in place of words; spell the relation out in words.",
  "too-long": "Too long; split it or cut detail.",
  "bare-term": "Only a bare term; write a full sentence explaining what it means or why it matters.",
  "undefined-acronym": "Contains an unexplained acronym; expand or explain it in the sentence.",
  "code-identifier": "Contains a code identifier; describe what it does in plain words instead.",
};

export function lintTexts(texts: string[], glossaryTerms: string[] = []): { results: LintResult[]; score: number } {
  const results = texts.map((t) => lintSentence(t, glossaryTerms));
  const score = results.length ? Math.round(results.reduce((s, r) => s + r.score, 0) / results.length) : 100;
  return { results, score };
}

export function hasBlockingIssues(r: LintResult): boolean {
  return r.issues.some((i) => i.severity === "error");
}
