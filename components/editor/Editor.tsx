"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { generateObject, generateSlideImage, imageElementOf } from "@/lib/ai/actions";
import { AIError } from "@/lib/ai/http";
import { findEl, moveItem } from "@/lib/deckOps";
import { ensureFonts } from "@/lib/fonts";
import { fileToDataUrl, Rect, toAsset } from "@/lib/image";
import { imageEl, imageSlot } from "@/lib/layouts";
import { hasBlockingIssues, lintSentence } from "@/lib/lint";
import { resolveLanguage } from "@/lib/pipeline";
import { exportPptx } from "@/lib/pptx";
import { loadSettings, Settings } from "@/lib/settings";
import { Deck, El, ImageEl, ShapeEl, SLIDE_H, SLIDE_W, TextEl, uid } from "@/lib/types";
import type { EditorApi } from "./api";
import { Inspector } from "./Inspector";
import { LayersPanel, SlidePanel, ThemePanel } from "./Panels";
import { SlideView } from "./SlideView";
import { useDeckState } from "./useDeckState";

type Tab = "inspect" | "layers" | "slide" | "theme";
type Toast = { id: number; msg: string; kind: "info" | "error" | "ok" };

function errorMessage(e: unknown): string {
  if (e instanceof AIError) return `${e.message}${e.hint ? ` ${e.hint}` : ""}`;
  return (e as Error)?.message ?? String(e);
}

