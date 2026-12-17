import { googleFontsHref } from "./themes";

const loaded = new Set<string>();

/** Loads Google Fonts into the page and waits (briefly) until they can be measured. */
export async function ensureFonts(fonts: string[]): Promise<void> {
  if (typeof document === "undefined") return;
  const missing = Array.from(new Set(fonts.filter(Boolean))).filter((f) => !loaded.has(f));
  if (missing.length) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = googleFontsHref(missing);
    document.head.appendChild(link);
    missing.forEach((f) => loaded.add(f));
    await new Promise<void>((resolve) => {
      link.onload = () => resolve();
      link.onerror = () => resolve();
      setTimeout(resolve, 4000);
    });
  }
  const waits = fonts.flatMap((f) => [`400 20px "${f}"`, `700 20px "${f}"`]).map((spec) => document.fonts.load(spec).catch(() => []));
  await Promise.race([Promise.all(waits), new Promise((r) => setTimeout(r, 4000))]);
}
