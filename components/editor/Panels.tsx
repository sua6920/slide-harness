"use client";
import { useState } from "react";
import { applyTheme, duplicateSlide, moveItem, relayout } from "@/lib/deckOps";
import { browserMeasure } from "@/lib/fit";
import { ensureFonts } from "@/lib/fonts";
import { LAYOUTS } from "@/lib/layouts";
import { lintSentence } from "@/lib/lint";
import { ALL_FONTS, PRESET_THEMES, sanitizeTheme, needsKorean } from "@/lib/themes";
import { El, LayoutKind, Theme } from "@/lib/types";
import type { EditorApi } from "./api";

const KIND_ICON: Record<string, string> = { text: "T", image: "▣", shape: "■" };

export function LayersPanel({ api }: { api: EditorApi }) {
  const els = api.slide.elements;
  const [renaming, setRenaming] = useState<string | null>(null);
  const move = (idx: number, dir: 1 | -1) =>
    api.update((d) => {
      const s = d.slides[api.slideIndex];
      s.elements = moveItem(s.elements, idx, idx + dir);
    });
  return (
    <div className="layers">
      <p className="muted small">Top of the list is in front. Every layer is a separate object in the exported PPTX.</p>
      <ul>
        {els
          .map((e, i) => ({ e, i }))
          .reverse()
          .map(({ e, i }) => (
            <li key={e.id} className={`layer ${api.selected?.id === e.id ? "on" : ""} ${e.hidden ? "is-hidden" : ""}`} onClick={() => api.select(e.id)}>
              <span className={`layer-icon kind-${e.kind}`}>{KIND_ICON[e.kind]}</span>
              {renaming === e.id ? (
                <input
                  autoFocus
                  className="layer-rename"
                  defaultValue={e.name}
                  onClick={(ev) => ev.stopPropagation()}
                  onBlur={(ev) => {
                    api.updateEl(e.id, { name: ev.currentTarget.value || e.name });
                    setRenaming(null);
                  }}
                  onKeyDown={(ev) => ev.key === "Enter" && (ev.currentTarget as HTMLInputElement).blur()}
                />
              ) : (
                <span className="layer-name" onDoubleClick={() => setRenaming(e.id)} title="Double-click to rename">
                  {e.name}
                  {e.kind === "text" && <em className="muted"> {e.text.slice(0, 28)}</em>}
                </span>
              )}
              <span className="layer-actions" onClick={(ev) => ev.stopPropagation()}>
                <button title={e.hidden ? "Show" : "Hide"} aria-label={e.hidden ? "Show layer" : "Hide layer"} onClick={() => api.updateEl(e.id, { hidden: !e.hidden })}>{e.hidden ? "◌" : "◉"}</button>
                <button title={e.locked ? "Unlock" : "Lock"} aria-label={e.locked ? "Unlock layer" : "Lock layer"} onClick={() => api.updateEl(e.id, { locked: !e.locked })}>{e.locked ? "🔒" : "🔓"}</button>
                <button title="Bring forward" aria-label="Bring forward" disabled={i === els.length - 1} onClick={() => move(i, 1)}>▲</button>
                <button title="Send backward" aria-label="Send backward" disabled={i === 0} onClick={() => move(i, -1)}>▼</button>
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}

export function SlidePanel({ api }: { api: EditorApi }) {
  const s = api.slide;
  const terms = s.content?.glossary.map((g) => g.term) ?? [];
  const textEls = s.elements.filter((e): e is Extract<El, { kind: "text" }> => e.kind === "text" && (e.role === "headline" || e.role === "body"));
  const flagged = textEls.flatMap((e) => e.text.split("\n").filter((l) => l.trim()).map((l) => ({ e, l, r: lintSentence(l, terms) }))).filter((x) => x.r.issues.length);
  const setLayout = async (layout: LayoutKind) => {
    if (!s.content) return;
    if (!confirm("Rebuild this slide in the new layout? Manual text and position changes on this slide will be replaced (Undo brings them back).")) return;
    await ensureFonts([api.deck.theme.headingFont, api.deck.theme.bodyFont]);
    api.update((d) => {
      d.slides[api.slideIndex] = relayout(d.slides[api.slideIndex], layout, d.theme, d.title, browserMeasure());
    });
    api.select(null);
  };
  return (
    <div className="slide-panel">
      {s.content && (
        <label className="field">
          <span>Layout</span>
          <select value={s.layout} onChange={(e) => setLayout(e.target.value as LayoutKind)}>
            {LAYOUTS.map((l) => (
              <option key={l.kind} value={l.kind}>{l.label}</option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        <span>Speaker notes (exported to PPTX)</span>
        <textarea rows={6} value={s.notes} onChange={(e) => api.update((d) => { d.slides[api.slideIndex].notes = e.target.value; })} />
      </label>
      <div className="field">
        <span>Readability</span>
        {flagged.length ? (
          <ul className="issues">
            {flagged.map((x, i) => (
              <li key={i} onClick={() => api.select(x.e.id)} className="clickable">
                <q>{x.l.length > 60 ? `${x.l.slice(0, 60)}…` : x.l}</q>
                {x.r.issues.map((iss, k) => (
                  <span key={k} className={`issue ${iss.severity}`}>{iss.message}</span>
                ))}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">Every sentence on this slide passes the readability check.</p>
        )}
      </div>
      {!!s.content?.glossary.length && (
        <div className="field">
          <span>Glossary from GPT</span>
          <dl className="glossary">
            {s.content.glossary.map((g, i) => (
              <div key={i}><dt>{g.term}</dt><dd>{g.plain}</dd></div>
            ))}
          </dl>
        </div>
      )}
      {!!s.content?.sources.length && (
        <details className="field">
          <summary>Source lines from your markdown ({s.content.sources.length})</summary>
          <ul className="sources">
            {s.content.sources.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </details>
      )}
      <div className="btn-row">
        <button className="btn sm" onClick={() => api.update((d) => { d.slides.splice(api.slideIndex + 1, 0, duplicateSlide(d.slides[api.slideIndex])); })}>Duplicate slide</button>
        <button
          className="btn sm danger"
          disabled={api.deck.slides.length <= 1}
          onClick={() => {
            if (confirm("Delete this slide? You can undo with Ctrl+Z.")) api.update((d) => { d.slides.splice(api.slideIndex, 1); });
          }}
        >
          Delete slide
        </button>
      </div>
    </div>
  );
}

const COLOR_FIELDS: { key: keyof Theme; label: string }[] = [
  { key: "background", label: "Background" },
  { key: "surface", label: "Surface" },
  { key: "primary", label: "Titles" },
  { key: "accent", label: "Accent" },
  { key: "text", label: "Body text" },
  { key: "muted", label: "Muted" },
];

export function ThemePanel({ api }: { api: EditorApi }) {
  const t = api.deck.theme;
  const korean = needsKorean(api.deck.source.markdown + api.deck.slides.map((s) => s.content?.headline ?? "").join(" "));
  const apply = async (next: Theme) => {
    await ensureFonts([next.headingFont, next.bodyFont]);
    api.update((d) => {
      d.slides = applyTheme(d.slides, d.theme, next);
      d.theme = next;
    });
  };
  return (
    <div className="theme-panel">
      <p className="muted small">Changes apply to every slide. Layers you coloured by hand keep their colours.</p>
      <div className="swatches">
        {COLOR_FIELDS.map((f) => (
          <label key={f.key} className="swatch">
            <input type="color" value={t[f.key] as string} onChange={(e) => apply({ ...t, [f.key]: e.target.value.toUpperCase() })} />
            <span>{f.label}</span>
          </label>
        ))}
      </div>
      <div className="grid2">
        <label className="field">
          <span>Heading font</span>
          <select value={t.headingFont} onChange={(e) => apply({ ...t, headingFont: e.target.value })}>
            {ALL_FONTS.map((f) => <option key={f}>{f}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Body font</span>
          <select value={t.bodyFont} onChange={(e) => apply({ ...t, bodyFont: e.target.value })}>
            {ALL_FONTS.map((f) => <option key={f}>{f}</option>)}
          </select>
        </label>
      </div>
      <label className="field">
        <span>Art direction for new pictures</span>
        <textarea rows={3} value={t.imageStyle} onChange={(e) => api.update((d) => { d.theme = { ...d.theme, imageStyle: e.target.value }; })} />
      </label>
      <div className="field">
        <span>Presets</span>
        <div className="presets">
          {PRESET_THEMES.map((p) => (
            <button key={p.name} className="preset" onClick={() => apply(sanitizeTheme(p, korean, p))} style={{ background: p.background, color: p.primary, borderColor: p.accent }}>
              <b style={{ fontFamily: p.headingFont }}>{p.name}</b>
              <span style={{ background: p.accent }} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
