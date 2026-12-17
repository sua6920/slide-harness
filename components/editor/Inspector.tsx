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
        <p>슬라이드나 레이어 탭에서 레이어를 선택하세요.</p>
        <p className="muted small">텍스트를 두 번 클릭하면 슬라이드에서 바로 입력할 수 있습니다. 잠긴 레이어(배경 그림 등)는 레이어 탭에서 선택하세요.</p>
      </div>
    );
  }
  return (
    <div className="inspector">
      <div className="insp-head">
        <input className="insp-name" value={el.name} onChange={(e) => api.updateEl(el.id, { name: e.target.value })} aria-label="레이어 이름" />
        <span className={`kind-tag kind-${el.kind}`}>{el.kind === "image" ? (el.role === "object" ? "개체" : "그림") : el.kind === "text" ? "텍스트" : "도형"}</span>
      </div>
      {el.kind === "text" && <TextProps api={api} el={el} />}
      {el.kind === "image" && <ImageProps api={api} el={el} />}
      {el.kind === "shape" && <ShapeProps api={api} el={el} />}
      <details className="insp-section" open={el.kind === "shape"}>
        <summary>위치와 레이어</summary>
        <div className="grid4">
          <Num label="X" value={el.x} onChange={(v) => api.updateEl(el.id, { x: v })} />
          <Num label="Y" value={el.y} onChange={(v) => api.updateEl(el.id, { y: v })} />
          <Num label="너비" value={el.w} onChange={(v) => api.updateEl(el.id, { w: Math.max(8, v) })} />
          <Num label="높이" value={el.h} onChange={(v) => api.updateEl(el.id, { h: Math.max(8, v) })} />
        </div>
        <label className="field">
          <span>불투명도 {Math.round((el.opacity ?? 1) * 100)}%</span>
          <input type="range" min={0} max={1} step={0.05} value={el.opacity ?? 1} onChange={(e) => api.updateEl(el.id, { opacity: Number(e.target.value) })} />
        </label>
        <div className="btn-row">
          <button className="btn sm" onClick={() => api.updateEl(el.id, { locked: !el.locked })}>{el.locked ? "잠금 해제" : "잠금"}</button>
          <button className="btn sm" onClick={() => api.updateEl(el.id, { hidden: !el.hidden })}>{el.hidden ? "보이기" : "숨기기"}</button>
          <button
            className="btn sm"
            onClick={() => {
              const copy = duplicateEl(el);
              api.update((d) => d.slides[api.slideIndex].elements.push(copy));
              api.select(copy.id);
            }}
          >
            복제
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
            삭제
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
    api.runAI(el.id, custom ? "GPT가 다시 쓰는 중" : "GPT가 가독성을 고치는 중", async (signal) => {
      const next = await rewriteText({
        text: el.text, instruction: custom, context: `${api.slide.content?.title ?? ""}: ${api.slide.content?.headline ?? ""}`,
        settings: api.settings, lang: api.lang, signal,
      });
      api.updateEl(el.id, { text: next });
      api.toast("텍스트를 다시 썼습니다. 이전 문장이 낫다면 Ctrl+Z로 되돌리세요.", "ok");
    });

  return (
    <>
      <label className="field">
        <span>텍스트 {el.bullets && <em className="muted">(한 줄에 글머리 하나)</em>}</span>
        <textarea rows={Math.min(8, Math.max(3, el.text.split("\n").length + 1))} value={el.text} onChange={(e) => api.updateEl(el.id, { text: e.target.value })} />
      </label>
      {overflow && (
        <div className="note warn">
          텍스트가 상자보다 큽니다.{" "}
          <button className="link" onClick={() => api.updateEl(el.id, { fontSize: fitted() })}>상자에 맞게 줄이기</button>
        </div>
      )}
      <div className="grid2">
        <label className="field">
          <span>글꼴</span>
          <select value={el.fontFamily} onChange={(e) => api.updateEl(el.id, { fontFamily: e.target.value })}>
            {Array.from(new Set([el.fontFamily, ...ALL_FONTS])).map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>크기</span>
          <input type="number" min={6} max={200} value={el.fontSize} onChange={(e) => api.updateEl(el.id, { fontSize: Number(e.target.value) || 12 })} />
        </label>
      </div>
      <div className="tool-row">
        <input type="color" value={el.color} onChange={(e) => api.updateEl(el.id, { color: e.target.value.toUpperCase() })} aria-label="글자 색" />
        <button className={`tbtn ${el.bold ? "on" : ""}`} onClick={() => api.updateEl(el.id, { bold: !el.bold })} aria-label="굵게"><b>B</b></button>
        <button className={`tbtn ${el.italic ? "on" : ""}`} onClick={() => api.updateEl(el.id, { italic: !el.italic })} aria-label="기울임"><i>I</i></button>
        <button className={`tbtn ${el.bullets ? "on" : ""}`} onClick={() => api.updateEl(el.id, { bullets: !el.bullets })} aria-label="글머리 기호">•≡</button>
        <span className="sep" />
        {(["left", "center", "right"] as const).map((a) => (
          <button key={a} className={`tbtn ${el.align === a ? "on" : ""}`} onClick={() => api.updateEl(el.id, { align: a })} aria-label={a === "left" ? "왼쪽 정렬" : a === "center" ? "가운데 정렬" : "오른쪽 정렬"}>
            {a === "left" ? "⟸" : a === "center" ? "⟺" : "⟹"}
          </button>
        ))}
        <select className="tselect" value={el.valign} onChange={(e) => api.updateEl(el.id, { valign: e.target.value as TextEl["valign"] })} aria-label="세로 정렬">
          <option value="top">위</option>
          <option value="middle">가운데</option>
          <option value="bottom">아래</option>
        </select>
      </div>

      <div className="ai-card gpt">
        <div className="ai-card-head"><span className="role-dot gpt" />GPT 편집자</div>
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
          lintable && <p className="muted small">가독성 문제가 없습니다.</p>
        )}
        {lintable && issues.length > 0 && (
          <button className="btn sm gpt-btn" disabled={api.busy.has(el.id)} onClick={() => rewrite()}>가독성 고치기</button>
        )}
        <div className="inline-form">
          <input value={instruction} placeholder="예: 더 쉬운 말로, 더 짧게, 더 격식 있게" onChange={(e) => setInstruction(e.target.value)} onKeyDown={(e) => e.key === "Enter" && instruction.trim() && rewrite(instruction)} />
          <button className="btn sm" disabled={!instruction.trim() || api.busy.has(el.id)} onClick={() => rewrite(instruction)}>다시 쓰기</button>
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
    if (!regionRect || !asset) throw new Error("먼저 그림 위를 드래그해서 영역을 선택하세요.");
    if (regionRect.w < 8 || regionRect.h < 8) throw new Error("선택한 영역이 너무 작습니다.");
    return elementRectToImageRect(regionRect, el, asset);
  };

  const editWhole = () =>
    api.runAI(el.id, "Gemini가 이 개체를 편집하는 중", async (signal) => {
      if (!asset) throw new Error("그림 데이터가 없습니다.");
      const next = await editImageObject({ asset, instruction, settings: api.settings, signal });
      api.addAsset(next);
      commitVersion(next.id, `편집: ${instruction}`);
      setInstruction("");
      api.toast("개체를 바꿨습니다. 다른 레이어는 그대로입니다.", "ok");
    });

  const editRegion = (remove = false) =>
    api.runAI(el.id, remove ? "Gemini가 개체를 지우는 중" : "Gemini가 영역을 편집하는 중", async (signal) => {
      const region = regionInImage();
      const next = await editImageRegion({ asset: asset!, region, instruction: regionInstruction, remove, settings: api.settings, signal });
      api.addAsset(next);
      commitVersion(next.id, remove ? "영역의 개체 지움" : `영역 편집: ${regionInstruction}`);
      api.setRegion({ elId: el.id, rect: null });
      api.toast("영역을 바꿨습니다. 선택 영역 밖의 픽셀은 그대로입니다.", "ok");
    });

  const lift = () =>
    api.runAI(el.id, "Gemini가 개체를 별도 레이어로 꺼내는 중", async (signal) => {
      const region = regionInImage();
      const rect = regionRect!;
      const obj = await isolateRegion({ asset: asset!, region, settings: api.settings, signal });
      api.addAsset(obj);
      // Place the new layer where the object was, keeping its aspect ratio.
      const scale = Math.min(rect.w / obj.width, rect.h / obj.height);
      const w = Math.max(24, obj.width * scale);
      const h = Math.max(24, obj.height * scale);
      const newEl: ImageEl = {
        id: uid("el"), kind: "image", role: "object", name: "꺼낸 개체", assetId: obj.id, fit: "contain",
        x: Math.round(el.x + rect.x + (rect.w - w) / 2), y: Math.round(el.y + rect.y + (rect.h - h) / 2), w: Math.round(w), h: Math.round(h),
        history: [{ assetId: obj.id, prompt: "그림에서 꺼냄", at: Date.now() }], prompt: "그림에서 꺼냄",
      };
      if (eraseAfterLift) {
        const cleaned = await editImageRegion({ asset: asset!, region, instruction: "", remove: true, settings: api.settings, signal });
        api.addAsset(cleaned);
        commitVersion(cleaned.id, "개체를 꺼낸 뒤");
      }
      api.update((d) => {
        const hit = findEl(d.slides, el.id);
        if (hit) hit.slide.elements.splice(hit.index + 1, 0, newEl);
      });
      api.setRegion(null);
      api.select(newEl.id);
      api.toast("개체가 별도 레이어가 되었습니다. 따로 옮기고, 크기를 바꾸고, 편집할 수 있습니다.", "ok");
    });

  const regenerate = () =>
    api.runAI(el.id, "Gemini가 새 버전을 그리는 중", async (signal) => {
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
    commitVersion(a.id, `업로드: ${f.name}`);
  };

  return (
    <>
      {el.locked && <div className="note">잠긴 레이어라서 슬라이드에서 끌어 옮길 수 없습니다. 여기서는 편집할 수 있습니다.</div>}
      <div className="ai-card gemini">
        <div className="ai-card-head"><span className="role-dot gemini" />Gemini로 이 개체 편집</div>
        <p className="muted small">이 레이어만 전송됩니다. 텍스트와 다른 레이어는 그대로입니다.</p>
        <textarea rows={2} value={instruction} placeholder="예: 서버에 청록색 조명을 넣고 화분은 빼 줘" onChange={(e) => setInstruction(e.target.value)} />
        <button className="btn sm gemini-btn" disabled={!instruction.trim() || busy} onClick={editWhole}>편집 적용</button>
      </div>

      <div className="ai-card gemini">
        <div className="ai-card-head"><span className="role-dot gemini" />영역 하나만 편집</div>
        {!regionOn ? (
          <>
            <p className="muted small">그림 위에 상자를 그리세요. 상자 안의 픽셀만 바뀝니다.</p>
            <button className="btn sm" onClick={() => api.setRegion({ elId: el.id, rect: null })}>영역 선택</button>
          </>
        ) : (
          <>
            <p className="muted small">{regionRect && regionRect.w > 8 ? "영역을 선택했습니다. 할 일을 고르세요." : "그림 위를 드래그해서 상자를 그리세요."}</p>
            <textarea rows={2} value={regionInstruction} placeholder="예: 노트북을 태블릿으로 바꿔 줘" onChange={(e) => setRegionInstruction(e.target.value)} />
            <div className="btn-row">
              <button className="btn sm gemini-btn" disabled={!regionRect || !regionInstruction.trim() || busy} onClick={() => editRegion(false)}>영역 편집</button>
              <button className="btn sm" disabled={!regionRect || busy} onClick={() => editRegion(true)}>개체 지우기</button>
            </div>
            <div className="btn-row">
              <button className="btn sm" disabled={!regionRect || busy} onClick={lift}>새 레이어로 꺼내기</button>
              <label className="check small"><input type="checkbox" checked={eraseAfterLift} onChange={(e) => setEraseAfterLift(e.target.checked)} /> 원래 그림에서는 지우기</label>
            </div>
            <button className="link small" onClick={() => api.setRegion(null)}>영역 모드 끝내기</button>
          </>
        )}
      </div>

      <details className="insp-section">
        <summary>프롬프트로 다시 그리기</summary>
        <textarea rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        <button className="btn sm gemini-btn" disabled={!prompt.trim() || busy} onClick={regenerate}>새 버전 생성</button>
      </details>

      {el.history.length > 1 && (
        <details className="insp-section" open>
          <summary>버전 ({el.history.length})</summary>
          <div className="versions">
            {el.history.map((h, i) => {
              const a = api.deck.assets[h.assetId];
              if (!a) return null;
              return (
                <button key={i} className={`version ${h.assetId === el.assetId ? "on" : ""}`} title={h.prompt} onClick={() => api.updateEl(el.id, { assetId: h.assetId } as Partial<El>)}>
                  <img src={a.dataUrl} alt={`버전 ${i + 1}`} />
                </button>
              );
            })}
          </div>
        </details>
      )}

      <details className="insp-section">
        <summary>그림 옵션</summary>
        <div className="btn-row">
          <button className={`btn sm ${el.fit === "cover" ? "on" : ""}`} onClick={() => api.updateEl(el.id, { fit: "cover" } as Partial<El>)}>상자 채우기</button>
          <button className={`btn sm ${el.fit === "contain" ? "on" : ""}`} onClick={() => api.updateEl(el.id, { fit: "contain" } as Partial<El>)}>상자 안에 맞추기</button>
        </div>
        <label className="btn sm file-btn">
          업로드한 그림으로 바꾸기
          <input type="file" accept="image/*" onChange={(e) => upload(e.target.files?.[0])} />
        </label>
        {asset && (
          <a className="btn sm" href={asset.dataUrl} download={`${el.name.replace(/\s+/g, "-")}.${asset.dataUrl.startsWith("data:image/png") ? "png" : "jpg"}`}>내려받기</a>
        )}
      </details>
    </>
  );
}

function ShapeProps({ api, el }: { api: EditorApi; el: ShapeEl }) {
  return (
    <div className="tool-row">
      <input type="color" value={el.fill} onChange={(e) => api.updateEl(el.id, { fill: e.target.value.toUpperCase() } as Partial<El>)} aria-label="채우기 색" />
      <select className="tselect" value={el.shape} onChange={(e) => api.updateEl(el.id, { shape: e.target.value } as Partial<El>)} aria-label="도형 모양">
        <option value="rect">사각형</option>
        <option value="roundRect">둥근 사각형</option>
        <option value="ellipse">타원</option>
      </select>
    </div>
  );
}
