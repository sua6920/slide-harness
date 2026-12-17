"use client";
import { useState } from "react";
import { lintSentence } from "@/lib/lint";

const EXAMPLES = [
  "Auth: JWT + refresh rotation → httpOnly cookie",
  "캐시 무효화 로직 구현 완료",
  "메뉴 크롤러 → 매일 06:00 실행",
  "매일 아침 6시에 학교 홈페이지의 메뉴를 자동으로 가져와 저장합니다.",
];

/** Live readability check on the landing page. Runs locally, no key needed. */
export function LintDemo() {
  const [text, setText] = useState(EXAMPLES[0]);
  const r = lintSentence(text);
  return (
    <div className="lint-demo">
      <label className="field">
        <span>코딩 AI가 쓸 법한 문장을 입력하거나 골라 보세요</span>
        <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="chips">
        {EXAMPLES.map((x) => (
          <button key={x} className={`chip ${x === text ? "on" : ""}`} onClick={() => setText(x)}>
            {x.length > 30 ? `${x.slice(0, 30)}…` : x}
          </button>
        ))}
      </div>
      <div className="lint-result">
        <div className={`score ${r.score >= 80 ? "good" : r.score >= 50 ? "mid" : "bad"}`}>
          <b>{r.score}</b>
          <span>가독성</span>
        </div>
        {r.issues.length ? (
          <ul>
            {r.issues.map((i, k) => (
              <li key={k} className={`issue ${i.severity}`}>{i.message}</li>
            ))}
          </ul>
        ) : (
          <p className="ok">완결되고 쉬운 문장입니다. 슬라이드의 모든 줄이 이렇게 보여야 합니다.</p>
        )}
      </div>
      <p className="muted small">스튜디오에서는 이 검사를 통과하지 못한 문장을 GPT에게 한 번 더 고치게 하고, 그래도 남은 문제는 슬라이드에 표시합니다.</p>
    </div>
  );
}
