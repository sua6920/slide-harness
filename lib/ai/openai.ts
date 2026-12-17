// OpenAI Responses API client (browser-direct; the API allows CORS).
// Used for the Editor role: picking and rewriting sentences as JSON.
import { AIError, requestJSON } from "./http";
import type { Effort } from "../settings";

const BASE = "https://api.openai.com/v1";

export interface OpenAIJSONInput {
  key: string;
  model: string;
  effort: Effort;
  system: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
  signal?: AbortSignal;
}

/** Extracts the assistant text from a Responses API result. */
export function responseText(r: any): string {
  if (typeof r?.output_text === "string" && r.output_text) return r.output_text;
  const parts: string[] = [];
  for (const item of r?.output ?? []) {
    if (item?.type !== "message") continue;
    for (const c of item.content ?? []) {
      if (c?.type === "output_text" && typeof c.text === "string") parts.push(c.text);
      if (c?.type === "refusal") throw new AIError("openai", 200, `The model refused: ${c.refusal ?? "no reason given"}`);
    }
  }
  if (!parts.length) {
    const reason = r?.incomplete_details?.reason;
    throw new AIError("openai", 200, reason ? `Response incomplete (${reason}).` : "The response had no text output.",
      reason === "max_output_tokens" ? "The section may be too long. Split it into smaller sections and try again." : undefined);
  }
  return parts.join("");
}

export async function openaiJSON<T>(i: OpenAIJSONInput): Promise<T> {
  const body: Record<string, unknown> = {
    model: i.model,
    input: [
      { role: "system", content: i.system },
      { role: "user", content: i.user },
    ],
    text: { format: { type: "json_schema", name: i.schemaName, schema: i.schema, strict: true } },
    max_output_tokens: 16000,
    store: false,
  };
  if (i.effort !== "none") body.reasoning = { effort: i.effort };
  const call = (b: Record<string, unknown>) =>
    requestJSON({ provider: "openai", url: `${BASE}/responses`, headers: { Authorization: `Bearer ${i.key}` }, body: b, signal: i.signal });
  let r: any;
  try {
    r = await call(body);
  } catch (e) {
    // Some models reject the reasoning parameter or a given effort value; retry once without it.
    if (e instanceof AIError && e.status === 400 && /reasoning|effort/i.test(e.message) && body.reasoning) {
      const { reasoning: _drop, ...rest } = body;
      r = await call(rest);
    } else throw e;
  }
  return JSON.parse(responseText(r)) as T;
}

export async function listOpenAIModels(key: string, signal?: AbortSignal): Promise<string[]> {
  const r = await requestJSON<{ data: { id: string }[] }>({
    provider: "openai", method: "GET", url: `${BASE}/models`, headers: { Authorization: `Bearer ${key}` }, signal, retries: 1,
  });
  return r.data
    .map((m) => m.id)
    .filter((id) => /^(gpt|o\d|chatgpt)/i.test(id) && !/(audio|realtime|transcribe|tts|image|search|embedding|moderation)/i.test(id))
    .sort();
}
