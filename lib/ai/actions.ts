// AI actions the editor calls on a single object, region or text box.
import { lintSentence, RULE_FOR_MODEL } from "../lint";
import { imageSlot, nearestRatio } from "../layouts";
import { Settings } from "../settings";
import { Asset, ImageEl, Slide, Theme } from "../types";
import { compositePatch, cropToDataUrl, cutOutBackground, forModel, hasAlpha, inlineToDataUrl, padRect, Rect, toAsset, trimAlpha, loadImage } from "../image";
import { geminiImage } from "./gemini";
import { AIError } from "./http";
import { openaiJSON } from "./openai";
import { editObjectPrompt, editRegionPrompt, illustrationPrompt, isolatePrompt, newObjectPrompt, removeObjectPrompt, repairSchema, editorSystem } from "./prompts";

export function requireKey(s: Settings, provider: "openai" | "gemini"): string {
  const k = provider === "openai" ? s.openaiKey : s.geminiKey;
  if (!k) throw new AIError(provider, 0, `${provider === "openai" ? "OpenAI" : "Gemini"} API 키가 없습니다.`, "설정 페이지에서 키를 입력해 주세요.");
  return k;
}

export async function generateSlideImage(o: { slide: Slide; theme: Theme; settings: Settings; prompt?: string; signal?: AbortSignal }): Promise<{ asset: Asset; prompt: string }> {
  const slot = imageSlot(o.slide.layout) ?? { x: 0, y: 0, w: 1280, h: 720, role: "background" as const };
  const base = o.prompt ?? o.slide.visualPrompt ?? o.slide.content?.visualIdea ?? "An abstract, elegant visual for a technology presentation";
  const prompt = illustrationPrompt(base, o.theme, slot.role, o.slide.layout);
  const img = await geminiImage({
    key: requireKey(o.settings, "gemini"), model: o.settings.geminiImageModel, prompt,
    aspectRatio: nearestRatio(slot.w, slot.h), imageSize: o.settings.imageSize, signal: o.signal,
  });
  const asset = await toAsset(inlineToDataUrl(img), { keepAlpha: false });
  return { asset, prompt: base };
}

/** Edits one image object as a whole; other layers are never sent. */
export async function editImageObject(o: { asset: Asset; instruction: string; settings: Settings; signal?: AbortSignal }): Promise<Asset> {
  const alpha = await hasAlpha(o.asset.dataUrl);
  const img = await geminiImage({
    key: requireKey(o.settings, "gemini"), model: o.settings.geminiImageModel, prompt: editObjectPrompt(o.instruction),
    images: [await forModel(o.asset.dataUrl)], aspectRatio: nearestRatio(o.asset.width, o.asset.height),
    imageSize: o.settings.imageSize, transparent: alpha, signal: o.signal,
  });
  let url = inlineToDataUrl(img);
  if (alpha && !(await hasAlpha(url))) url = await cutOutBackground(url);
  return toAsset(url, { keepAlpha: alpha });
}

/** Edits only the selected region: crop, edit, paste back with feathered edges. */
export async function editImageRegion(o: { asset: Asset; region: Rect; instruction: string; settings: Settings; remove?: boolean; signal?: AbortSignal }): Promise<Asset> {
  const padded = padRect(o.region, 0.12, o.asset.width, o.asset.height);
  const crop = await cropToDataUrl(o.asset.dataUrl, padded);
  const img = await geminiImage({
    key: requireKey(o.settings, "gemini"), model: o.settings.geminiImageModel,
    prompt: o.remove ? removeObjectPrompt() : editRegionPrompt(o.instruction),
    images: [await forModel(crop, 1024)], aspectRatio: nearestRatio(padded.w, padded.h), signal: o.signal,
  });
  const merged = await compositePatch(o.asset.dataUrl, inlineToDataUrl(img), padded);
  const out = await toAsset(merged, { maxSide: Math.max(o.asset.width, o.asset.height) });
  return out;
}

