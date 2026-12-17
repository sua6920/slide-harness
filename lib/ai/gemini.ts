// Gemini API client (browser-direct; the API allows CORS).
// Text model = Designer (theme + layouts as JSON). Image model = Illustrator
// (generate, edit an object, edit a region, isolate an object).
import { AIError, parseJSONLoose, requestJSON } from "./http";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

export interface InlineImage {
  mimeType: string;
  data: string; // base64 without the data: prefix
}

function endpoint(model: string): string {
  const id = model.replace(/^models\//, "");
  return `${BASE}/models/${encodeURIComponent(id)}:generateContent`;
}

function candidateParts(r: any): any[] {
  const c = r?.candidates?.[0];
  if (!c) {
    const block = r?.promptFeedback?.blockReason;
    throw new AIError("gemini", 200, block ? `Gemini blocked the request (${block}).` : "Gemini returned no candidates.",
      block ? "Rephrase the instruction and try again." : undefined);
  }
  const parts = c.content?.parts ?? [];
  if (!parts.length) {
    throw new AIError("gemini", 200, `Gemini returned an empty answer (finish reason: ${c.finishReason ?? "unknown"}).`,
      c.finishReason === "SAFETY" || c.finishReason === "IMAGE_SAFETY" ? "The request was filtered for safety. Rephrase it." : undefined);
  }
  return parts;
}

export async function geminiJSON<T>(o: { key: string; model: string; prompt: string; schema: Record<string, unknown>; signal?: AbortSignal }): Promise<T> {
  const base = { contents: [{ role: "user", parts: [{ text: o.prompt }] }] };
  const configs: Record<string, unknown>[] = [
    { responseMimeType: "application/json", responseJsonSchema: o.schema },
    { responseMimeType: "application/json", responseSchema: o.schema },
    { responseMimeType: "application/json" },
  ];
  let lastErr: unknown;
  // Schema field names differ between API generations; fall back if one is rejected.
  for (const generationConfig of configs) {
    try {
      const r = await requestJSON({
        provider: "gemini", url: endpoint(o.model), headers: { "x-goog-api-key": o.key },
        body: { ...base, generationConfig }, signal: o.signal,
      });
      const text = candidateParts(r).filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("");
      return parseJSONLoose<T>(text);
    } catch (e) {
      lastErr = e;
      if (!(e instanceof AIError && e.status === 400 && /schema|Unknown name|Invalid JSON payload|responseJsonSchema/i.test(e.message))) throw e;
    }
  }
  throw lastErr;
}

export interface ImageRequest {
  key: string;
  model: string;
  prompt: string;
  images?: InlineImage[];
  aspectRatio?: string;
  imageSize?: "1K" | "2K";
  transparent?: boolean;
  signal?: AbortSignal;
}

export interface ImageResult extends InlineImage {
  note?: string;
  transparentRequested: boolean;
  transparentApplied: boolean;
}

export async function geminiImage(o: ImageRequest): Promise<ImageResult> {
  const parts: any[] = [{ text: o.prompt }, ...(o.images ?? []).map((img) => ({ inlineData: img }))];
  const imageConfig: Record<string, string> = {};
  if (o.aspectRatio) imageConfig.aspectRatio = o.aspectRatio;
  if (o.imageSize) imageConfig.imageSize = o.imageSize;
  if (o.transparent) imageConfig.background = "TRANSPARENT";

  const send = (cfg: Record<string, string>) =>
    requestJSON({
      provider: "gemini", url: endpoint(o.model), headers: { "x-goog-api-key": o.key }, signal: o.signal, timeoutMs: 240_000,
      body: {
        contents: [{ role: "user", parts }],
        generationConfig: { responseModalities: ["TEXT", "IMAGE"], ...(Object.keys(cfg).length ? { imageConfig: cfg } : {}) },
      },
    });

  let r: any;
  let transparentApplied = !!o.transparent;
  try {
    r = await send(imageConfig);
  } catch (e) {
    // Older or lighter image models may not know imageSize/background; drop the optional fields once.
    if (e instanceof AIError && e.status === 400 && /imageSize|background|image_config|imageConfig|Unknown name/i.test(e.message)) {
      transparentApplied = false;
      r = await send(o.aspectRatio ? { aspectRatio: o.aspectRatio } : {});
    } else throw e;
  }
  const out = candidateParts(r);
  const img = out.find((p) => !p.thought && (p.inlineData?.data || p.inline_data?.data));
  if (!img) {
    const said = out.filter((p) => typeof p.text === "string").map((p) => p.text).join(" ").slice(0, 300);
    throw new AIError("gemini", 200, `Gemini answered without an image${said ? `: "${said}"` : "."}`, "Try a more concrete instruction, or another image model in Settings.");
  }
  const d = img.inlineData ?? img.inline_data;
  const note = out.filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join(" ").trim() || undefined;
  return { mimeType: d.mimeType ?? d.mime_type ?? "image/png", data: d.data, note, transparentRequested: !!o.transparent, transparentApplied };
}

export async function listGeminiModels(key: string, signal?: AbortSignal): Promise<{ text: string[]; image: string[] }> {
  const all: { name: string; supportedGenerationMethods?: string[] }[] = [];
  let pageToken = "";
  for (let page = 0; page < 5; page++) {
    const r = await requestJSON<{ models: typeof all; nextPageToken?: string }>({
      provider: "gemini", method: "GET", url: `${BASE}/models?pageSize=200${pageToken ? `&pageToken=${pageToken}` : ""}`,
      headers: { "x-goog-api-key": key }, signal, retries: 1,
    });
    all.push(...(r.models ?? []));
    if (!r.nextPageToken) break;
    pageToken = r.nextPageToken;
  }
  const gen = all.filter((m) => m.supportedGenerationMethods?.includes("generateContent")).map((m) => m.name.replace(/^models\//, ""));
  const isImage = (id: string) => /image|banana/i.test(id);
  return {
    image: gen.filter(isImage).sort(),
    text: gen.filter((id) => !isImage(id) && /gemini/i.test(id) && !/(tts|audio|live|embedding|aqa)/i.test(id)).sort(),
  };
}
