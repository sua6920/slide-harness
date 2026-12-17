"use client";
import { useState } from "react";
import { lintSentence } from "@/lib/lint";

const EXAMPLES = [
  "Auth: JWT + refresh rotation → httpOnly cookie",
  "SSR/ISR for course pages",
  "캐시 무효화 로직 구현 완료",
  "Course pages are rendered on the server and refreshed every ten minutes, so students see new deadlines quickly.",
];

/** Live readability check on the landing page. Runs locally, no key needed. */
export function LintDemo() {
  const [text, setText] = useState(EXAMPLES[0]);
  const r = lintSentence(text);
  return (
    <div className="lint-demo">
      <label className="field">
        <span>Type or pick a line a coding assistant might write</span>
        <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="chips">
        {EXAMPLES.map((x) => (
          <button key={x} className={`chip ${x === text ? "on" : ""}`} onClick={() => setText(x)}>
            {x.length > 34 ? `${x.slice(0, 34)}…` : x}
          </button>
        ))}
      </div>
      <div className="lint-result">
        <div className={`score ${r.score >= 80 ? "good" : r.score >= 50 ? "mid" : "bad"}`}>
          <b>{r.score}</b>
          <span>readability</span>
        </div>
        {r.issues.length ? (
          <ul>
            {r.issues.map((i, k) => (
              <li key={k} className={`issue ${i.severity}`}>{i.message}</li>
            ))}
          </ul>
        ) : (
          <p className="ok">A complete, plain sentence. This is what every slide line should look like.</p>
        )}
      </div>
      <p className="muted small">In the Studio, any line that fails this check is sent back to GPT for one repair pass, and anything still flagged is marked on the slide.</p>
    </div>
  );
}
