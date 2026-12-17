export type Provider = "openai" | "gemini";

export class AIError extends Error {
  constructor(
    public provider: Provider,
    public status: number,
    message: string,
    public hint?: string,
    public raw?: string,
  ) {
    super(message);
    this.name = "AIError";
  }
}

const RETRYABLE = new Set([408, 409, 429, 500, 502, 503, 504]);

function hintFor(provider: Provider, status: number, msg: string): string | undefined {
  const name = provider === "openai" ? "OpenAI" : "Gemini";
  if (status === 401 || status === 403 || /API key not valid|invalid_api_key|PERMISSION_DENIED/i.test(msg))
    return `Your ${name} key was rejected. Check it on the Settings page.`;
  if (status === 404 || /not found|does not exist|model_not_found|is not supported/i.test(msg))
    return `This ${name} model is not available to your key. Open Settings, press "Load models" and pick one from the list.`;
  if (status === 429) return `${name} rate limit or quota reached. Wait a minute, or check billing for your key.`;
  if (status >= 500) return `${name} had a server error. Trying again usually works.`;
  return undefined;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });
}

export interface PostOptions {
  provider: Provider;
  url: string;
  headers: Record<string, string>;
  body?: unknown;
  method?: "GET" | "POST";
  signal?: AbortSignal;
  retries?: number;
  timeoutMs?: number;
}

/** JSON request with timeout, retry with backoff (honours Retry-After), and readable errors. */
export async function requestJSON<T = any>(o: PostOptions): Promise<T> {
  const retries = o.retries ?? 3;
  let attempt = 0;
  for (;;) {
    const ctrl = new AbortController();
    const onAbort = () => ctrl.abort();
    o.signal?.addEventListener("abort", onAbort);
    const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 180_000);
    let res: Response;
    try {
      res = await fetch(o.url, {
        method: o.method ?? "POST",
        headers: { "Content-Type": "application/json", ...o.headers },
        body: o.body === undefined ? undefined : JSON.stringify(o.body),
        signal: ctrl.signal,
      });
    } catch (e) {
      clearTimeout(timer);
      o.signal?.removeEventListener("abort", onAbort);
      if (o.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      if (attempt < retries) {
        await sleep(1000 * 2 ** attempt, o.signal);
        attempt++;
        continue;
      }
      throw new AIError(o.provider, 0, `Network error: ${(e as Error).message}`, "Check your connection and try again.");
    }
    clearTimeout(timer);
    o.signal?.removeEventListener("abort", onAbort);
    const text = await res.text();
    if (res.ok) {
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new AIError(o.provider, res.status, "The provider returned a response that is not JSON.", undefined, text.slice(0, 500));
      }
    }
    if (RETRYABLE.has(res.status) && attempt < retries) {
      const ra = Number(res.headers.get("retry-after"));
      await sleep(Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 30_000) : 1500 * 2 ** attempt + Math.random() * 400, o.signal);
      attempt++;
      continue;
    }
    let msg = `${res.status} ${res.statusText}`;
    try {
      const j = JSON.parse(text);
      msg = j?.error?.message || j?.message || msg;
    } catch {
      /* keep status text */
    }
    throw new AIError(o.provider, res.status, msg, hintFor(o.provider, res.status, msg), text.slice(0, 1000));
  }
}

/** Runs async jobs with a concurrency cap, preserving input order in the result. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

/** Pulls the first JSON object or array out of a model reply, tolerating code fences. */
export function parseJSONLoose<T = any>(s: string): T {
  const trimmed = s.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.search(/[[{]/);
    const end = Math.max(trimmed.lastIndexOf("}"), trimmed.lastIndexOf("]"));
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw new Error("Model reply did not contain JSON.");
  }
}
