// User settings, including API keys. Keys never leave the browser except in
// direct HTTPS calls to OpenAI and Google. "Remember keys" chooses between
// localStorage (persistent) and sessionStorage (cleared when the tab closes).

export type Audience = "mixed" | "developers" | "non-technical";
export type OutputLanguage = "auto" | "en" | "ko";
export type Effort = "none" | "low" | "medium" | "high";

export interface Settings {
  openaiKey: string;
  geminiKey: string;
  rememberKeys: boolean;
  openaiModel: string;
  openaiEffort: Effort;
  geminiTextModel: string;
  geminiImageModel: string;
  imageSize: "1K" | "2K";
  generateImages: boolean;
  audience: Audience;
  language: OutputLanguage;
}

export const DEFAULT_SETTINGS: Settings = {
  openaiKey: "",
  geminiKey: "",
  rememberKeys: true,
  openaiModel: "gpt-6.2-sol",
  openaiEffort: "low",
  geminiTextModel: "gemini-3.8-flash",
  geminiImageModel: "gemini-nano-banana-3",
  imageSize: "1K",
  generateImages: true,
  audience: "mixed",
  language: "auto",
};

const PREFS_KEY = "slideharness:prefs";
const KEYS_KEY = "slideharness:keys";

export function loadSettings(): Settings {
  if (typeof window === "undefined") return { ...DEFAULT_SETTINGS };
  try {
    const prefs = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
    const keysRaw = localStorage.getItem(KEYS_KEY) ?? sessionStorage.getItem(KEYS_KEY) ?? "{}";
    const keys = JSON.parse(keysRaw);
    return { ...DEFAULT_SETTINGS, ...prefs, openaiKey: keys.openaiKey ?? "", geminiKey: keys.geminiKey ?? "" };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings): void {
  const { openaiKey, geminiKey, ...prefs } = s;
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  const keys = JSON.stringify({ openaiKey: openaiKey.trim(), geminiKey: geminiKey.trim() });
  if (s.rememberKeys) {
    localStorage.setItem(KEYS_KEY, keys);
    sessionStorage.removeItem(KEYS_KEY);
  } else {
    sessionStorage.setItem(KEYS_KEY, keys);
    localStorage.removeItem(KEYS_KEY);
  }
  window.dispatchEvent(new Event("slideharness:settings"));
}

export function clearKeys(): void {
  localStorage.removeItem(KEYS_KEY);
  sessionStorage.removeItem(KEYS_KEY);
  window.dispatchEvent(new Event("slideharness:settings"));
}

export function maskKey(k: string): string {
  if (!k) return "not set";
  return k.length <= 8 ? "••••" : `${k.slice(0, 4)}••••${k.slice(-4)}`;
}
