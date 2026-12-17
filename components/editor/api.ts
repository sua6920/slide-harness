import type { Rect } from "@/lib/image";
import type { Settings } from "@/lib/settings";
import type { Asset, Deck, El, Slide } from "@/lib/types";

export interface EditorApi {
  deck: Deck;
  slide: Slide;
  slideIndex: number;
  selected: El | null;
  settings: Settings;
  lang: "en" | "ko";
  update: (fn: (d: Deck) => void, opts?: { record?: boolean }) => void;
  updateEl: (id: string, patch: Partial<El>, opts?: { record?: boolean }) => void;
  addAsset: (a: Asset) => void;
  select: (id: string | null) => void;
  region: { elId: string; rect: Rect | null } | null;
  setRegion: (r: { elId: string; rect: Rect | null } | null) => void;
  runAI: (elId: string | null, label: string, fn: (signal: AbortSignal) => Promise<void>) => Promise<void>;
  busy: Set<string>;
  toast: (msg: string, kind?: "info" | "error" | "ok") => void;
}
