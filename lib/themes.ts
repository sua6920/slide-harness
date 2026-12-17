import { Theme } from "./types";

/**
 * Fonts the designer may choose from. Every one is a Google Font, so it renders
 * in the editor and is available by name inside Google Slides after import.
 */
export const LATIN_FONTS = [
  "Inter", "DM Sans", "Space Grotesk", "IBM Plex Sans", "Montserrat", "Poppins",
  "Playfair Display", "Fraunces", "Lora",
] as const;
export const KOREAN_FONTS = [
  "Noto Sans KR", "Noto Serif KR", "IBM Plex Sans KR", "Nanum Gothic", "Nanum Myeongjo", "Gowun Dodum",
] as const;
export const ALL_FONTS: string[] = [...LATIN_FONTS, ...KOREAN_FONTS];

export const PRESET_THEMES: Theme[] = [
  {
    name: "Graphite Studio",
    background: "#111418", surface: "#1C2128", primary: "#F2F4F7", accent: "#7DD3FC",
    text: "#E6E9EE", muted: "#98A2B3", headingFont: "Space Grotesk", bodyFont: "Inter",
    imageStyle: "cinematic 3D render, soft studio lighting, deep charcoal background, cool cyan rim light, minimal composition, high detail",
  },
  {
    name: "Paper Editorial",
    background: "#F6F3EC", surface: "#FFFFFF", primary: "#1E1B16", accent: "#C2410C",
    text: "#2A2620", muted: "#6B6459", headingFont: "Fraunces", bodyFont: "DM Sans",
    imageStyle: "editorial risograph illustration, warm paper texture, limited palette of ink black and burnt orange, generous negative space",
  },
  {
    name: "Blueprint",
    background: "#0B1E3F", surface: "#12305F", primary: "#FFFFFF", accent: "#FACC15",
    text: "#E5ECF7", muted: "#9FB3D1", headingFont: "IBM Plex Sans", bodyFont: "IBM Plex Sans",
    imageStyle: "isometric technical illustration, blueprint navy background, thin white linework with yellow highlights, clean vector look",
  },
  {
    name: "Soft Gradient",
    background: "#FBF7FF", surface: "#FFFFFF", primary: "#2E1065", accent: "#8B5CF6",
    text: "#2B2440", muted: "#6E6787", headingFont: "Poppins", bodyFont: "Inter",
    imageStyle: "soft 3D clay illustration, pastel lavender and peach gradient background, rounded friendly shapes, gentle shadows",
  },
];

const HANGUL = /[가-힣]/;

export function needsKorean(text: string): boolean {
  return HANGUL.test(text);
}

/** Keeps the designer's font choice valid and swaps in Hangul-capable fonts when needed. */
export function sanitizeTheme(t: Partial<Theme>, korean: boolean, fallback: Theme = PRESET_THEMES[0]): Theme {
  const hex = (v: unknown, d: string) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim().toUpperCase() : d);
  const font = (v: unknown, d: string) => {
    const name = typeof v === "string" ? ALL_FONTS.find((f) => f.toLowerCase() === v.trim().toLowerCase()) : undefined;
    let chosen = name ?? d;
    if (korean && !(KOREAN_FONTS as readonly string[]).includes(chosen)) {
      const serif = /Playfair|Fraunces|Lora|Serif|Myeongjo/i.test(chosen);
      chosen = serif ? "Noto Serif KR" : "Noto Sans KR";
    }
    return chosen;
  };
  const theme: Theme = {
    name: typeof t.name === "string" && t.name.trim() ? t.name.trim().slice(0, 40) : fallback.name,
    background: hex(t.background, fallback.background),
    surface: hex(t.surface, fallback.surface),
    primary: hex(t.primary, fallback.primary),
    accent: hex(t.accent, fallback.accent),
    text: hex(t.text, fallback.text),
    muted: hex(t.muted, fallback.muted),
    headingFont: font(t.headingFont, fallback.headingFont),
    bodyFont: font(t.bodyFont, fallback.bodyFont),
    imageStyle: typeof t.imageStyle === "string" && t.imageStyle.trim() ? t.imageStyle.trim().slice(0, 400) : fallback.imageStyle,
  };
  // Guarantee readable text: if text and background are too close, fall back to black or white.
  if (contrast(theme.text, theme.background) < 4.5) theme.text = luminance(theme.background) > 0.4 ? "#1A1A1A" : "#F5F5F5";
  if (contrast(theme.primary, theme.background) < 3) theme.primary = theme.text;
  if (contrast(theme.muted, theme.background) < 3) theme.muted = theme.text;
  return theme;
}

export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function googleFontsHref(fonts: string[]): string {
  const fams = Array.from(new Set(fonts)).map((f) => `family=${f.replace(/ /g, "+")}:wght@400;600;700`);
  return `https://fonts.googleapis.com/css2?${fams.join("&")}&display=swap`;
}
