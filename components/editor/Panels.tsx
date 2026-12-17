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
      <p className="muted small">목록 위쪽에 있을수록 앞에 보입니다. 모든 레이어는 내보낸 PPTX에서도 각각 별도 개체입니다.</p>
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
                <span className="layer-name" onDoubleClick={() => setRenaming(e.id)} title="두 번 클릭해서 이름 바꾸기">
                  {e.name}
                  {e.kind === "text" && <em className="muted"> {e.text.slice(0, 28)}</em>}
                </span>
              )}
              <span className="layer-actions" onClick={(ev) => ev.stopPropagation()}>
                <button title={e.hidden ? "보이기" : "숨기기"} aria-label={e.hidden ? "레이어 보이기" : "레이어 숨기기"} onClick={() => api.updateEl(e.id, { hidden: !e.hidden })}>{e.hidden ? "◌" : "◉"}</button>
                <button title={e.locked ? "잠금 해제" : "잠금"} aria-label={e.locked ? "레이어 잠금 해제" : "레이어 잠금"} onClick={() => api.updateEl(e.id, { locked: !e.locked })}>{e.locked ? "🔒" : "🔓"}</button>
                <button title="앞으로" aria-label="앞으로 가져오기" disabled={i === els.length - 1} onClick={() => move(i, 1)}>▲</button>
                <button title="뒤로" aria-label="뒤로 보내기" disabled={i === 0} onClick={() => move(i, -1)}>▼</button>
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
    if (!confirm("이 슬라이드를 새 레이아웃으로 다시 만들까요? 이 슬라이드에서 직접 고친 텍스트와 위치는 바뀝니다(실행 취소로 되돌릴 수 있습니다).")) return;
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
          <span>레이아웃</span>
          <select value={s.layout} onChange={(e) => setLayout(e.target.value as LayoutKind)}>
            {LAYOUTS.map((l) => (
              <option key={l.kind} value={l.kind}>{l.label}</option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        <span>발표자 노트 (PPTX에 포함)</span>
        <textarea rows={6} value={s.notes} onChange={(e) => api.update((d) => { d.slides[api.slideIndex].notes = e.target.value; })} />
      </label>
      <div className="field">
        <span>가독성</span>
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
          <p className="muted small">이 슬라이드의 모든 문장이 가독성 검사를 통과했습니다.</p>
        )}
      </div>
      {!!s.content?.glossary.length && (
        <div className="field">
          <span>GPT가 만든 용어 설명</span>
          <dl className="glossary">
            {s.content.glossary.map((g, i) => (
              <div key={i}><dt>{g.term}</dt><dd>{g.plain}</dd></div>
            ))}
          </dl>
        </div>
      )}
      {!!s.content?.sources.length && (
        <details className="field">
          <summary>마크다운 원문 줄 ({s.content.sources.length})</summary>
          <ul className="sources">
            {s.content.sources.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </details>
      )}
      <div className="btn-row">
        <button className="btn sm" onClick={() => api.update((d) => { d.slides.splice(api.slideIndex + 1, 0, duplicateSlide(d.slides[api.slideIndex])); })}>슬라이드 복제</button>
        <button
          className="btn sm danger"
          disabled={api.deck.slides.length <= 1}
          onClick={() => {
            if (confirm("이 슬라이드를 삭제할까요? Ctrl+Z로 되돌릴 수 있습니다.")) api.update((d) => { d.slides.splice(api.slideIndex, 1); });
          }}
        >
          슬라이드 삭제
        </button>
      </div>
    </div>
  );
}

const COLOR_FIELDS: { key: keyof Theme; label: string }[] = [
  { key: "background", label: "배경" },
  { key: "surface", label: "패널" },
  { key: "primary", label: "제목" },
  { key: "accent", label: "강조" },
  { key: "text", label: "본문" },
  { key: "muted", label: "보조" },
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
      <p className="muted small">모든 슬라이드에 적용됩니다. 직접 색을 바꾼 레이어는 그 색을 유지합니다.</p>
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
          <span>제목 글꼴</span>
          <select value={t.headingFont} onChange={(e) => apply({ ...t, headingFont: e.target.value })}>
            {ALL_FONTS.map((f) => <option key={f}>{f}</option>)}
          </select>
        </label>
        <label className="field">
          <span>본문 글꼴</span>
          <select value={t.bodyFont} onChange={(e) => apply({ ...t, bodyFont: e.target.value })}>
            {ALL_FONTS.map((f) => <option key={f}>{f}</option>)}
          </select>
        </label>
      </div>
      <label className="field">
        <span>새 그림의 스타일 지시</span>
        <textarea rows={3} value={t.imageStyle} onChange={(e) => api.update((d) => { d.theme = { ...d.theme, imageStyle: e.target.value }; })} />
      </label>
      <div className="field">
        <span>기본 테마</span>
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
