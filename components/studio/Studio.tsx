"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Editor } from "@/components/editor/Editor";
import { AIError } from "@/lib/ai/http";
import { browserMeasure } from "@/lib/fit";
import { ensureFonts } from "@/lib/fonts";
import { plainText, splitMarkdown } from "@/lib/markdown";
import { resolveLanguage, runPipeline, Step } from "@/lib/pipeline";
import { Audience, loadSettings, OutputLanguage, Settings } from "@/lib/settings";
import { deleteDeck, DeckSummary, listDecks, loadDeck, saveDeck } from "@/lib/store";
import { PRESET_THEMES } from "@/lib/themes";
import type { Deck, Section } from "@/lib/types";

type View = "home" | "review" | "running" | "edit";

const ROLE_LABEL: Record<Step["role"], string> = { local: "로컬", gpt: "GPT", gemini: "Gemini" };
const STATUS_ICON: Record<Step["status"], string> = { pending: "○", running: "", done: "✓", warn: "!", error: "×", skipped: "–" };

export function Studio() {
  const [view, setView] = useState<View>("home");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [decks, setDecks] = useState<DeckSummary[]>([]);
  const [markdown, setMarkdown] = useState("");
  const [fileName, setFileName] = useState("");
  const [sections, setSections] = useState<Section[]>([]);
  const [audience, setAudience] = useState<Audience>("mixed");
  const [language, setLanguage] = useState<OutputLanguage>("auto");
  const [styleHint, setStyleHint] = useState("");
  const [steps, setSteps] = useState<Step[]>([]);
  const [error, setError] = useState<{ msg: string; hint?: string } | null>(null);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [paste, setPaste] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const refresh = useCallback(() => listDecks().then(setDecks).catch(() => setDecks([])), []);

  useEffect(() => {
    const s = loadSettings();
    setSettings(s);
    setAudience(s.audience);
    setLanguage(s.language);
    refresh();
    const params = new URLSearchParams(window.location.search);
    if (params.get("sample")) loadSample(params.get("sample") === "ko" ? "ko" : "en");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh]);

  const ingest = (text: string, name: string) => {
    const clean = text.replace(/^﻿/, "");
    if (!plainText(clean).trim()) {
      setError({ msg: "이 파일에는 읽을 수 있는 텍스트가 없습니다." });
      return;
    }
    setError(null);
    setMarkdown(clean);
    setFileName(name);
    setSections(splitMarkdown(clean));
    setView("review");
  };

  const readFile = async (f: File | undefined) => {
    if (!f) return;
    if (!/\.(md|markdown|mdx|txt)$/i.test(f.name)) {
      setError({ msg: `"${f.name}"은(는) 마크다운 파일이 아닙니다.`, hint: ".md, .markdown, .txt 파일을 올려 주세요." });
      return;
    }
    if (f.size > 2_000_000) {
      setError({ msg: "파일이 2MB보다 큽니다.", hint: "더 작은 문서로 나눠 주세요." });
      return;
    }
    ingest(await f.text(), f.name);
  };

  async function loadSample(which: "en" | "ko") {
    const res = await fetch(`/samples/${which === "ko" ? "sample-ko.md" : "sample-en.md"}`);
    ingest(await res.text(), which === "ko" ? "sample-ko.md" : "sample-en.md");
  }

  const start = async (mode: "ai" | "draft") => {
    if (!settings) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setError(null);
    setView("running");
    try {
      const s: Settings = { ...settings, audience, language };
      const d = await runPipeline({
        sections, markdown, fileName, settings: s, styleHint: styleHint.trim() || undefined, mode,
        measure: browserMeasure(), signal: ctrl.signal, onUpdate: setSteps,
        // Fonts must be loaded before text is measured for auto-fit.
        prepareFonts: (t) => ensureFonts([t.headingFont, t.bodyFont]),
      });
      await ensureFonts([d.theme.headingFont, d.theme.bodyFont]);
      await saveDeck(d);
      setDeck(d);
      refresh();
      setView("edit");
    } catch (e) {
      if ((e as Error)?.name === "AbortError") {
        setView("review");
        return;
      }
      setError(e instanceof AIError ? { msg: e.message, hint: e.hint } : { msg: (e as Error).message });
    }
  };

  const openDeck = async (id: string) => {
    const d = await loadDeck(id);
    if (!d) {
      setError({ msg: "이 브라우저 저장소에서 발표 자료를 불러오지 못했습니다." });
      refresh();
      return;
    }
    await ensureFonts([d.theme.headingFont, d.theme.bodyFont]);
    setDeck(d);
    setView("edit");
  };

  const exportBackup = async (id: string) => {
    const d = await loadDeck(id);
    if (!d) return;
    const blob = new Blob([JSON.stringify(d)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${d.title.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 60)}.harness.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importBackup = async (f: File | undefined) => {
    if (!f) return;
    try {
      const d = JSON.parse(await f.text()) as Deck;
      if (!d?.id || !Array.isArray(d.slides) || !d.theme) throw new Error("Slide Harness 백업 파일이 아닙니다.");
      d.updatedAt = Date.now();
      await saveDeck(d);
      refresh();
    } catch (e) {
      setError({ msg: (e as Error).message });
    }
  };

  if (view === "edit" && deck) {
    return <Editor key={deck.id} initial={deck} onClose={() => { setDeck(null); setView("home"); refresh(); }} />;
  }

  const hasOpenAI = !!settings?.openaiKey;
  const hasGemini = !!settings?.geminiKey;
  const included = sections.filter((s) => s.include);
  const lang = settings ? resolveLanguage({ ...settings, language }, markdown) : "en";

  return (
    <div className="studio container">
      {error && (
        <div className="alert error" role="alert">
          <b>{error.msg}</b>
          {error.hint && <span> {error.hint}</span>}
          <button className="link" onClick={() => setError(null)}>닫기</button>
        </div>
      )}

      {view === "home" && (
        <>
          <section className="studio-head">
            <div>
              <p className="eyebrow">스튜디오</p>
              <h1>마크다운 파일로 시작하기</h1>
              <p className="lead">코딩 AI가 쓴 개발 문서를 올리세요. 모델에 무엇이든 보내기 전에 섹션을 먼저 확인하게 됩니다.</p>
            </div>
            <KeyStatus settings={settings} />
          </section>

          <div className="import-grid">
            <label
              className={`drop ${dragOver ? "over" : ""}`}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); readFile(e.dataTransfer.files?.[0]); }}
            >
              <input type="file" accept=".md,.markdown,.mdx,.txt,text/markdown,text/plain" onChange={(e) => readFile(e.target.files?.[0])} />
              <span className="drop-icon">⇪</span>
              <b>.md 파일을 여기에 끌어다 놓으세요</b>
              <span className="muted">또는 클릭해서 파일 고르기</span>
            </label>
            <div className="paste">
              <textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="…또는 마크다운을 여기에 붙여 넣기" rows={7} />
              <div className="btn-row">
                <button className="btn" disabled={!paste.trim()} onClick={() => ingest(paste, "pasted.md")}>붙여 넣은 텍스트 사용</button>
                <button className="btn ghost" onClick={() => loadSample("en")}>영어 샘플</button>
                <button className="btn ghost" onClick={() => loadSample("ko")}>한국어 샘플</button>
              </div>
            </div>
          </div>

          <section className="deck-list">
            <div className="row-between">
              <h2>내 발표 자료</h2>
              <label className="btn ghost sm file-btn">백업 불러오기<input type="file" accept=".json" onChange={(e) => importBackup(e.target.files?.[0])} /></label>
            </div>
            {decks.length === 0 ? (
              <p className="muted">아직 발표 자료가 없습니다. 발표 자료는 이 브라우저에만 저장됩니다.</p>
            ) : (
              <ul className="cards-list">
                {decks.map((d) => (
                  <li key={d.id} className="deck-card">
                    <button className="deck-open" onClick={() => openDeck(d.id)}>
                      <b>{d.title}</b>
                      <span className="muted small">슬라이드 {d.slideCount}장 · {d.fileName} · {new Date(d.updatedAt).toLocaleString("ko-KR")}</span>
                      {d.mode === "draft" && <span className="pill warn">초안</span>}
                    </button>
                    <div className="deck-actions">
                      <button className="btn ghost sm" onClick={() => exportBackup(d.id)}>백업</button>
                      <button className="btn ghost sm danger" onClick={async () => { if (confirm(`"${d.title}"을(를) 이 브라우저에서 삭제할까요? 되돌릴 수 없습니다.`)) { await deleteDeck(d.id); refresh(); } }}>삭제</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {view === "review" && (
        <>
          <section className="studio-head">
            <div>
              <p className="eyebrow">1단계 / 2단계 · 확인</p>
              <h1>{fileName}</h1>
              <p className="lead">파일을 제목 기준으로 {sections.length}개 섹션으로 나눴습니다. 선택한 섹션마다 슬라이드 한 장이 되고, 표지와 마무리 슬라이드가 더해집니다.</p>
            </div>
            <button className="btn ghost" onClick={() => setView("home")}>← 다른 파일 고르기</button>
          </section>

          <div className="review-grid">
            <ol className="sections">
              {sections.map((s, i) => (
                <li key={s.id} className={s.include ? "" : "off"}>
                  <label className="check">
                    <input type="checkbox" checked={s.include} onChange={(e) => setSections((all) => all.map((x) => (x.id === s.id ? { ...x, include: e.target.checked } : x)))} />
                    <span className="sec-num">{i + 1}</span>
                    <input
                      className="sec-title"
                      value={s.heading}
                      onChange={(e) => setSections((all) => all.map((x) => (x.id === s.id ? { ...x, heading: e.target.value } : x)))}
                      aria-label="섹션 제목"
                    />
                  </label>
                  <details>
                    <summary className="muted small">{s.path.length > 1 ? `${s.path.slice(0, -1).join(" › ")} · ` : ""}{plainText(s.body).length}자</summary>
                    <pre className="sec-body">{s.body.slice(0, 1500)}{s.body.length > 1500 ? "\n…" : ""}</pre>
                  </details>
                </li>
              ))}
            </ol>

            <aside className="options">
              <h3>옵션</h3>
              <label className="field">
                <span>청중</span>
                <select value={audience} onChange={(e) => setAudience(e.target.value as Audience)}>
                  <option value="mixed">섞여 있음 (개발자와 비개발자)</option>
                  <option value="developers">프로젝트를 처음 보는 개발자</option>
                  <option value="non-technical">비전공자 (관리자, 고객, 교수님)</option>
                </select>
              </label>
              <label className="field">
                <span>슬라이드 언어</span>
                <select value={language} onChange={(e) => setLanguage(e.target.value as OutputLanguage)}>
                  <option value="auto">문서와 같은 언어 ({lang === "ko" ? "한국어" : "영어"})</option>
                  <option value="en">영어</option>
                  <option value="ko">한국어</option>
                </select>
              </label>
              <label className="field">
                <span>디자이너에게 바라는 스타일 (선택)</span>
                <input value={styleHint} onChange={(e) => setStyleHint(e.target.value)} placeholder={`예: 어둡고 차분하게, 또는 "${PRESET_THEMES[2].name}"`} />
              </label>

              <div className="roles-mini">
                <div className={hasOpenAI ? "ok" : "missing"}><span className="role-dot gpt" />GPT 편집자: {hasOpenAI ? `${settings?.openaiModel}` : "키 없음, 로컬 규칙으로 대신함"}</div>
                <div className={hasGemini ? "ok" : "missing"}><span className="role-dot gemini" />Gemini 디자이너: {hasGemini ? `${settings?.geminiTextModel}, ${settings?.generateImages ? settings?.geminiImageModel : "그림 끔"}` : "키 없음, 기본 테마, 그림 없음"}</div>
              </div>

              <button className="btn primary block" disabled={!included.length || (!hasOpenAI && !hasGemini)} onClick={() => start("ai")}>
                AI로 슬라이드 {included.length + 2}장 생성
              </button>
              {!hasOpenAI && !hasGemini && <p className="muted small">AI 연동은 이미 되어 있습니다. 이 브라우저에 내 API 키가 아직 없을 뿐입니다. <Link href="/settings">설정</Link>에서 OpenAI 키나 Gemini 키를 하나 이상 넣으면 이 버튼이 켜집니다.</p>}
              <button className="btn block" disabled={!included.length} onClick={() => start("draft")}>로컬 초안 만들기 (AI 없이, 무료)</button>
              <p className="muted small">초안은 로컬 규칙으로 완결된 문장을 고르고 기본 테마를 씁니다. AI 그림과 다시 쓰기는 나중에 편집기에서 더할 수 있습니다.</p>
            </aside>
          </div>
        </>
      )}

      {view === "running" && (
        <section className="running">
          <p className="eyebrow">2단계 / 2단계 · 만드는 중</p>
          <h1>발표 자료를 만드는 중입니다</h1>
          <p className="lead">모델마다 가장 잘하는 일을 맡습니다. 단계 사이에서는 로컬 검사가 돌아갑니다.</p>
          <ol className="steps">
            {steps.map((s) => (
              <li key={s.id} className={`step ${s.status}`}>
                <span className="step-icon">{s.status === "running" ? <span className="spinner" /> : STATUS_ICON[s.status]}</span>
                <div>
                  <div className="step-line">
                    <span className={`role-tag ${s.role}`}>{ROLE_LABEL[s.role]}</span>
                    <b>{s.label}</b>
                    {s.detail && <span className="muted small"> · {s.detail}</span>}
                  </div>
                  {s.warnings?.map((w, i) => (
                    <div key={i} className="step-warn">{w}</div>
                  ))}
                </div>
              </li>
            ))}
          </ol>
          {error ? (
            <div className="btn-row">
              <button className="btn" onClick={() => setView("review")}>← 확인 단계로</button>
              <Link className="btn ghost" href="/settings">설정 열기</Link>
            </div>
          ) : (
            <button className="btn ghost" onClick={() => abortRef.current?.abort()}>취소</button>
          )}
        </section>
      )}
    </div>
  );
}

function KeyStatus({ settings }: { settings: Settings | null }) {
  if (!settings) return null;
  return (
    <div className="key-status">
      <div><span className="role-dot gpt" />OpenAI 키 {settings.openaiKey ? <b className="ok">입력됨</b> : <b className="missing">없음</b>}</div>
      <div><span className="role-dot gemini" />Gemini 키 {settings.geminiKey ? <b className="ok">입력됨</b> : <b className="missing">없음</b>}</div>
      <Link href="/settings" className="small">키 관리 →</Link>
    </div>
  );
}
