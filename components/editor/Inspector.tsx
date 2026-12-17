"use client";
import { useMemo, useState } from "react";
import { editImageObject, editImageRegion, generateObject, generateSlideImage, isolateRegion, rewriteText } from "@/lib/ai/actions";
import { duplicateEl, findEl } from "@/lib/deckOps";
import { browserMeasure, fitFontSize } from "@/lib/fit";
import { elementRectToImageRect, fileToDataUrl, toAsset } from "@/lib/image";
import { lintSentence } from "@/lib/lint";
import { ALL_FONTS } from "@/lib/themes";
import { El, ImageEl, ShapeEl, TextEl, uid } from "@/lib/types";
import type { EditorApi } from "./api";

const MAX_HISTORY = 10;

function Num({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="field-inline">
      <span>{label}</span>
      <input type="number" value={Math.round(value)} onChange={(e) => onChange(Number(e.target.value) || 0)} />
    </label>
  );
}

export function Inspector({ api }: { api: EditorApi }) {
  const el = api.selected;
  if (!el) {
    return (
      <div className="panel-empty">
        <p>Select a layer on the slide or in the Layers tab.</p>
        <p className="muted small">Double-click text to type on the slide. Locked layers (like background pictures) are selected from the Layers tab.</p>
      </div>
    );
  }
  return (
    <div className="inspector">
      <div className="insp-head">
        <input className="insp-name" value={el.name} onChange={(e) => api.updateEl(el.id, { name: e.target.value })} aria-label="Layer name" />
        <span className={`kind-tag kind-${el.kind}`}>{el.kind === "image" ? (el.role === "object" ? "object" : "picture") : el.kind}</span>
      </div>
      {el.kind === "text" && <TextProps api={api} el={el} />}
      {el.kind === "image" && <ImageProps api={api} el={el} />}
      {el.kind === "shape" && <ShapeProps api={api} el={el} />}
      <details className="insp-section" open={el.kind === "shape"}>
        <summary>Position and layer</summary>
        <div className="grid4">
          <Num label="X" value={el.x} onChange={(v) => api.updateEl(el.id, { x: v })} />
          <Num label="Y" value={el.y} onChange={(v) => api.updateEl(el.id, { y: v })} />
          <Num label="W" value={el.w} onChange={(v) => api.updateEl(el.id, { w: Math.max(8, v) })} />
          <Num label="H" value={el.h} onChange={(v) => api.updateEl(el.id, { h: Math.max(8, v) })} />
        </div>
        <label className="field">
          <span>Opacity {Math.round((el.opacity ?? 1) * 100)}%</span>
          <input type="range" min={0} max={1} step={0.05} value={el.opacity ?? 1} onChange={(e) => api.updateEl(el.id, { opacity: Number(e.target.value) })} />
        </label>
        <div className="btn-row">
          <button className="btn sm" onClick={() => api.updateEl(el.id, { locked: !el.locked })}>{el.locked ? "Unlock" : "Lock"}</button>
          <button className="btn sm" onClick={() => api.updateEl(el.id, { hidden: !el.hidden })}>{el.hidden ? "Show" : "Hide"}</button>
          <button
            className="btn sm"
            onClick={() => {
              const copy = duplicateEl(el);
              api.update((d) => d.slides[api.slideIndex].elements.push(copy));
              api.select(copy.id);
            }}
          >
            Duplicate
          </button>
          <button
            className="btn sm danger"
            onClick={() => {
              api.update((d) => {
                const s = d.slides[api.slideIndex];
                s.elements = s.elements.filter((x) => x.id !== el.id);
              });
              api.select(null);
            }}
          >
            Delete
          </button>
        </div>
      </details>
    </div>
  );
}