/** Lifts the object inside a region into its own transparent layer. */
export async function isolateRegion(o: { asset: Asset; region: Rect; settings: Settings; signal?: AbortSignal }): Promise<Asset> {
  const padded = padRect(o.region, 0.06, o.asset.width, o.asset.height);
  const crop = await cropToDataUrl(o.asset.dataUrl, padded);
  return cutoutFromModel({
    settings: o.settings, signal: o.signal, images: [await forModel(crop, 1024)],
    aspectRatio: nearestRatio(padded.w, padded.h), promptFor: isolatePrompt,
  });
}

export async function generateObject(o: { description: string; theme: Theme; settings: Settings; signal?: AbortSignal }): Promise<Asset> {
  return cutoutFromModel({
    settings: o.settings, signal: o.signal, aspectRatio: "1:1",
    promptFor: (transparent) => newObjectPrompt(o.description, o.theme, transparent),
  });
}

async function cutoutFromModel(o: { settings: Settings; signal?: AbortSignal; images?: { mimeType: string; data: string }[]; aspectRatio: string; promptFor: (transparent: boolean) => string }): Promise<Asset> {
  const key = requireKey(o.settings, "gemini");
  // First ask for real alpha. If the model returns an opaque image, ask again for a flat green
  // background and key it out locally, so the user always gets a clean cut-out layer.
  const first = await geminiImage({ key, model: o.settings.geminiImageModel, prompt: o.promptFor(true), images: o.images, aspectRatio: o.aspectRatio, transparent: true, signal: o.signal });
  let url = inlineToDataUrl(first);
  if (await hasAlpha(url)) return toAsset(await trimAlpha(url), { keepAlpha: true });
  const second = await geminiImage({ key, model: o.settings.geminiImageModel, prompt: o.promptFor(false), images: o.images, aspectRatio: o.aspectRatio, signal: o.signal });
  url = await cutOutBackground(inlineToDataUrl(second));
  return toAsset(url, { keepAlpha: true });
}

/** GPT rewrite of a text layer: fixes lint problems or follows a custom instruction. */
export async function rewriteText(o: { text: string; instruction?: string; context: string; settings: Settings; lang: "en" | "ko"; signal?: AbortSignal }): Promise<string> {
  const lines = o.text.split("\n").filter((l) => l.trim());
  const items = lines.map((l) => ({ text: l, problems: lintSentence(l).issues.map((i) => RULE_FOR_MODEL[i.rule]) }));
  const instruction = o.instruction?.trim()
    ? `Rewrite each line following this instruction: "${o.instruction.trim()}". Keep facts unchanged, keep complete sentences and no symbol shorthand.`
    : "Rewrite each line so that it fixes its listed problems. If a line has no problems, return it unchanged.";
  const user = `${instruction}
Return the same number of lines, in the same order.
Slide context: ${o.context}

${items.map((x, i) => `${i + 1}. "${x.text}"${x.problems.length ? `\n   Problems: ${x.problems.join(" ")}` : ""}`).join("\n")}`;
  const r = await openaiJSON<{ sentences: string[] }>({
    key: requireKey(o.settings, "openai"), model: o.settings.openaiModel, effort: o.settings.openaiEffort,
    system: editorSystem(o.settings.audience, o.lang), user, schemaName: "rewrite", schema: repairSchema, signal: o.signal,
  });
  const out = r.sentences.map((s) => s.trim()).filter(Boolean);
  return (out.length ? out : lines).join("\n");
}

export async function naturalSize(dataUrl: string): Promise<{ width: number; height: number }> {
  const img = await loadImage(dataUrl);
  return { width: img.width, height: img.height };
}

export function imageElementOf(slide: Slide): ImageEl | undefined {
  return slide.elements.find((e): e is ImageEl => e.kind === "image" && (e.role === "background" || e.role === "illustration"));
}
