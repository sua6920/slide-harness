// Pure deck operations used by the editor (kept separate so they are testable).
import { buildSlide } from "./layouts";
import { El, ImageEl, LayoutKind, Slide, Theme, uid } from "./types";

/** Re-colours and re-fonts every layer that used a value from the old theme. */
export function applyTheme(slides: Slide[], from: Theme, to: Theme): Slide[] {
  const colorKeys = ["background", "surface", "primary", "accent", "text", "muted"] as const;
  const map = new Map<string, string>();
  for (const k of colorKeys) if (!map.has(from[k].toUpperCase())) map.set(from[k].toUpperCase(), to[k]);
  const swap = (c: string) => map.get(c.toUpperCase()) ?? c;
  const font = (f: string) => (f === from.headingFont ? to.headingFont : f === from.bodyFont ? to.bodyFont : f);
  return slides.map((s) => ({
    ...s,
    background: swap(s.background),
    elements: s.elements.map((e) => {
      if (e.kind === "text") return { ...e, color: swap(e.color), fontFamily: font(e.fontFamily), fill: e.fill ? swap(e.fill) : e.fill };
      if (e.kind === "shape") return { ...e, fill: swap(e.fill) };
      return e;
    }),
  }));
}

/** Rebuilds a slide in another layout from its content, keeping its main picture. */
export function relayout(slide: Slide, layout: LayoutKind, theme: Theme, deckTitle: string, measure?: Parameters<typeof buildSlide>[0]["measure"]): Slide {
  if (!slide.content) return slide;
  const main = slide.elements.find((e): e is ImageEl => e.kind === "image" && (e.role === "background" || e.role === "illustration"));
  const objects = slide.elements.filter((e) => e.kind === "image" && e.role === "object");
  const next = buildSlide({ layout, content: slide.content, theme, deckTitle, imageAssetId: main?.assetId, measure });
  const nextMain = next.elements.find((e): e is ImageEl => e.kind === "image");
  if (nextMain && main) {
    nextMain.history = main.history;
    nextMain.prompt = main.prompt;
  }
  return { ...next, id: slide.id, notes: slide.notes, visualPrompt: slide.visualPrompt, elements: [...next.elements, ...objects] };
}

export function duplicateEl(el: El): El {
  return { ...structuredClone(el), id: uid("el"), name: `${el.name} copy`, x: el.x + 24, y: el.y + 24, locked: false };
}

export function duplicateSlide(s: Slide): Slide {
  const c = structuredClone(s);
  return { ...c, id: uid("sl"), elements: c.elements.map((e) => ({ ...e, id: uid("el") })) };
}

/** Finds a layer anywhere in the deck (AI results may land after the user switched slides). */
export function findEl(slides: Slide[], id: string): { slide: Slide; index: number } | null {
  for (const slide of slides) {
    const index = slide.elements.findIndex((e) => e.id === id);
    if (index >= 0) return { slide, index };
  }
  return null;
}

export function moveItem<T>(arr: T[], from: number, to: number): T[] {
  const a = [...arr];
  if (to < 0 || to >= a.length) return a;
  const [x] = a.splice(from, 1);
  a.splice(to, 0, x);
  return a;
}