function TextProps({ api, el }: { api: EditorApi; el: TextEl }) {
  const [instruction, setInstruction] = useState("");
  const glossary = api.slide.content?.glossary.map((g) => g.term) ?? [];
  const issues = useMemo(
    () => el.text.split("\n").filter((l) => l.trim()).map((l) => ({ line: l, r: lintSentence(l, glossary) })).filter((x) => x.r.issues.length),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [el.text, glossary.join("|")],
  );
  const lintable = el.role === "headline" || el.role === "body";
  const fitted = () =>
    fitFontSize({ text: el.text, w: el.w, h: el.h, font: el.fontFamily, bold: el.bold, lineHeight: el.lineHeight, start: 96, min: 8, bullets: el.bullets }, browserMeasure());
  const overflow = fitted() < el.fontSize;

  const rewrite = (custom?: string) =>
    api.runAI(el.id, custom ? "Rewriting with GPT" : "Fixing readability with GPT", async (signal) => {
      const next = await rewriteText({
        text: el.text, instruction: custom, context: `${api.slide.content?.title ?? ""}: ${api.slide.content?.headline ?? ""}`,
        settings: api.settings, lang: api.lang, signal,
      });
      api.updateEl(el.id, { text: next });
      api.toast("Text rewritten. Undo with Ctrl+Z if you prefer the old wording.", "ok");
    });

  return (
    <>
      <label className="field">
        <span>Text {el.bullets && <em className="muted">(one bullet per line)</em>}</span>
        <textarea rows={Math.min(8, Math.max(3, el.text.split("\n").length + 1))} value={el.text} onChange={(e) => api.updateEl(el.id, { text: e.target.value })} />
      </label>
      {overflow && (
        <div className="note warn">
          Text is larger than its box.{" "}
          <button className="link" onClick={() => api.updateEl(el.id, { fontSize: fitted() })}>Shrink to fit</button>
        </div>
      )}
      <div className="grid2">
        <label className="field">
          <span>Font</span>
          <select value={el.fontFamily} onChange={(e) => api.updateEl(el.id, { fontFamily: e.target.value })}>
            {Array.from(new Set([el.fontFamily, ...ALL_FONTS])).map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Size</span>
          <input type="number" min={6} max={200} value={el.fontSize} onChange={(e) => api.updateEl(el.id, { fontSize: Number(e.target.value) || 12 })} />
        </label>
      </div>
      <div className="tool-row">
        <input type="color" value={el.color} onChange={(e) => api.updateEl(el.id, { color: e.target.value.toUpperCase() })} aria-label="Text color" />
        <button className={`tbtn ${el.bold ? "on" : ""}`} onClick={() => api.updateEl(el.id, { bold: !el.bold })} aria-label="Bold"><b>B</b></button>
        <button className={`tbtn ${el.italic ? "on" : ""}`} onClick={() => api.updateEl(el.id, { italic: !el.italic })} aria-label="Italic"><i>I</i></button>
        <button className={`tbtn ${el.bullets ? "on" : ""}`} onClick={() => api.updateEl(el.id, { bullets: !el.bullets })} aria-label="Bullets">•≡</button>
        <span className="sep" />
        {(["left", "center", "right"] as const).map((a) => (
          <button key={a} className={`tbtn ${el.align === a ? "on" : ""}`} onClick={() => api.updateEl(el.id, { align: a })} aria-label={`Align ${a}`}>
            {a === "left" ? "⟸" : a === "center" ? "⟺" : "⟹"}
          </button>
        ))}
        <select className="tselect" value={el.valign} onChange={(e) => api.updateEl(el.id, { valign: e.target.value as TextEl["valign"] })} aria-label="Vertical align">
          <option value="top">Top</option>
          <option value="middle">Middle</option>
          <option value="bottom">Bottom</option>
        </select>
      </div>

      <div className="ai-card gpt">
        <div className="ai-card-head"><span className="role-dot gpt" />GPT editor</div>
        {lintable && issues.length > 0 ? (
          <ul className="issues">
            {issues.map((x, i) => (
              <li key={i}>
                <q>{x.line.length > 70 ? `${x.line.slice(0, 70)}…` : x.line}</q>
                {x.r.issues.map((iss, k) => (
                  <span key={k} className={`issue ${iss.severity}`}>{iss.message}</span>
                ))}
              </li>
            ))}
          </ul>
        ) : (
          lintable && <p className="muted small">No readability problems found.</p>
        )}
        {lintable && issues.length > 0 && (
          <button className="btn sm gpt-btn" disabled={api.busy.has(el.id)} onClick={() => rewrite()}>Fix readability</button>
        )}
        <div className="inline-form">
          <input value={instruction} placeholder="e.g. simpler words, shorter, more formal" onChange={(e) => setInstruction(e.target.value)} onKeyDown={(e) => e.key === "Enter" && instruction.trim() && rewrite(instruction)} />
          <button className="btn sm" disabled={!instruction.trim() || api.busy.has(el.id)} onClick={() => rewrite(instruction)}>Rewrite</button>
        </div>
      </div>
    </>
  );
}

function ImageProps({ api, el }: { api: EditorApi; el: ImageEl }) {
  const [instruction, setInstruction] = useState("");
  const [regionInstruction, setRegionInstruction] = useState("");
  const [prompt, setPrompt] = useState(el.prompt || api.slide.visualPrompt || "");
  const [eraseAfterLift, setEraseAfterLift] = useState(true);
  const asset = api.deck.assets[el.assetId];
  const regionOn = api.region?.elId === el.id;
  const regionRect = regionOn ? api.region?.rect : null;
  const busy = api.busy.has(el.id);

  const commitVersion = (assetId: string, label: string) => {
    api.update((d) => {
      const hit = findEl(d.slides, el.id);
      const target = hit?.slide.elements[hit.index] as ImageEl | undefined;
      if (!target) return;
      target.assetId = assetId;
      target.history = [...target.history, { assetId, prompt: label, at: Date.now() }].slice(-MAX_HISTORY);
    });
  };

  const regionInImage = () => {
    if (!regionRect || !asset) throw new Error("Drag on the picture to select a region first.");
    if (regionRect.w < 8 || regionRect.h < 8) throw new Error("The selected region is too small.");
    return elementRectToImageRect(regionRect, el, asset);
  };

  const editWhole = () =>
    api.runAI(el.id, "Gemini is editing this object", async (signal) => {
      if (!asset) throw new Error("Image data is missing.");
      const next = await editImageObject({ asset, instruction, settings: api.settings, signal });
      api.addAsset(next);
      commitVersion(next.id, `Edit: ${instruction}`);
      setInstruction("");
      api.toast("Object updated. Other layers were not touched.", "ok");
    });

  const editRegion = (remove = false) =>
    api.runAI(el.id, remove ? "Gemini is removing the object" : "Gemini is editing the region", async (signal) => {
      const region = regionInImage();
      const next = await editImageRegion({ asset: asset!, region, instruction: regionInstruction, remove, settings: api.settings, signal });
      api.addAsset(next);
      commitVersion(next.id, remove ? "Removed object in region" : `Region edit: ${regionInstruction}`);
      api.setRegion({ elId: el.id, rect: null });
      api.toast("Region updated. Pixels outside the selection are unchanged.", "ok");
    });

  const lift = () =>
    api.runAI(el.id, "Gemini is lifting the object to its own layer", async (signal) => {
      const region = regionInImage();
      const rect = regionRect!;
      const obj = await isolateRegion({ asset: asset!, region, settings: api.settings, signal });
      api.addAsset(obj);
      // Place the new layer where the object was, keeping its aspect ratio.
      const scale = Math.min(rect.w / obj.width, rect.h / obj.height);
      const w = Math.max(24, obj.width * scale);
      const h = Math.max(24, obj.height * scale);
      const newEl: ImageEl = {
        id: uid("el"), kind: "image", role: "object", name: "Lifted object", assetId: obj.id, fit: "contain",
        x: Math.round(el.x + rect.x + (rect.w - w) / 2), y: Math.round(el.y + rect.y + (rect.h - h) / 2), w: Math.round(w), h: Math.round(h),
        history: [{ assetId: obj.id, prompt: "Lifted from picture", at: Date.now() }], prompt: "Lifted from picture",
      };
      if (eraseAfterLift) {
        const cleaned = await editImageRegion({ asset: asset!, region, instruction: "", remove: true, settings: api.settings, signal });
        api.addAsset(cleaned);
        commitVersion(cleaned.id, "Object lifted out");
      }
      api.update((d) => {
        const hit = findEl(d.slides, el.id);
        if (hit) hit.slide.elements.splice(hit.index + 1, 0, newEl);
      });
      api.setRegion(null);
      api.select(newEl.id);
      api.toast("The object is now its own layer. Drag it, resize it, or edit it alone.", "ok");
    });

  const regenerate = () =>
    api.runAI(el.id, "Gemini is painting a new version", async (signal) => {
      if (el.role === "object") {
        const next = await generateObject({ description: prompt, theme: api.deck.theme, settings: api.settings, signal });
        api.addAsset(next);
        commitVersion(next.id, prompt);
      } else {
        const { asset: next } = await generateSlideImage({ slide: api.slide, theme: api.deck.theme, settings: api.settings, prompt, signal });
        api.addAsset(next);
        commitVersion(next.id, prompt);
        api.updateEl(el.id, { prompt } as Partial<El>, { record: false });
      }
    });

  const upload = async (f: File | undefined) => {
    if (!f) return;
    const a = await toAsset(await fileToDataUrl(f));
    api.addAsset(a);
    commitVersion(a.id, `Uploaded ${f.name}`);
  };

  return (
    <>
      {el.locked && <div className="note">This layer is locked, so it cannot be dragged on the slide. You can still edit it here.</div>}
      <div className="ai-card gemini">
        <div className="ai-card-head"><span className="role-dot gemini" />Edit this object with Gemini</div>
        <p className="muted small">Only this layer is sent. Text and other layers stay as they are.</p>
        <textarea rows={2} value={instruction} placeholder="e.g. make the server racks glow teal, remove the plant" onChange={(e) => setInstruction(e.target.value)} />
        <button className="btn sm gemini-btn" disabled={!instruction.trim() || busy} onClick={editWhole}>Apply edit</button>
      </div>

      <div className="ai-card gemini">
        <div className="ai-card-head"><span className="role-dot gemini" />Edit one region</div>
        {!regionOn ? (
          <>
            <p className="muted small">Drag a box on the picture. Only pixels inside it change.</p>
            <button className="btn sm" onClick={() => api.setRegion({ elId: el.id, rect: null })}>Select a region</button>
          </>
        ) : (
          <>
            <p className="muted small">{regionRect && regionRect.w > 8 ? "Region selected. Choose what to do." : "Drag on the picture to draw a box."}</p>
            <textarea rows={2} value={regionInstruction} placeholder="e.g. replace the laptop with a tablet" onChange={(e) => setRegionInstruction(e.target.value)} />
            <div className="btn-row">
              <button className="btn sm gemini-btn" disabled={!regionRect || !regionInstruction.trim() || busy} onClick={() => editRegion(false)}>Edit region</button>
              <button className="btn sm" disabled={!regionRect || busy} onClick={() => editRegion(true)}>Remove object</button>
            </div>
            <div className="btn-row">
              <button className="btn sm" disabled={!regionRect || busy} onClick={lift}>Lift to new layer</button>
              <label className="check small"><input type="checkbox" checked={eraseAfterLift} onChange={(e) => setEraseAfterLift(e.target.checked)} /> erase it from this picture</label>
            </div>
            <button className="link small" onClick={() => api.setRegion(null)}>Cancel region mode</button>
          </>
        )}
      </div>

      <details className="insp-section">
        <summary>Regenerate from prompt</summary>
        <textarea rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        <button className="btn sm gemini-btn" disabled={!prompt.trim() || busy} onClick={regenerate}>Generate new version</button>
      </details>

      {el.history.length > 1 && (
        <details className="insp-section" open>
          <summary>Versions ({el.history.length})</summary>
          <div className="versions">
            {el.history.map((h, i) => {
              const a = api.deck.assets[h.assetId];
              if (!a) return null;
              return (
                <button key={i} className={`version ${h.assetId === el.assetId ? "on" : ""}`} title={h.prompt} onClick={() => api.updateEl(el.id, { assetId: h.assetId } as Partial<El>)}>
                  <img src={a.dataUrl} alt={`Version ${i + 1}`} />
                </button>
              );
            })}
          </div>
        </details>
      )}

      <details className="insp-section">
        <summary>Picture options</summary>
        <div className="btn-row">
          <button className={`btn sm ${el.fit === "cover" ? "on" : ""}`} onClick={() => api.updateEl(el.id, { fit: "cover" } as Partial<El>)}>Fill box</button>
          <button className={`btn sm ${el.fit === "contain" ? "on" : ""}`} onClick={() => api.updateEl(el.id, { fit: "contain" } as Partial<El>)}>Fit inside</button>
        </div>
        <label className="btn sm file-btn">
          Replace with upload
          <input type="file" accept="image/*" onChange={(e) => upload(e.target.files?.[0])} />
        </label>
        {asset && (
          <a className="btn sm" href={asset.dataUrl} download={`${el.name.replace(/\s+/g, "-")}.${asset.dataUrl.startsWith("data:image/png") ? "png" : "jpg"}`}>Download</a>
        )}
      </details>
    </>
  );
}

function ShapeProps({ api, el }: { api: EditorApi; el: ShapeEl }) {
  return (
    <div className="tool-row">
      <input type="color" value={el.fill} onChange={(e) => api.updateEl(el.id, { fill: e.target.value.toUpperCase() } as Partial<El>)} aria-label="Fill color" />
      <select className="tselect" value={el.shape} onChange={(e) => api.updateEl(el.id, { shape: e.target.value } as Partial<El>)} aria-label="Shape">
        <option value="rect">Rectangle</option>
        <option value="roundRect">Rounded</option>
        <option value="ellipse">Ellipse</option>
      </select>
    </div>
  );
}
