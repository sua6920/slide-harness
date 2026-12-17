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

const ROLE_LABEL: Record<Step["role"], string> = { local: "Local", gpt: "GPT", gemini: "Gemini" };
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
      setError({ msg: "This file has no readable text." });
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
      setError({ msg: `"${f.name}" is not a markdown file.`, hint: "Upload a .md, .markdown or .txt file." });
      return;
    }
    if (f.size > 2_000_000) {
      setError({ msg: "The file is larger than 2 MB.", hint: "Split it into smaller documents." });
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
      setError({ msg: "That deck could not be loaded from this browser's storage." });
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
      if (!d?.id || !Array.isArray(d.slides) || !d.theme) throw new Error("Not a Slide Harness backup file.");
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
          <button className="link" onClick={() => setError(null)}>Dismiss</button>
        </div>
      )}

      {view === "home" && (
        <>
          <section className="studio-head">
            <div>
              <p className="eyebrow">Studio</p>
              <h1>Start from a markdown file</h1>
              <p className="lead">Upload the developer document your coding assistant wrote. You will review the sections before anything is sent to a model.</p>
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
              <b>Drop a .md file here</b>
              <span className="muted">or click to choose one</span>
            </label>
            <div className="paste">
              <textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="…or paste markdown here" rows={7} />
              <div className="btn-row">
                <button className="btn" disabled={!paste.trim()} onClick={() => ingest(paste, "pasted.md")}>Use pasted text</button>
                <button className="btn ghost" onClick={() => loadSample("en")}>Try English sample</button>
                <button className="btn ghost" onClick={() => loadSample("ko")}>한국어 샘플</button>
              </div>
            </div>
          </div>

          <section className="deck-list">
            <div className="row-between">
              <h2>Your decks</h2>
              <label className="btn ghost sm file-btn">Import backup<input type="file" accept=".json" onChange={(e) => importBackup(e.target.files?.[0])} /></label>
            </div>
            {decks.length === 0 ? (
              <p className="muted">No decks yet. They are saved in this browser only.</p>
            ) : (
              <ul className="cards-list">
                {decks.map((d) => (
                  <li key={d.id} className="deck-card">
                    <button className="deck-open" onClick={() => openDeck(d.id)}>
                      <b>{d.title}</b>
                      <span className="muted small">{d.slideCount} slides · {d.fileName} · {new Date(d.updatedAt).toLocaleString()}</span>
                      {d.mode === "draft" && <span className="pill warn">draft</span>}
                    </button>
                    <div className="deck-actions">
                      <button className="btn ghost sm" onClick={() => exportBackup(d.id)}>Backup</button>
                      <button className="btn ghost sm danger" onClick={async () => { if (confirm(`Delete "${d.title}" from this browser? This cannot be undone.`)) { await deleteDeck(d.id); refresh(); } }}>Delete</button>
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
              <p className="eyebrow">Step 1 of 2 · Review</p>
              <h1>{fileName}</h1>
              <p className="lead">The file was split at its headings into {sections.length} sections. Each selected section becomes one slide, plus a cover and a closing slide.</p>
            </div>
            <button className="btn ghost" onClick={() => setView("home")}>← Choose another file</button>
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
                      aria-label="Section title"
                    />
                  </label>
                  <details>
                    <summary className="muted small">{s.path.length > 1 ? `${s.path.slice(0, -1).join(" › ")} · ` : ""}{plainText(s.body).length} characters</summary>
                    <pre className="sec-body">{s.body.slice(0, 1500)}{s.body.length > 1500 ? "\n…" : ""}</pre>
                  </details>
                </li>
              ))}
            </ol>

            <aside className="options">
              <h3>Options</h3>
              <label className="field">
                <span>Audience</span>
                <select value={audience} onChange={(e) => setAudience(e.target.value as Audience)}>
                  <option value="mixed">Mixed (developers and others)</option>
                  <option value="developers">Developers new to the project</option>
                  <option value="non-technical">Non-technical (managers, clients, professors)</option>
                </select>
              </label>
              <label className="field">
                <span>Slide language</span>
                <select value={language} onChange={(e) => setLanguage(e.target.value as OutputLanguage)}>
                  <option value="auto">Same as the document ({lang === "ko" ? "Korean" : "English"})</option>
                  <option value="en">English</option>
                  <option value="ko">Korean</option>
                </select>
              </label>
              <label className="field">
                <span>Style wish for the designer (optional)</span>
                <input value={styleHint} onChange={(e) => setStyleHint(e.target.value)} placeholder={`e.g. dark and calm, or "${PRESET_THEMES[2].name}"`} />
              </label>

              <div className="roles-mini">
                <div className={hasOpenAI ? "ok" : "missing"}><span className="role-dot gpt" />GPT editor: {hasOpenAI ? `${settings?.openaiModel}` : "no key, local rules instead"}</div>
                <div className={hasGemini ? "ok" : "missing"}><span className="role-dot gemini" />Gemini designer: {hasGemini ? `${settings?.geminiTextModel}, ${settings?.generateImages ? settings?.geminiImageModel : "images off"}` : "no key, preset theme, no images"}</div>
              </div>

              <button className="btn primary block" disabled={!included.length || (!hasOpenAI && !hasGemini)} onClick={() => start("ai")}>
                Generate {included.length + 2} slides with AI
              </button>
              {!hasOpenAI && !hasGemini && <p className="muted small">Add at least one key in <Link href="/settings">Settings</Link> to use AI.</p>}
              <button className="btn block" disabled={!included.length} onClick={() => start("draft")}>Build a local draft (no AI, free)</button>
              <p className="muted small">The draft picks complete sentences with local rules and uses a preset theme. You can add AI pictures and rewrites later in the editor.</p>
            </aside>
          </div>
        </>
      )}

      {view === "running" && (
        <section className="running">
          <p className="eyebrow">Step 2 of 2 · Building</p>
          <h1>Building your deck</h1>
          <p className="lead">Each model does the job it is best at. Local checks run between the steps.</p>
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
              <button className="btn" onClick={() => setView("review")}>← Back to review</button>
              <Link className="btn ghost" href="/settings">Open Settings</Link>
            </div>
          ) : (
            <button className="btn ghost" onClick={() => abortRef.current?.abort()}>Cancel</button>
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
      <div><span className="role-dot gpt" />OpenAI key {settings.openaiKey ? <b className="ok">set</b> : <b className="missing">missing</b>}</div>
      <div><span className="role-dot gemini" />Gemini key {settings.geminiKey ? <b className="ok">set</b> : <b className="missing">missing</b>}</div>
      <Link href="/settings" className="small">Manage keys →</Link>
    </div>
  );
}
