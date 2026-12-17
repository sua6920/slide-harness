"use client";
import React, { useRef } from "react";
import type { Asset, El, Slide, TextEl } from "@/lib/types";
import { SLIDE_H, SLIDE_W } from "@/lib/types";
import type { Rect } from "@/lib/image";

export type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

export interface Interaction {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onDragStart: () => void;
  onMove: (id: string, rect: { x: number; y: number; w: number; h: number }) => void;
  onDragEnd: () => void;
  onEditText: (id: string) => void;
  editingId: string | null;
  onTextCommit: (id: string, text: string) => void;
  flagged: Set<string>;
  busy: Set<string>;
  region: { elId: string; rect: Rect | null } | null;
  onRegion: (rect: Rect) => void;
}

function TextBox({ el }: { el: TextEl }) {
  const justify = el.valign === "middle" ? "center" : el.valign === "bottom" ? "flex-end" : "flex-start";
  const lines = el.text.split("\n");
  return (
    <div
      className="sv-text"
      style={{
        fontFamily: `"${el.fontFamily}", "Noto Sans KR", system-ui, sans-serif`,
        fontSize: el.fontSize, color: el.color, fontWeight: el.bold ? 700 : 400, fontStyle: el.italic ? "italic" : "normal",
        textAlign: el.align, lineHeight: el.lineHeight, justifyContent: justify, background: el.fill || undefined,
      }}
    >
      {el.bullets ? (
        <ul className="sv-bullets" style={{ ["--gap" as string]: `${el.fontSize * 0.35}px` }}>
          {lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      ) : (
        lines.map((l, i) => <div key={i}>{l || " "}</div>)
      )}
    </div>
  );
}

function ElementBody({ el, assets }: { el: El; assets: Record<string, Asset> }) {
  if (el.kind === "image") {
    const a = assets[el.assetId];
    return a ? <img src={a.dataUrl} alt={el.name} draggable={false} style={{ width: "100%", height: "100%", objectFit: el.fit, display: "block" }} /> : <div className="sv-missing">Missing image</div>;
  }
  if (el.kind === "shape") {
    return (
      <div
        style={{
          width: "100%", height: "100%", background: el.fill,
          borderRadius: el.shape === "ellipse" ? "50%" : el.shape === "roundRect" ? el.radius ?? 16 : 0,
        }}
      />
    );
  }
  return <TextBox el={el} />;
}

export function SlideView({
  slide, assets, scale, interaction, className,
}: { slide: Slide; assets: Record<string, Asset>; scale: number; interaction?: Interaction; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const it = interaction;

  const toSlide = (e: React.PointerEvent | PointerEvent) => {
    const r = root.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  };

  const beginDrag = (e: React.PointerEvent, el: El, handle?: Handle) => {
    if (!it || el.locked) return;
    e.stopPropagation();
    e.preventDefault();
    it.onSelect(el.id);
    const start = toSlide(e);
    const orig = { x: el.x, y: el.y, w: el.w, h: el.h };
    const keepAspect = el.kind === "image" && handle && handle.length === 2;
    let moved = false;
    const move = (ev: PointerEvent) => {
      const p = toSlide(ev);
      let dx = p.x - start.x;
      let dy = p.y - start.y;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 2) return;
      if (!moved) {
        moved = true;
        it.onDragStart();
      }
      const r = { ...orig };
      if (!handle) {
        r.x = orig.x + dx;
        r.y = orig.y + dy;
        // Snap to slide edges and centre lines.
        const snaps = [0, SLIDE_W / 2 - r.w / 2, SLIDE_W - r.w];
        for (const sx of snaps) if (Math.abs(r.x - sx) < 6) r.x = sx;
        const snapsY = [0, SLIDE_H / 2 - r.h / 2, SLIDE_H - r.h];
        for (const sy of snapsY) if (Math.abs(r.y - sy) < 6) r.y = sy;
      } else if (keepAspect) {
        const ratio = orig.w / orig.h;
        const sx = handle.includes("w") ? -1 : 1;
        const sy = handle.includes("n") ? -1 : 1;
        const grow = Math.abs(dx * sx) > Math.abs(dy * sy * ratio) ? dx * sx : dy * sy * ratio;
        r.w = Math.max(16, orig.w + grow);
        r.h = r.w / ratio;
        if (handle.includes("w")) r.x = orig.x + orig.w - r.w;
        if (handle.includes("n")) r.y = orig.y + orig.h - r.h;
      } else {
        if (handle.includes("e")) r.w = Math.max(16, orig.w + dx);
        if (handle.includes("s")) r.h = Math.max(16, orig.h + dy);
        if (handle.includes("w")) {
          r.w = Math.max(16, orig.w - dx);
          r.x = orig.x + orig.w - r.w;
        }
        if (handle.includes("n")) {
          r.h = Math.max(16, orig.h - dy);
          r.y = orig.y + orig.h - r.h;
        }
      }
      it.onMove(el.id, { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (moved) it.onDragEnd();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const beginRegion = (e: React.PointerEvent, el: El) => {
    if (!it) return;
    e.stopPropagation();
    e.preventDefault();
    const s0 = toSlide(e);
    const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v));
    const sx = clamp(s0.x - el.x, el.w);
    const sy = clamp(s0.y - el.y, el.h);
    const move = (ev: PointerEvent) => {
      const p = toSlide(ev);
      const ex = clamp(p.x - el.x, el.w);
      const ey = clamp(p.y - el.y, el.h);
      it.onRegion({ x: Math.min(sx, ex), y: Math.min(sy, ey), w: Math.abs(ex - sx), h: Math.abs(ey - sy) });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div className={`sv-frame ${className ?? ""}`} style={{ width: SLIDE_W * scale, height: SLIDE_H * scale }}>
      <div
        ref={root}
        className="sv-slide"
        style={{ width: SLIDE_W, height: SLIDE_H, transform: `scale(${scale})`, background: slide.background }}
        onPointerDown={() => it?.onSelect(null)}
      >
        {slide.elements.map((el) => {
          if (el.hidden) return null;
          const selected = it?.selectedId === el.id;
          const regionHere = it?.region?.elId === el.id;
          return (
            <div
              key={el.id}
              className={`sv-el ${it ? "sv-interactive" : ""} ${selected ? "sv-selected" : ""} ${el.locked ? "sv-locked" : ""}`}
              style={{ left: el.x, top: el.y, width: el.w, height: el.h, opacity: el.opacity ?? 1 }}
              onPointerDown={it && !el.locked ? (e) => beginDrag(e, el) : undefined}
              onDoubleClick={it && el.kind === "text" && !el.locked ? (e) => { e.stopPropagation(); it.onEditText(el.id); } : undefined}
            >
              {it?.editingId === el.id && el.kind === "text" ? (
                <textarea
                  className="sv-inline-edit"
                  autoFocus
                  defaultValue={el.text}
                  style={{ fontFamily: `"${el.fontFamily}", sans-serif`, fontSize: el.fontSize, color: el.color, lineHeight: el.lineHeight, textAlign: el.align, fontWeight: el.bold ? 700 : 400 }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onBlur={(e) => it.onTextCommit(el.id, e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") (e.currentTarget as HTMLTextAreaElement).blur();
                    e.stopPropagation();
                  }}
                />
              ) : (
                <ElementBody el={el} assets={assets} />
              )}
              {it?.flagged.has(el.id) && <span className="sv-flag" title="Readability issues. See the Inspect panel." />}
              {it?.busy.has(el.id) && <div className="sv-busy"><span className="spinner" /></div>}
              {selected && !el.locked && !regionHere && it?.editingId !== el.id &&
                HANDLES.map((h) => (
                  <span key={h} className={`sv-handle sv-h-${h}`} style={{ ["--s" as string]: 1 / scale }} onPointerDown={(e) => beginDrag(e, el, h)} />
                ))}
            </div>
          );
        })}
        {(() => {
          // The region overlay sits above every layer so shades and text never block the drag.
          const target = it?.region ? slide.elements.find((e) => e.id === it.region!.elId) : undefined;
          if (!it || !target) return null;
          const r = it.region!.rect;
          return (
            <div className="sv-region-layer" style={{ left: target.x, top: target.y, width: target.w, height: target.h }} onPointerDown={(e) => beginRegion(e, target)}>
              {r && r.w > 2 && <div className="sv-region" style={{ left: r.x, top: r.y, width: r.w, height: r.h }} />}
            </div>
          );
        })()}
      </div>
    </div>
  );
}