export function Editor({ initial, onClose }: { initial: Deck; onClose: () => void }) {
  const { deck, update, addAsset, checkpoint, undo, redo, saveState, canUndo, canRedo } = useDeckState(initial);
  const [current, setCurrent] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("slide");
  const [region, setRegion] = useState<{ elId: string; rect: Rect | null } | null>(null);
  const [busy, setBusy] = useState<Map<string, string>>(new Map());
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [presenting, setPresenting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [objectPrompt, setObjectPrompt] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.6);
  const aborters = useRef(new Set<AbortController>());

  const index = Math.min(current, deck.slides.length - 1);
  const slide = deck.slides[index];
  const selected = slide.elements.find((e) => e.id === selectedId) ?? null;
  const lang = useMemo(() => resolveLanguage(settings, deck.source.markdown), [settings, deck.source.markdown]);

  useEffect(() => {
    const onSettings = () => setSettings(loadSettings());
    window.addEventListener("slideharness:settings", onSettings);
    window.addEventListener("storage", onSettings);
    const aborts = aborters.current;
    return () => {
      window.removeEventListener("slideharness:settings", onSettings);
      window.removeEventListener("storage", onSettings);
      aborts.forEach((a) => a.abort());
    };
  }, []);

  // Load every font the deck uses.
  useEffect(() => {
    const fonts = new Set([deck.theme.headingFont, deck.theme.bodyFont]);
    deck.slides.forEach((s) => s.elements.forEach((e) => e.kind === "text" && fonts.add(e.fontFamily)));
    ensureFonts(Array.from(fonts));
  }, [deck.theme.headingFont, deck.theme.bodyFont, deck.slides]);

  // Fit the slide to the stage.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setScale(Math.max(0.2, Math.min((r.width - 48) / SLIDE_W, (r.height - 48) / SLIDE_H)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const toast = useCallback((msg: string, kind: Toast["kind"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 9000 : 4500);
  }, []);

  const select = useCallback((id: string | null) => {
    setSelectedId(id);
    setEditingId(null);
    if (id) setTab("inspect");
    setRegion((r) => (r && r.elId !== id ? null : r));
  }, []);

  const updateEl = useCallback(
    (id: string, patch: Partial<El>, opts?: { record?: boolean }) =>
      update((d) => {
        const hit = findEl(d.slides, id);
        if (hit) hit.slide.elements[hit.index] = { ...hit.slide.elements[hit.index], ...patch } as El;
      }, opts),
    [update],
  );

  const runAI = useCallback(
    async (elId: string | null, label: string, fn: (signal: AbortSignal) => Promise<void>) => {
      const key = elId ?? `slide:${slide.id}`;
      const ctrl = new AbortController();
      aborters.current.add(ctrl);
      setBusy((b) => new Map(b).set(key, label));
      try {
        await fn(ctrl.signal);
      } catch (e) {
        if ((e as Error)?.name !== "AbortError") toast(errorMessage(e), "error");
      } finally {
        aborters.current.delete(ctrl);
        setBusy((b) => {
          const n = new Map(b);
          n.delete(key);
          return n;
        });
      }
    },
    [slide.id, toast],
  );

  const flagged = useMemo(() => {
    const terms = slide.content?.glossary.map((g) => g.term) ?? [];
    return new Set(
      slide.elements
        .filter((e): e is TextEl => e.kind === "text" && (e.role === "headline" || e.role === "body"))
        .filter((e) => e.text.split("\n").some((l) => l.trim() && lintSentence(l, terms).issues.length))
        .map((e) => e.id),
    );
  }, [slide]);

  const deckIssues = useMemo(() => {
    let n = 0;
    for (const s of deck.slides) {
      const terms = s.content?.glossary.map((g) => g.term) ?? [];
      for (const e of s.elements)
        if (e.kind === "text" && (e.role === "headline" || e.role === "body"))
          for (const l of e.text.split("\n")) if (l.trim() && hasBlockingIssues(lintSentence(l, terms))) n++;
    }
    return n;
  }, [deck.slides]);

  const api: EditorApi = {
    deck, slide, slideIndex: index, selected, settings, lang, update, updateEl, addAsset, select, region, setRegion, runAI,
    busy: new Set(busy.keys()), toast,
  };

  // ---- Toolbar actions ----
  const addText = () => {
    const el: TextEl = {
      id: uid("el"), kind: "text", role: "body", name: "Text", text: lang === "ko" ? "새 텍스트를 입력하세요." : "Type your text here.",
      x: 400, y: 300, w: 480, h: 90, fontSize: 24, fontFamily: deck.theme.bodyFont, color: deck.theme.text, bold: false,
      align: "left", valign: "top", bullets: false, lineHeight: 1.35,
    };
    update((d) => d.slides[index].elements.push(el));
    select(el.id);
  };
  const addShape = () => {
    const el: ShapeEl = { id: uid("el"), kind: "shape", shape: "roundRect", radius: 16, name: "Shape", x: 480, y: 260, w: 320, h: 200, fill: deck.theme.accent };
    update((d) => d.slides[index].elements.push(el));
    select(el.id);
  };
  const uploadImage = async (f: File | undefined) => {
    if (!f) return;
    try {
      const a = await toAsset(await fileToDataUrl(f));
      addAsset(a);
      const w = Math.min(520, a.width);
      const h = (w * a.height) / a.width;
      const el: ImageEl = { ...imageEl({ x: (SLIDE_W - w) / 2, y: (SLIDE_H - h) / 2, w, h }, "object", a.id, `Uploaded ${f.name}`, f.name), locked: false };
      update((d) => d.slides[index].elements.push(el));
      select(el.id);
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };
  const addAIObject = (description: string) => {
    const sid = slide.id;
    return runAI(null, "Gemini is creating a new object", async (signal) => {
      const a = await generateObject({ description, theme: deck.theme, settings, signal });
      addAsset(a);
      const w = 360;
      const h = (w * a.height) / a.width;
      const el: ImageEl = { ...imageEl({ x: SLIDE_W - w - 80, y: (SLIDE_H - h) / 2, w, h }, "object", a.id, description, "AI object"), locked: false };
      update((d) => d.slides.find((x) => x.id === sid)?.elements.push(el));
      select(el.id);
      toast("New object added as its own transparent layer.", "ok");
    });
  };
  const slideImage = () => {
    const existing = imageElementOf(slide);
    if (existing) {
      select(existing.id);
      return;
    }
    const sid = slide.id;
    runAI(null, "Gemini is painting this slide", async (signal) => {
      const { asset, prompt } = await generateSlideImage({ slide, theme: deck.theme, settings, signal });
      addAsset(asset);
      const slot = imageSlot(slide.layout) ?? { x: 0, y: 0, w: SLIDE_W, h: SLIDE_H, role: "background" as const };
      const el = imageEl(slot, slot.role, asset.id, prompt);
      update((d) => {
        const s = d.slides.find((x) => x.id === sid);
        if (!s) return;
        s.elements = s.elements.filter((e) => e.name !== "Image placeholder");
        s.elements.unshift(el);
      });
      toast("Picture added. Select it in Layers to edit it with Gemini.", "ok");
    });
  };
  const doExport = async () => {
    setExporting(true);
    try {
      await exportPptx(deck);
      toast("PPTX downloaded. In Google Slides: File > Open > Upload, or Import slides.", "ok");
    } catch (e) {
      toast(`Export failed: ${errorMessage(e)}`, "error");
    } finally {
      setExporting(false);
    }
  };

  // ---- Keyboard ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (presenting || t.closest("input, textarea, select, [contenteditable]")) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (selected && (e.key === "Delete" || e.key === "Backspace")) {
        e.preventDefault();
        update((d) => {
          d.slides[index].elements = d.slides[index].elements.filter((x) => x.id !== selected.id);
        });
        select(null);
      } else if (selected && mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        const copy = { ...structuredClone(selected), id: uid("el"), x: selected.x + 24, y: selected.y + 24, name: `${selected.name} copy`, locked: false };
        update((d) => d.slides[index].elements.push(copy));
        select(copy.id);
      } else if (selected && !selected.locked && e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        updateEl(selected.id, { x: selected.x + dx, y: selected.y + dy });
      } else if (!selected && (e.key === "PageDown" || e.key === "ArrowDown")) {
        setCurrent((c) => Math.min(deck.slides.length - 1, c + 1));
      } else if (!selected && (e.key === "PageUp" || e.key === "ArrowUp")) {
        setCurrent((c) => Math.max(0, c - 1));
      } else if (e.key === "Escape") {
        if (region) setRegion(null);
        else select(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, index, update, updateEl, undo, redo, select, region, presenting, deck.slides.length]);

  const busyLabels = Array.from(busy.values());

  return (
    <div className="editor">
      <header className="ed-top">
        <button className="btn ghost sm" onClick={onClose}>← Decks</button>
        <input className="ed-title" value={deck.title} onChange={(e) => update((d) => { d.title = e.target.value; })} aria-label="Deck title" />
        <span className={`save-state ${saveState}`}>{saveState === "saving" ? "Saving…" : saveState === "error" ? "Save failed" : "Saved in this browser"}</span>
        <div className="ed-top-actions">
          {deck.mode === "draft" && <Link className="pill warn" href="/settings">Draft mode: add keys for AI</Link>}
          {deckIssues > 0 && <span className="pill" title="Sentences that fail the readability check">{deckIssues} sentence{deckIssues > 1 ? "s" : ""} flagged</span>}
          <button className="btn ghost sm" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">Undo</button>
          <button className="btn ghost sm" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Y)">Redo</button>
          <button className="btn sm" onClick={() => setPresenting(true)}>Present</button>
          <button className="btn primary sm" onClick={doExport} disabled={exporting}>{exporting ? "Exporting…" : "Export PPTX"}</button>
        </div>
      </header>

      <div className="ed-body">
        <aside className="ed-rail" aria-label="Slides">
          {deck.slides.map((s, i) => (
            <div key={s.id} className={`rail-item ${i === index ? "on" : ""}`}>
              <button className="rail-thumb" onClick={() => { setCurrent(i); select(null); }} aria-label={`Slide ${i + 1}`}>
                <span className="rail-num">{i + 1}</span>
                <SlideView slide={s} assets={deck.assets} scale={0.135} />
              </button>
              <div className="rail-move">
                <button aria-label="Move slide up" disabled={i === 0} onClick={() => { update((d) => { d.slides = moveItem(d.slides, i, i - 1); }); setCurrent(i - 1); }}>▲</button>
                <button aria-label="Move slide down" disabled={i === deck.slides.length - 1} onClick={() => { update((d) => { d.slides = moveItem(d.slides, i, i + 1); }); setCurrent(i + 1); }}>▼</button>
              </div>
            </div>
          ))}
          <button
            className="btn ghost sm rail-add"
            onClick={() => {
              update((d) => d.slides.splice(index + 1, 0, { id: uid("sl"), layout: "full-bleed", background: d.theme.background, elements: [], notes: "" }));
              setCurrent(index + 1);
            }}
          >
            + Blank slide
          </button>
        </aside>

        <main className="ed-main">
          <div className="ed-tools" role="toolbar" aria-label="Insert">
            <button className="tool" onClick={addText}>＋ Text</button>
            <button className="tool" onClick={addShape}>＋ Shape</button>
            <label className="tool file-btn">＋ Image<input type="file" accept="image/*" onChange={(e) => { uploadImage(e.target.files?.[0]); e.currentTarget.value = ""; }} /></label>
            <span className="tool-sep" />
            <button className="tool gemini" onClick={() => setObjectPrompt("")}><span className="role-dot gemini" />AI object</button>
            <button className="tool gemini" onClick={slideImage}><span className="role-dot gemini" />{imageElementOf(slide) ? "Edit slide picture" : "Generate slide picture"}</button>
            {busyLabels.length > 0 && <span className="busy-note"><span className="spinner" /> {busyLabels[busyLabels.length - 1]}…</span>}
          </div>
          {region && <div className="region-hint">Region mode: drag a box on the picture, then choose an action in the right panel. Press Esc to leave.</div>}
          <div className="ed-stage" ref={stageRef}>
            <SlideView
              slide={slide}
              assets={deck.assets}
              scale={scale}
              className="stage-slide"
              interaction={{
                selectedId, onSelect: select, onDragStart: checkpoint,
                onMove: (id, r) => updateEl(id, r, { record: false }), onDragEnd: () => undefined,
                onEditText: (id) => setEditingId(id), editingId,
                onTextCommit: (id, text) => { setEditingId(null); const el = slide.elements.find((x) => x.id === id); if (el && el.kind === "text" && el.text !== text) updateEl(id, { text }); },
                flagged, busy: new Set(busy.keys()), region, onRegion: (rect) => setRegion((r) => (r ? { ...r, rect } : r)),
              }}
            />
          </div>
        </main>

        <aside className="ed-side">
          <nav className="tabs" role="tablist">
            {(["inspect", "layers", "slide", "theme"] as Tab[]).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
                {t === "inspect" ? "Inspect" : t === "layers" ? `Layers (${slide.elements.length})` : t === "slide" ? "Slide" : "Theme"}
              </button>
            ))}
          </nav>
          <div className="tab-body">
            {tab === "inspect" && <Inspector key={selected?.id ?? "none"} api={api} />}
            {tab === "layers" && <LayersPanel api={api} />}
            {tab === "slide" && <SlidePanel api={api} />}
            {tab === "theme" && <ThemePanel api={api} />}
          </div>
        </aside>
      </div>

      {objectPrompt !== null && (
        <div className="modal-back" onClick={() => setObjectPrompt(null)}>
          <form
            className="modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              if (!objectPrompt.trim()) return;
              addAIObject(objectPrompt.trim());
              setObjectPrompt(null);
            }}
          >
            <h3><span className="role-dot gemini" />New object with Gemini</h3>
            <p className="muted small">Gemini paints one object in the deck&apos;s art style. It arrives as a separate transparent layer you can move, resize and edit on its own.</p>
            <input autoFocus value={objectPrompt} placeholder="e.g. a small shield with a key, representing authentication" onChange={(e) => setObjectPrompt(e.target.value)} />
            <div className="btn-row end">
              <button type="button" className="btn ghost" onClick={() => setObjectPrompt(null)}>Cancel</button>
              <button className="btn primary" disabled={!objectPrompt.trim()}>Create</button>
            </div>
          </form>
        </div>
      )}

      {presenting && <Presenter deck={deck} start={index} onExit={(i) => { setPresenting(false); setCurrent(i); }} />}

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>{t.msg}</div>
        ))}
      </div>
    </div>
  );
}

function Presenter({ deck, start, onExit }: { deck: Deck; start: number; onExit: (i: number) => void }) {
  const [i, setI] = useState(start);
  const [size, setSize] = useState({ w: 1280, h: 720 });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.requestFullscreen?.().catch(() => undefined);
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    onResize();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key)) setI((x) => Math.min(deck.slides.length - 1, x + 1));
      else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key)) setI((x) => Math.max(0, x - 1));
      else if (e.key === "Escape") onExit(i);
    };
    const onFs = () => { if (!document.fullscreenElement) onExit(i); };
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [deck.slides.length, i, onExit]);
  const scale = Math.min(size.w / SLIDE_W, size.h / SLIDE_H);
  return (
    <div className="presenter" ref={ref} onClick={() => setI((x) => Math.min(deck.slides.length - 1, x + 1))}>
      <SlideView slide={deck.slides[i]} assets={deck.assets} scale={scale} />
      <div className="presenter-count">{i + 1} / {deck.slides.length} · Esc to exit</div>
    </div>
  );
}
