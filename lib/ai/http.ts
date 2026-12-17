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
    return `${name} 키가 거부되었습니다. 설정 페이지에서 키를 확인해 주세요.`;
  if (status === 404 || /not found|does not exist|model_not_found|is not supported/i.test(msg))
    return `이 ${name} 모델은 내 키로 쓸 수 없습니다. 설정에서 "연결 확인 및 모델 불러오기"를 누르고 목록에서 고르세요.`;
  if (status === 429) return `${name} 사용량 한도에 도달했습니다. 1분 뒤 다시 시도하거나 키의 결제 설정을 확인해 주세요.`;
  if (status >= 500) return `${name} 서버 오류입니다. 다시 시도하면 대개 해결됩니다.`;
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
      throw new AIError(o.provider, 0, `네트워크 오류: ${(e as Error).message}`, "인터넷 연결을 확인하고 다시 시도해 주세요.");
    }
    clearTimeout(timer);
    o.signal?.removeEventListener("abort", onAbort);
    const text = await res.text();
    if (res.ok) {
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new AIError(o.provider, res.status, "서비스가 JSON이 아닌 응답을 보냈습니다.", undefined, text.slice(0, 500));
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
    throw new Error("모델 응답에 JSON이 없습니다.");
  }
}
